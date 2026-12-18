import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, type = "text", ...props }: InputProps) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] shadow-[0_1px_0_rgba(9,9,11,0.03)] transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-[var(--text-muted)] hover:border-[#a1a1aa] focus-visible:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--accent-primary)]/18 aria-[invalid=true]:border-[var(--status-danger)] aria-[invalid=true]:focus-visible:ring-[var(--status-danger)]/15 disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)] disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}
