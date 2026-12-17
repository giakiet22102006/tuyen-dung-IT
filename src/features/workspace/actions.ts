"use server";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { invitations, members, organizations, users } from "@/db/schema";
import {
  AuthGuardError,
  requireOrgMember,
  requireSession,
} from "@/features/auth/guards";
import {
  acceptOrgInvitationSchema,
  createOrganizationSchema,
  inviteOrgMemberSchema,
  revokeOrgInvitationSchema,
  type AcceptOrgInvitationInput,
  type CreateOrganizationInput,
  type InviteOrgMemberInput,
  type RevokeOrgInvitationInput,
} from "@/features/workspace/schemas";
import { renderOrgInviteEmail } from "@/lib/email-templates";
import { getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mail";

const INVITE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

const ROLE_EMAIL_LABELS: Record<string, string> = {
  owner: "Chủ sở hữu (Owner)",
  company_admin: "Quản trị công ty (Company Admin)",
  recruiter: "HR Recruiter",
  hiring_manager: "Hiring Manager / Interviewer",
};

function hashInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const direct = (error as { code?: unknown }).code;
  if (typeof direct === "string") {
    return direct;
  }
  const cause = (error as { cause?: { code?: unknown } }).cause;
  return typeof cause?.code === "string" ? cause.code : undefined;
}

export type CreateOrganizationResult =
  | { ok: true; orgSlug: string; orgName: string }
  | { ok: false; error: string };

export async function createOrganizationAction(
  input: CreateOrganizationInput,
): Promise<CreateOrganizationResult> {
  try {
    const session = await requireSession();
    const parsed = createOrganizationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dữ liệu tạo công ty không hợp lệ.",
      };
    }

    const { name, slug, websiteUrl } = parsed.data;

    const created = await db.transaction(async (tx) => {
      const [org] = await tx
        .insert(organizations)
        .values({
          name,
          slug,
          websiteUrl: websiteUrl ?? null,
        })
        .returning({ id: organizations.id, name: organizations.name, slug: organizations.slug });

      if (!org) {
        throw new Error("Failed to insert organization record");
      }

      await tx.insert(members).values({
        organizationId: org.id,
        userId: session.user.id,
        role: "owner",
      });

      return org;
    });

    revalidatePath("/workspace");
    revalidatePath(`/workspace/${created.slug}`);

    return { ok: true, orgSlug: created.slug, orgName: created.name };
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return { ok: false, error: error.message };
    }
    if (getPgErrorCode(error) === "23505") {
      return { ok: false, error: "Đường dẫn slug này đã được sử dụng. Vui lòng chọn slug khác." };
    }
    logger.error({ err: error }, "createOrganizationAction failed");
    return { ok: false, error: "Không thể tạo không gian công ty lúc này. Vui lòng thử lại." };
  }
}

export type InviteOrgMemberResult =
  | { ok: true; invitationId: string; acceptPath: string }
  | { ok: false; error: string };

export async function inviteOrgMemberAction(
  input: InviteOrgMemberInput,
): Promise<InviteOrgMemberResult> {
  try {
    const parsed = inviteOrgMemberSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Thông tin lời mời không hợp lệ.",
      };
    }

    const { orgSlug, email, role } = parsed.data;
    // Server-side URL-scoped RBAC check (never trust client or activeOrganizationId)
    const ctx = await requireOrgMember(orgSlug, ["owner", "company_admin"]);
    const now = new Date();

    const [existingMember] = await db
      .select({ memberId: members.id })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.organizationId, ctx.organization.id), eq(users.email, email)))
      .limit(1);

    if (existingMember) {
      return { ok: false, error: "Email này đã là thành viên của workspace." };
    }

    const [existingPending] = await db
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, ctx.organization.id),
          eq(invitations.email, email),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, now),
        ),
      )
      .limit(1);

    if (existingPending) {
      return { ok: false, error: "Đã có lời mời đang chờ xác nhận gửi tới email này." };
    }

    const rawToken = randomBytes(24).toString("base64url");
    const tokenHash = hashInviteToken(rawToken);
    const expiresAt = new Date(now.getTime() + INVITE_EXPIRY_MS);

    const [created] = await db
      .insert(invitations)
      .values({
        organizationId: ctx.organization.id,
        email,
        role,
        tokenHash,
        status: "pending",
        invitedBy: ctx.session.user.id,
        expiresAt,
      })
      .returning({ id: invitations.id });

    if (!created) {
      return { ok: false, error: "Không thể tạo lời mời lúc này. Vui lòng thử lại." };
    }

    const env = getServerEnv();
    const acceptPath = `/workspace/invitations/${rawToken}`;
    const acceptUrl = `${env.APP_URL.replace(/\/$/, "")}${acceptPath}`;
    const rendered = renderOrgInviteEmail({
      orgName: ctx.organization.name,
      inviterName: ctx.session.user.name,
      roleLabel: ROLE_EMAIL_LABELS[role] ?? role,
      acceptUrl,
    });

    // Always await email delivery on Vercel Serverless
    await sendEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    revalidatePath(`/workspace/${orgSlug}/team`);
    return { ok: true, invitationId: created.id, acceptPath };
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return { ok: false, error: error.message };
    }
    logger.error({ err: error }, "inviteOrgMemberAction failed");
    return { ok: false, error: "Không thể gửi lời mời lúc này. Vui lòng thử lại." };
  }
}

export type RevokeOrgInvitationResult = { ok: true } | { ok: false; error: string };

export async function revokeOrgInvitationAction(
  input: RevokeOrgInvitationInput,
): Promise<RevokeOrgInvitationResult> {
  try {
    const parsed = revokeOrgInvitationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Yêu cầu thu hồi không hợp lệ.",
      };
    }

    const { orgSlug, invitationId } = parsed.data;
    const ctx = await requireOrgMember(orgSlug, ["owner", "company_admin"]);

    const updated = await db
      .update(invitations)
      .set({ status: "revoked" })
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.organizationId, ctx.organization.id),
          eq(invitations.status, "pending"),
        ),
      )
      .returning({ id: invitations.id });

    if (updated.length === 0) {
      return { ok: false, error: "Không tìm thấy lời mời đang chờ để thu hồi." };
    }

    revalidatePath(`/workspace/${orgSlug}/team`);
    return { ok: true };
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return { ok: false, error: error.message };
    }
    logger.error({ err: error }, "revokeOrgInvitationAction failed");
    return { ok: false, error: "Không thể thu hồi lời mời lúc này." };
  }
}

export type AcceptOrgInvitationResult =
  | { ok: true; orgSlug: string }
  | { ok: false; error: string };

export async function acceptOrgInvitationAction(
  input: AcceptOrgInvitationInput,
): Promise<AcceptOrgInvitationResult> {
  try {
    const session = await requireSession();
    const parsed = acceptOrgInvitationSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Mã lời mời không hợp lệ." };
    }

    const rawToken = parsed.data.token;
    const tokenHash = hashInviteToken(rawToken);

    const [row] = await db
      .select({
        invitationId: invitations.id,
        organizationId: invitations.organizationId,
        email: invitations.email,
        role: invitations.role,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
        orgSlug: organizations.slug,
        orgBannedAt: organizations.bannedAt,
      })
      .from(invitations)
      .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
      .where(and(eq(invitations.tokenHash, tokenHash), isNull(organizations.deletedAt)))
      .limit(1);

    if (!row) {
      return { ok: false, error: "Lời mời không tồn tại hoặc tổ chức không còn hoạt động." };
    }
    if (row.orgBannedAt !== null) {
      return { ok: false, error: "Tổ chức này hiện đang bị tạm khóa." };
    }
    if (row.status !== "pending") {
      return { ok: false, error: "Lời mời này đã được sử dụng hoặc đã bị thu hồi." };
    }
    if (row.expiresAt <= new Date()) {
      return { ok: false, error: "Lời mời này đã hết hạn." };
    }
    if (row.email.toLowerCase() !== session.user.email.toLowerCase()) {
      return {
        ok: false,
        error:
          "Lời mời này dành cho một địa chỉ email khác. Vui lòng đăng xuất và đăng nhập đúng email được mời.",
      };
    }

    const now = new Date();
    const accepted = await db.transaction(async (tx) => {
      const updated = await tx
        .update(invitations)
        .set({ status: "accepted" })
        .where(and(eq(invitations.id, row.invitationId), eq(invitations.status, "pending")))
        .returning({ id: invitations.id });

      if (updated.length === 0) {
        return false;
      }

      // Possession of the 192-bit invite token emailed to row.email proves inbox ownership.
      await tx
        .update(users)
        .set({ emailVerified: true, updatedAt: now })
        .where(eq(users.id, session.user.id));

      const insertedMember = await tx
        .insert(members)
        .values({
          organizationId: row.organizationId,
          userId: session.user.id,
          role: row.role,
        })
        .onConflictDoNothing({
          target: [members.organizationId, members.userId],
        })
        .returning({ id: members.id });

      if (insertedMember.length === 0) {
        // Existing member: update role to invited role, but NEVER downgrade an owner.
        await tx
          .update(members)
          .set({ role: row.role })
          .where(
            and(
              eq(members.organizationId, row.organizationId),
              eq(members.userId, session.user.id),
              ne(members.role, "owner"),
            ),
          );
      }

      return true;
    });

    if (!accepted) {
      return { ok: false, error: "Lời mời đã được xử lý trước đó." };
    }

    revalidatePath("/workspace");
    revalidatePath(`/workspace/${row.orgSlug}`);
    revalidatePath(`/workspace/${row.orgSlug}/team`);
    return { ok: true, orgSlug: row.orgSlug };
  } catch (error) {
    if (error instanceof AuthGuardError) {
      return { ok: false, error: error.message };
    }
    logger.error({ err: error }, "acceptOrgInvitationAction failed");
    return { ok: false, error: "Không thể chấp nhận lời mời lúc này. Vui lòng thử lại." };
  }
}
