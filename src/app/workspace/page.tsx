import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { ArrowRight, Building2, CheckCircle2, Clock, ShieldAlert } from "lucide-react";
import { PublicShell } from "@/components/layouts/public-shell";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { db } from "@/db";
import {
  members,
  organizations,
  type OrgRole,
  type OrgVerificationStatus,
} from "@/db/schema";
import { ForbiddenError, requireSession, UnauthorizedError } from "@/features/auth/guards";
import { CreateOrgForm } from "@/features/workspace/components/create-org-form";
import { t, type MessageKey } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("nav.workspace"),
  robots: {
    index: false,
    follow: false,
  },
};

const ROLE_LABEL_KEYS: Record<OrgRole, MessageKey> = {
  owner: "workspace.roles.owner",
  company_admin: "workspace.roles.company_admin",
  recruiter: "workspace.roles.recruiter",
  hiring_manager: "workspace.roles.hiring_manager",
};

function renderVerificationBadge(status: OrgVerificationStatus) {
  if (status === "verified") {
    return (
      <Badge variant="sky" className="gap-1">
        <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
        <span>Verified Domain</span>
      </Badge>
    );
  }
  if (status === "pending") {
    return (
      <Badge variant="warning" className="gap-1">
        <Clock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
        <span>Chờ xác minh</span>
      </Badge>
    );
  }
  if (status === "rejected" || status === "suspended") {
    return (
      <Badge variant="danger" className="gap-1">
        <ShieldAlert className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
        <span>{status === "suspended" ? "Tạm khóa" : "Bị từ chối"}</span>
      </Badge>
    );
  }
  return <Badge variant="outline">Chưa xác minh</Badge>;
}

export default async function WorkspaceIndexPage() {
  let session;
  try {
    session = await requireSession();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/auth/sign-in?next=%2Fworkspace");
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

  const userWorkspaces = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      verificationStatus: organizations.verificationStatus,
      role: members.role,
    })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(and(eq(members.userId, session.user.id), isNull(organizations.deletedAt)))
    .orderBy(asc(organizations.name));

  return (
    <PublicShell
      user={{
        name: session.user.name,
        email: session.user.email,
        platformRole: session.user.platformRole,
      }}
    >
      <div className="flex flex-col gap-8">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-[var(--text-primary)]">
            Workspace Tuyển dụng IT
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Chọn không gian làm việc của công ty bạn tham gia hoặc khởi tạo workspace mới. Mỗi
            workspace được cô lập quyền theo đường dẫn URL{" "}
            <span className="font-mono text-xs">/workspace/[orgSlug]</span>.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <section className="flex flex-col gap-4 lg:col-span-7">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Công ty của bạn ({userWorkspaces.length})
            </h2>

            {userWorkspaces.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                  <Building2
                    className="h-8 w-8 text-[var(--text-muted)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Bạn chưa tham gia workspace công ty nào
                  </p>
                  <p className="max-w-sm text-xs text-[var(--text-muted)]">
                    Tạo workspace mới bên cạnh hoặc mở liên kết lời mời từ Company Admin của công ty
                    bạn.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="flex flex-col gap-3">
                {userWorkspaces.map((org) => (
                  <Link
                    key={org.id}
                    href={`/workspace/${org.slug}`}
                    className="group flex items-center justify-between gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                          {org.name}
                        </span>
                        {renderVerificationBadge(org.verificationStatus)}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                        <span className="font-mono">/workspace/{org.slug}</span>
                        <span aria-hidden="true">·</span>
                        <Badge variant="secondary">{t(ROLE_LABEL_KEYS[org.role])}</Badge>
                      </div>
                    </div>

                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-5">
            <Card>
              <CardHeader>
                <CardTitle>{t("workspace.createOrganization")}</CardTitle>
                <CardDescription>
                  Khởi tạo workspace miễn phí trong Phase 1 Free Beta để đăng tin tuyển dụng IT và
                  mời đồng nghiệp HR / Hiring Manager.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CreateOrgForm />
              </CardContent>
            </Card>
          </section>
        </div>
      </div>
    </PublicShell>
  );
}
