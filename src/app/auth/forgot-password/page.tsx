import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("auth.forgotPasswordTitle"),
};

interface ForgotPasswordPageProps {
  searchParams: Promise<{ email?: string | string[] }>;
}

export default async function ForgotPasswordPage({ searchParams }: ForgotPasswordPageProps) {
  const params = await searchParams;
  const rawEmail = Array.isArray(params.email) ? params.email[0] : params.email;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-2xl font-bold tracking-[-0.01em]">
          {t("auth.forgotPasswordTitle")}
        </CardTitle>
        <CardDescription>
          Nhập email tài khoản để nhận mã xác thực 6 chữ số và tạo mật khẩu mới.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ForgotPasswordForm initialEmail={rawEmail ?? ""} />
      </CardContent>
    </Card>
  );
}
