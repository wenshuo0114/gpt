/**
 * Account data contract (frontend rules).
 *
 * This module encodes the invariants for tier and quota display across the
 * app. It is intentionally tiny and side-effect free so every gate and
 * quota widget can import it without pulling in the store.
 *
 * Contract — never violate:
 *
 *   1. Quota (chars remaining, chars included, chars used) is displayed
 *      strictly from the server-returned Entitlements shared by the parent
 *      account. Sub accounts MUST NOT locally maintain `remaining_quota` or
 *      `characters_remaining`, and we do not run two-way sync — the API is
 *      the single source of truth.
 *   2. Authenticated feature toggles read `user_tier` from the API. Sub
 *      accounts automatically inherit the parent account tier — including
 *      premium software integrations and the advanced dedup base. The
 *      frontend MUST NOT fall back to a cached sub-account `plan` to
 *      override `user_tier`.
 *   3. When the API is unreachable, gates fail closed to "free"; they never
 *      elevate based on any local cache.
 */
import type { Entitlements, Tier, User } from "./mock-api";

export const TIER_RANK: Record<Tier, number> = {
  free: 0,
  starter: 1,
  pro: 2,
  elite: 3,
};

/**
 * Effective tier for gating. Precedence:
 *   1. `entitlements.tier` (server-issued, includes parent-inherited tier)
 *   2. `user.tier`         (session bootstrap only — never a cached sub-account plan)
 *   3. "free"              (fail closed)
 */
export function getEffectiveTier(user: User | null, entitlements: Entitlements | null): Tier {
  // Prefer the higher of entitlements vs session user so a just-refreshed
  // user.tier (e.g. elite from premium) unlocks gates even if entitlements
  // lag one tick behind.
  const a = entitlements?.tier;
  const b = user?.tier;
  if (!a && !b) return "free";
  if (!a) return b as Tier;
  if (!b) return a;
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

/** Chars remaining — always read from Entitlements, never from a local mirror. */
export function getSharedCharsRemaining(entitlements: Entitlements | null): number | null {
  return entitlements ? entitlements.charsRemaining : null;
}

export function tierAtLeast(current: Tier, min: Tier): boolean {
  return TIER_RANK[current] >= TIER_RANK[min];
}
