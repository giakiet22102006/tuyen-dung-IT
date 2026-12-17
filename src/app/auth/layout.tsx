import * as React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold tracking-[-0.02em] text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-primary)] font-mono text-[11px] font-semibold text-[var(--on-primary)]">
              IT
            </span>
            <span>{t("common.brand")}</span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Trang chủ</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center px-4 py-10">
        {children}
      </main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] py-4">
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-center gap-2 px-4 text-xs text-[var(--text-muted)]">
          <ShieldCheck
            className="h-3.5 w-3.5 text-[var(--status-success)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{t("footer.copyright")}</span>
        </div>
      </footer>
    </div>
  );
}
