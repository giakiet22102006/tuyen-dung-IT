import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-tight tracking-[0.01em] transition-colors duration-150",
  {
    variants: {
      variant: {
        default:
          "border-[var(--accent-primary)]/15 bg-[var(--accent-primary-soft)] text-[var(--status-success-text)]",
        secondary:
          "border-transparent bg-[var(--bg-subtle)] text-[var(--text-secondary)]",
        outline:
          "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]",
        success:
          "border-[var(--status-success)]/20 bg-[var(--status-success-soft)] text-[var(--status-success-text)]",
        sky:
          "border-[#bae6fd] bg-[var(--accent-sky-soft)] text-[var(--accent-sky-text)]",
        coral:
          "border-[#fed7aa] bg-[var(--accent-coral-soft)] text-[var(--accent-coral-text)]",
        warning:
          "border-[var(--status-warning)]/20 bg-[var(--status-warning-soft)] text-[var(--status-warning-text)]",
        danger:
          "border-[var(--status-danger)]/20 bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
