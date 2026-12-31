import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ClipboardList, ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { AppShell } from "@/components/app-shell";
import { useToast } from "@/components/toast";
import { useAppStore } from "@/lib/app-store";
import { workbenchUrl } from "@/lib/site-config";
import { cn } from "@/lib/utils";
import {
  CUSTOMER_LEDGER_FIELDS,
  emptyFields,
  findLedgerByBridgeContact,
  loadCustomerLedger,
  loadCustomerLedgerAudit,
  reviewCustomerLedger,
  statusLabel,
  submitCustomerLedgerForReview,
  upsertCustomerLedger,
  type CustomerLedgerFieldKey,
  type CustomerLedgerRecord,
  type CustomerLedgerStatus,
} from "@/lib/customer-ledger-store";

export const Route = createFileRoute("/customer-ledger")({
  component: CustomerLedgerPage,
  validateSearch: (search: Record<string, unknown>) => ({
    contact: typeof search.contact === "string" ? search.contact : undefined,
    platform: typeof search.platform === "string" ? search.platform : undefined,
    name: typeof search.name === "string" ? search.name : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Contact ledger · Progress tracker · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content:
          "Contact ledger and eight-field progress: reason required, submit for review, prompt completeness.",
      },
      { property: "og:title", content: "Contact ledger · Progress tracker · SHUOGPT" },
      { property: "og:url", content: workbenchUrl("/customer-ledger") },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/customer-ledger") }],
  }),
});

function CustomerLedgerPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { user } = useAppStore();
  const actor = user?.email ?? user?.name ?? "local";
  const search = Route.useSearch();

  const [tick, setTick] = useState(0);
  const rows = useMemo(() => {
    void tick;
    return loadCustomerLedger();
  }, [tick]);
  const audits = useMemo(() => {
    void tick;
    return loadCustomerLedgerAudit().slice(0, 40);
  }, [tick]);

  const linked = search.contact
    ? findLedgerByBridgeContact(search.contact)
    : undefined;

  const [editingId, setEditingId] = useState<string | undefined>(linked?.id);
  const [fields, setFields] = useState(() => {
    if (linked) return { ...linked.fields };
    const base = emptyFields();
    if (search.name) base.displayName = search.name;
    return base;
  });
  const [fillReason, setFillReason] = useState(linked?.fillReason ?? "");
  const [filter, setFilter] = useState<"all" | CustomerLedgerStatus>("all");
  const [reviewNote, setReviewNote] = useState("");

  useEffect(() => {
    document.title = t("ledger.meta.title");
  }, [t, locale]);

  const filtered = rows.filter((r) => (filter === "all" ? true : r.status === filter));

  const progress = useMemo(() => {
    const total = rows.length;
    const approved = rows.filter((r) => r.status === "approved").length;
    const pending = rows.filter((r) => r.status === "pending_review").length;
    const draft = rows.filter((r) => r.status === "draft").length;
    const rejected = rows.filter((r) => r.status === "rejected").length;
    const fillRate =
      total === 0
        ? 0
        : Math.round(
            (rows.reduce((sum, r) => {
              const n = CUSTOMER_LEDGER_FIELDS.filter((f) => r.fields[f.key].trim()).length;
              return sum + n / CUSTOMER_LEDGER_FIELDS.length;
            }, 0) /
              total) *
              100,
          );
    return { total, approved, pending, draft, rejected, fillRate };
  }, [rows]);

  const loadRow = (r: CustomerLedgerRecord) => {
    setEditingId(r.id);
    setFields({ ...r.fields });
    setFillReason(r.fillReason);
    setReviewNote("");
  };

  const saveDraft = () => {
    if (!fillReason.trim()) {
      toast.error(t("ledger.toast.need_reason"), t("ledger.toast.need_reason_desc"));
      return;
    }
    const rec = upsertCustomerLedger({
      id: editingId,
      bridgeContactId: search.contact,
      platform: search.platform,
      fields,
      fillReason,
      actor,
    });
    setEditingId(rec.id);
    setTick((n) => n + 1);
    toast.success(t("ledger.toast.draft_saved"), statusLabel(rec.status, t));
  };

  const submit = () => {
    if (!editingId) {
      saveDraft();
      return;
    }
    if (!fillReason.trim()) {
      toast.error(t("ledger.toast.no_reason_submit"));
      return;
    }
    // 先落盘再送审
    upsertCustomerLedger({
      id: editingId,
      bridgeContactId: search.contact,
      platform: search.platform,
      fields,
      fillReason,
      actor,
    });
    const res = submitCustomerLedgerForReview(editingId, actor);
    if (!res.ok) {
      toast.error(t(res.error));
      return;
    }
    setTick((n) => n + 1);
    toast.success(t("ledger.toast.submitted"), t("ledger.toast.submitted_desc"));
  };

  const review = (decision: "approve" | "reject") => {
    if (!editingId) return;
    const res = reviewCustomerLedger(editingId, decision, actor, reviewNote);
    if (!res.ok) {
      toast.error(t(res.error));
      return;
    }
    setTick((n) => n + 1);
    toast.success(decision === "approve" ? t("ledger.toast.approved") : t("ledger.toast.rejected"), res.record.reviewNote || undefined);
  };

  const newBlank = () => {
    setEditingId(undefined);
    const base = emptyFields();
    if (search.name) base.displayName = search.name;
    setFields(base);
    setFillReason("");
    setReviewNote("");
  };

  const formatAuditDetail = (detail: string) => {
    if (!detail.startsWith("ledger.audit.detail.")) return detail;
    const [key, a = "", b = ""] = detail.split("|");
    const reason = a || t("ledger.audit.reason_empty");
    if (key === "ledger.audit.detail.approve") {
      return a ? t("ledger.audit.detail.approve_note").replace("{note}", a) : t(key);
    }
    return t(key).replace("{reason}", reason).replace("{filled}", b).replace("{note}", a);
  };

  return (
    <AppShell title={t("ledger.title")} subtitle={t("ledger.subtitle")}>
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface/50 p-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[15px] font-bold">
              <ClipboardList className="h-4 w-4 text-primary" />
              {t("ledger.hero.title")}
            </div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
              {t("ledger.hero.desc")}
              <b className="text-foreground">{t("ledger.hero.need_reason")}</b>
              <b className="text-foreground">{t("ledger.hero.need_approve")}</b>
              {t("ledger.hero.metric_hint")}
            </p>
            {search.contact && (
              <div className="mt-2 rounded-md border border-primary/25 bg-primary/5 px-2.5 py-1.5 text-[12px]">
                <div className="text-[10px] font-bold uppercase tracking-wide text-primary">{t("ledger.bridge_card.title")}</div>
                <div className="mt-0.5 font-semibold text-foreground">{search.name || search.contact}</div>
                <div className="text-[11px] text-muted-foreground">
                  {search.platform ? t("ledger.bridge_card.channel").replace("{platform}", search.platform) : t("ledger.bridge_card.channel_unknown")}
                  {" · "}
                  {t("ledger.bridge_card.id").replace("{id}", search.contact)}
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/bridge"
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground"
            >
              {t("ledger.back_bridge")}
            </Link>
          </div>
        </div>

        {/* 督促进度条 */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            { label: t("ledger.kpi.total"), value: String(progress.total) },
            { label: t("ledger.kpi.approved"), value: String(progress.approved) },
            { label: t("ledger.kpi.pending"), value: String(progress.pending) },
            { label: t("ledger.kpi.draft_rejected"), value: `${progress.draft} / ${progress.rejected}` },
            { label: t("ledger.kpi.completeness"), value: `${progress.fillRate}%` },
          ].map((c) => (
            <div
              key={c.label}
              className="rounded-lg border border-border bg-background px-3 py-2.5 text-center shadow-2xs"
            >
              <div className="text-[11px] font-semibold text-muted-foreground">{c.label}</div>
              <div className="mt-0.5 text-[18px] font-bold tabular-nums text-foreground">{c.value}</div>
            </div>
          ))}
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          {/* Form */}
          <section className="rounded-xl border border-border bg-background p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="text-[14px] font-bold">
                {editingId ? t("ledger.form.title_edit") : t("ledger.form.title_new")}
              </div>
              <button
                type="button"
                onClick={newBlank}
                className="text-[11.5px] font-semibold text-primary hover:underline"
              >
                {t("ledger.form.clear")}
              </button>
            </div>

            <label className="mb-3 block">
              <span className="text-[12px] font-bold text-destructive">{t("ledger.form.reason_label")}</span>
              <textarea
                value={fillReason}
                onChange={(e) => setFillReason(e.target.value)}
                rows={2}
                placeholder={t("ledger.form.reason_placeholder")}
                className="mt-1 w-full rounded-lg border border-destructive/30 bg-surface/40 px-3 py-2 text-[13px] outline-none focus:border-primary"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              {CUSTOMER_LEDGER_FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="text-[12px] font-semibold text-muted-foreground">{t(`ledger.form.field.${f.key}`)}</span>
                  <input
                    value={fields[f.key as CustomerLedgerFieldKey]}
                    onChange={(e) =>
                      setFields((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                    placeholder={t(`ledger.form.ph.${f.key}`)}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-2 text-[13px] outline-none focus:border-primary"
                  />
                </label>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={saveDraft}
                className="rounded-lg border border-border bg-surface px-3.5 py-2 text-[12.5px] font-bold hover:bg-muted"
              >
                {t("ledger.form.save_draft")}
              </button>
              <button
                type="button"
                onClick={submit}
                className="rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-bold text-primary-foreground hover:bg-primary/90"
              >
                {t("ledger.form.submit")}
              </button>
            </div>

            {editingId && (
              <div className="mt-4 rounded-lg border border-border bg-surface/40 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-bold">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  {t("ledger.review.title")}
                </div>
                <textarea
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  rows={2}
                  placeholder={t("ledger.review.placeholder")}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-2 text-[12.5px] outline-none focus:border-primary"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => review("approve")}
                    className="rounded-md bg-success/15 px-3 py-1.5 text-[12px] font-bold text-success hover:bg-success/25"
                  >
                    {t("ledger.review.approve")}
                  </button>
                  <button
                    type="button"
                    onClick={() => review("reject")}
                    className="rounded-md bg-destructive/10 px-3 py-1.5 text-[12px] font-bold text-destructive hover:bg-destructive/20"
                  >
                    {t("ledger.review.reject")}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* List + audit */}
          <section className="space-y-4">
            <div className="rounded-xl border border-border bg-background p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[14px] font-bold">{t("ledger.list.title")}</div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["all", t("ledger.list.filter.all")],
                      ["draft", t("ledger.list.filter.draft")],
                      ["pending_review", t("ledger.list.filter.pending_review")],
                      ["approved", t("ledger.list.filter.approved")],
                      ["rejected", t("ledger.list.filter.rejected")],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFilter(k)}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        filter === k
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {filtered.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-muted-foreground">{t("ledger.list.empty")}</p>
              ) : (
                <ul className="max-h-[360px] space-y-2 overflow-y-auto">
                  {filtered.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => loadRow(r)}
                        className={cn(
                          "w-full rounded-lg border px-3 py-2 text-left transition-colors",
                          editingId === r.id
                            ? "border-primary/40 bg-primary/10"
                            : "border-border hover:bg-muted/40",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-bold">
                            {r.fields.displayName || r.fields.org || r.id.slice(0, 8)}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                              r.status === "approved" && "bg-success/15 text-success",
                              r.status === "pending_review" && "bg-warning/15 text-warning",
                              r.status === "rejected" && "bg-destructive/10 text-destructive",
                              r.status === "draft" && "bg-muted text-muted-foreground",
                            )}
                          >
                            {statusLabel(r.status, t)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">{t("ledger.list.reason_prefix")}{r.fillReason || "—"}</span>
                          <span className="shrink-0 tabular-nums">
                            {CUSTOMER_LEDGER_FIELDS.filter((f) => r.fields[f.key].trim()).length}/8
                          </span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background p-4">
              <div className="mb-2 text-[14px] font-bold">{t("ledger.audit.title")}</div>
              {audits.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">{t("ledger.audit.empty")}</p>
              ) : (
                <ul className="max-h-48 space-y-1.5 overflow-y-auto text-[11.5px]">
                  {audits.map((a) => (
                    <li key={a.id} className="rounded-md border border-border/60 bg-surface/40 px-2 py-1.5">
                      <div className="font-semibold text-foreground">
                        {t(`ledger.audit.action.${a.action}`)} · {new Date(a.at).toLocaleString()}
                      </div>
                      <div className="text-muted-foreground">{formatAuditDetail(a.detail)}</div>
                      <div className="text-[10.5px] text-muted-foreground/80">{t("ledger.audit.actor_prefix")}{a.actor}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
