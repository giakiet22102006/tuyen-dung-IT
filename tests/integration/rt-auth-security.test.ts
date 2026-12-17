// @vitest-environment node
import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const requestHeaderState = {
  headers: new Headers(),
};

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => requestHeaderState.headers),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import {
  DELETE as authDelete,
  GET as authGet,
  PATCH as authPatch,
  POST as authPost,
  PUT as authPut,
} from "@/app/api/auth/[...all]/route";
import { GET as exportDataGet } from "@/app/api/candidate/export-data/route";
import { closeDb, db } from "@/db";
import { invitations, members, organizations, users, verifications } from "@/db/schema";
import {
  DELETE_ACCOUNT_CONFIRMATION_PHRASE,
  deleteCandidateAccount,
} from "@/features/candidate/privacy/account-ops";
import {
  acceptOrgInvitationAction,
  inviteOrgMemberAction,
} from "@/features/workspace/actions";
import { createOrganizationSchema } from "@/features/workspace/schemas";
import {
  confirmDomainVerificationOtpAction,
  requestDomainVerificationOtpAction,
} from "@/features/workspace/verification/actions";
import { revokeUserSecondarySessions } from "@/lib/auth";
import { DOMAIN_OTP_MAX_FAILED_ATTEMPTS } from "@/lib/constants";
import { getServerEnv } from "@/lib/env";
import * as mailModule from "@/lib/mail";
import { resetInMemoryRateLimitStore } from "@/lib/rate-limit";
import { toSafeHttpUrl } from "@/lib/safe-url";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

function decodeJwtSegment<T>(segment: string): T {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as T;
}

function setActiveRequestHeaders(headers: Headers): void {
  requestHeaderState.headers = headers;
}

async function signUpTestUser(tag: string) {
  const email = `rt-auth-${TEST_RUN_ID}-${tag}@vnitjobs.me`;
  const password = `StrongPass!${TEST_RUN_ID}99`;
  const response = await authPost(
    new Request("http://localhost:3000/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        email,
        password,
        name: `RT Auth ${tag}`,
      }),
    }),
  );

  expect(response.status).toBe(200);
  const payload = (await response.json()) as {
    user: { id: string; email: string; name: string };
  };
  createdUserIds.push(payload.user.id);

  const cookieHeader = extractCookieHeader(response);
  expect(cookieHeader).toContain("better-auth.session_token=");

  return {
    email,
    password,
    user: payload.user,
    cookieHeader,
    headers: new Headers({ cookie: cookieHeader }),
  };
}

async function createOrgWithOwner(ownerUserId: string, tag: string) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `RT Security Org ${tag}`,
      slug: `rt-sec-org-${TEST_RUN_ID}-${tag}`,
      verificationStatus: "verified",
    })
    .returning();

  if (!org) {
    throw new Error(`Failed to create organization ${tag}`);
  }
  createdOrgIds.push(org.id);

  await db.insert(members).values({
    organizationId: org.id,
    userId: ownerUserId,
    role: "owner",
  });

  return org;
}

describe("Track 2 Red Team Remediation: Auth, Sessions, Invites, URL XSS, Rate Limits", () => {
  beforeEach(() => {
    resetInMemoryRateLimitStore();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDb();
  });

  it("(a) blocks /api/auth/organization/* endpoints with 404 across HTTP methods and pins JWT iss/aud", async () => {
    const { headers } = await signUpTestUser("org-block");

    const blockedPostPaths = [
      "/api/auth/organization/delete",
      "/api/auth/organization/update",
      "/api/auth/organization/create",
      "/api/auth/organization/invite-member",
      "/api/auth/organization/accept-invitation",
      "/api/auth/organization/set-active",
    ];

    for (const path of blockedPostPaths) {
      const res = await authPost(
        new Request(`http://localhost:3000${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: headers.get("cookie") ?? "",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({}),
        }),
      );
      expect(res.status).toBe(404);
      const body = (await res.json()) as { code?: string };
      expect(body.code).toBe("ENDPOINT_DISABLED");
    }

    const getRes = await authGet(
      new Request("http://localhost:3000/api/auth/organization/list-invitations", {
        method: "GET",
        headers,
      }),
    );
    expect(getRes.status).toBe(404);

    const patchRes = await authPatch(
      new Request("http://localhost:3000/api/auth/organization/update", {
        method: "PATCH",
        headers,
      }),
    );
    expect(patchRes.status).toBe(404);

    const putRes = await authPut(
      new Request("http://localhost:3000/api/auth/organization/update", {
        method: "PUT",
        headers,
      }),
    );
    expect(putRes.status).toBe(404);

    const delRes = await authDelete(
      new Request("http://localhost:3000/api/auth/organization/delete", {
        method: "DELETE",
        headers,
      }),
    );
    expect(delRes.status).toBe(404);

    // Verify JWT issuer and audience are pinned to normalized APP_URL origin
    const tokenRes = await authGet(
      new Request("http://localhost:3000/api/auth/token", {
        method: "GET",
        headers,
      }),
    );
    expect(tokenRes.status).toBe(200);
    const tokenBody = (await tokenRes.json()) as { token: string };
    const payload = decodeJwtSegment<{ iss?: string; aud?: string }>(
      tokenBody.token.split(".")[1] ?? "",
    );
    const expectedOrigin = getServerEnv().APP_URL.replace(/\/+$/, "");
    expect(payload.iss).toBe(expectedOrigin);
    expect(payload.aud).toBe(expectedOrigin);
  });

  it("(b) acceptOrgInvitationAction rejects invitations.id, hides email on mismatch, accepts 192-bit rawToken & verifies email", async () => {
    vi.spyOn(mailModule, "sendEmail").mockResolvedValue({
      id: "mock-invite-mail",
      mode: "dev-log",
    });

    const owner = await signUpTestUser("inv-owner");
    const invitee = await signUpTestUser("inv-target");
    const bystander = await signUpTestUser("inv-bystander");
    const org = await createOrgWithOwner(owner.user.id, "invite-sec");

    // Ensure invitee starts unverified
    await db
      .update(users)
      .set({ emailVerified: false })
      .where(eq(users.id, invitee.user.id));

    setActiveRequestHeaders(owner.headers);
    const inviteRes = await inviteOrgMemberAction({
      orgSlug: org.slug,
      email: invitee.email,
      role: "company_admin",
    });
    expect(inviteRes.ok).toBe(true);
    if (!inviteRes.ok) {
      throw new Error(inviteRes.error);
    }

    const rawToken = inviteRes.acceptPath.split("/").pop() ?? "";
    expect(rawToken.length).toBeGreaterThanOrEqual(32);

    // 1) Passing invitations.id (UUID) MUST be rejected — no fallback to invitations.id
    setActiveRequestHeaders(invitee.headers);
    const byIdRes = await acceptOrgInvitationAction({ token: inviteRes.invitationId });
    expect(byIdRes.ok).toBe(false);

    // 2) Wrong signed-in user must NOT see target email in error message
    setActiveRequestHeaders(bystander.headers);
    const mismatchRes = await acceptOrgInvitationAction({ token: rawToken });
    expect(mismatchRes.ok).toBe(false);
    if (!mismatchRes.ok) {
      expect(mismatchRes.error).not.toContain(invitee.email);
      expect(mismatchRes.error).toContain("một địa chỉ email khác");
    }

    // 3) Real 192-bit rawToken accepted by invited user sets emailVerified = true and adds member
    setActiveRequestHeaders(invitee.headers);
    const acceptRes = await acceptOrgInvitationAction({ token: rawToken });
    expect(acceptRes).toEqual({ ok: true, orgSlug: org.slug });

    const [updatedInvitee] = await db
      .select({ emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.id, invitee.user.id))
      .limit(1);
    expect(updatedInvitee?.emailVerified).toBe(true);

    const [memberRow] = await db
      .select({ role: members.role })
      .from(members)
      .where(and(eq(members.organizationId, org.id), eq(members.userId, invitee.user.id)))
      .limit(1);
    expect(memberRow?.role).toBe("company_admin");

    // 4) Accepting a new invitation for an existing owner must NEVER downgrade owner role
    const rawOwnerToken = crypto.randomBytes(24).toString("base64url");
    const ownerTokenHash = crypto.createHash("sha256").update(rawOwnerToken).digest("hex");
    await db.insert(invitations).values({
      organizationId: org.id,
      email: owner.email,
      role: "recruiter",
      tokenHash: ownerTokenHash,
      status: "pending",
      invitedBy: owner.user.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    setActiveRequestHeaders(owner.headers);
    const ownerAcceptRes = await acceptOrgInvitationAction({ token: rawOwnerToken });
    expect(ownerAcceptRes).toEqual({ ok: true, orgSlug: org.slug });

    const [ownerMemberRow] = await db
      .select({ role: members.role })
      .from(members)
      .where(and(eq(members.organizationId, org.id), eq(members.userId, owner.user.id)))
      .limit(1);
    expect(ownerMemberRow?.role).toBe("owner");
  });

  it("(c) deleteCandidateAccount revokes secondaryStorage sessions and blocks /api/auth/token & /api/auth/get-session (including banned users)", async () => {
    vi.spyOn(mailModule, "sendEmail").mockResolvedValue({
      id: "mock-del-mail",
      mode: "dev-log",
    });

    // Part 1: Deleted candidate account
    const deletedUser = await signUpTestUser("del-session");

    // Sanity check: active session can mint /api/auth/token before deletion
    const beforeTokenRes = await authGet(
      new Request("http://localhost:3000/api/auth/token", {
        method: "GET",
        headers: deletedUser.headers,
      }),
    );
    expect(beforeTokenRes.status).toBe(200);

    await deleteCandidateAccount({
      userId: deletedUser.user.id,
      confirmationPhrase: DELETE_ACCOUNT_CONFIRMATION_PHRASE,
    });

    // Subsequent revocation check confirms secondaryStorage sessions were already cleared
    const remainingRevoked = await revokeUserSecondarySessions(deletedUser.user.id);
    expect(remainingRevoked).toBe(0);

    // /api/auth/token MUST refuse deleted user (403 if cookieCache hit, 401 if no session)
    const afterDeleteTokenRes = await authGet(
      new Request("http://localhost:3000/api/auth/token", {
        method: "GET",
        headers: deletedUser.headers,
      }),
    );
    expect([401, 403]).toContain(afterDeleteTokenRes.status);

    // /api/auth/get-session MUST return null
    const afterDeleteSessionRes = await authGet(
      new Request("http://localhost:3000/api/auth/get-session", {
        method: "GET",
        headers: deletedUser.headers,
      }),
    );
    expect(afterDeleteSessionRes.status).toBe(200);
    expect(await afterDeleteSessionRes.json()).toBeNull();

    // Part 2: Banned user whose Redis session is still live gets 403 on /token, null on /get-session, and Redis revoked
    const bannedUser = await signUpTestUser("ban-session");
    await db
      .update(users)
      .set({ bannedAt: new Date(), banReason: "Red team suspension test" })
      .where(eq(users.id, bannedUser.user.id));

    const bannedTokenRes = await authGet(
      new Request("http://localhost:3000/api/auth/token", {
        method: "GET",
        headers: bannedUser.headers,
      }),
    );
    expect(bannedTokenRes.status).toBe(403);

    const bannedSessionRes = await authGet(
      new Request("http://localhost:3000/api/auth/get-session", {
        method: "GET",
        headers: bannedUser.headers,
      }),
    );
    expect(bannedSessionRes.status).toBe(200);
    expect(await bannedSessionRes.json()).toBeNull();
  });

  it("(d) createOrganizationSchema & toSafeHttpUrl reject javascript:/data: XSS payloads and accept http(s)", () => {
    expect(toSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("JAVASCRIPT:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(toSafeHttpUrl("vbscript:msgbox(1)")).toBeNull();
    expect(toSafeHttpUrl("https://example.com")).toBe("https://example.com/");
    expect(toSafeHttpUrl("http://example.com/careers")).toBe("http://example.com/careers");

    const jsPayload = createOrganizationSchema.safeParse({
      name: "XSS Corp",
      slug: "xss-corp",
      websiteUrl: "javascript:alert(1)",
    });
    expect(jsPayload.success).toBe(false);

    const dataPayload = createOrganizationSchema.safeParse({
      name: "Data URI Corp",
      slug: "data-uri-corp",
      websiteUrl: "data:text/html,<script>alert(1)</script>",
    });
    expect(dataPayload.success).toBe(false);

    const validPayload = createOrganizationSchema.safeParse({
      name: "Safe Corp",
      slug: "safe-corp",
      websiteUrl: "https://example.com",
    });
    expect(validPayload.success).toBe(true);
    if (validPayload.success) {
      expect(validPayload.data.websiteUrl).toBe("https://example.com");
    }
  });

  it("(e) GET /api/candidate/export-data enforces data_export rate limit and returns 429 on 6th request", async () => {
    const candidate = await signUpTestUser("export-rl");

    for (let i = 1; i <= 5; i += 1) {
      const res = await exportDataGet(
        new Request("http://localhost:3000/api/candidate/export-data", {
          method: "GET",
          headers: candidate.headers,
        }),
      );
      expect(res.status).toBe(200);
    }

    const sixthRes = await exportDataGet(
      new Request("http://localhost:3000/api/candidate/export-data", {
        method: "GET",
        headers: candidate.headers,
      }),
    );
    expect(sixthRes.status).toBe(429);
    expect(sixthRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(sixthRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const body = (await sixthRes.json()) as { code?: string };
    expect(body.code).toBe("RATE_LIMITED");
  });

  it("(f) confirmDomainVerificationOtpAction deletes OTP verification row after 5 wrong guesses", async () => {
    let capturedOtp = "";
    vi.spyOn(mailModule, "sendEmail").mockImplementation(async (params) => {
      const match = params.text.match(/\b(\d{6})\b/);
      if (match?.[1]) {
        capturedOtp = match[1];
      }
      return { id: "mock-otp-mail", mode: "dev-log" };
    });

    const owner = await signUpTestUser("otp-owner");
    const org = await createOrgWithOwner(owner.user.id, "otp-lock");
    const workEmail = `hr@rt-domain-${TEST_RUN_ID}.vn`;
    const identifier = `org_domain_otp:${org.id}:${workEmail}`;

    setActiveRequestHeaders(owner.headers);
    const reqRes = await requestDomainVerificationOtpAction(org.slug, { workEmail });
    expect(reqRes.ok).toBe(true);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    const wrongOtp = capturedOtp === "000000" ? "111111" : "000000";

    for (let attempt = 1; attempt <= DOMAIN_OTP_MAX_FAILED_ATTEMPTS; attempt += 1) {
      const res = await confirmDomainVerificationOtpAction(org.slug, {
        workEmail,
        otp: wrongOtp,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        if (attempt < DOMAIN_OTP_MAX_FAILED_ATTEMPTS) {
          expect(res.code).toBe("OTP_INVALID");
        } else {
          expect(res.code).toBe("OTP_MAX_ATTEMPTS_EXCEEDED");
        }
      }
    }

    // Verification row MUST be deleted after 5 failed attempts
    const remainingRows = await db
      .select({ id: verifications.id })
      .from(verifications)
      .where(eq(verifications.identifier, identifier));
    expect(remainingRows).toHaveLength(0);

    // Even the real captured OTP must now fail with OTP_NOT_FOUND
    const realOtpRes = await confirmDomainVerificationOtpAction(org.slug, {
      workEmail,
      otp: capturedOtp,
    });
    expect(realOtpRes.ok).toBe(false);
    if (!realOtpRes.ok) {
      expect(realOtpRes.code).toBe("OTP_NOT_FOUND");
    }
  });
});
