// Stripe webhook audit — reads public.stripe_events.
//
// Admin-only UI in /admin/webhook-audit gates access. The row-level policy on
// stripe_events allows SELECT to any authenticated user (there is no
// user-owned data here — the raw Stripe payload/event id, no PII beyond what
// Stripe itself sends).

import { supabase } from "@/integrations/supabase/client";

export interface StripeEventRow {
  event_id: string;
  type: string;
  payload: unknown;
  received_at: string;
  processed_at: string | null;
}

export type ProcessedFilter = "all" | "processed" | "pending";

export interface WebhookAuditFilters {
  eventId?: string;
  type?: string;
  processed?: ProcessedFilter;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface WebhookAuditPage {
  rows: StripeEventRow[];
  total: number;
}

export async function listWebhookEvents(
  filters: WebhookAuditFilters = {},
): Promise<WebhookAuditPage> {
  const limit = filters.limit ?? 25;
  const offset = filters.offset ?? 0;
  let q = supabase
    .from("stripe_events")
    .select("event_id,type,payload,received_at,processed_at", { count: "exact" })
    .order("received_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (filters.eventId?.trim()) q = q.ilike("event_id", `%${filters.eventId.trim()}%`);
  if (filters.type?.trim()) q = q.ilike("type", `%${filters.type.trim()}%`);
  if (filters.processed === "processed") q = q.not("processed_at", "is", null);
  else if (filters.processed === "pending") q = q.is("processed_at", null);
  if (filters.from) q = q.gte("received_at", filters.from);
  if (filters.to) q = q.lte("received_at", filters.to);

  const { data, error, count } = await q;
  if (error) throw error;
  return {
    rows: (data ?? []) as StripeEventRow[],
    total: count ?? 0,
  };
}

/** Distinct event types seen — used to populate a type filter dropdown. */
export async function listWebhookEventTypes(): Promise<string[]> {
  const { data, error } = await supabase
    .from("stripe_events")
    .select("type")
    .order("type", { ascending: true })
    .limit(500);
  if (error) throw error;
  const set = new Set<string>();
  for (const r of data ?? []) set.add((r as { type: string }).type);
  return Array.from(set);
}
