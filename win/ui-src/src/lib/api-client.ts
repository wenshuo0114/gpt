/**
 * SHUOGPT dual-API client.
 *
 * Lanes (see `api-routing.ts`):
 *   - own_billing  → site-config API host  (充值 / 套餐 / 订单)
 *   - partner_ai   → 上游 AI 通道              (对话 / 翻译)
 *   - own_account  → site-config API host  (登录注册 / me / 管理)
 *
 * All authenticated own-API calls send `Authorization: Bearer <access_token>`.
 * Session is cleared only on 401 from identity endpoints (`/users/me`), not
 * on every 401 (admin/list endpoints often return 401 when unavailable and
 * must not kick the user out of the console).
 * Partner AI uses the server-side SHUOGPT_CHAT_* / XAI key (never exposed to the browser).
 */

import {
  OWN_API_BASE,
  OWN_BROWSER_API_BASE,
  PARTNER_TRANSLATE_BROWSER,
  isPartnerAiPath,
} from "./api-routing";

export const TOKEN_KEY = "shuogpt.access_token";
export const UNAUTH_EVENT = "shuogpt:unauthorized";

/** Canonical own production API base (billing + account). */
export const API_BASE = OWN_API_BASE;
const BROWSER_API_BASE = OWN_BROWSER_API_BASE;
const OWN_API_LABEL = (() => {
  try {
    return new URL(OWN_API_BASE).host;
  } catch {
    return "API 服务";
  }
})();

// ---------- token helpers ----------
// Memory-first: primary storage is a module-scoped variable. We mirror to
// localStorage so a hard refresh or fully closing/reopening the browser keeps
// the session. On 401 the api-client calls `clearToken`, which wipes both
// places, and the global `shuogpt:unauthorized` handler routes back to /auth.

let memoryToken: string | null = null;

function readPersisted(): string | null {
  // Prefer localStorage (survives browser restart). Fall back to sessionStorage
  // to migrate any token written by older builds.
  if (typeof localStorage !== "undefined") {
    try {
      const v = localStorage.getItem(TOKEN_KEY);
      if (v) return v;
    } catch {}
  }
  if (typeof sessionStorage !== "undefined") {
    try {
      const v = sessionStorage.getItem(TOKEN_KEY);
      if (v) {
        // Migrate legacy session-scoped token to persistent storage.
        try { localStorage.setItem(TOKEN_KEY, v); } catch {}
        try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
        return v;
      }
    } catch {}
  }
  return null;
}

export function getToken(): string | null {
  if (memoryToken) return memoryToken;
  const s = readPersisted();
  if (s) memoryToken = s;
  return memoryToken;
}

export function setToken(token: string): void {
  memoryToken = token;
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(TOKEN_KEY, token); } catch {}
  }
  // Clean any stale session copy so the two stores never disagree.
  if (typeof sessionStorage !== "undefined") {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
  }
}

export function clearToken(): void {
  memoryToken = null;
  if (typeof localStorage !== "undefined") {
    try { localStorage.removeItem(TOKEN_KEY); } catch {}
  }
  if (typeof sessionStorage !== "undefined") {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
  }
}

export function isAuthenticated(): boolean {
  return !!getToken();
}

// ---------- locale sync ----------
// The UI locale provider registers a getter here so every API request
// includes the caller's current language. Keeps FastAPI's `detail`
// messages, plan copy, and admin audit strings aligned with the user.
let localeGetter: (() => string | null) | null = null;
export function registerLocaleGetter(fn: () => string | null): void {
  localeGetter = fn;
}
function getLocale(): string | null {
  try { return localeGetter?.() ?? null; } catch { return null; }
}

function emitUnauthorized() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(UNAUTH_EVENT));
}

/**
 * True only when a 401 means the login session itself is dead.
 * Admin/resource 401s must NOT log the user out (they were kicking people
 * out of the console on link / partial-API failures).
 */
function shouldClearSessionOn401(path: string, detail: unknown): boolean {
  const p = path.split("?")[0] || path;
  // Canonical identity probe
  if (p === "/users/me" || p.endsWith("/users/me")) return true;
  // Explicit "token invalid / not authenticated" wording from any path
  const msg = extractDetailString(detail).toLowerCase();
  if (
    /token.*(invalid|expired|revoked)|not authenticated|未登录|登录.*失效|凭证.*无效|unauthorized/i.test(
      msg,
    ) &&
    !/admin|totp|2fa|双重|权限不足|forbidden/i.test(msg)
  ) {
    // Still restrict to identity-ish paths to avoid "Unauthorized" on admin lists
    if (p.startsWith("/auth/") || p === "/users/me") return true;
  }
  return false;
}

// ---------- error type ----------

/** Sub-account / team seat as returned by GET|POST /team/members. */
export interface TeamMemberDto {
  id?: number | string;
  email?: string;
  name?: string | null;
  plan?: string;
  user_tier?: string;
  parent_id?: number | string | null;
  [k: string]: unknown;
}

/** Persona row returned by GET/POST /personas. */
export interface PersonaDto {
  id: string | number;
  name: string;
  description: string;
  [k: string]: unknown;
}

export class ApiError extends Error {
  status: number;
  detail?: unknown;
  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

/**
 * Prefer the server's `detail` verbatim for every non-2xx — the backend
 * already returns human-readable Chinese messages (密钥未配置 / 额度不足 /
 * 会话过期 …). Only fall back to a canned message when the server omits detail.
 * Network / timeout failures use a plain "无法连接 API 服务" style message — the client
 * MUST NOT tell the user to check or change the API address.
 */
function friendlyMessage(status: number, detail: unknown): string {
  const raw = extractDetailString(detail);
  if (raw) {
    // Upstream AI credit exhaustion — keep wording product-neutral.
    if (/credit balance is zero|top up at \/credits/i.test(raw)) {
      return "AI 服务额度已用尽，请联系管理员为内置通道充值后再试";
    }
    return raw;
  }
  if (status === 400) return "请求参数有误，请检查后重试";
  if (status === 401) return "登录状态已失效，请重新登录";
  if (status === 402) return "额度不足，请续费或联系管理员充值 AI 通道";
  if (status === 403) return "当前账号无权访问该功能";
  if (status === 404) return "请求的资源不存在";
  if (status === 409) return "资源状态冲突";
  if (status === 422) return "输入格式不正确";
  if (status === 429) return "请求过于频繁，请稍候再试";
  if (status >= 500) return "服务端暂时不可用，请稍后再试";
  return `请求失败 (HTTP ${status})`;
}

function extractDetailString(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (!detail || typeof detail !== "object") return "";
  const d = detail as Record<string, unknown>;
  // FastAPI may nest: { detail: { detail: "…", code: "persona_quota", … } }
  if (d.detail && typeof d.detail === "object" && !Array.isArray(d.detail)) {
    const nested = extractDetailString(d.detail);
    if (nested) return nested;
  }
  if (typeof d.detail === "string") return d.detail;
  if (Array.isArray(d.detail) && d.detail.length) {
    const first = d.detail[0] as { msg?: unknown };
    if (first && typeof first.msg === "string") return first.msg;
  }
  if (typeof d.message === "string") return d.message;
  if (typeof d.error === "string") return d.error;
  if (d.error && typeof d.error === "object") {
    const e = d.error as Record<string, unknown>;
    if (typeof e.message === "string") return e.message;
  }
  return "";
}

/** Pull structured quota code from 403 bodies (flat or FastAPI-wrapped). */
export function extractQuotaCode(detail: unknown): string | null {
  let cur: unknown = detail;
  for (let i = 0; i < 3; i++) {
    if (!cur || typeof cur !== "object") return null;
    const o = cur as Record<string, unknown>;
    if (typeof o.code === "string" && o.code) return o.code;
    cur = o.detail;
  }
  return null;
}

// ---------- core request ----------

interface RequestOpts {
  method?: string;
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Send without Authorization even when a token exists (login/register). */
  anonymous?: boolean;
}

function baseUrlForPath(_path: string): string {
  // Billing + account share own FastAPI host. Partner AI is handled in
  // resolveRequestUrl (does not use this base).
  if (typeof window !== "undefined") return BROWSER_API_BASE;
  return API_BASE;
}

function resolveRequestUrl(path: string): string {
  if (path === "/translate" || path.startsWith("/translate?")) {
    // 上游 AI 翻译（服务端持有密钥，不暴露给浏览器）
    return PARTNER_TRANSLATE_BROWSER;
  }
  const base = baseUrlForPath(path).replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function apiRequest<T>(path: string, opts: RequestOpts = {}): Promise<T> {
  const { method = "GET", body, timeoutMs = 15_000, signal, anonymous = false } = opts;
  const url = resolveRequestUrl(path);
  const partnerAi = isPartnerAiPath(path);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const loc = getLocale();
  if (loc) {
    // Sync the workbench with the current UI locale via Accept-Language.
    // We intentionally do NOT send X-UI-Locale — the backend's CORS allow-list
    // does not include that header, so preflight fails and the whole request
    // is blocked in the browser (user reported "cannot register").
    // Headers must be ByteString (ASCII/Latin-1). Never put Chinese labels here.
    const tag = String(loc)
      .trim()
      .toLowerCase()
      .replace(/_/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 32);
    if (tag) headers["Accept-Language"] = tag;
  }
  // Server-side partner AI still requires the signed-in SHUOGPT user bearer.
  // The upstream provider key remains server-only and is never sent here.
  if (!anonymous) {
    const token = getToken();
    if (token) {
      let ascii = true;
      for (let i = 0; i < token.length; i++) {
        if (token.charCodeAt(i) > 127) {
          ascii = false;
          break;
        }
      }
      if (ascii) headers["Authorization"] = `Bearer ${token}`;
    }
  }

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (res.status === 401 && !partnerAi) {
      let detail: unknown;
      try {
        detail = await res.json();
      } catch {
        /* ignore */
      }
      // Only identity probes may wipe the session. Other 401s (missing admin
      // routes, step-up, temporary upstream quirks) must not eject the user.
      if (shouldClearSessionOn401(path, detail)) {
        clearToken();
        emitUnauthorized();
      }
      throw new ApiError(friendlyMessage(401, detail), 401, detail);
    }
    if (!res.ok) {
      let detail: unknown;
      try { detail = await res.json(); } catch { /* ignore */ }
      throw new ApiError(friendlyMessage(res.status, detail), res.status, detail);
    }
    const ct = res.headers.get("content-type") ?? "";
    return (ct.includes("application/json") ? await res.json() : (await res.text())) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const host = partnerAi ? "AI 服务" : OWN_API_LABEL;
    if ((err as Error).name === "AbortError") {
      throw new ApiError(`网络请求超时，无法连接 ${host}`, 0);
    }
    throw new ApiError(`无法连接 ${host}，请检查网络后重试`, 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

// ---------- typed endpoints ----------

export type UserTier = "free" | "starter" | "pro" | "elite" | string;

/** Backend UserOut. Sub-account when `parent_id` is not null. */
export interface MeResponse {
  id: number | string;
  parent_id: number | string | null;
  email: string;
  plan: string;
  user_tier: UserTier;
  is_active: boolean;
  character_quota: number;
  contact_quota: number;
  created_at: string;
  email_verified: boolean | number | string;
  totp_enabled: boolean | number | string;
  /** Server-issued admin flag. May be boolean or 0/1 from SQLite JSON. */
  is_admin?: boolean | number | string;
}

// ---------- admin API ----------

export interface AdminSummary {
  total_users: number;
  active_users: number;
  paying_parents: number;
  sub_accounts: number;
  characters_available: number;
  pending_orders: number;
}

export interface AdminUser {
  id: number | string;
  email: string;
  plan: string;
  user_tier: UserTier;
  is_active: boolean;
  is_admin?: boolean;
  parent_id: number | string | null;
  character_quota: number;
  daily_character_limit?: number;
  vip_expires_at?: string | null;
  active_devices?: number;
  created_at?: string;
}

export interface AdminUserListResponse {
  items: AdminUser[];
  total: number;
  offset: number;
  limit: number;
}

export interface AdminUserPatchRequest {
  action_id: string;
  reason: string;
  plan?: string;
  is_active?: boolean;
  character_delta?: number;
  set_daily_character_limit?: boolean;
  daily_character_limit?: number;
  set_vip_expires_at?: boolean;
  vip_expires_at?: string | null;
  /** 6-digit TOTP required by backend for sensitive changes (disable / plan / large delta). */
  step_up_code?: string;
  /** Some backend versions accept this alias instead of step_up_code. */
  admin_totp_code?: string;
}

export interface AdminRevokeDevicesRequest {
  action_id: string;
  reason: string;
  step_up_code?: string;
}

export interface AdminResetPasswordRequest {
  action_id: string;
  reason: string;
  step_up_code: string;
  /** When true, backend generates a temporary password and returns it in the response. */
  generate_temporary?: boolean;
  new_password?: string;
}

export interface AdminResetPasswordResponse {
  ok: true;
  temporary_password?: string;
  expires_at?: string;
}

export interface AdminDeleteUserRequest {
  action_id: string;
  reason: string;
  step_up_code: string;
  /** Client must echo the target email to confirm — server rejects mismatch. */
  confirm_email: string;
}

export interface AdminAuditEntry {
  id: number | string;
  operator_email: string;
  target_email: string;
  action: string;
  reason: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  created_at: string;
}

export interface AdminApp {
  code: string;
  display_name: string;
  official_api_only: boolean;
  max_accounts: number;
  is_enabled: boolean;
  enabled_members: number;
  allocated_accounts: number;
  total_instances: number;
  authorized_instances: number;
}

export interface AdminAppUpsertRequest {
  action_id: string;
  reason: string;
  admin_totp_code: string;
  display_name: string;
  official_api_only?: boolean;
  max_accounts?: number;
  is_enabled?: boolean;
}

export interface AdminInstance {
  id: number;
  owner_id: number;
  owner_email: string;
  app_code: string;
  name: string;
  authorization_status: string;
  last_error: string;
  seat_count: number;
  created_at: string;
  updated_at: string;
}

export interface AdminLog {
  id: number;
  action_id: string;
  actor_id: number;
  actor_email: string;
  target_user_id: number;
  target_email: string;
  action: string;
  reason: string;
  before: unknown;
  after: unknown;
  created_at: string;
}




/** POST /auth/register — UserOut only, no access_token. */
export type RegisterResponse = MeResponse;

/** POST /auth/login — access token pair. */
export interface LoginResponse {
  access_token: string;
  token_type?: string;
}

/** translate = pure MT; reply = draft a conversational answer to the customer message. */
export type TranslateMode = "translate" | "reply";

export interface TranslateApiRequest {
  text: string;
  source_language: string;
  target_language: string;
  /** Free-form 1–200 char style/tone hint. Sent verbatim to the backend. */
  tone?: string;
  /** Free-form key/value glossary map. */
  glossary?: Record<string, string>;
  persona_id?: number;
  /** UI locale of the caller — lets the backend localize detail/detected hints. */
  ui_locale?: string;
  /** Default translate. reply = 对话回复（代客服回一句，不是直译）. */
  mode?: TranslateMode;
  /** Persona key for reply mode: support | sales | friend | formal | … */
  persona?: string;
  /** Emotion intensity free text, e.g. 热情 / 克制 / 共情 */
  emotion?: string;
  /** Emoji policy: none | light | rich */
  emoji?: "none" | "light" | "rich" | string;
}

export interface TranslateApiResponse {
  translated_text: string;
  detected_source_language?: string;
}

export interface PlanDto {
  id: number | string;
  name: string;
  price_cents: number;
  currency: string;
  character_amount: number;
  tier: UserTier;
  tier_duration_days: number;
}

export type ProductChannel = "own_checkout" | "partner_checkout" | "telegram_bot" | "contact_support";
export type ProductStatus = "draft" | "published" | "unpublished" | "sold_out";

export interface PartnerProduct {
  id: string;
  merchant_id: string;
  merchant_name: string;
  category: string;
  name: string;
  subtitle: string;
  description: string;
  tags: string[];
  cover_url: string;
  price_cents: number;
  currency: string;
  price_note: string;
  stock_total: number;
  stock_available: number;
  stock_locked: number;
  channel: ProductChannel;
  external_url: string | null;
  status: ProductStatus;
  sort_order: number;
  featured: boolean;
  badge: string | null;
  updated_at: string;
}

export interface InventoryEvent {
  id: string;
  product_id: string;
  type: string;
  delta_available: number;
  delta_locked: number;
  actor: string;
  reason: string;
  created_at: string;
}

export interface PartnerOrder {
  id: string;
  product_id: string;
  product_name: string;
  merchant_id: string;
  channel: ProductChannel;
  status: string;
  quantity: number;
  amount_cents: number;
  currency: string;
  created_at: string;
  detail?: string;
}

export interface AdminProductsResponse {
  items: PartnerProduct[];
  inventory_events: InventoryEvent[];
  orders: PartnerOrder[];
}

export type PaymentMethod = "STRIPE" | "ALIPAY" | "WECHAT";

export interface OrderCreateRequest {
  plan_id: number | string;
  payment_method: PaymentMethod;
}

export interface OrderResponse {
  /** Primary key — the backend calls this `id`, NOT `order_id`. */
  id: number | string;
  plan_id: number | string;
  payment_method: PaymentMethod | string;
  status: "pending" | "awaiting_payment" | "paid" | "failed" | string;
  created_at?: string;
}

export interface HealthResponse {
  status: "ok" | string;
  /** Optional server-provided extras — safe to omit. */
  version?: string;
  timestamp?: string;
  database?: "ok" | "degraded" | "offline" | string;
  active_channels?: number;
  avg_translation_latency_ms?: number;
  rate_limit_blocks_today?: number;
}

// ---------- endpoint methods ----------

export const api = {
  /**
   * Registers a new account. Backend returns UserOut and does NOT issue a
   * token — callers must call `login` afterwards to obtain access_token.
   */
  register: (email: string, password: string, name?: string) =>
    apiRequest<RegisterResponse>("/auth/register", {
      method: "POST",
      body: name ? { email, password, name } : { email, password },
      anonymous: true,
    }),

  /**
   * POST /auth/login. `totp_code` is optional; supply it only after the API
   * has explicitly asked for it. Never persist the code — it must live for
   * exactly one retry.
   */
  login: (email: string, password: string, totp_code?: string) =>
    apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      body: totp_code ? { email, password, totp_code } : { email, password },
      anonymous: true,
    }),


  me: () => apiRequest<MeResponse>("/users/me"),

  /**
   * Start TOTP enrollment. Backend: POST /auth/2fa/setup
   * Response shape varies — normalize on the client.
   */
  totpSetup: () =>
    apiRequest<{
      secret?: string;
      otpauth_url?: string;
      otpauth_uri?: string;
      qr_uri?: string;
      qr_url?: string;
      provisioning_uri?: string;
      [k: string]: unknown;
    }>("/auth/2fa/setup", { method: "POST", body: {} }),

  /**
   * Confirm TOTP with a 6-digit code from the authenticator app.
   * Backend: POST /auth/2fa/confirm
   */
  totpConfirm: (code: string) =>
    apiRequest<{ ok?: boolean; totp_enabled?: boolean }>("/auth/2fa/confirm", {
      method: "POST",
      body: { code, totp_code: code },
    }),

  /** POST /auth/email/resend — body: { email } */
  emailResend: (email: string) =>
    apiRequest<{ ok?: boolean; detail?: string }>("/auth/email/resend", {
      method: "POST",
      body: { email },
      anonymous: true,
    }),

  /** POST /auth/email/verify — body: { email, code } */
  emailVerify: (email: string, code: string) =>
    apiRequest<{ ok?: boolean; email_verified?: boolean }>("/auth/email/verify", {
      method: "POST",
      body: { email, code },
      anonymous: true,
    }),

  /** 上游 AI 翻译（经 /api/partner/translate）。 */
  translate: (req: TranslateApiRequest) =>
    apiRequest<TranslateApiResponse>("/translate", {
      method: "POST",
      body: req,
      timeoutMs: 55_000,
    }),

  // ---- own_billing · 自有充值 API ----
  listPlans: () => apiRequest<PlanDto[]>("/payments/plans", { anonymous: true }),

  listCatalogProducts: async () => {
    const raw = await apiRequest<{ items?: PartnerProduct[] } | PartnerProduct[]>(
      "/catalog/products",
      { anonymous: true },
    );
    if (Array.isArray(raw)) return raw;
    return Array.isArray(raw?.items) ? raw.items : [];
  },

  createPartnerOrder: (product_id: string, quantity = 1) =>
    apiRequest<PartnerOrder>("/catalog/orders", {
      method: "POST",
      body: { product_id, quantity },
    }),

  createOrder: (req: OrderCreateRequest) =>
    apiRequest<OrderResponse>("/payments/orders", { method: "POST", body: req }),

  getOrder: (orderId: string | number) =>
    apiRequest<OrderResponse>(`/payments/orders/${encodeURIComponent(String(orderId))}`),

  health: () => apiRequest<HealthResponse>("/health", { anonymous: true, timeoutMs: 8_000 }),

  /** Official team seats — list path is `/team/members` (not `/sub-accounts`). */
  listTeamMembers: async () => {
    const raw = await apiRequest<TeamMemberDto[] | { items?: TeamMemberDto[]; members?: TeamMemberDto[] }>(
      "/team/members",
    );
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.items)) return raw.items;
    if (Array.isArray(raw?.members)) return raw.members;
    return [];
  },

  createTeamMember: (body: { email: string; password: string; name?: string }) =>
    apiRequest<TeamMemberDto>("/team/members", { method: "POST", body }),

  listPersonas: async () => {
    const raw = await apiRequest<PersonaDto[] | { items?: PersonaDto[] } | { personas?: PersonaDto[] }>(
      "/personas",
    );
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.items)) return raw.items;
    if (Array.isArray(raw?.personas)) return raw.personas;
    return [];
  },

  createPersona: (body: { name: string; description?: string }) =>
    apiRequest<PersonaDto>("/personas", { method: "POST", body }),

  updatePersona: (id: string | number, body: { name?: string; description?: string }) =>
    apiRequest<PersonaDto>(`/personas/${encodeURIComponent(String(id))}`, {
      method: "PUT",
      body,
    }),

  deletePersona: async (id: string | number) => {
    try {
      return await apiRequest<void>(`/personas/${encodeURIComponent(String(id))}`, {
        method: "DELETE",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return undefined;
      throw err;
    }
  },

  recharge: (userId: number | string, amount: number, chars: number, proof: unknown) =>
    apiRequest<{ ok: true; balance?: number }>("/recharge", {
      method: "POST",
      body: { user_id: userId, amount, chars, proof },
    }),

  addTelegram: (sessionName: string, apiId: number, apiHash: string, proxy?: unknown) =>
    apiRequest<{ ok: true; session_id?: string }>("/multi/tg/add", {
      method: "POST",
      body: { session_name: sessionName, api_id: apiId, api_hash: apiHash, proxy },
    }),

  addWhatsApp: (sessionName: string, proxy?: unknown) =>
    apiRequest<{ ok: true; session_id?: string; qr?: string }>("/multi/wa/add", {
      method: "POST",
      body: { session_name: sessionName, proxy },
    }),

  addSocial: (platform: string, sessionName: string, proxy?: unknown) =>
    apiRequest<{ ok: true; session_id?: string }>("/multi/social/add", {
      method: "POST",
      body: { platform, session_name: sessionName, proxy },
    }),

  // ---- admin ----
  adminSummary: () => apiRequest<AdminSummary>("/admin/summary"),
  adminUsers: async (params: { query?: string; offset?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.query) qs.set("query", params.query);
    if (params.offset != null) qs.set("offset", String(params.offset));
    if (params.limit != null) qs.set("limit", String(params.limit));
    const q = qs.toString();
    const raw = await apiRequest<AdminUserListResponse | AdminUser[]>(
      `/admin/users${q ? `?${q}` : ""}`,
    );
    // Normalize list vs { items, total } shapes from different backend versions.
    if (Array.isArray(raw)) {
      return { items: raw, total: raw.length, offset: params.offset ?? 0, limit: params.limit ?? raw.length };
    }
    const items = Array.isArray(raw?.items) ? raw.items : [];
    return {
      items,
      total: typeof raw?.total === "number" ? raw.total : items.length,
      offset: typeof raw?.offset === "number" ? raw.offset : params.offset ?? 0,
      limit: typeof raw?.limit === "number" ? raw.limit : params.limit ?? items.length,
    };
  },
  adminPatchUser: (id: string | number, body: AdminUserPatchRequest) =>
    apiRequest<AdminUser>(`/admin/users/${encodeURIComponent(String(id))}`, {
      method: "PATCH",
      body,
    }),
  adminRevokeDevices: (id: string | number, body: AdminRevokeDevicesRequest) =>
    apiRequest<{ ok: true; revoked: number }>(
      `/admin/users/${encodeURIComponent(String(id))}/revoke-devices`,
      { method: "POST", body },
    ),
  adminAudit: async (params: { offset?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.offset != null) qs.set("offset", String(params.offset));
    if (params.limit != null) qs.set("limit", String(params.limit));
    const q = qs.toString();
    const raw = await apiRequest<{ items: AdminAuditEntry[]; total: number } | AdminAuditEntry[]>(
      `/admin/audit${q ? `?${q}` : ""}`,
    );
    if (Array.isArray(raw)) return { items: raw, total: raw.length };
    return {
      items: Array.isArray(raw?.items) ? raw.items : [],
      total: typeof raw?.total === "number" ? raw.total : 0,
    };
  },
  adminResetPassword: (id: string | number, body: AdminResetPasswordRequest) =>
    apiRequest<AdminResetPasswordResponse>(
      `/admin/users/${encodeURIComponent(String(id))}/reset-password`,
      { method: "POST", body },
    ),
  adminDeleteUser: (id: string | number, body: AdminDeleteUserRequest) =>
    apiRequest<{ ok: true }>(
      `/admin/users/${encodeURIComponent(String(id))}`,
      { method: "DELETE", body },
    ),

  // ---- admin: software access ----
  adminApps: async () => {
    const raw = await apiRequest<AdminApp[] | { items?: AdminApp[] }>("/admin/apps");
    if (Array.isArray(raw)) return raw;
    return Array.isArray(raw?.items) ? raw.items : [];
  },
  adminAppUpsert: (code: string, body: AdminAppUpsertRequest) =>
    apiRequest<AdminApp>(`/admin/apps/${encodeURIComponent(code)}`, {
      method: "PUT",
      body,
    }),
  adminInstances: async (params: { offset?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.offset != null) qs.set("offset", String(params.offset));
    if (params.limit != null) qs.set("limit", String(params.limit));
    const q = qs.toString();
    const raw = await apiRequest<{ items: AdminInstance[]; total: number } | AdminInstance[]>(
      `/admin/instances${q ? `?${q}` : ""}`,
    );
    if (Array.isArray(raw)) return { items: raw, total: raw.length };
    return {
      items: Array.isArray(raw?.items) ? raw.items : [],
      total: typeof raw?.total === "number" ? raw.total : 0,
    };
  },
  adminLogs: async (params: { offset?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.offset != null) qs.set("offset", String(params.offset));
    if (params.limit != null) qs.set("limit", String(params.limit));
    const q = qs.toString();
    const raw = await apiRequest<{ items: AdminLog[]; total: number } | AdminLog[]>(
      `/admin/logs${q ? `?${q}` : ""}`,
    );
    if (Array.isArray(raw)) return { items: raw, total: raw.length };
    return {
      items: Array.isArray((raw as { items?: AdminLog[] })?.items)
        ? (raw as { items: AdminLog[] }).items
        : [],
      total: typeof (raw as { total?: number })?.total === "number"
        ? (raw as { total: number }).total
        : 0,
    };
  },

  // ---- admin: alliance catalog（关闸写 423；库存运营台已拆，客户端方法仅给以后官方跳转预留）----
  adminProducts: () => apiRequest<AdminProductsResponse>("/admin/products"),
  adminProductCreate: (
    body: Partial<PartnerProduct> & {
      action_id: string;
      reason: string;
      admin_totp_code: string;
      sku?: string;
    },
  ) => apiRequest<PartnerProduct>("/admin/products", { method: "POST", body }),
  adminProductPatch: (
    id: string,
    body: Partial<PartnerProduct> & {
      action_id: string;
      reason: string;
      admin_totp_code: string;
    },
  ) =>
    apiRequest<PartnerProduct>(`/admin/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body,
    }),
  adminProductStock: (
    id: string,
    body: {
      type: "increase" | "decrease" | "restore" | "lock" | "unlock";
      quantity: number;
      reason: string;
      action_id: string;
      admin_totp_code: string;
    },
  ) =>
    apiRequest<PartnerProduct>(`/admin/products/${encodeURIComponent(id)}/stock`, {
      method: "POST",
      body,
    }),
  adminProductPublish: (
    id: string,
    body: { publish: boolean; reason: string; action_id: string; admin_totp_code: string },
  ) =>
    apiRequest<PartnerProduct>(`/admin/products/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      body,
    }),
};
