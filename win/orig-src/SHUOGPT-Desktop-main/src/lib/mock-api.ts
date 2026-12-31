/**
 * Compatibility shim over the real SHUOGPT API client.
 *
 * The old file exposed a fully-mocked backend. It is now a thin adapter that:
 *   - Maps GET /users/me → the `User` + `Entitlements` shape the UI still reads.
 *   - Wraps POST /translate so callers keep the same input/output signature.
 *   - Bridges register → login: the backend's /auth/register returns UserOut
 *     with no token, so we call /auth/login immediately after registration.
 *   - Never derives quota locally: `charsRemaining` is `character_quota` from
 *     the server, verbatim.
 *
 * `apiApps` and `apiPersonas` are still local static data: the production API
 * does not yet expose these lists. When it does, swap them here.
 */

import {
  api,
  clearToken,
  setToken,
  ApiError,
  type MeResponse,
} from "./api-client";
import { normalizeTone } from "./tone";
import { quotasForMembershipTier } from "./membership-quotas";

export type Tier = "free" | "starter" | "pro" | "elite";

export interface User {
  id: string;
  email: string;
  name: string;
  tier: Tier;
  avatar?: string;
  isSubAccount?: boolean;
  parentEmail?: string;
  isAdmin?: boolean;
  /** Server or locally confirmed TOTP enrollment */
  totpEnabled?: boolean;
  emailVerified?: boolean;
}

export interface Entitlements {
  tier: Tier;
  planName: string;
  charsIncluded: number;
  charsUsed: number;
  charsRemaining: number;
  renewsAt: string;
  languagesUnlocked: number;
  permanentChars?: boolean;
  instances?: number;
  personas?: number;
  subAccounts?: number;
  dailyMessages?: number;
  /** True when this account inherits its plan/balance from a parent account. */
  inheritedFromParent?: boolean;
}

export interface TranslateRequest {
  text: string;
  source: string;
  target: string;
  tone?: string;
  persona?: string;
  personaId?: number;
  glossary?: string;
  /** Current UI locale — forwarded so the backend can localize detail. */
  uiLocale?: string;
  /** translate = 直译；reply = 对话回复草稿 */
  mode?: "translate" | "reply";
  emotion?: string;
  emoji?: "none" | "light" | "rich" | string;
}

export interface TranslateResponse {
  translated: string;
  detectedSource: string;
  charsUsed: number;
  charsRemaining: number;
  latencyMs: number;
}

export interface AppConnector {
  id:
    | "whatsapp"
    | "telegram"
    | "line"
    | "wechat"
    | "signal"
    | "messenger"
    | "facebook"
    | "linkedin"
    | "discord";
  name: string;
  status: "connected" | "disconnected";
  method: "oauth" | "qr";
  connectedAt?: string;
}

export interface Persona {
  id: string;
  name: string;
  description: string;
}

export interface RecentTranslation {
  id: string;
  source: string;
  target: string;
  preview: string;
  at: string;
  chars: number;
}

// -------- normalize server tier --------
/**
 * Map backend plan enums onto workbench Tier.
 * Backend may return: free | starter | intermediate | premium | member | vip | team
 * (also legacy pro/elite). Unknown → free (fail closed).
 */
export function normalizeTier(raw: string | undefined | null): Tier {
  const t = (raw ?? "free").toString().trim().toLowerCase();
  if (!t || t === "free" || t === "trial") return "free";
  if (t === "starter" || t === "basic" || t === "入门" || t === "初级") return "starter";
  if (
    t === "pro" ||
    t === "intermediate" ||
    t === "mid" ||
    t === "plus" ||
    t === "中级"
  ) {
    return "pro";
  }
  if (
    t === "elite" ||
    t === "premium" ||
    t === "vip" ||
    t === "team" ||
    t === "member" ||
    t === "advanced" ||
    t === "高级" ||
    t === "企业"
  ) {
    return "elite";
  }
  return "free";
}

// -------- session / auth --------

const USER_CACHE_KEY = "mgpt.user.cache";

export function getCurrentUser(): User | null {
  if (typeof localStorage === "undefined") return null;
  let raw = localStorage.getItem(USER_CACHE_KEY);
  // Migrate legacy session-scoped cache from older builds.
  if (!raw && typeof sessionStorage !== "undefined") {
    try {
      const s = sessionStorage.getItem(USER_CACHE_KEY);
      if (s) {
        localStorage.setItem(USER_CACHE_KEY, s);
        sessionStorage.removeItem(USER_CACHE_KEY);
        raw = s;
      }
    } catch {}
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

function cacheUser(u: User | null) {
  if (typeof localStorage === "undefined") return;
  if (u) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
  else localStorage.removeItem(USER_CACHE_KEY);
  if (typeof sessionStorage !== "undefined") {
    try { sessionStorage.removeItem(USER_CACHE_KEY); } catch {}
  }
}

function truthyAdminFlag(raw: unknown): boolean {
  // SQLite / some APIs return 1/0 instead of true/false — strict === true fails.
  if (raw === true || raw === 1) return true;
  if (typeof raw === "number" && raw !== 0) return true;
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    return s === "1" || s === "true" || s === "yes";
  }
  return false;
}

function meToUser(me: MeResponse): User {
  const isSub = me.parent_id != null;
  // Prefer user_tier; fall back to plan string (admin PATCH often updates plan)
  const tier = normalizeTier(me.user_tier || me.plan);
  return {
    id: String(me.id),
    email: me.email,
    name: me.email?.split("@")[0] || "User",
    tier,
    isSubAccount: isSub,
    isAdmin: truthyAdminFlag(me.is_admin),
    totpEnabled: truthyAdminFlag(me.totp_enabled),
    emailVerified: truthyAdminFlag(me.email_verified),
  };
}

function planNameFor(tier: Tier): string {
  if (tier === "starter") return "初级会员";
  if (tier === "pro") return "中级会员";
  if (tier === "elite") return "高级 / VIP 会员";
  return "免费版";
}

/** Workbench feature quotas derived from tier when API omits them. */
export function quotasForTier(tier: Tier): {
  personas: number;
  instances: number;
  subAccounts: number;
  dailyMessages: number;
  languagesUnlocked: number;
} {
  const q = quotasForMembershipTier(tier);
  return {
    personas: q.personas,
    instances: q.instances,
    subAccounts: q.subAccounts,
    dailyMessages: q.dailyMessages,
    languagesUnlocked: q.languagesUnlocked,
  };
}

function meToEntitlements(me: MeResponse): Entitlements {
  const tier = normalizeTier(me.user_tier || me.plan);
  const quota = me.character_quota ?? 0;
  const q = quotasForTier(tier);
  return {
    tier,
    planName: me.plan ? String(me.plan) : planNameFor(tier),
    charsIncluded: quota,
    // Backend does not expose "used"; the frontend must not compute or track it.
    charsUsed: 0,
    // Remaining is a display projection of character_quota — do NOT decrement locally.
    charsRemaining: quota,
    renewsAt: "",
    languagesUnlocked: q.languagesUnlocked,
    permanentChars: tier !== "free",
    inheritedFromParent: me.parent_id != null,
    // Feature seats — always filled so 人设 / 账号运营中心 can unlock with tier
    personas: q.personas,
    instances: q.instances,
    subAccounts: q.subAccounts,
    dailyMessages: q.dailyMessages,
  };
}

export async function apiRegister(email: string, password: string, name?: string): Promise<User> {
  // /auth/register returns UserOut — no token. We must sign in afterwards.
  await api.register(email, password, name);
  const login = await api.login(email, password);
  if (!login.access_token) throw new ApiError("注册后登录失败，请手动登录", 0);
  setToken(login.access_token);
  const me = await api.me();
  const u = meToUser(me);
  cacheUser(u);
  return u;
}

export async function apiLogin(
  email: string,
  password: string,
  totpCode?: string,
): Promise<User> {
  const r = await api.login(email, password, totpCode);
  if (!r.access_token) throw new ApiError("登录失败，请稍后再试", 0);
  setToken(r.access_token);
  const me = await api.me();
  const u = meToUser(me);
  cacheUser(u);
  return u;
}


export async function apiLogout(): Promise<void> {
  clearToken();
  cacheUser(null);
}

export async function apiMe(): Promise<User> {
  const me = await api.me();
  const u = meToUser(me);
  cacheUser(u);
  return u;
}

export async function apiEntitlements(_user?: User): Promise<Entitlements> {
  const me = await api.me();
  return meToEntitlements(me);
}

export async function apiHealth() {
  return api.health();
}

// -------- translation --------

const RECENT_KEY = "mgpt.recent";

export function getRecentTranslations(): RecentTranslation[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {
    return [];
  }
}

function pushRecent(entry: RecentTranslation) {
  const list = [entry, ...getRecentTranslations()].slice(0, 20);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignore quota */
  }
}

/** Parse "key=value" lines (or comma-separated) into the glossary object the
 *  backend expects. Empty input → undefined so the field is omitted. */
export function parseGlossary(raw: string | undefined): Record<string, string> | undefined {
  if (!raw) return undefined;
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n|,/)) {
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim();
    if (k && v) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export async function apiTranslate(req: TranslateRequest): Promise<TranslateResponse> {
  if (!req.text.trim()) throw new Error("EMPTY_INPUT");
  const start =
    typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  const glossary =
    typeof req.glossary === "string" ? parseGlossary(req.glossary) : undefined;

  let translated = "";
  let detected = req.source || "auto";

  // Production must never turn an upstream failure into a fake successful
  // translation. Surface the real API error so the user can retry and
  // operators can see the broken channel instead of a "(Mock API)" result.
  const res = await api.translate({
    text: req.text,
    source_language: req.source,
    target_language: req.target,
    tone: normalizeTone(req.tone),
    persona_id: req.personaId,
    persona: req.persona,
    glossary,
    ui_locale: req.uiLocale,
    mode: req.mode === "reply" ? "reply" : "translate",
    emotion: req.emotion?.trim() || undefined,
    emoji: req.emoji,
  });
  translated = res.translated_text;
  detected = res.detected_source_language || req.source || "auto";

  const chars = req.text.length;
  pushRecent({
    id: "t_" + Math.random().toString(36).slice(2, 10),
    source: detected,
    target: req.target,
    preview: req.text.slice(0, 80),
    at: new Date().toISOString(),
    chars,
  });

  let remaining = 0;
  try {
    const me = await api.me();
    remaining = me.character_quota ?? 0;
  } catch {
    /* leave as 0 */
  }

  return {
    translated,
    detectedSource: detected,
    charsUsed: chars,
    charsRemaining: remaining,
    latencyMs: Math.round(
      (typeof performance !== "undefined" && performance.now
        ? performance.now()
        : Date.now()) - start,
    ),
  };
}

// -------- static UI catalogs (no server endpoint yet) --------

export async function apiApps(): Promise<AppConnector[]> {
  return [
    { id: "whatsapp", name: "WhatsApp", status: "disconnected", method: "oauth" },
    { id: "telegram", name: "Telegram", status: "disconnected", method: "oauth" },
    { id: "discord", name: "Discord", status: "disconnected", method: "oauth" },
    { id: "line", name: "LINE", status: "disconnected", method: "qr" },
    { id: "wechat", name: "WeChat", status: "disconnected", method: "qr" },
    { id: "messenger", name: "Messenger", status: "disconnected", method: "oauth" },
  ];
}

export async function apiPersonas(): Promise<Persona[]> {
  return [
    { id: "neutral", name: "Neutral assistant", description: "Faithful translation with no persona coloring." },
    { id: "diplomat", name: "Diplomat", description: "Careful, formal, hedging language." },
    { id: "sales", name: "Sales lead", description: "Warm, persuasive, conversion-focused." },
    { id: "support", name: "Support agent", description: "Empathetic, resolution-first tone." },
    { id: "engineer", name: "Engineer", description: "Precise technical vocabulary, minimal filler." },
    { id: "flirty", name: "Warm friend", description: "Casual, friendly, culturally aware." },
  ];
}
