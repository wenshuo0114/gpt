import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * PremiumIconContainer — a single, dual-theme-safe icon shell used across
 * the support drawer and premium entry tiles. It intentionally uses the
 * semantic design tokens (primary / warning / success) instead of raw
 * palette classes so it renders correctly under both Noir (dark) and
 * Edna Light themes, and follows the design-craft directive to avoid
 * ad-hoc `text-blue-400` / `text-amber-400` style utilities.
 *
 * Size is locked to h-9 w-9 (32 → 36 px) so every entry — 字符充值,
 * 技术支持, 官方频道 — shares the exact same physical footprint.
 */
export type PremiumIconVariant = "primary" | "luxury" | "emerald";

const VARIANT_CLASSES: Record<PremiumIconVariant, string> = {
  primary: [
    "bg-primary/10 text-primary border-primary/25",
    "shadow-[inset_0_1px_0_hsl(0_0%_100%/0.06),0_0_10px_-2px_color-mix(in_oklab,var(--primary)_35%,transparent)]",
    "group-hover:border-primary/50",
  ].join(" "),
  luxury: [
    "bg-warning/10 text-warning border-warning/25",
    "shadow-[inset_0_1px_0_hsl(0_0%_100%/0.06),0_0_10px_-2px_color-mix(in_oklab,var(--warning)_40%,transparent)]",
    "group-hover:border-warning/55",
  ].join(" "),
  emerald: [
    "bg-success/10 text-success border-success/25",
    "shadow-[inset_0_1px_0_hsl(0_0%_100%/0.06),0_0_10px_-2px_color-mix(in_oklab,var(--success)_35%,transparent)]",
    "group-hover:border-success/50",
  ].join(" "),
};

export function PremiumIconContainer({
  children,
  variant = "primary",
  className,
}: {
  children: ReactNode;
  variant?: PremiumIconVariant;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl border backdrop-blur-md transition-colors duration-300",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {/* Diagonal shimmer sweep on hover — inherits group state from parent row */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-tr from-transparent via-foreground/10 to-transparent opacity-0 transition-all duration-700 ease-out group-hover:translate-x-full group-hover:opacity-100"
      />
      <span className="relative z-10 grid place-items-center [&_svg]:h-4 [&_svg]:w-4">
        {children}
      </span>
    </div>
  );
}
