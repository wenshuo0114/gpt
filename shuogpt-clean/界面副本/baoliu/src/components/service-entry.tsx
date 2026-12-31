import type { ReactNode } from "react";
import { Coins, MessageCircle, ArrowUpRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";

import { useSupport, type SupportTab } from "./support-drawer";

/**
 * Unified service entry — 字符充值、官方客服。技术支持入口暂藏。
 */
export function ServiceEntry({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const support = useSupport();

  const items: Array<
    | { kind: "drawer"; tab: SupportTab; icon: ReactNode; label: string; tag: string }
    | { kind: "external"; href: string; icon: ReactNode; label: string; tag: string }
  > = [
    {
      kind: "drawer",
      tab: "topup",
      icon: <Coins className="h-5 w-5" strokeWidth={1.75} />,
      label: t("service.topup"),
      tag: t("service.topup_hint"),
    },
    {
      kind: "drawer",
      tab: "support",
      icon: <MessageCircle className="h-5 w-5" strokeWidth={1.75} />,
      label: t("service.support"),
      tag: t("service.support_bot_paused"),
    },
  ];

  return (
    <section className="panel p-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-eyebrow">{t("service.title")}</div>
          <div className="mt-1 text-[14.5px] font-bold">{t("service.subtitle")}</div>
        </div>
        <span className="hidden rounded-full bg-primary/10 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-primary sm:inline-flex">
          {t("service.official")}
        </span>
      </div>

      <div className={`mt-4 grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
        {items.map((it) => {
          const inner = (
            <>
              <div className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-primary/25 via-primary/15 to-accent/15 text-primary ring-1 ring-inset ring-primary/25 shadow-[0_6px_18px_-8px_var(--primary)]">
                <span aria-hidden className="pointer-events-none absolute inset-x-0 -top-1 h-1/2 rounded-b-full bg-foreground/12 blur-[2px]" />
                {it.icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {it.label}
                </div>
                <div className="mt-0.5 truncate text-[13px] font-semibold text-foreground">{it.tag}</div>
              </div>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
            </>
          );
          const cls =
            "group flex w-full items-center gap-3 rounded-xl border border-border bg-surface-2/60 p-3 text-left transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-surface hover:shadow-[0_10px_28px_-18px_var(--primary)]";
          if (it.kind === "drawer") {
            return (
              <button key={it.label} type="button" onClick={() => support.open(it.tab)} className={cls}>
                {inner}
              </button>
            );
          }
          return (
            <a
              key={it.label}
              href={it.href}
              target="_blank"
              rel="noreferrer noopener"
              className={cls}
            >
              {inner}
            </a>
          );
        })}
      </div>
    </section>
  );
}
