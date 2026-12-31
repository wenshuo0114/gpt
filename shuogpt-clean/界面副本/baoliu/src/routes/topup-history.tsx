import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, Filter, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PremiumIconContainer } from "@/components/ui/premium-icon";
import { AutoRefreshBar } from "@/components/auto-refresh-bar";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { cn } from "@/lib/utils";
import {
  exportCreditLedgerCSV,
  listTopUpOrdersPage,
  type CreditLedgerRow,
  type LedgerRangeFilters,
  type TopUpDisplayStatus,
} from "@/lib/credit-ledger-store";
import { listOrders as listLocalOrders, type TopupOrder } from "@/lib/topup-orders";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/topup-history")({
  component: TopUpHistoryPage,
  // `head()` runs outside React, so `t()` is unavailable here. The route is
  // noindex and English is the product's source language, so meta stays EN.
  head: () => ({
    meta: [
      { title: "Top-up orders · SHUO GPT" },
      {
        name: "description",
        content:
          "Track Stripe top-up order status, character credits and CSV reconciliation exports.",
      },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

const STATUS_STYLES: Record<TopUpDisplayStatus, string> = {
  paid: "border-success/40 bg-success/10 text-success",
  pending: "border-warning/40 bg-warning/10 text-warning",
  failed: "border-destructive/40 bg-destructive/10 text-destructive",
};

/**
 * Display-only i18n keys for the `TopUpDisplayStatus` enum. The enum values
 * (`paid` / `pending` / `failed`) are the persisted contract shared with
 * `credit-ledger-store` and localStorage orders — never translate those, only
 * map them to a label at render time.
 */
const STATUS_LABEL_KEY: Record<TopUpDisplayStatus, string> = {
  paid: "topup.status.paid",
  pending: "topup.status.pending",
  failed: "topup.status.failed",
};

interface DisplayRow {
  key: string;
  createdAt: string;
  status: TopUpDisplayStatus;
  chars: number;
  amountUsd: number | null;
  reason: string;
  stripeEventId: string | null;
  userId: string | null;
  source: "stripe" | "local";
  raw: CreditLedgerRow | TopupOrder;
}

function ledgerToRow(r: CreditLedgerRow): DisplayRow {
  return {
    key: r.id,
    createdAt: r.created_at,
    status: r.delta_chars > 0 ? "paid" : "failed",
    chars: r.delta_chars,
    amountUsd: r.amount_usd_cents != null ? r.amount_usd_cents / 100 : null,
    reason: r.reason,
    stripeEventId: r.stripe_event_id,
    userId: r.user_id,
    source: "stripe",
    raw: r,
  };
}

function localToRow(o: TopupOrder): DisplayRow {
  const status: TopUpDisplayStatus =
    o.status === "failed" ? "failed" : o.status === "credited" ? "paid" : "pending";
  return {
    key: `local-${o.txid}`,
    createdAt: new Date(o.submittedAt).toISOString(),
    status,
    chars: o.charactersCredited ?? 0,
    amountUsd: null,
    reason: `crypto:${o.chain}`,
    stripeEventId: null,
    userId: null,
    source: "local",
    raw: o,
  };
}

const PAGE_SIZE = 25;

function TopUpHistoryPage() {
  const { t } = useI18n();
  const [rows, setRows] = useState<CreditLedgerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [localOrders, setLocalOrders] = useState<TopupOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [detail, setDetail] = useState<DisplayRow | null>(null);
  const [exporting, setExporting] = useState(false);

  // Filter form state
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TopUpDisplayStatus>("all");
  const [eventId, setEventId] = useState("");
  const [userId, setUserId] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSignedIn(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const buildFilters = useCallback((): LedgerRangeFilters => {
    const f: LedgerRangeFilters = { limit: PAGE_SIZE, offset: page * PAGE_SIZE };
    if (from) f.from = new Date(from).toISOString();
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      f.to = end.toISOString();
    }
    if (eventId.trim()) f.stripeEventId = eventId.trim();
    if (userId.trim()) f.userId = userId.trim();
    const min = Number.parseFloat(minAmount);
    const max = Number.parseFloat(maxAmount);
    if (Number.isFinite(min)) f.minAmountCents = Math.round(min * 100);
    if (Number.isFinite(max)) f.maxAmountCents = Math.round(max * 100);
    return f;
  }, [from, to, eventId, userId, minAmount, maxAmount, page]);

  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (signedIn) {
        const p = await listTopUpOrdersPage(buildFilters());
        setRows(p.rows);
        setTotal(p.total);
      } else {
        setRows([]);
        setTotal(0);
      }
      setLocalOrders(listLocalOrders());
      setLastUpdated(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : t("topup.error.load_failed"));
    } finally {
      setLoading(false);
    }
  }, [signedIn, buildFilters, t]);

  const auto = useAutoRefresh(load, {
    intervalMs: 30_000,
    storageKey: "mgpt.topup-history.autorefresh",
  });

  useEffect(() => {
    if (signedIn === null) return;
    void load();
  }, [signedIn, page, load]);

  const applyFilters = () => {
    setPage(0);
    void load();
  };

  const resetFilters = () => {
    setFrom("");
    setTo("");
    setStatusFilter("all");
    setEventId("");
    setUserId("");
    setMinAmount("");
    setMaxAmount("");
    setPage(0);
  };

  const displayed = useMemo(() => {
    // Local orders only appear on the first page and only when the filters
    // are effectively "all" — they aren't stored server-side.
    const merged: DisplayRow[] = rows.map(ledgerToRow);
    const filtersActive = Boolean(eventId || userId || minAmount || maxAmount || from || to);
    if (page === 0 && !filtersActive) {
      merged.push(...localOrders.map(localToRow));
    }
    return merged
      .filter((r) => statusFilter === "all" || r.status === statusFilter)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [rows, localOrders, statusFilter, eventId, userId, minAmount, maxAmount, from, to, page]);

  const totals = useMemo(() => {
    const paid = displayed.filter((r) => r.status === "paid");
    return {
      paidCount: paid.length,
      paidChars: paid.reduce((n, r) => n + r.chars, 0),
      paidAmount: paid.reduce((n, r) => n + (r.amountUsd ?? 0), 0),
      pending: displayed.filter((r) => r.status === "pending").length,
    };
  }, [displayed]);

  const onExport = async () => {
    setExporting(true);
    try {
      const f = buildFilters();
      delete f.limit;
      delete f.offset;
      await exportCreditLedgerCSV({ ...f, limit: 5000 });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("topup.error.export_failed"));
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-8 sm:px-6 lg:px-10">
        <header className="flex flex-col gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <PremiumIconContainer variant="primary">
              <FileText className="h-5 w-5" />
            </PremiumIconContainer>
            <div>
              <div className="text-eyebrow">Top-up History</div>
              <h1 className="font-brand mt-1 text-[22px] font-bold tracking-tight text-foreground">
                {t("topup.title")}
              </h1>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                {t("topup.subtitle")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AutoRefreshBar
              onRefresh={load}
              loading={loading}
              enabled={auto.enabled}
              setEnabled={auto.setEnabled}
              lastUpdated={lastUpdated}
              intervalMs={auto.intervalMs}
            />
            <button
              type="button"
              onClick={onExport}
              disabled={exporting || !signedIn}
              className="inline-flex items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? t("topup.exporting") : t("topup.export_csv")}
            </button>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label={t("topup.stat.credited")} value={totals.paidCount.toString()} tone="success" />
          <StatCard label={t("topup.stat.chars")} value={totals.paidChars.toLocaleString()} tone="primary" />
          <StatCard label={t("topup.stat.pending")} value={totals.pending.toString()} tone="warning" />
          <StatCard label={t("topup.stat.amount")} value={`$${totals.paidAmount.toFixed(2)}`} tone="primary" />
        </section>

        <section className="rounded-lg border border-border/60 bg-card p-4">
          <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Filter className="h-3.5 w-3.5" /> {t("topup.filters")}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <FieldLabel label={t("topup.filter.from")}>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </FieldLabel>
            <FieldLabel label={t("topup.filter.to")}>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </FieldLabel>
            <FieldLabel label={t("common.status")}>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground"
              >
                {/* `value`s are the persisted TopUpDisplayStatus enum — labels only are translated. */}
                <option value="all">{t("history.filter.all")}</option>
                <option value="paid">{t("topup.status.paid")}</option>
                <option value="pending">{t("topup.status.pending")}</option>
                <option value="failed">{t("topup.status.failed")}</option>
              </select>
            </FieldLabel>
            <FieldLabel label={t("topup.field.event_id")}>
              <Input placeholder="evt_..." value={eventId} onChange={(e) => setEventId(e.target.value)} />
            </FieldLabel>
            <FieldLabel label={t("topup.field.user_id")}>
              <Input placeholder="uuid" value={userId} onChange={(e) => setUserId(e.target.value)} />
            </FieldLabel>
            <FieldLabel label={t("topup.field.min_amount")}>
              <Input type="number" min="0" step="0.01" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} />
            </FieldLabel>
            <FieldLabel label={t("topup.field.max_amount")}>
              <Input type="number" min="0" step="0.01" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} />
            </FieldLabel>
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={applyFilters}
                className="rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
              >
                {t("common.apply")}
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-md border border-border/60 bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                {t("common.reset")}
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}
          {signedIn === false && (
            <div className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
              {t("topup.signed_out_notice")}
            </div>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-border/60 text-left text-[11px] uppercase tracking-widest text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">{t("common.time")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("common.status")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("topup.col.chars")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("common.amount")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("topup.col.source")}</th>
                  <th className="py-2 pr-3 font-semibold">{t("topup.col.event_id")}</th>
                  <th className="py-2 pr-3 font-semibold text-right">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {displayed.length === 0 && !loading && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-muted-foreground">
                      {t("topup.empty")}
                    </td>
                  </tr>
                )}
                {displayed.map((r) => (
                  <tr key={r.key} className="border-b border-border/40 last:border-0 hover:bg-muted/30">
                    <td className="py-2 pr-3 text-xs text-foreground">
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3">
                      <span className={cn("inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest", STATUS_STYLES[r.status])}>
                        {t(STATUS_LABEL_KEY[r.status])}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs text-foreground">
                      {r.chars > 0 ? `+${r.chars.toLocaleString()}` : "—"}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs text-foreground">
                      {r.amountUsd != null ? `$${r.amountUsd.toFixed(2)}` : "—"}
                    </td>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{r.reason}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-muted-foreground">
                      {r.stripeEventId ?? "—"}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDetail(r)}
                        className="rounded-md border border-border/60 bg-background px-2 py-1 text-[11px] font-semibold text-foreground hover:border-primary/50"
                      >
                        {t("common.details")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {signedIn && total > 0 && (
            <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
              <div>
                {t("topup.pagination")
                  .replace("{total}", total.toLocaleString())
                  .replace("{page}", String(page + 1))
                  .replace("{pages}", String(totalPages))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0 || loading}
                  className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> {t("common.prev_page")}
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => (p + 1 < totalPages ? p + 1 : p))}
                  disabled={page + 1 >= totalPages || loading}
                  className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs disabled:opacity-40"
                >
                  {t("common.next_page")} <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {detail && <DetailModal row={detail} onClose={() => setDetail(null)} />}
    </AppShell>
  );
}

function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-primary/50 focus:outline-none",
        props.className,
      )}
    />
  );
}

function FieldLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "primary" | "success" | "warning";
}) {
  const toneClass =
    tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-primary";
  return (
    <div className="rounded-lg border border-border/60 bg-card p-4">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-2 font-brand text-2xl font-bold tracking-tight", toneClass)}>
        {value}
      </div>
    </div>
  );
}

function DetailModal({ row, onClose }: { row: DisplayRow; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-border/60 bg-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-3">
          <div>
            <div className="text-eyebrow">Order Detail</div>
            <div className="font-brand text-lg font-bold text-foreground">
              {t(STATUS_LABEL_KEY[row.status])}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("bridge.close")}
            className="rounded-md border border-border/60 bg-background p-1.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4 px-5 py-4 text-sm">
          <DetailField label={t("common.time")} value={new Date(row.createdAt).toLocaleString()} />
          <DetailField
            label={t("topup.col.source")}
            value={row.source === "stripe" ? t("topup.source.stripe") : t("topup.source.crypto")}
          />
          <DetailField label={t("topup.col.chars")} value={row.chars > 0 ? `+${row.chars.toLocaleString()}` : "—"} />
          <DetailField label={t("topup.field.amount_usd")} value={row.amountUsd != null ? `$${row.amountUsd.toFixed(2)}` : "—"} />
          <DetailField label={t("topup.col.event_type")} value={row.reason} />
          <DetailField label={t("topup.col.event_id")} value={row.stripeEventId ?? "—"} mono />
          {row.userId && <DetailField label={t("topup.field.user_id")} value={row.userId} mono full />}
        </div>
        <div className="border-t border-border/60 bg-muted/30 px-5 py-3">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            {t("topup.raw_record")}
          </div>
          <pre className="mt-2 max-h-[240px] overflow-auto rounded-md border border-border/60 bg-background p-3 text-[11px] leading-relaxed text-foreground">
            {JSON.stringify(row.raw, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}

function DetailField({
  label,
  value,
  mono,
  full,
}: {
  label: string;
  value: string;
  mono?: boolean;
  full?: boolean;
}) {
  return (
    <div className={cn(full && "col-span-2")}>
      <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-1 text-sm text-foreground break-all", mono && "font-mono text-xs")}>
        {value}
      </div>
    </div>
  );
}
