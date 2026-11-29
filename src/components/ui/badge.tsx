import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Badge — small status/tier marker. State color carries meaning only
 * (docs/PLAN.md §7.3). The `uncertain` variant is a calm neutral gray-blue,
 * NOT an alarm color, because uncertainty is first-class and must not read as
 * a warning (§8, §7.3). Markers are outlined/low-fill so they stay legible in
 * black-on-white print.
 */
type Variant = "neutral" | "accent" | "success" | "destructive" | "uncertain";

const variants: Record<Variant, string> = {
  neutral: "border-border-strong text-fg-muted",
  accent: "border-accent text-accent",
  success: "border-success text-success",
  destructive: "border-destructive text-destructive",
  uncertain: "border-uncertain text-uncertain",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: Variant;
}

export function Badge({ className, variant = "neutral", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-xs border bg-surface px-1.5 py-0.5 " +
          "text-sm font-medium leading-none",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
