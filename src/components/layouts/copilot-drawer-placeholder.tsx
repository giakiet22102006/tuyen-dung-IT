"use client";

import * as React from "react";
import { ShieldCheck, ArrowUpRight, Lock } from "lucide-react";
import { CopilotCompassMark } from "@/components/icons/craft-icons";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";

const SAMPLE_PROMPTS = [
  "Tìm việc Backend Node.js / Go lương trên 40 triệu tại TP.HCM",
  "So sánh mức lương 45 triệu Gross sang Net theo biểu thuế 2026",
  "Gợi ý kỹ năng còn thiếu trong CV cho vị trí Senior Fullstack",
] as const;

export interface CopilotDrawerPlaceholderProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CopilotDrawerPlaceholder({
  open,
  onOpenChange,
}: CopilotDrawerPlaceholderProps) {
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[420px]">
        <SheetHeader>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]">
              <CopilotCompassMark className="h-4 w-4" />
            </span>
            <SheetTitle>{t("copilot.title")}</SheetTitle>
          </div>
          <SheetDescription>{t("copilot.scopeNotice")}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Badge variant="success">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Khóa phạm vi VN.ITJobs
              </Badge>
              <span className="text-xs tabular-nums text-[var(--text-muted)]">
                Milestone 5
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {t("copilot.comingSoon")}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Câu hỏi mẫu (chỉ trong phạm vi tuyển dụng IT)
            </p>
            {SAMPLE_PROMPTS.map((prompt) => (
              <div
                key={prompt}
                className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-secondary)]"
              >
                <span>{prompt}</span>
                <ArrowUpRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-[var(--border-default)] bg-[var(--bg-canvas)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Input
              disabled
              aria-label={t("copilot.title")}
              placeholder={t("copilot.placeholder")}
            />
            <Button variant="outline" size="sm" disabled>
              <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              M5
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
