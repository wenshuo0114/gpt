/**
 * Dual-API routing (internal). UI copy stays neutral — "内置 AI" / "官方".
 *
 * - own_billing  → VITE_PUBLIC_API_HOST  (payments / recharge)
 * - partner_ai   → temporary upstream chat URL (chat + translate adapter)
 * - own_account  → same API host  (auth / me / admin)
 *
 * Official key onboarding for production: docs/upstream-ai-onboarding.md
 */

import { API_HOST, PUBLIC_HTTPS } from "./site-config";

/** 自有生产 API（充值 / 账号 / 管理）— 域名可 env 覆盖。 */
export const OWN_API_BASE = PUBLIC_HTTPS.api || `https://${API_HOST}`;

/** 浏览器同源代理前缀 → 反代到 OWN_API_BASE。 */
export const OWN_BROWSER_API_BASE = "/api/shuogpt";

/** Temporary upstream chat endpoint (override via SHUOGPT_CHAT_URL). Edge retired — no default Edge URL. */
export const PARTNER_CHAT_URL = "";

/** 浏览器同源 · 内置对话。 */
export const PARTNER_CHAT_BROWSER = "/api/chat";

/** 浏览器同源 · 内置翻译（服务端转 chat）。 */
export const PARTNER_TRANSLATE_BROWSER = "/api/partner/translate";

export type ApiLane = "own_billing" | "partner_ai" | "own_account";

/**
 * Classify a FastAPI-style path into a routing lane.
 * Billing is always own; AI is partner; everything else stays own_account
 * until the partner exposes matching REST endpoints.
 */
export function laneForPath(path: string): ApiLane {
  const p = path.startsWith("/") ? path : `/${path}`;
  // Own billing / top-up
  if (
    p === "/recharge" ||
    p.startsWith("/recharge/") ||
    p === "/payments" ||
    p.startsWith("/payments/")
  ) {
    return "own_billing";
  }
  // Partner AI
  if (p === "/translate" || p.startsWith("/translate?") || p === "/chat" || p.startsWith("/chat/")) {
    return "partner_ai";
  }
  return "own_account";
}

export function isOwnBillingPath(path: string): boolean {
  return laneForPath(path) === "own_billing";
}

export function isPartnerAiPath(path: string): boolean {
  return laneForPath(path) === "partner_ai";
}

/** Browser base for own FastAPI (billing + account). */
export function ownBrowserBase(): string {
  return OWN_BROWSER_API_BASE;
}

/** Server base for own FastAPI. */
export function ownServerBase(): string {
  return OWN_API_BASE;
}
