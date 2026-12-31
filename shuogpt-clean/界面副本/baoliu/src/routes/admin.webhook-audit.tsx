import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Filter, ShieldCheck, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PremiumIconContainer } from "@/components/ui/premium-icon";
import { AutoRefreshBar } from "@/components/auto-refresh-bar";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/app-store";
import {
  listWebhookEvents,
  listWebhookEventTypes,
  type ProcessedFilter,
  type StripeEventRow,
  type WebhookAuditFilters,
} from "@/lib/webhook-audit-store";

export const Route = createFileRoute("/admin/webhook-audit")({
  component: WebhookAuditPage,
  head: () => ({
    meta: [
      { title: "Webhook 审计 · SHUO GPT Admin" },
      { name: "description", content: "Stripe Webhook 事件审计日志：按事件 ID、类型、处理状态过滤。" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

const PAGE_SIZE = 25;

function WebhookAuditPage() {
  const { user } = useAppStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (user === null) return;
    if (!user?.isAdmin) navigate({ to: "/", replace: true });
  }, [user, navigate]);

  const [rows, setRows] = useState<StripeEventRow[]>([]);
  const [total, setTotal] = useState(0);
  const [types, setTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<StripeEventRow | null>(null);

  const [eventId, setEventId] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [processed, setProcessed] = useState<ProcessedFilter>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);

  const buildFilters = useCallback((): WebhookAuditFilters => {
    const f: WebhookAuditFilters = { limit: PAGE_SIZE, offset: page * PAGE_SIZE };
    if (eventId.trim()) f.eventId = eventId.trim();
    if (typeFilter.trim()) f.type = typeFilter.trim();
    if (processed !== "all") f.processed = processed;
    if (from) f.from = new Date(from).toISOString();
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      f.to = end.toISOString();
    }
    return f;
  }, [eventId, typeFilter, processed, from, to, page]);

  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    if (!user?.isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const p = await listWebhookEvents(buildFilters());
      setRows(p.rows);
      setTotal(p.total);
      setLastUpdated(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [buildFilters, user?.isAdmin]);

  const auto = useAutoRefresh(load, {
    intervalMs: 30_000,
    storageKey: "mgpt.webhook-audit.autorefresh",
  });

  useEffect(() => {
    if (!user?.isAdmin) return;
    listWebhookEventTypes().then(setTypes).catch(() => setTypes([]));
  }, [user?.isAdmin]);

  useEffect(() => {
    void load();
  }, [load, page]);

  const applyFilters = () => {
    setPage(0);
    void load();
  };

  const resetFilters = () => {
    setEventId("");
    setTypeFilter("");
    setProcessed("all");
    setFrom("");
    setTo("");
    setPage(0);
  };

  const stats = useMemo(() => {
    const done = rows.filter((r) => r.processed_at).length;
    return { done, pending: rows.length - done };
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (user === null) {
    return (
      <AppShell title="Webhook Audit" requireAuth>
        <div className="px-6 py-16 text-center text-sm text-muted-foreground">正在校验…</div>
      </AppShell>
    );
  }
  if (!user?.isAdmin) {
    return (
      <AppShell title="Webhook Audit" requireAuth>
        <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-muted-foreground">
          需要管理员权限。
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Webhook Audit" subtitle="Stripe 事件审计日志 · 只读" requireAuth>
      <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <PremiumIconContainer variant="luxury">
              <ShieldCheck className="h-5 w-5" />
            </PremiumIconContainer>
            <div>
              <div className="text-eyebrow">Webhook Audit Log</div>
              <h1 className="font-brand mt-1 text-[22px] font-bold tracking-tight text-foreground">
                Stripe 事件审计
              </h1>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                展示 <code className="rounded bg-muted px-1 text-[11px]">stripe_events</code> 表中的所有已接收事件。支持按事件 ID、类型（如 <code className="rounded bg-muted px-1 text-[11px]">checkout.session.completed</code>）、处理状态过滤。
              </p>
            </div>
          </div>
          <AutoRefreshBar
            onRefresh={load}
            loading={loading}
            enabled={auto.enabled}
            setEnabled={auto.setEnabled}
            lastUpdated={lastUpdated}
            intervalMs={auto.intervalMs}
          />
        </header>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="总事件数" value={total.toLocaleString()} tone="primary" />
          <StatCard label="本页已处理" value={stats.done.toString()} tone="success" />
          <StatCard label="本页待处理" value={stats.pending.toString()} tone="warning" />
          <StatCard label="事件类型数" value={types.length.toString()} tone="primary" />
        </section>

        <section className="rounded-lg border border-border/60 bg-card p-4">
          <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Filter className="h-3.5 w-3.5" /> 过滤条件
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <FieldLabel label="事件 ID">
              <Input placeholder="evt_..." value={eventId} onChange={(e) => setEventId(e.target.value)} />
            </FieldLabel>
            <FieldLabel label="事件类型">
              <input
                list="wh-audit-types"
                placeholder="e.g. checkout.session.completed"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-primary/50 focus:outline-none"
              />
              <datalist id="wh-audit-types">
                {types.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </FieldLabel>
            <FieldLabel label="处理状态">
              <select
                value={processed}
                onChange={(e) => setProcessed(e.target.value as ProcessedFilter)}
                className="rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground"
              >
                <option value="all">全部</option>
                <option value="processed">已处理</option>
                <option value="pending">待处理</option>
              </select>
            </FieldLabel>
            <FieldLabel label="起始日期">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </FieldLabel>
            <FieldLabel label="截止日期">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </FieldLabel>
            <div className="col-span-2 flex items-end gap-2 sm:col-span-2">
              <button
                type="button"
                onClick={applyFilters}
                className="rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
              >
                应用
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-md border border-border/60 bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                重置
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-border/60 text-left text-[11px] uppercase tracking-widest text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">接收时间</th>
                  <th className="py-2 pr-3 font-semibold">事件 ID</th>
                  <th className="py-2 pr-3 font-semibold">类型</th>
                  <th className="py-2 pr-3 font-semibold">处理状态</th>
                  <th className="py-2 pr-3 font-semibold">处理时间</th>
                  <th className="py-2 pr-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && !loading && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                      没有匹配的事件。
                    </td>
                  </tr>
                )}
                {rows.map((r) => {
                  const done = !!r.processed_at;
                  return (
                    <tr key={r.event_id} className="border-b border-border/40 last:border-0 hover:bg-muted/30">
                      <td className="py-2 pr-3 text-xs text-foreground">
                        {new Date(r.received_at).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-muted-foreground">{r.event_id}</td>
                      <td className="py-2 pr-3 text-xs text-foreground">{r.type}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={cn(
                            "inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest",
                            done
                              ? "border-success/40 bg-success/10 text-success"
                              : "border-warning/40 bg-warning/10 text-warning",
                          )}
                        >
                          {done ? "已处理" : "待处理"}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-xs text-muted-foreground">
                        {r.processed_at ? new Date(r.processed_at).toLocaleString() : "—"}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() => setDetail(r)}
                          className="rounded-md border border-border/60 bg-background px-2 py-1 text-[11px] font-semibold text-foreground hover:border-primary/50"
                        >
                          查看载荷
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {total > 0 && (
            <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
              <div>
                共 <span className="font-mono text-foreground">{total.toLocaleString()}</span> 条 · 第 {page + 1} / {totalPages} 页
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0 || loading}
                  className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> 上一页
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => (p + 1 < totalPages ? p + 1 : p))}
                  disabled={page + 1 >= totalPages || loading}
                  className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs disabled:opacity-40"
                >
                  下一页 <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {detail && <EventDetailModal row={detail} onClose={() => setDetail(null)} />}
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

function EventDetailModal({ row, onClose }: { row: StripeEventRow; onClose: () => void }) {
  const done = !!row.processed_at;
  const [pretty, setPretty] = useState(true);
  const [copied, setCopied] = useState(false);

  const text = useMemo(
    () => (pretty ? JSON.stringify(row.payload, null, 2) : JSON.stringify(row.payload)),
    [row.payload, pretty],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* noop */
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-xl border border-border/60 bg-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-3">
          <div>
            <div className="text-eyebrow">Stripe Event</div>
            <div className="font-brand text-lg font-bold text-foreground">{row.type}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded-md border border-border/60 bg-background p-1.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4 px-5 py-4 text-sm">
          <Field label="事件 ID" value={row.event_id} mono full />
          <Field label="接收时间" value={new Date(row.received_at).toLocaleString()} />
          <Field label="处理时间" value={row.processed_at ? new Date(row.processed_at).toLocaleString() : "—"} />
          <Field label="处理状态" value={done ? "已处理" : "待处理"} />
        </div>
        <div className="border-t border-border/60 bg-muted/30 px-5 py-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Payload
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex overflow-hidden rounded-md border border-border/60 text-[10.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setPretty(true)}
                  className={cn(
                    "px-2 py-1 transition",
                    pretty ? "bg-primary/15 text-primary" : "bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  Pretty
                </button>
                <button
                  type="button"
                  onClick={() => setPretty(false)}
                  className={cn(
                    "px-2 py-1 transition border-l border-border/60",
                    !pretty ? "bg-primary/15 text-primary" : "bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  Raw
                </button>
              </div>
              <button
                type="button"
                onClick={copy}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-semibold transition",
                  copied
                    ? "border-success/40 bg-success/10 text-success"
                    : "border-border/60 bg-background text-foreground hover:border-primary/50",
                )}
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? "已复制" : "复制 JSON"}
              </button>
            </div>
          </div>
          <pre className="max-h-[420px] overflow-auto rounded-md border border-border/60 bg-background p-3 text-[11px] leading-relaxed text-foreground whitespace-pre-wrap break-all">
            {text}
          </pre>
        </div>
      </div>
    </div>
  );
}

function Field({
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
