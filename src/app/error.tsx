"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw, Search } from "lucide-react";
import { BrandMark, BrandWordmark } from "@/components/brand/brand-mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ error, reset }: GlobalErrorProps) {
  return (
    <main className="vn-daylight-mesh relative flex min-h-dvh flex-col items-center justify-center px-4 py-16">
      <div
        role="alert"
        className="w-full max-w-lg rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center shadow-[0_0_0_1px_rgba(9,9,11,0.03),0_12px_32px_-12px_rgba(9,9,11,0.12)] sm:p-10"
      >
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <BrandMark size={32} animated={false} />
          <BrandWordmark className="text-lg text-[var(--text-primary)]" />
        </div>

        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--accent-coral-soft)] px-3.5 py-1 text-xs font-semibold text-[var(--accent-coral-text)]">
          <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-mono tracking-tight">500 · LỖI HỆ THỐNG</span>
        </div>

        <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em] text-[var(--text-primary)] sm:text-3xl">
          Đã có sự cố xảy ra
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Hệ thống gặp lỗi ngoài dự kiến khi tải trang này. Bạn hãy thử tải lại thao tác hoặc quay
          về trang tìm việc IT trong khi chúng tôi xử lý.
        </p>

        {error?.digest ? (
          <p className="mt-4 inline-block rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-xs text-[var(--text-muted)]">
            Mã tham chiếu: {error.digest}
          </p>
        ) : null}

        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button type="button" variant="default" onClick={() => reset()} className="w-full sm:w-auto">
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Thử lại
          </Button>
          <Link href="/search" className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}>
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Tìm việc làm IT
          </Link>
          <Link href="/" className={cn(buttonVariants({ variant: "ghost" }), "w-full sm:w-auto")}>
            <Home className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
