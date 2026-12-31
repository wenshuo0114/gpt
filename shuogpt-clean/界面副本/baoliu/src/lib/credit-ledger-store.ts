// Credit ledger query helpers + CSV export.
//
// Reads are scoped to the signed-in user by RLS on public.credit_ledger.
// Exports are client-side (no server function needed) — Supabase enforces
// row visibility via the "Users view own ledger" SELECT policy.

import { supabase } from "@/integrations/supabase/client";

export interface CreditLedgerRow {
  id: string;
  user_id: string;
  delta_chars: number;
  reason: string;
  stripe_event_id: string | null;
  amount_usd_cents: number | null;
  created_at: string;
}

export interface LedgerRangeFilters {
  /** ISO date/datetime (inclusive lower bound). */
  from?: string;
  /** ISO date/datetime (inclusive upper bound). */
  to?: string;
  /** Optional reason filter (e.g. "checkout.session.completed"). */
  reason?: string;
  /** Optional stripe event id — partial (ilike) match. */
  stripeEventId?: string;
  /** Optional user id — exact match. Admin-only (RLS scopes non-admins). */
  userId?: string;
  /** Minimum amount in USD cents (inclusive). */
  minAmountCents?: number;
  /** Maximum amount in USD cents (inclusive). */
  maxAmountCents?: number;
  /** Minimum chars delta (inclusive). */
  minChars?: number;
  limit?: number;
  offset?: number;
}

export interface LedgerPage {
  rows: CreditLedgerRow[];
  total: number;
}

export async function listTopUpOrdersByDateRange(
  filters: LedgerRangeFilters = {},
): Promise<CreditLedgerRow[]> {
  let q = supabase
    .from("credit_ledger")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(filters.limit ?? 500);
  if (filters.from) q = q.gte("created_at", filters.from);
  if (filters.to) q = q.lte("created_at", filters.to);
  if (filters.reason) q = q.eq("reason", filters.reason);
  if (filters.stripeEventId?.trim()) q = q.ilike("stripe_event_id", `%${filters.stripeEventId.trim()}%`);
  if (filters.userId?.trim()) q = q.eq("user_id", filters.userId.trim());
  if (filters.minAmountCents != null) q = q.gte("amount_usd_cents", filters.minAmountCents);
  if (filters.maxAmountCents != null) q = q.lte("amount_usd_cents", filters.maxAmountCents);
  if (filters.minChars != null) q = q.gte("delta_chars", filters.minChars);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as CreditLedgerRow[];
}

/** Paginated variant returning both the page rows and the total count. */
export async function listTopUpOrdersPage(
  filters: LedgerRangeFilters = {},
): Promise<LedgerPage> {
  const limit = filters.limit ?? 25;
  const offset = filters.offset ?? 0;
  let q = supabase
    .from("credit_ledger")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (filters.from) q = q.gte("created_at", filters.from);
  if (filters.to) q = q.lte("created_at", filters.to);
  if (filters.reason) q = q.eq("reason", filters.reason);
  if (filters.stripeEventId?.trim()) q = q.ilike("stripe_event_id", `%${filters.stripeEventId.trim()}%`);
  if (filters.userId?.trim()) q = q.eq("user_id", filters.userId.trim());
  if (filters.minAmountCents != null) q = q.gte("amount_usd_cents", filters.minAmountCents);
  if (filters.maxAmountCents != null) q = q.lte("amount_usd_cents", filters.maxAmountCents);
  if (filters.minChars != null) q = q.gte("delta_chars", filters.minChars);
  const { data, error, count } = await q;
  if (error) throw error;
  return { rows: (data ?? []) as CreditLedgerRow[], total: count ?? 0 };
}

function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function ledgerRowsToCSV(rows: CreditLedgerRow[]): string {
  const header = [
    "id",
    "created_at",
    "delta_chars",
    "reason",
    "stripe_event_id",
    "amount_usd_cents",
    "user_id",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.created_at,
        r.delta_chars,
        r.reason,
        r.stripe_event_id ?? "",
        r.amount_usd_cents ?? "",
        r.user_id,
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}

/**
 * Fetch ledger rows for the current user in the given range and trigger a
 * browser download of a CSV file. Returns the number of rows exported.
 */
export async function exportCreditLedgerCSV(
  filters: LedgerRangeFilters = {},
): Promise<number> {
  const rows = await listTopUpOrdersByDateRange({ ...filters, limit: filters.limit ?? 5000 });
  const csv = ledgerRowsToCSV(rows);
  if (typeof window !== "undefined") {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    a.href = url;
    a.download = `credit-ledger-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  return rows.length;
}

/** Derived status for UI display. */
export type TopUpDisplayStatus = "paid" | "pending" | "failed";

export interface TopUpDisplayRow {
  key: string;
  createdAt: string;
  status: TopUpDisplayStatus;
  chars: number;
  amountUsd: number | null;
  reason: string;
  stripeEventId: string | null;
  source: "stripe" | "local";
}

export function ledgerToDisplay(rows: CreditLedgerRow[]): TopUpDisplayRow[] {
  return rows.map((r) => ({
    key: r.id,
    createdAt: r.created_at,
    status: r.delta_chars > 0 ? "paid" : "failed",
    chars: r.delta_chars,
    amountUsd: r.amount_usd_cents != null ? r.amount_usd_cents / 100 : null,
    reason: r.reason,
    stripeEventId: r.stripe_event_id,
    source: "stripe",
  }));
}
