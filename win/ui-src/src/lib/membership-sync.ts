/**
 * Cross-page membership / entitlements sync.
 *
 * When admin upgrades a plan (or /users/me changes), every open tab should
 * re-read the session so 人设 / 账号运营中心 / 侧栏徽章 unlock in near-real-time.
 */

export const MEMBERSHIP_SYNC_EVENT = "shuogpt:membership-sync";

/** Fire after any action that may change tier / quota (admin PATCH, topup, …). */
export function requestMembershipSync(reason?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent(MEMBERSHIP_SYNC_EVENT, {
        detail: { reason: reason || "manual", at: Date.now() },
      }),
    );
  } catch {
    /* ignore */
  }
}
