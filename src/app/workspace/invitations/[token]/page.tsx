import { createHash } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, isNull, or } from "drizzle-orm";
import { AlertCircle, Building2, CheckCircle2, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { db } from "@/db";
import { invitations, organizations, type OrgRole } from "@/db/schema";
import { ForbiddenError, requireSession, UnauthorizedError } from "@/features/auth/guards";
import { acceptOrgInvitationAction } from "@/features/workspace/actions";
import { t, type MessageKey } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Chấp nhận lời mời Workspace",
  robots: {
    index: false,
    follow: false,
  },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROLE_LABEL_KEYS: Record<OrgRole, MessageKey> = {
  owner: "workspace.roles.owner",
  company_admin: "workspace.roles.company_admin",
  recruiter: "workspace.roles.recruiter",
  hiring_manager: "workspace.roles.hiring_manager",
};

interface AcceptInvitationPageProps {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
}

export default async function AcceptInvitationPage({
  params,
  searchParams,
}: AcceptInvitationPageProps) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const errorMessage = Array.isArray(query.error) ? query.error[0] : query.error;

  let session;
  try {
    session = await requireSession();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect(`/auth/sign-in?next=${encodeURIComponent(`/workspace/invitations/${token}`)}`);
    }
    if (error instanceof ForbiddenError) {
      return (
        <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
          <h1 className="text-xl font-bold text-[var(--text-primary)]">Không thể truy cập</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">{error.message}</p>
        </main>
      );
    }
    throw error;
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const lookupCondition = UUID_RE.test(token)
    ? or(eq(invitations.tokenHash, tokenHash), eq(invitations.id, token))
    : eq(invitations.tokenHash, tokenHash);

  const [invite] = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      orgName: organizations.name,
      orgSlug: organizations.slug,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .where(and(lookupCondition, isNull(organizations.deletedAt)))
    .limit(1);

  const isExpired = invite ? invite.expiresAt <= new Date() : false;
  const emailMatches = invite
    ? invite.email.toLowerCase() === session.user.email.toLowerCase()
    : false;
  const canAccept = Boolean(invite && invite.status === "pending" && !isExpired && emailMatches);

  async function handleAcceptAction() {
    "use server";
    const result = await acceptOrgInvitationAction({ token });
    if (!result.ok) {
      redirect(
        `/workspace/invitations/${encodeURIComponent(token)}?error=${encodeURIComponent(result.error)}`,
      );
    }
    redirect(`/workspace/${result.orgSlug}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-4 py-10">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2
              className="h-5 w-5 text-[var(--accent-primary)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <CardTitle className="text-lg">Lời mời tham gia Workspace</CardTitle>
          </div>
          <CardDescription>
            Đang đăng nhập với tài khoản <span className="font-mono text-xs">{session.user.email}</span>.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] px-3 py-2.5 text-sm text-[var(--status-danger-text)]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {!invite ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--status-danger)]/25 bg-[var(--status-danger-soft)] p-3.5 text-sm text-[var(--status-danger-text)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Liên kết lời mời không tồn tại hoặc đã bị hủy.</span>
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Công ty</span>
                <span className="font-semibold text-[var(--text-primary)]">{invite.orgName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Vai trò</span>
                <Badge variant="default">{t(ROLE_LABEL_KEYS[invite.role])}</Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-muted)]">Email được mời</span>
                <span className="font-mono text-xs text-[var(--text-primary)]">{invite.email}</span>
              </div>
            </div>
          )}

          {invite && invite.status !== "pending" ? (
            <p className="text-sm text-[var(--status-warning-text)]">
              Lời mời này đã ở trạng thái <span className="font-mono">{invite.status}</span> và
              không thể sử dụng lại.
            </p>
          ) : null}

          {invite && invite.status === "pending" && isExpired ? (
            <p className="text-sm text-[var(--status-danger-text)]">
              Lời mời này đã hết hạn. Vui lòng liên hệ quản trị viên công ty để gửi lại lời mời mới.
            </p>
          ) : null}

          {invite && invite.status === "pending" && !isExpired && !emailMatches ? (
            <div
              role="alert"
              className="rounded-lg border border-[var(--status-warning)]/30 bg-[var(--status-warning-soft)] p-3 text-sm text-[var(--status-warning-text)]"
            >
              Lời mời này dành cho <span className="font-mono font-semibold">{invite.email}</span>.
              Vui lòng đăng xuất và đăng nhập đúng email được mời.
            </div>
          ) : null}
        </CardContent>

        <CardFooter className="flex flex-wrap justify-between gap-2">
          <Link href="/workspace" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Về danh sách Workspace
          </Link>

          {canAccept ? (
            <form action={handleAcceptAction}>
              <Button type="submit" size="sm">
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Chấp nhận lời mời</span>
              </Button>
            </form>
          ) : null}
        </CardFooter>
      </Card>
    </main>
  );
}
