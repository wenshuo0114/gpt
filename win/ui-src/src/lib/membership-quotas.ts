/**
 * Single source of truth for membership seat quotas (personas / sub-accounts / …).
 * Must stay aligned with /plans marketing copy and official API enforcement.
 */
import type { Tier } from "@/lib/languages";

export type MembershipQuota = {
  personas: number;
  subAccounts: number;
  instances: number;
  dailyMessages: number;
  languagesUnlocked: number;
};

/** Official plan seats — matches plans.personas.* / plans.subaccounts.* */
export const MEMBERSHIP_QUOTAS: Record<Tier, MembershipQuota> = {
  free: {
    personas: 1,
    subAccounts: 0,
    instances: 1,
    dailyMessages: 100,
    languagesUnlocked: 20,
  },
  starter: {
    personas: 3,
    subAccounts: 0,
    instances: 3,
    dailyMessages: 5_000,
    languagesUnlocked: 100,
  },
  pro: {
    personas: 5,
    subAccounts: 2,
    instances: 8,
    dailyMessages: 20_000,
    languagesUnlocked: 100,
  },
  elite: {
    personas: 8,
    subAccounts: 5,
    instances: 16,
    dailyMessages: 50_000,
    languagesUnlocked: 100,
  },
};

export function normalizeMembershipTier(raw: string | null | undefined): Tier {
  const t = (raw ?? "").toLowerCase().trim();
  if (t === "free" || t === "starter" || t === "pro" || t === "elite") return t;
  if (t === "intermediate" || t === "mid" || t === "plus") return "pro";
  if (t === "premium" || t === "advanced" || t === "team" || t === "vip" || t === "member")
    return "elite";
  return "free";
}

export function quotasForMembershipTier(tier: Tier | string): MembershipQuota {
  const key = normalizeMembershipTier(String(tier));
  return MEMBERSHIP_QUOTAS[key];
}
