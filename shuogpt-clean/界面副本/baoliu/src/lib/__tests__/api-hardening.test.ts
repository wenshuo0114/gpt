/**
 * Production API client hardening tests.
 *
 * Verifies the FastAPI contract:
 *   - /auth/register returns UserOut only (no token); apiRegister must
 *     call /auth/login afterwards to obtain access_token.
 *   - /translate request uses source_language/target_language/persona_id
 *     and a glossary OBJECT (not a string).
 *   - /payments/plans returns id/name/price_cents/currency/character_amount/tier.
 *   - /payments/orders POST body carries only plan_id + payment_method
 *     (STRIPE/ALIPAY/WECHAT); response primary key is `id`.
 *   - 401 clears session and emits UNAUTH_EVENT.
 *   - Top-up flow does NOT locally credit character quota.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  api,
  TOKEN_KEY,
  UNAUTH_EVENT,
  setToken,
  clearToken,
  getToken,
  ApiError,
  type MeResponse,
} from "@/lib/api-client";
import { apiRegister, apiTranslate, parseGlossary } from "@/lib/mock-api";
import { submitOrder, findOrder } from "@/lib/topup-orders";

interface FetchCall { url: string; init?: RequestInit }

function mockFetchSequence(responses: Array<{ status: number; body: unknown }>) {
  const calls: FetchCall[] = [];
  let i = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: typeof input === "string" ? input : input.toString(), init });
      const r = responses[Math.min(i, responses.length - 1)];
      i += 1;
      return new Response(JSON.stringify(r.body), {
        status: r.status,
        headers: { "content-type": "application/json" },
      });
    },
  );
  return calls;
}

function meFixture(over: Partial<MeResponse> = {}): MeResponse {
  return {
    id: 1,
    parent_id: null,
    email: "a@b.com",
    plan: "Free · 免费版",
    user_tier: "free",
    is_active: true,
    character_quota: 300,
    contact_quota: 0,
    created_at: "2026-01-01T00:00:00Z",
    email_verified: false,
    totp_enabled: false,
    ...over,
  };
}

describe("api-client: register → login handshake", () => {
  beforeEach(() => { sessionStorage.clear(); clearToken(); });
  afterEach(() => { clearToken(); vi.restoreAllMocks(); });

  it("register returns UserOut with no token; apiRegister then logs in", async () => {
    const calls = mockFetchSequence([
      { status: 200, body: meFixture() },                        // /auth/register → UserOut
      { status: 200, body: { access_token: "tkn", token_type: "bearer" } }, // /auth/login
      { status: 200, body: meFixture() },                        // /users/me
    ]);
    await apiRegister("a@b.com", "password!!");
    expect(calls[0].url).toMatch(/\/auth\/register$/);
    expect(calls[1].url).toMatch(/\/auth\/login$/);
    expect(calls[2].url).toMatch(/\/users\/me$/);
    // Register body carries no token expectation.
    const regBody = JSON.parse(String(calls[0].init?.body ?? "{}"));
    expect(regBody).toEqual({ email: "a@b.com", password: "password!!" });
    expect(getToken()).toBe("tkn");
  });
});

describe("api-client: /translate contract", () => {
  beforeEach(() => { sessionStorage.clear(); setToken("t"); });
  afterEach(() => { clearToken(); vi.restoreAllMocks(); });

  it("sends source_language/target_language/persona_id and glossary object", async () => {
    const calls = mockFetchSequence([
      { status: 200, body: { translated_text: "hello", detected_source_language: "zh" } },
      { status: 200, body: meFixture({ character_quota: 250 }) },
    ]);
    const res = await apiTranslate({
      text: "你好",
      source: "zh",
      target: "en",
      tone: "neutral",
      personaId: 7,
      glossary: "GDPR=General Data Protection Regulation",
    });
    const body = JSON.parse(String(calls[0].init?.body ?? "{}"));
    expect(body.source_language).toBe("zh");
    expect(body.target_language).toBe("en");
    expect(body.persona_id).toBe(7);
    expect(body.glossary).toEqual({ GDPR: "General Data Protection Regulation" });
    expect(body).not.toHaveProperty("source_lang");
    expect(body).not.toHaveProperty("target_lang");
    expect(res.translated).toBe("hello");
    expect(res.detectedSource).toBe("zh");
    // Remaining derived from /users/me character_quota, not the translate response.
    expect(res.charsRemaining).toBe(250);
  });

  it("parseGlossary maps k=v lines to object and drops empties", () => {
    expect(parseGlossary("a=1\nb=2")).toEqual({ a: "1", b: "2" });
    expect(parseGlossary("")).toBeUndefined();
    expect(parseGlossary("bad-line")).toBeUndefined();
  });
});

describe("api-client: /payments/plans + /payments/orders contract", () => {
  beforeEach(() => { sessionStorage.clear(); setToken("t"); });
  afterEach(() => { clearToken(); vi.restoreAllMocks(); });

  it("plans expose price_cents / character_amount / tier fields", async () => {
    mockFetchSequence([
      {
        status: 200,
        body: [
          { id: 2, name: "Starter", price_cents: 2000, currency: "USD",
            character_amount: 500_000, tier: "starter", tier_duration_days: 30 },
        ],
      },
    ]);
    const plans = await api.listPlans();
    expect(plans[0]).toMatchObject({
      id: 2, price_cents: 2000, currency: "USD",
      character_amount: 500_000, tier: "starter", tier_duration_days: 30,
    });
  });

  it("createOrder only sends plan_id + payment_method and returns `id` as primary key", async () => {
    const calls = mockFetchSequence([
      { status: 200, body: { id: 42, plan_id: 2, payment_method: "STRIPE", status: "pending" } },
    ]);
    const order = await api.createOrder({ plan_id: 2, payment_method: "STRIPE" });
    const body = JSON.parse(String(calls[0].init?.body ?? "{}"));
    expect(Object.keys(body).sort()).toEqual(["payment_method", "plan_id"]);
    expect(body).not.toHaveProperty("amount");
    expect(body).not.toHaveProperty("price");
    expect(order.id).toBe(42);
    // Ensure the old shape is gone: primary key is `id`, not `order_id`.
    expect((order as unknown as { order_id?: unknown }).order_id).toBeUndefined();
  });
});

describe("api-client: /health returns { status: 'ok' }", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());
  it("parses the minimal health payload", async () => {
    mockFetchSequence([{ status: 200, body: { status: "ok" } }]);
    const h = await api.health();
    expect(h.status).toBe("ok");
  });
});

describe("api-client: 401 clears session and dispatches UNAUTH_EVENT", () => {
  beforeEach(() => { sessionStorage.clear(); setToken("expired"); });
  afterEach(() => { clearToken(); vi.restoreAllMocks(); });

  it("throws ApiError, clears token, and fires shuogpt:unauthorized", async () => {
    mockFetchSequence([{ status: 401, body: { detail: "Unauthorized" } }]);
    const spy = vi.fn();
    window.addEventListener(UNAUTH_EVENT, spy);
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(getToken()).toBeNull();
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTH_EVENT, spy);
  });
});

describe("api-client: protected call without token has no Authorization", () => {
  beforeEach(() => { sessionStorage.clear(); clearToken(); });
  afterEach(() => vi.restoreAllMocks());

  it("does not attach Authorization when token is missing", async () => {
    const calls = mockFetchSequence([{ status: 200, body: meFixture() }]);
    await api.me();
    const headers = new Headers(calls[0].init?.headers as HeadersInit);
    expect(headers.get("Authorization")).toBeNull();
  });
});

describe("topup-orders: never credits characters locally", () => {
  beforeEach(() => window.localStorage.clear());

  it("submits an order in a non-credited state without charactersCredited", () => {
    const order = submitOrder({
      txid: "0x" + "a".repeat(64),
      chain: "eth" as never,
      amount: "50 USDT",
    });
    expect(order.status).not.toBe("credited");
    expect(order.charactersCredited).toBeUndefined();
  });

  it("re-reading the order still shows no local credit and no auto-progress", async () => {
    const txid = "0x" + "b".repeat(64);
    submitOrder({ txid, chain: "eth" as never, amount: "10 USDT" });
    await new Promise((r) => setTimeout(r, 50));
    const found = findOrder(txid);
    expect(found?.charactersCredited).toBeUndefined();
    expect(found?.status).not.toBe("credited");
  });
});
