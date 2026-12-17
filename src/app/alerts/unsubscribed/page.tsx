import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, AlertTriangle, Search, Bell } from "lucide-react";
import { PublicShellServer } from "@/components/jobs/public-shell-server";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: t("engagement.unsubscribedTitle"),
  robots: { index: false, follow: false },
};

type UnsubscribedSearchParams = Promise<{ status?: string }>;

export default async function AlertsUnsubscribedPage({
  searchParams,
}: {
  searchParams: UnsubscribedSearchParams;
}) {
  const { status } = await searchParams;
  const isSuccess = status === "ok";

  return (
    <PublicShellServer>
      <div className="mx-auto max-w-lg py-10">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
            {isSuccess ? (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--status-success-soft)] text-[var(--status-success)]">
                  <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <h1 className="text-xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  {t("engagement.unsubscribedTitle")}
                </h1>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {t("engagement.unsubscribedDescription")}
                </p>
              </>
            ) : (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--status-warning-soft)] text-[var(--status-warning)]">
                  <AlertTriangle className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <h1 className="text-xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  Liên kết hủy đăng ký không hợp lệ hoặc đã sử dụng
                </h1>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  Bạn có thể đăng nhập để quản lý toàn bộ Job Alerts trong mục Tài khoản ứng viên.
                </p>
              </>
            )}

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href="/search"
                className={cn(buttonVariants({ variant: "default", size: "default" }), "min-h-[40px]")}
              >
                <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Tìm việc làm IT</span>
              </Link>
              <Link
                href="/candidate/alerts"
                className={cn(buttonVariants({ variant: "outline", size: "default" }), "min-h-[40px]")}
              >
                <Bell className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Quản lý Job Alerts</span>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </PublicShellServer>
  );
}
