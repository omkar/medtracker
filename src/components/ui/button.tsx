import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Button — cool, crisp, high-contrast (docs/PLAN.md §7.3).
 * Variants use ONLY the pinned palette roles: the single blue accent for
 * primary actions, cool-gray outline/ghost for secondary, semantic red for
 * destructive. No warm tones, no gradients, small radius, minimal shadow.
 */
type Variant = "primary" | "outline" | "ghost" | "destructive";
type Size = "sm" | "md";

const base =
  "inline-flex items-center justify-center gap-2 rounded-sm font-medium " +
  "whitespace-nowrap transition-colors focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-background disabled:pointer-events-none " +
  "disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-foreground hover:bg-accent-hover",
  outline:
    "border border-border-strong bg-surface text-fg hover:bg-neutral-50",
  ghost: "bg-transparent text-fg hover:bg-neutral-50",
  destructive:
    "bg-destructive text-white hover:opacity-90",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-9 px-4 text-base",
};

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(base, variants[variant], sizes[size], className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";
