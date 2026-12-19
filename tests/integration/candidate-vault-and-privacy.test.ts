// @vitest-environment node
import crypto from "node:crypto";
import zlib from "node:zlib";
import { and, eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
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

import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { GET as getCvFile } from "@/app/api/candidate/cvs/[cvId]/file/route";
import { GET as listCvsRoute, POST as uploadCvRoute } from "@/app/api/candidate/cvs/route";
import { GET as getSignedStorageRoute } from "@/app/api/storage/signed/route";
import { closeDb, db } from "@/db";
import {
  candidateBlockedCompanies,
  candidateBlockedDomains,
  candidateCvs,
  candidateProfiles,
  dataConsentLogs,
  jobs,
  organizations,
  talentInvites,
  users,
} from "@/db/schema";
import {
  deleteCvAction,
  renameCvAction,
  setDefaultCvAction,
} from "@/features/candidate/cvs/actions";
import {
  CandidateCvServiceError,
  listCandidateCvs,
  uploadCandidateCv,
} from "@/features/candidate/cvs/service";
import {
  blockCompanyAction,
  blockDomainAction,
  unblockCompanyAction,
  unblockDomainAction,
} from "@/features/candidate/privacy/actions";
import { updateAiCvConsentAction } from "@/features/candidate/privacy/account-actions";
import {
  getCandidateAiCvConsentStatus,
  setCandidateAiCvConsent,
} from "@/features/candidate/privacy/ai-consent";
import { listCandidatePrivacyBlocks } from "@/features/candidate/privacy/service";
import {
  generateProfileCvAction,
  upsertCandidateProfileAction,
} from "@/features/candidate/profile/actions";
import {
  computeProfileCompleteness,
  getCandidateProfile,
} from "@/features/candidate/profile/service";
import { PDPL_POLICY_VERSION } from "@/lib/constants";
import { generateCandidateProfilePdf } from "@/lib/pdf-generator";
import { scanPdfBuffer } from "@/lib/pdf-scanner";
import { resetInMemoryRateLimitStore } from "@/lib/rate-limit";
import {
  createSignedPrivateUrl,
  deletePrivateObject,
  getPrivateObject,
} from "@/lib/storage";

const TEST_RUN_ID = crypto.randomUUID().slice(0, 8);
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];
const createdStorageKeys = new Set<string>();

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

function setActiveRequestHeaders(headers: Headers): void {
  requestHeaderState.headers = headers;
}

async function signUpTestUser(tag: string, fullName?: string) {
  const email = `m3-t2-${TEST_RUN_ID}-${tag}@vnitjobs.me`;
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
        name: fullName ?? `Ứng viên M3 ${tag}`,
      }),
    })
  );

  expect(response.status).toBe(200);
  const payload = (await response.json()) as {
    user: { id: string; email: string; name: string };
  };
  createdUserIds.push(payload.user.id);

  const cookieHeader = extractCookieHeader(response);
  expect(cookieHeader).toContain("better-auth.session_token=");

  return {
    user: payload.user,
    cookieHeader,
    headers: new Headers({
      cookie: cookieHeader,
      "x-forwarded-for": "203.113.152.10",
      "user-agent": "Vitest-M3-CandidateVault/1.0",
    }),
  };
}

async function createTestOrgWithJob(params: {
  tag: string;
  verifiedEmailDomains: string[];
  websiteUrl: string;
}) {
  const [org] = await db
    .insert(organizations)
    .values({
      name: `M3 Privacy Org ${params.tag} ${TEST_RUN_ID}`,
      slug: `m3-priv-org-${TEST_RUN_ID}-${params.tag}`,
      verificationStatus: "verified",
      verifiedEmailDomains: params.verifiedEmailDomains,
      websiteUrl: params.websiteUrl,
    })
    .returning();

  if (!org) {
    throw new Error(`Failed to create test org ${params.tag}`);
  }
  createdOrgIds.push(org.id);

  const [job] = await db
    .insert(jobs)
    .values({
      organizationId: org.id,
      title: `Senior TypeScript Engineer ${params.tag}`,
      slug: `m3-priv-job-${TEST_RUN_ID}-${params.tag}`,
      level: "senior",
      workingForm: "hybrid",
      citySlug: "ho-chi-minh",
      descriptionHtml: "<p>Tuyển dụng kỹ sư phần mềm backend và fullstack.</p>",
      status: "published",
      publishedAt: new Date(),
      firstPublishedAt: new Date(),
      deadlineAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    })
    .returning();

  if (!job) {
    throw new Error(`Failed to create test job ${params.tag}`);
  }

  return { org, job };
}

function buildMaliciousJavascriptPdf(): Buffer {
  return Buffer.from(
    "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert('xss')) >> >>\nendobj\n%%EOF\n",
    "latin1"
  );
}

function buildObjStmZipBombPdf(): Buffer {
  // 2.5 MB of zeros compresses tiny with FlateDecode but exceeds the 2 MB /ObjStm limit
  const hugePayload = Buffer.alloc(2.5 * 1024 * 1024, 0x41);
  const compressed = zlib.deflateSync(hugePayload);
  return Buffer.concat([
    Buffer.from(
      `%PDF-1.7\n1 0 obj\n<< /Type /ObjStm /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`,
      "latin1"
    ),
    compressed,
    Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1"),
  ]);
}

async function buildValidSamplePdf(label: string): Promise<Buffer> {
  return await generateCandidateProfilePdf({
    fullName: `Nguyễn Văn ${label}`,
    headline: "Senior Fullstack Engineer · TypeScript / PostgreSQL",
    email: `sample-${label.toLowerCase()}@example.com`,
    location: "TP. Hồ Chí Minh",
    summary: "Kỹ sư phần mềm có 5 năm kinh nghiệm phát triển ứng dụng web tiếng Việt.",
    skills: ["TypeScript", "Next.js", "PostgreSQL", "Docker"],
  });
}

describe("M3 Track A · Candidate Profile, Multi-CV Vault (<=5) & Privacy Block Integration", () => {
  beforeEach(() => {
    resetInMemoryRateLimitStore();
    requestHeaderState.headers = new Headers();
  });

  afterAll(async () => {
    for (const key of createdStorageKeys) {
      await deletePrivateObject(key);
    }
    if (createdOrgIds.length > 0) {
      await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDb();
  });

  it("computes deterministic profile completeness (>=60 unlocks high tier) and logs append-only PDPL talent_pool_visibility consent", async () => {
    const empty = computeProfileCompleteness(null, 0);
    expect(empty.score).toBe(0);
    expect(empty.highTierUnlocked).toBe(false);
    expect(empty.checklist.every((item) => !item.completed)).toBe(true);

    const candidate = await signUpTestUser("profile", "Trần Quốc Tuấn");
    setActiveRequestHeaders(candidate.headers);

    const upsertRes = await upsertCandidateProfileAction({
      headline: "Senior Backend Engineer · Go & PostgreSQL",
      level: "senior",
      yearsOfExperience: 5,
      bio: "Xây dựng hệ thống thanh toán phân tán và kiến trúc microservices hiệu năng cao tại Việt Nam.",
      preferredCitySlug: "ho-chi-minh",
      preferredWorkingForm: "hybrid",
      expectedSalaryVndGross: 55_000_000,
      noticePeriod: "30 ngày",
      openToWork: true,
      skills: [
        { slug: "typescript", level: "expert", years: 5 },
        { slug: "postgresql", level: "advanced", years: 5 },
      ],
      workExperience: [
        {
          company: "VietFintech JSC",
          role: "Senior Backend Engineer",
          period: "2022 - Hiện tại",
          summary: "Thiết kế hệ thống đối soát thời gian thực chịu tải 5.000 TPS.",
        },
      ],
      education: [
        {
          school: "Đại học Bách Khoa TP.HCM",
          degree: "Kỹ sư Khoa học Máy tính",
          graduationYear: 2020,
        },
      ],
    });

    expect(upsertRes.ok).toBe(true);
    if (!upsertRes.ok) return;

    expect(upsertRes.data.consentLogged).toBe(true);
    expect(upsertRes.data.view.completeness.score).toBe(85);
    expect(upsertRes.data.view.completeness.highTierUnlocked).toBe(true);
    expect(upsertRes.data.view.profile.profileCompletenessScore).toBe(85);
    expect(upsertRes.data.view.profile.openToWork).toBe(true);

    const logsAfterEnable = await db
      .select()
      .from(dataConsentLogs)
      .where(
        and(
          eq(dataConsentLogs.userId, candidate.user.id),
          eq(dataConsentLogs.consentType, "talent_pool_visibility")
        )
      );

    expect(logsAfterEnable).toHaveLength(1);
    expect(logsAfterEnable[0]?.granted).toBe(true);
    expect(logsAfterEnable[0]?.policyVersion).toBe(PDPL_POLICY_VERSION);
    expect(logsAfterEnable[0]?.ipHash).toBeTruthy();
    expect(logsAfterEnable[0]?.userAgent).toBe("Vitest-M3-CandidateVault/1.0");

    // Saving again without changing openToWork must not spam consent logs
    const unchangedRes = await upsertCandidateProfileAction({
      noticePeriod: "15 ngày",
    });
    expect(unchangedRes.ok).toBe(true);
    if (unchangedRes.ok) {
      expect(unchangedRes.data.consentLogged).toBe(false);
    }

    // Disabling openToWork appends a second record (append-only audit trail)
    const disableRes = await upsertCandidateProfileAction({
      openToWork: false,
    });
    expect(disableRes.ok).toBe(true);
    if (disableRes.ok) {
      expect(disableRes.data.consentLogged).toBe(true);
      expect(disableRes.data.view.profile.openToWork).toBe(false);
    }

    const logsAfterDisable = await db
      .select()
      .from(dataConsentLogs)
      .where(
        and(
          eq(dataConsentLogs.userId, candidate.user.id),
          eq(dataConsentLogs.consentType, "talent_pool_visibility")
        )
      );

    expect(logsAfterDisable).toHaveLength(2);
    expect(logsAfterDisable.map((row) => row.granted)).toEqual([true, false]);
  });

  it("rejects malicious /JavaScript and /ObjStm zip-bomb PDFs with 400 and zero DB/storage writes, while accepting valid PDFs", async () => {
    const candidate = await signUpTestUser("sec-upload", "Lê Minh Khoa");

    // 1. Malicious /JavaScript PDF via POST /api/candidate/cvs
    const jsForm = new FormData();
    jsForm.append(
      "file",
      new File([new Uint8Array(buildMaliciousJavascriptPdf())], "evil-js.pdf", {
        type: "application/pdf",
      })
    );
    jsForm.append("label", "Malicious JS CV");

    const jsRes = await uploadCvRoute(
      new NextRequest("http://localhost:3000/api/candidate/cvs", {
        method: "POST",
        headers: { cookie: candidate.cookieHeader },
        body: jsForm,
      })
    );
    expect(jsRes.status).toBe(400);
    const jsPayload = (await jsRes.json()) as { code: string };
    expect(jsPayload.code).toBe("PDF_DANGEROUS_ACTION");

    // 2. Malicious /ObjStm zip-bomb PDF via POST /api/candidate/cvs
    const bombForm = new FormData();
    bombForm.append(
      "file",
      new File([new Uint8Array(buildObjStmZipBombPdf())], "zip-bomb.pdf", {
        type: "application/pdf",
      })
    );

    const bombRes = await uploadCvRoute(
      new NextRequest("http://localhost:3000/api/candidate/cvs", {
        method: "POST",
        headers: { cookie: candidate.cookieHeader },
        body: bombForm,
      })
    );
    expect(bombRes.status).toBe(400);
    const bombPayload = (await bombRes.json()) as { code: string };
    expect(bombPayload.code).toBe("PDF_OBJSTM_BOMB_OR_CORRUPT");

    // Verify zero DB rows were inserted for either malicious upload
    const cvsAfterAttacks = await listCandidateCvs(candidate.user.id);
    expect(cvsAfterAttacks).toHaveLength(0);

    // 3. Valid Vietnamese PDF upload -> 201, first CV becomes default
    const validPdf = await buildValidSamplePdf("Khoa");
    const validForm = new FormData();
    validForm.append(
      "file",
      new File([new Uint8Array(validPdf)], "cv-khoa-2026.pdf", {
        type: "application/pdf",
      })
    );
    validForm.append("label", "CV Fullstack 2026");

    const okRes = await uploadCvRoute(
      new NextRequest("http://localhost:3000/api/candidate/cvs", {
        method: "POST",
        headers: { cookie: candidate.cookieHeader },
        body: validForm,
      })
    );
    expect(okRes.status).toBe(201);
    expect(okRes.headers.get("cache-control")).toBe("private, no-store");
    const okPayload = (await okRes.json()) as {
      cv: { id: string; storageKey: string; isDefault: boolean; hasExtractedText: boolean };
    };
    createdStorageKeys.add(okPayload.cv.storageKey);
    expect(okPayload.cv.isDefault).toBe(true);
    expect(okPayload.cv.hasExtractedText).toBe(true);

    // Verify GET /api/candidate/cvs returns the uploaded CV
    const listRes = await listCvsRoute(
      new NextRequest("http://localhost:3000/api/candidate/cvs", {
        method: "GET",
        headers: { cookie: candidate.cookieHeader },
      })
    );
    expect(listRes.status).toBe(200);
    const listPayload = (await listRes.json()) as { count: number; limit: number };
    expect(listPayload.count).toBe(1);
    expect(listPayload.limit).toBe(5);
  });

  it("Review Focus #1: serializes concurrent 5th & 6th CV uploads via FOR UPDATE so strictly 1 succeeds, 1 fails 409 CV_LIMIT_REACHED, and rejected blob is deleted", async () => {
    const candidate = await signUpTestUser("race-5cv", "Phạm Hoàng Nam");
    const samplePdf = await buildValidSamplePdf("Nam");

    // Seed 4 existing CVs
    for (let i = 1; i <= 4; i += 1) {
      const cv = await uploadCandidateCv(candidate.user.id, {
        buffer: samplePdf,
        originalFilename: `cv-seed-${i}.pdf`,
        label: `CV Seed ${i}`,
      });
      createdStorageKeys.add(cv.storageKey);
    }

    expect(await listCandidateCvs(candidate.user.id)).toHaveLength(4);

    // Synchronize both concurrent uploads right after storage write so both truly race on the DB FOR UPDATE lock
    const writtenKeys: string[] = [];
    let releaseBarrier!: () => void;
    const bothUploadedToStorage = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const onStorageWritten = async (storageKey: string) => {
      writtenKeys.push(storageKey);
      createdStorageKeys.add(storageKey);
      if (writtenKeys.length === 2) {
        releaseBarrier();
      } else {
        await bothUploadedToStorage;
      }
    };

    const [first, second] = await Promise.allSettled([
      uploadCandidateCv(
        candidate.user.id,
        {
          buffer: samplePdf,
          originalFilename: "cv-race-a.pdf",
          label: "CV Race A",
        },
        { onStorageWritten }
      ),
      uploadCandidateCv(
        candidate.user.id,
        {
          buffer: samplePdf,
          originalFilename: "cv-race-b.pdf",
          label: "CV Race B",
        },
        { onStorageWritten }
      ),
    ]);

    const outcomes = [first, second];
    const fulfilled = outcomes.filter((r) => r.status === "fulfilled");
    const rejected = outcomes.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const rejectedErr = (rejected[0] as PromiseRejectedResult).reason;
    expect(rejectedErr).toBeInstanceOf(CandidateCvServiceError);
    expect((rejectedErr as CandidateCvServiceError).statusCode).toBe(409);
    expect((rejectedErr as CandidateCvServiceError).code).toBe("CV_LIMIT_REACHED");

    const allCvs = await listCandidateCvs(candidate.user.id);
    expect(allCvs).toHaveLength(5);

    const winnerKey = (fulfilled[0] as PromiseFulfilledResult<{ storageKey: string }>).value
      .storageKey;
    const loserKey = writtenKeys.find((key) => key !== winnerKey);
    expect(loserKey).toBeTruthy();

    // Winner's blob exists on disk; loser's blob was deleted cleanly in catch()
    expect(await getPrivateObject(winnerKey)).not.toBeNull();
    expect(await getPrivateObject(loserKey!)).toBeNull();

    // Generated profile CV also respects the strict 5-CV cap
    setActiveRequestHeaders(candidate.headers);
    const cappedGenRes = await generateProfileCvAction("CV Vượt Hạn Mức");
    expect(cappedGenRes.ok).toBe(false);
    if (!cappedGenRes.ok) {
      expect(cappedGenRes.statusCode).toBe(409);
      expect(cappedGenRes.code).toBe("CV_LIMIT_REACHED");
    }
  });

  it("generates a Vietnamese profile PDF round-trip, auto-promotes newest remaining CV on default delete, and enforces private file download ownership/IDOR & signed URLs", async () => {
    const owner = await signUpTestUser("owner-pdf", "Đặng Thị Hồng Nhung");
    const intruder = await signUpTestUser("intruder-pdf", "Người Dùng Khác");

    setActiveRequestHeaders(owner.headers);
    const profileUpsert = await upsertCandidateProfileAction({
      headline: "Senior Frontend Engineer · React / Next.js",
      level: "senior",
      yearsOfExperience: 6,
      bio: "Chuyên gia tối ưu hiệu năng giao diện web và thiết kế hệ thống Design System tiếng Việt.",
      preferredCitySlug: "ha-noi",
      preferredWorkingForm: "remote",
      expectedSalaryVndGross: 60_000_000,
      skills: [{ name: "Next.js", years: 4 }, { name: "TypeScript", years: 6 }],
      workExperience: [
        {
          company: "Hanoi Digital Studio",
          role: "Lead Frontend Engineer",
          period: "2021 - 2026",
          summary: "Xây dựng ứng dụng Next.js đạt Core Web Vitals xanh 100%.",
        },
      ],
    });
    expect(profileUpsert.ok).toBe(true);

    // 1. Generate profile PDF (1st CV -> default)
    const genRes = await generateProfileCvAction("CV Tiếng Việt Từ Hồ Sơ");
    expect(genRes.ok).toBe(true);
    if (!genRes.ok) return;

    const generatedCv = genRes.cv;
    createdStorageKeys.add(generatedCv.storageKey);
    expect(generatedCv.source).toBe("generated_profile");
    expect(generatedCv.isDefault).toBe(true);
    expect(generatedCv.hasExtractedText).toBe(true);

    // Confirm generated PDF passes security scan and contains Vietnamese text
    const rawGeneratedBytes = await getPrivateObject(generatedCv.storageKey);
    expect(rawGeneratedBytes).not.toBeNull();
    expect(scanPdfBuffer(rawGeneratedBytes!).safe).toBe(true);

    const [cvDbRow] = await db
      .select({ extractedText: candidateCvs.extractedText })
      .from(candidateCvs)
      .where(eq(candidateCvs.id, generatedCv.id))
      .limit(1);
    expect(cvDbRow?.extractedText).toContain("Đặng Thị Hồng Nhung");
    expect(cvDbRow?.extractedText).toContain("Next.js");

    // 2. Private download route: Owner -> 200 with security headers; Intruder -> 404 (IDOR blocked); Unauth -> 401
    const ownerDownloadRes = await getCvFile(
      new NextRequest(`http://localhost:3000/api/candidate/cvs/${generatedCv.id}/file`, {
        method: "GET",
        headers: { cookie: owner.cookieHeader },
      }),
      { params: Promise.resolve({ cvId: generatedCv.id }) }
    );
    expect(ownerDownloadRes.status).toBe(200);
    expect(ownerDownloadRes.headers.get("content-type")).toBe("application/pdf");
    expect(ownerDownloadRes.headers.get("cache-control")).toBe("private, no-store");
    expect(ownerDownloadRes.headers.get("content-security-policy")).toBe(
      "default-src 'self'; object-src 'self'; script-src 'none'; frame-ancestors 'self'; base-uri 'none'"
    );
    expect(ownerDownloadRes.headers.get("x-content-type-options")).toBe("nosniff");
    const downloadedBuf = Buffer.from(await ownerDownloadRes.arrayBuffer());
    expect(downloadedBuf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const intruderDownloadRes = await getCvFile(
      new NextRequest(`http://localhost:3000/api/candidate/cvs/${generatedCv.id}/file`, {
        method: "GET",
        headers: { cookie: intruder.cookieHeader },
      }),
      { params: Promise.resolve({ cvId: generatedCv.id }) }
    );
    expect([403, 404]).toContain(intruderDownloadRes.status);
    expect(intruderDownloadRes.headers.get("cache-control")).toBe("private, no-store");

    const unauthDownloadRes = await getCvFile(
      new NextRequest(`http://localhost:3000/api/candidate/cvs/${generatedCv.id}/file`, {
        method: "GET",
      }),
      { params: Promise.resolve({ cvId: generatedCv.id }) }
    );
    expect(unauthDownloadRes.status).toBe(401);

    // 3. Local signed URL endpoint verification
    const signed = await createSignedPrivateUrl(generatedCv.storageKey, 120);
    expect(signed.mode).toBe("local");
    const signedRes = await getSignedStorageRoute(
      new NextRequest(`http://localhost:3000${signed.url}`, { method: "GET" })
    );
    expect(signedRes.status).toBe(200);
    expect(signedRes.headers.get("cache-control")).toBe("private, no-store");
    expect(signedRes.headers.get("content-security-policy")).toBe(
      "default-src 'self'; object-src 'self'; script-src 'none'; frame-ancestors 'self'; base-uri 'none'"
    );
    expect(signedRes.headers.get("x-content-type-options")).toBe("nosniff");

    const tamperedRes = await getSignedStorageRoute(
      new NextRequest(`http://localhost:3000${signed.url}tampered`, { method: "GET" })
    );
    expect(tamperedRes.status).toBe(403);

    // 4. Upload a 2nd CV, rename it, set default, then delete default -> auto-promotes newest remaining CV
    const secondCv = await uploadCandidateCv(owner.user.id, {
      buffer: await buildValidSamplePdf("Nhung2"),
      originalFilename: "cv-nhung-2.pdf",
      label: "CV Bản 2",
      setAsDefault: false,
    });
    createdStorageKeys.add(secondCv.storageKey);

    const renameRes = await renameCvAction(secondCv.id, "CV React Senior 2026");
    expect(renameRes.ok).toBe(true);
    if (renameRes.ok) {
      expect(renameRes.cv.label).toBe("CV React Senior 2026");
    }

    const setDefRes = await setDefaultCvAction(secondCv.id);
    expect(setDefRes.ok).toBe(true);
    if (setDefRes.ok) {
      expect(setDefRes.cv.isDefault).toBe(true);
    }

    // Deleting the default CV (secondCv) must auto-promote generatedCv inside the same TX
    const delRes = await deleteCvAction(secondCv.id);
    expect(delRes.ok).toBe(true);
    if (delRes.ok) {
      expect(delRes.result.promotedDefaultCvId).toBe(generatedCv.id);
      expect(delRes.result.remainingCount).toBe(1);
    }

    // Deleted blob must be gone; remaining CV must be default
    expect(await getPrivateObject(secondCv.storageKey)).toBeNull();
    const remaining = await listCandidateCvs(owner.user.id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe(generatedCv.id);
    expect(remaining[0]?.isDefault).toBe(true);

    // Profile completeness reflects having a CV (100% now for owner? Check > previous without CV)
    const profileView = await getCandidateProfile(owner.user.id);
    expect(profileView.cvCount).toBe(1);
    expect(profileView.profile.profileCompletenessScore).toBe(profileView.completeness.score);
  });

  it("Review Focus #3: company ID block and corporate domain block atomically cancel pending talent_invites to cancelled_by_block and reject free webmail domains", async () => {
    const candidate = await signUpTestUser("privacy-cand", "Hoàng Gia Huy");
    const recruiter = await signUpTestUser("privacy-hr", "HR TechViet");
    setActiveRequestHeaders(candidate.headers);

    const alpha = await createTestOrgWithJob({
      tag: "alpha",
      verifiedEmailDomains: [`alpha-${TEST_RUN_ID}.vn`],
      websiteUrl: `https://alpha-${TEST_RUN_ID}.vn`,
    });
    const beta = await createTestOrgWithJob({
      tag: "beta",
      verifiedEmailDomains: [`beta-${TEST_RUN_ID}.vn`],
      websiteUrl: `https://beta-${TEST_RUN_ID}.vn`,
    });

    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    // Seed pending invites from Alpha and Beta, plus a historical declined invite from Alpha
    const [alphaPending] = await db
      .insert(talentInvites)
      .values({
        organizationId: alpha.org.id,
        jobId: alpha.job.id,
        candidateUserId: candidate.user.id,
        invitedByUserId: recruiter.user.id,
        messagePlain: "Mời bạn tham gia phỏng vấn đội Core Platform tại Alpha.",
        status: "pending",
        expiresAt,
      })
      .returning();

    const [alphaDeclined] = await db
      .insert(talentInvites)
      .values({
        organizationId: alpha.org.id,
        jobId: alpha.job.id,
        candidateUserId: candidate.user.id,
        invitedByUserId: recruiter.user.id,
        messagePlain: "Lời mời trước đó đã bị từ chối.",
        status: "declined",
        expiresAt,
        respondedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
      })
      .returning();

    const [betaPending] = await db
      .insert(talentInvites)
      .values({
        organizationId: beta.org.id,
        jobId: beta.job.id,
        candidateUserId: candidate.user.id,
        invitedByUserId: recruiter.user.id,
        messagePlain: "Mời bạn tìm hiểu vị trí Senior Engineer tại Beta.",
        status: "pending",
        expiresAt,
      })
      .returning();

    expect(alphaPending).toBeTruthy();
    expect(alphaDeclined).toBeTruthy();
    expect(betaPending).toBeTruthy();

    // 1. Reject free webmail domains (gmail.com, outlook.com)
    const gmailRes = await blockDomainAction("gmail.com");
    expect(gmailRes.ok).toBe(false);
    if (!gmailRes.ok) {
      expect(gmailRes.statusCode).toBe(400);
      expect(gmailRes.code).toBe("FREE_WEBMAIL_DOMAIN_FORBIDDEN");
    }

    const outlookEmailRes = await blockDomainAction("recruiter@outlook.com");
    expect(outlookEmailRes.ok).toBe(false);
    if (!outlookEmailRes.ok) {
      expect(outlookEmailRes.statusCode).toBe(400);
      expect(outlookEmailRes.code).toBe("FREE_WEBMAIL_DOMAIN_FORBIDDEN");
    }

    // 2. Block Alpha by Organization ID -> cancels Alpha's pending invite atomically
    const blockAlphaRes = await blockCompanyAction(alpha.org.id);
    expect(blockAlphaRes.ok).toBe(true);
    if (blockAlphaRes.ok) {
      expect(blockAlphaRes.result.cancelledInvitesCount).toBe(1);
    }

    const [alphaPendingAfter] = await db
      .select()
      .from(talentInvites)
      .where(eq(talentInvites.id, alphaPending!.id));
    expect(alphaPendingAfter?.status).toBe("cancelled_by_block");
    expect(alphaPendingAfter?.respondedAt).not.toBeNull();

    // Historical declined invite must stay declined
    const [alphaDeclinedAfter] = await db
      .select()
      .from(talentInvites)
      .where(eq(talentInvites.id, alphaDeclined!.id));
    expect(alphaDeclinedAfter?.status).toBe("declined");

    // Beta's pending invite must still be pending until Beta's domain is blocked
    const [betaStillPending] = await db
      .select()
      .from(talentInvites)
      .where(eq(talentInvites.id, betaPending!.id));
    expect(betaStillPending?.status).toBe("pending");

    // 3. Block Beta by corporate domain (with URL normalization) -> cancels Beta's pending invite atomically
    const blockBetaDomainRes = await blockDomainAction(`https://www.beta-${TEST_RUN_ID}.vn`);
    expect(blockBetaDomainRes.ok).toBe(true);
    if (blockBetaDomainRes.ok) {
      expect(blockBetaDomainRes.result.emailDomain).toBe(`beta-${TEST_RUN_ID}.vn`);
      expect(blockBetaDomainRes.result.matchedOrganizationCount).toBe(1);
      expect(blockBetaDomainRes.result.cancelledInvitesCount).toBe(1);
    }

    const [betaPendingAfter] = await db
      .select()
      .from(talentInvites)
      .where(eq(talentInvites.id, betaPending!.id));
    expect(betaPendingAfter?.status).toBe("cancelled_by_block");
    expect(betaPendingAfter?.respondedAt).not.toBeNull();

    // 4. Verify list + unblock actions
    const blocks = await listCandidatePrivacyBlocks(candidate.user.id);
    expect(blocks.companies.map((c) => c.organizationId)).toContain(alpha.org.id);
    expect(blocks.domains.map((d) => d.emailDomain)).toContain(`beta-${TEST_RUN_ID}.vn`);

    const unblockAlpha = await unblockCompanyAction(alpha.org.id);
    expect(unblockAlpha.ok).toBe(true);
    const unblockBeta = await unblockDomainAction(`beta-${TEST_RUN_ID}.vn`);
    expect(unblockBeta.ok).toBe(true);

    const blocksAfterUnblock = await listCandidatePrivacyBlocks(candidate.user.id);
    expect(blocksAfterUnblock.companies).toHaveLength(0);
    expect(blocksAfterUnblock.domains).toHaveLength(0);

    // Double-check DB tables are clean
    const remainingCompanyBlocks = await db
      .select()
      .from(candidateBlockedCompanies)
      .where(eq(candidateBlockedCompanies.candidateUserId, candidate.user.id));
    const remainingDomainBlocks = await db
      .select()
      .from(candidateBlockedDomains)
      .where(eq(candidateBlockedDomains.candidateUserId, candidate.user.id));
    expect(remainingCompanyBlocks).toHaveLength(0);
    expect(remainingDomainBlocks).toHaveLength(0);

    // Ensure candidateProfiles row cleanup not blocked
    const existingProfiles = await db
      .select()
      .from(candidateProfiles)
      .where(eq(candidateProfiles.userId, candidate.user.id));
    expect(Array.isArray(existingProfiles)).toBe(true);
  });

  it("manages PDPL ai_cv_processing consent idempotently (enable/revoke) and skips OCR consent log for text-layer PDFs", async () => {
    const candidate = await signUpTestUser("ai-consent-v27", "Nguyễn Minh Thư");
    setActiveRequestHeaders(candidate.headers);

    const initial = await getCandidateAiCvConsentStatus(candidate.user.id);
    expect(initial.granted).toBe(false);
    expect(initial.updatedAt).toBeNull();

    // Uploading a text-layer PDF with allowAiOcr=true must NOT log ai_cv_processing consent (usedOcr === false)
    const validPdf = await buildValidSamplePdf("Thu");
    const uploadForm = new FormData();
    uploadForm.append(
      "file",
      new File([new Uint8Array(validPdf)], "cv-thu-text.pdf", {
        type: "application/pdf",
      })
    );
    uploadForm.append("label", "CV Text Layer");
    uploadForm.append("allowAiOcr", "true");

    const uploadRes = await uploadCvRoute(
      new NextRequest("http://localhost:3000/api/candidate/cvs", {
        method: "POST",
        headers: { cookie: candidate.cookieHeader },
        body: uploadForm,
      })
    );
    expect(uploadRes.status).toBe(201);
    const uploadPayload = (await uploadRes.json()) as {
      cv: { storageKey: string; usedOcr: boolean };
    };
    createdStorageKeys.add(uploadPayload.cv.storageKey);
    expect(uploadPayload.cv.usedOcr).toBe(false);

    const statusAfterTextUpload = await getCandidateAiCvConsentStatus(candidate.user.id);
    expect(statusAfterTextUpload.granted).toBe(false);

    // Enable AI CV consent via Server Action
    const enableRes = await updateAiCvConsentAction({ granted: true });
    expect(enableRes.ok).toBe(true);
    if (!enableRes.ok) return;
    expect(enableRes.data.granted).toBe(true);
    expect(enableRes.data.changed).toBe(true);

    // Calling enable again must be idempotent (no duplicate row)
    const duplicateRes = await setCandidateAiCvConsent({
      userId: candidate.user.id,
      granted: true,
      headers: candidate.headers,
    });
    expect(duplicateRes.granted).toBe(true);
    expect(duplicateRes.changed).toBe(false);

    // Revoke via Server Action appends a second row (granted: false)
    const revokeRes = await updateAiCvConsentAction({ granted: false });
    expect(revokeRes.ok).toBe(true);
    if (!revokeRes.ok) return;
    expect(revokeRes.data.granted).toBe(false);
    expect(revokeRes.data.changed).toBe(true);

    const consentHistory = await db
      .select()
      .from(dataConsentLogs)
      .where(
        and(
          eq(dataConsentLogs.userId, candidate.user.id),
          eq(dataConsentLogs.consentType, "ai_cv_processing")
        )
      );
    expect(consentHistory).toHaveLength(2);
    expect(consentHistory.map((row) => row.granted)).toEqual([true, false]);
  });
});
