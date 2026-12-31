import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { FileText, RefreshCw, Sparkles, Wallet } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PremiumIconContainer } from "@/components/ui/premium-icon";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/billing")({
  component: BillingPage,
  // `head()` runs outside React, so `t()` is unavailable here. The route is
  // noindex and English is the product's source language, so meta stays EN.
  head: () => ({
    meta: [
      { title: "Billing & payments · SHUO GPT" },
      {
        name: "description",
        content: "Subscription, renewals, invoice details and settlement history.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

// ---------- Shared SectionHeader ----------

interface SectionHeaderProps {
  eyebrow: string;
  title: string;
  description?: string;
  badge?: string;
  badgeTone?: "primary" | "success" | "warning";
  icon: React.ReactNode;
  action?: React.ReactNode;
}

function SectionHeader({
  eyebrow,
  title,
  description,
  badge,
  badgeTone = "primary",
  icon,
  action,
}: SectionHeaderProps) {
  const tone =
    badgeTone === "success"
      ? "border-success/40 bg-success/10 text-success"
      : badgeTone === "warning"
        ? "border-warning/40 bg-warning/10 text-warning"
        : "border-primary/40 bg-primary/10 text-primary";
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex items-start gap-3 min-w-0">
        <PremiumIconContainer variant="primary">{icon}</PremiumIconContainer>
        <div className="min-w-0">
          <div className="text-eyebrow">{eyebrow}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 className="font-brand text-[18px] font-bold tracking-tight text-foreground">
              {title}
            </h2>
            {badge && (
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest",
                  tone,
                )}
              >
                {badge}
              </span>
            )}
          </div>
          {description && (
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

// ---------- Types ----------

type InvoiceStatus = "PAID" | "PENDING" | "FAILED";
interface Invoice {
  id: string;
  date: string;
  amount: string;
  status: InvoiceStatus;
  method: string;
}

const MOCK_INVOICES: Invoice[] = [
  { id: "INV-2026-004", date: "2026-07-15", amount: "$70.00", status: "PAID", method: "Visa ending 4242" },
  { id: "INV-2026-003", date: "2026-06-15", amount: "$70.00", status: "PAID", method: "Visa ending 4242" },
  { id: "INV-2026-002", date: "2026-05-15", amount: "$30.00", status: "FAILED", method: "Mastercard 9102" },
  { id: "INV-2026-001", date: "2026-04-15", amount: "$30.00", status: "PAID", method: "USDT · TRC20" },
];

function BillingPage() {
  const { t } = useI18n();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setInvoices(MOCK_INVOICES);
      setLoading(false);
    }, 900);
    return () => clearTimeout(timer);
  }, []);

  function refresh() {
    setLoading(true);
    setTimeout(() => setLoading(false), 700);
  }

  return (
    <AppShell title={t("billing.title")} subtitle={t("billing.subtitle")} requireAuth>
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* 1. Subscription panel */}
        <section className="panel p-6 sm:p-7">
          <SectionHeader
            eyebrow="Subscription · plan"
            title={t("billing.sub.title")}
            description={t("billing.sub.desc")}
            badge="Active"
            badgeTone="success"
            icon={<Sparkles />}
            action={
              <button className="rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-bold text-primary-foreground shadow-soft transition hover:brightness-110">
                {t("billing.sub.upgrade")}
              </button>
            }
          />

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile label={t("billing.sub.current_plan")} value={`SHUO GPT · ${t("plans.pro")}`} />
            <StatTile label={t("billing.sub.next_renewal")} value="2026-08-17 · $60" />
            <StatTile
              label={t("billing.sub.channel_quota")}
              value={t("billing.sub.channel_unlimited")}
              valueTone="success"
            />
          </div>
        </section>

        {/* 2. Billing statements */}
        <section className="panel p-6 sm:p-7">
          <SectionHeader
            eyebrow="Billing · ledger"
            title={t("billing.ledger.title")}
            description={t("billing.ledger.desc")}
            icon={<FileText />}
            action={
              <button
                onClick={refresh}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold text-muted-foreground transition hover:border-primary hover:text-primary"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                {t("common.refresh")}
              </button>
            }
          />

          <div className="relative min-h-[240px] overflow-x-auto">
            {/* Loading overlay */}
            {loading && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-surface/60 backdrop-blur-[1px]">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
                <span className="text-[11.5px] font-mono uppercase tracking-widest text-muted-foreground">
                  {t("billing.ledger.syncing")}
                </span>
              </div>
            )}

            {/* Empty state */}
            {!loading && invoices.length === 0 && (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <PremiumIconContainer variant="primary">
                  <Wallet />
                </PremiumIconContainer>
                <h4 className="mt-3 font-brand text-[14.5px] font-bold text-foreground">
                  {t("billing.ledger.empty_title")}
                </h4>
                <p className="mt-1 max-w-xs text-[12px] text-muted-foreground">
                  {t("billing.ledger.empty_hint")}
                </p>
              </div>
            )}

            {/* Table */}
            {invoices.length > 0 && (
              <table
                className={cn(
                  "w-full border-collapse text-left transition-opacity duration-300",
                  loading ? "opacity-30" : "opacity-100",
                )}
              >
                <thead>
                  <tr className="border-b border-border/60 text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-muted-foreground">
                    <th className="pb-3 pl-1 font-semibold">Invoice</th>
                    <th className="pb-3 font-semibold">{t("common.date")}</th>
                    <th className="pb-3 font-semibold">{t("billing.col.method")}</th>
                    <th className="pb-3 font-semibold">{t("common.amount")}</th>
                    <th className="pb-3 pr-1 text-right font-semibold">{t("common.status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-[12.5px]">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="group transition-colors hover:bg-surface-2/60">
                      <td className="py-3.5 pl-1 font-mono font-bold text-foreground">
                        {inv.id}
                      </td>
                      <td className="py-3.5 text-muted-foreground">{inv.date}</td>
                      <td className="py-3.5 text-muted-foreground">{inv.method}</td>
                      <td className="py-3.5 font-semibold tabular-nums text-foreground">
                        {inv.amount}
                      </td>
                      <td className="py-3.5 pr-1 text-right">
                        <StatusPill status={inv.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function StatTile({
  label,
  value,
  valueTone,
}: {
  label: string;
  value: string;
  valueTone?: "success" | "warning";
}) {
  const tone =
    valueTone === "success"
      ? "text-success"
      : valueTone === "warning"
        ? "text-warning"
        : "text-foreground";
  return (
    <div className="rounded-xl border border-border/60 bg-surface-2/60 p-4">
      <div className="text-eyebrow">{label}</div>
      <div className={cn("mt-2 font-brand text-[15px] font-bold tracking-tight", tone)}>
        {value}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: InvoiceStatus }) {
  const map: Record<InvoiceStatus, string> = {
    PAID: "border-success/40 bg-success/10 text-success",
    PENDING: "border-warning/40 bg-warning/10 text-warning",
    FAILED: "border-destructive/40 bg-destructive/10 text-destructive",
  };
  const dot: Record<InvoiceStatus, string> = {
    PAID: "bg-success",
    PENDING: "bg-warning",
    FAILED: "bg-destructive",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-widest",
        map[status],
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot[status])} />
      {status}
    </span>
  );
}
