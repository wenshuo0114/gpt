import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PageWidth = "default" | "wide" | "narrow" | "lab";

const WIDTH: Record<PageWidth, string> = {
  default: "max-w-[1180px]",
  wide: "max-w-[1240px]",
  narrow: "max-w-[820px]",
  lab: "max-w-3xl",
};

/**
 * Unified workbench page frame — consistent max-width, padding, vertical rhythm.
 * Mobile: safe-area aware horizontal padding, comfortable touch spacing.
 */
export function PageFrame({
  children,
  width = "default",
  className,
  dense,
}: {
  children: ReactNode;
  width?: PageWidth;
  className?: string;
  /** tighter vertical gap for tool-heavy pages */
  dense?: boolean;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full min-w-0",
        WIDTH[width],
        dense ? "space-y-4 sm:space-y-5" : "space-y-5 sm:space-y-6",
        "px-3 py-4 sm:px-5 sm:py-5 lg:px-8 lg:py-6",
        "pb-[max(1rem,env(safe-area-inset-bottom))]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageSection({
  children,
  className,
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={cn("panel", padded && "p-4 sm:p-5", className)}>{children}</section>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
  icon,
  className,
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0 flex items-start gap-3">
        {icon && (
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && <div className="text-eyebrow">{eyebrow}</div>}
          {title && <h2 className="text-[1.05rem] font-bold leading-snug tracking-tight sm:text-[1.125rem]">{title}</h2>}
          {subtitle && (
            <p className="mt-1 max-w-3xl text-[0.875rem] leading-relaxed text-muted-foreground sm:text-[0.9rem]">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function TileGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4", className)}>{children}</div>
  );
}
