import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  LogOut,
  MailWarning,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireSession } from "@/features/auth/guards";
import { auth } from "@/lib/auth";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("nav.candidate"),
};

export default async function CandidateHomePage() {
  const session = await requireSession();
  const isAdmin =
    session.user.platformRole === "admin" || session.user.platformRole === "superadmin";

  async function handleSignOut() {
    "use server";
    await auth.api.signOut({
      headers: await headers(),
    });
    redirect("/auth/sign-in");
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            {t("common.welcome", { name: session.user.name })}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Quản lý tài khoản ứng viên, bảo mật 2FA và chuyển nhanh sang Workspace tuyển dụng.
          </p>
        </div>

        <form action={handleSignOut}>
          <Button type="submit" variant="outline" size="sm">
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("common.signOut")}</span>
          </Button>
        </form>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2">
              <span>Trạng thái tài khoản</span>
              <Badge variant={session.user.twoFactorEnabled ? "success" : "warning"}>
                {session.user.twoFactorEnabled ? "2FA đã bật" : "Chưa bật 2FA"}
              </Badge>
            </CardTitle>
            <CardDescription>{session.user.email}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                {session.user.emailVerified ? (
                  <CheckCircle2
                    className="h-4 w-4 text-[var(--status-success)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <MailWarning
                    className="h-4 w-4 text-[var(--status-warning)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <span>Xác thực email</span>
              </span>
              {session.user.emailVerified ? (
                <Badge variant="success">Đã xác thực</Badge>
              ) : (
                <Link
                  href={`/auth/verify-email?email=${encodeURIComponent(session.user.email)}`}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  Xác thực ngay
                </Link>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/candidate/settings/security"
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Cài đặt bảo mật 2FA</span>
              </Link>
              {isAdmin ? (
                <Link
                  href="/admin"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Shield className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("nav.admin")}</span>
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2
                className="h-4 w-4 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Không gian tuyển dụng (Workspace HR)</span>
            </CardTitle>
            <CardDescription>
              Đăng tin tuyển dụng IT, quản lý ứng viên 3-Pane Mini-ATS và phân quyền thành viên
              theo URL công ty.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-[var(--text-secondary)]">
              Phase 1 Free Beta miễn phí 100% với hạn mức{" "}
              <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                5
              </span>{" "}
              tin đang mở và{" "}
              <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                10
              </span>{" "}
              lượt đăng / 30 ngày.
            </p>
            <div>
              <Link
                href="/workspace"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <span>Mở Workspace HR</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
