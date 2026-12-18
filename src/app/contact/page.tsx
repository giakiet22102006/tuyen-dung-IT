import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MessageSquareWarning, ShieldAlert, ArrowRight } from "lucide-react";
import { PublicShellServer, getOptionalSessionUser } from "@/components/jobs/public-shell-server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ContactFeedbackForm } from "@/features/contact/components/contact-feedback-form";
import { APP_DOMAIN, APP_URL_DEFAULT, CONTACT_EMAIL } from "@/lib/constants";
import { t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${t("staticPages.contactTitle")} | VN.ITJobs`,
  description: t("staticPages.contactSubtitle"),
  alternates: {
    canonical: `${APP_URL_DEFAULT}/contact`,
  },
  openGraph: {
    title: `${t("staticPages.contactTitle")} | VN.ITJobs`,
    description: t("staticPages.contactSubtitle"),
    url: `${APP_URL_DEFAULT}/contact`,
    siteName: "VN.ITJobs",
    type: "website",
    locale: "vi_VN",
  },
};

export default async function ContactPage() {
  const user = await getOptionalSessionUser();

  return (
    <PublicShellServer>
      <div className="mx-auto max-w-[920px] space-y-8 py-4">
        <header className="space-y-3">
          <Badge variant="coral">
            <MessageSquareWarning className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Hỗ trợ &amp; Báo cáo vi phạm</span>
          </Badge>

          <h1 className="font-display text-[30px] font-bold leading-[1.15] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[38px]">
            {t("staticPages.contactTitle")}
          </h1>

          <p className="max-w-[68ch] text-base leading-relaxed text-[var(--text-secondary)]">
            {t("staticPages.contactSubtitle")}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="shadow-[var(--shadow-crisp)] lg:col-span-8">
            <CardHeader>
              <CardTitle>Gửi phản hồi hoặc báo cáo trực tiếp</CardTitle>
              <CardDescription className="max-w-[68ch]">
                Nội dung được lưu dưới dạng văn bản thuần vào hàng đợi kiểm duyệt của quản trị viên
                VN.ITJobs và không chia sẻ cho bên thứ ba.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ContactFeedbackForm
                initialEmail={user?.email ?? null}
                isAuthenticated={Boolean(user)}
              />
            </CardContent>
          </Card>

          <div className="space-y-4 lg:col-span-4">
            <Card className="shadow-[var(--shadow-crisp)]">
              <CardHeader>
                <div className="mb-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky)]">
                  <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <CardTitle className="text-base">Kênh liên hệ chính thức</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-[var(--text-secondary)]">
                <p>
                  Email hỗ trợ:{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-mono font-medium text-[var(--accent-sky-text)] hover:underline"
                  >
                    {CONTACT_EMAIL}
                  </a>
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  Tên miền chính thức duy nhất: <span className="font-mono">{APP_DOMAIN}</span>.
                  VN.ITJobs không bao giờ thu phí ứng tuyển từ lập trình viên.
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-[var(--shadow-crisp)]">
              <CardHeader>
                <div className="mb-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral)]">
                  <ShieldAlert className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <CardTitle className="text-base">Ưu tiên xử lý tin lừa đảo</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-[var(--text-secondary)]">
                <p className="leading-relaxed">
                  Nếu phát hiện tin tuyển dụng yêu cầu đặt cọc, thu phí hồ sơ hoặc mạo danh doanh nghiệp,
                  vui lòng chọn mục <strong>Báo cáo tin tuyển dụng lừa đảo</strong> kèm link tin để Admin khóa khẩn cấp.
                </p>
                <Link
                  href="/privacy"
                  className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-primary)] hover:underline"
                >
                  <span>Xem chính sách bảo mật PDPL</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </PublicShellServer>
  );
}
