import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  MessageCircle,
  Coins,
  Megaphone,
  ExternalLink,
  Copy,
  Check,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";

import { useI18n } from "@/lib/i18n";
import { useToast } from "./toast";
import { cn } from "@/lib/utils";
import { PremiumIconContainer, type PremiumIconVariant } from "./ui/premium-icon";

/**
 * Unified support drawer — single source for customer support, technical
 * assistance and top-up entry across every page. Never spawn a second
 * popover/modal for these three actions.
 */

export type SupportTab =
  | "support"
  | "tech"
  | "topup"
  | "channels"
  | "partnership";

interface Ctx {
  open: (tab?: SupportTab) => void;
  close: () => void;
}
const SupportCtx = createContext<Ctx | null>(null);

export function useSupport() {
  const ctx = useContext(SupportCtx);
  if (!ctx) throw new Error("useSupport must be used inside <SupportProvider>");
  return ctx;
}

export function SupportProvider({ children }: { children: ReactNode }) {
  const [openState, setOpenState] = useState<{ open: boolean; tab: SupportTab }>({
    open: false,
    tab: "support",
  });

  const open = useCallback((tab: SupportTab = "support") => {
    // 技术支持入口暂藏：统一落到客服
    const resolved = tab === "partnership" || tab === "tech" ? "support" : tab;
    setOpenState({ open: true, tab: resolved });
  }, []);
  const close = useCallback(() => setOpenState((s) => ({ ...s, open: false })), []);

  // Esc to close
  useEffect(() => {
    if (!openState.open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openState.open, close]);

  // Global open from any page
  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: SupportTab }>).detail;
      open(detail?.tab || "support");
    };
    window.addEventListener("shuogpt:open-support", onOpen as EventListener);
    return () => window.removeEventListener("shuogpt:open-support", onOpen as EventListener);
  }, [open]);

  return (
    <SupportCtx.Provider value={{ open, close }}>
      {children}
      <SupportDrawer
        open={openState.open}
        tab={openState.tab}
        onTab={(t) => setOpenState((s) => ({ ...s, tab: t }))}
        onClose={close}
      />
    </SupportCtx.Provider>
  );
}

function SupportDrawer({
  open,
  tab,
  onTab,
  onClose,
}: {
  open: boolean;
  tab: SupportTab;
  onTab: (t: SupportTab) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { success } = useToast();
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      success("Copied", value);
      setTimeout(() => setCopied((c) => (c === value ? null : c)), 1500);
    } catch {
      /* ignore */
    }
  };

  const tabs: { id: SupportTab; icon: typeof MessageCircle; label: string }[] = [
    { id: "support", icon: MessageCircle, label: t("service.support") },
    { id: "channels", icon: Megaphone, label: t("service.channels") },
    { id: "topup", icon: Coins, label: t("service.topup") },
  ];


  return (
    <>
      {/* Backdrop */}
      <button
        aria-hidden={!open}
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-40 bg-foreground/50 backdrop-blur-sm transition-opacity",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        tabIndex={-1}
      />
      {/* Panel */}
      <aside
        role="dialog"
        aria-label="Support center"
        aria-hidden={!open}
        className={cn(
          "fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-border bg-background shadow-2xl transition-transform sm:w-[420px]",
          open ? "visible translate-x-0" : "invisible translate-x-full",
        )}
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <div className="text-eyebrow">{t("service.title")}</div>
            <div className="mt-0.5 text-[15px] font-bold">{t("service.subtitle")}</div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border px-3 py-2">
          {tabs.map((tb) => {
            const Icon = tb.icon;
            const active = tab === tb.id;
            return (
              <button
                key={tb.id}
                onClick={() => onTab(tb.id)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[12.5px] font-semibold transition-colors",
                  active
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tb.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {tab === "support" && (
            <div className="space-y-3">
              <IntroBlock
                icon={<MessageCircle className="h-4 w-4" />}
                title={t("service.support_title")}
                desc={t("service.support_intro")}
              />
              <ContactRow
                icon={<MessageCircle className="h-4 w-4" />}
                label={t("service.support_bot")}
                value={t("service.support_bot_paused")}
              />
            </div>
          )}
          {tab === "channels" && (
            <div className="space-y-3">
              <ContactRow
                icon={<Megaphone className="h-4 w-4" />}
                label={t("service.telegram_channel")}
                value={t("service.support_bot_paused")}
              />
              <ContactRow
                icon={<MessageCircle className="h-4 w-4" />}
                label={t("service.support_bot")}
                value={t("service.support_bot_paused")}
              />
            </div>
          )}
          {tab === "topup" && (

            <div>
              <div className="panel group flex items-start gap-3 p-4">
                <PremiumIconContainer variant="luxury">
                  <Coins />
                </PremiumIconContainer>
                <div>
                  <div className="text-[14.5px] font-bold">{t("service.topup_title")}</div>
                  <div className="mt-1 text-[12.5px] text-muted-foreground">
                    {t("service.topup_pack")}
                  </div>
                  <Link
                    to="/plans"
                    onClick={onClose}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-bold text-primary-foreground hover:brightness-110"
                  >
                    {t("service.topup_go")}
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
              <div className="mt-3 rounded-lg border border-dashed border-border bg-surface/60 p-3 text-[12px] text-muted-foreground">
                {t("service.invoice_na")}
              </div>
              <div className="mt-4 rounded-lg border border-border bg-surface-2/60 p-3">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("service.crypto_title")}
                </div>
                <div className="mt-1 text-[12px] text-muted-foreground">
                  {t("service.crypto_hint")}
                </div>
                <Link
                  to="/plans"
                  onClick={onClose}
                  className="mt-2 inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11.5px] font-semibold hover:border-primary/60 hover:text-primary"
                >
                  {t("service.wallets")} <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          )}

        </div>


        <footer className="border-t border-border px-5 py-3 text-[11px] text-muted-foreground">
          {t("service.footer")}
        </footer>
      </aside>
    </>
  );
}

function IntroBlock({
  icon,
  title,
  desc,
  variant = "primary",
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  variant?: PremiumIconVariant;
}) {
  return (
    <div className="panel group p-4">
      <div className="flex items-start gap-3">
        <PremiumIconContainer variant={variant}>{icon}</PremiumIconContainer>
        <div className="min-w-0">
          <div className="text-[14.5px] font-bold">{title}</div>
          <div className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{desc}</div>
        </div>
      </div>
    </div>
  );
}

function ContactRow({
  icon,
  label,
  value,
  href,
  copied,
  onCopy,
  variant = "primary",
}: {
  icon: ReactNode;
  label: string;
  value: string;
  href?: string;
  copied?: string | null;
  onCopy?: (v: string) => void;
  variant?: PremiumIconVariant;
}) {
  const { t } = useI18n();
  return (
    <div className="group flex items-center gap-3 rounded-lg border border-border bg-surface-2/60 px-3 py-2.5">
      <PremiumIconContainer variant={variant}>{icon}</PremiumIconContainer>
      <div className="min-w-0 flex-1">
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="truncate font-mono text-[12.5px] font-semibold">{value}</div>
      </div>
      {href && onCopy ? (
        <>
          <button
            onClick={() => onCopy(value)}
            aria-label={copied === value ? t("common.copied") : t("service.copy")}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold hover:border-primary/60 hover:text-primary"
          >
            {copied === value ? <Check className="h-3 w-3 text-primary" /> : <Copy className="h-3 w-3" />}
            <span className="hidden sm:inline">{copied === value ? t("common.copied") : t("service.copy")}</span>
          </button>
          <a
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:brightness-110"
          >
            {t("service.open")}
            <ExternalLink className="h-3 w-3" />
          </a>
        </>
      ) : null}
    </div>
  );
}
