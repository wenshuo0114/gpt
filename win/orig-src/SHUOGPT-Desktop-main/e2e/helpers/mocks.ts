import type { Page, Route } from "@playwright/test";

/**
 * Reusable hermetic mock helpers for SHUOGPT E2E tests.
 *
 * These helpers centralise all outbound-network interception so individual
 * specs can't drift in timing or ordering. Register the guard first, then
 * layer specific handlers on top (Playwright's `page.route` matches most
 * specific / most recently registered first).
 */

export const PROD = "https://api.shuogpt.com";
export const OWN_BROWSER_HEALTH = "**/api/shuogpt/health**";
export const OWN_BROWSER_ME = "**/api/shuogpt/users/me**";
export const ENDPOINT_KEY = "mgpt.endpoint"; // mirrors app-store.tsx
export const TOKEN_KEY = "shuogpt.access_token";
export const USER_CACHE_KEY = "mgpt.user.cache";
export const DEVICE_TRUST_KEY = "mgpt.device.trust.v1";
export const TOTP_SETUP_KEY = "mgpt.totp.setup.local.v1";

export const LEGACY_HEALTH_TARGETS = [
  "https://api2.juejuezi.vip/health",
  "https://api.juejuezi.vip/health",
  "https://ai.shuogpt.com/health",
  "http://api.shuogpt.com/health",
  "https://api.messiahgpt.de/health",
] as const;

export interface HealthFixture {
  status: "ok" | "offline" | string;
  database: "ok" | "degraded" | "offline" | string;
  active_channels: number;
  avg_translation_latency_ms: number;
  rate_limit_blocks_today: number;
}

export const DEFAULT_HEALTH: HealthFixture = {
  status: "ok",
  database: "ok",
  active_channels: 7,
  avg_translation_latency_ms: 310,
  rate_limit_blocks_today: 3,
};

export const DEFAULT_USER = {
  id: "e2e-user",
  email: "e2e@shuogpt.test",
  name: "E2E User",
  tier: "elite",
  isAdmin: true,
  totpEnabled: true,
  emailVerified: true,
};

export const DEFAULT_ME = {
  id: "e2e-user",
  parent_id: null,
  email: "e2e@shuogpt.test",
  plan: "premium",
  user_tier: "elite",
  is_active: true,
  character_quota: 1_000_000,
  contact_quota: 1_000_000,
  created_at: "2026-07-22T00:00:00Z",
  email_verified: true,
  totp_enabled: true,
  is_admin: true,
};

/** CORS-friendly JSON fulfil payload for cross-origin browser fetches. */
export function jsonCors(body: unknown, status = 200) {
  return {
    status,
    contentType: "application/json",
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
    },
    body: JSON.stringify(body),
  };
}

/**
 * Block any accidental egress to real production domains. Register this
 * FIRST in every spec — more specific `page.route` handlers layered on top
 * still win because Playwright dispatches in reverse registration order.
 */
export async function guardRealNetwork(page: Page): Promise<void> {
  await page.route(
    /^https?:\/\/(?:api|ai|api2)\.(?:shuogpt\.com|juejuezi\.vip|messiahgpt\.de).*/i,
    (route: Route) =>
      route.fulfill(jsonCors({ error: "e2e-guard blocked live egress" }, 599)),
  );
}

/**
 * Mock `${PROD}/health`. Returns an array that accumulates every URL the
 * app actually asked for — assert against it to prove the fetch rewriter
 * collapsed legacy hosts.
 */
export async function mockHealth(page: Page): Promise<string[]> {
  const hits: string[] = [];
  await page.route(`${PROD}/health`, async (route: Route) => {
    hits.push(route.request().url());
    await route.fulfill(jsonCors(DEFAULT_HEALTH));
  });
  return hits;
}

/** Mock same-origin `/api/shuogpt/health` with the default fixture (or overrides). */
export async function mockBrowserHealth(
  page: Page,
  overrides: Partial<HealthFixture> = {},
): Promise<void> {
  const payload: HealthFixture = { ...DEFAULT_HEALTH, ...overrides };
  await page.route(OWN_BROWSER_HEALTH, async (route: Route) => {
    await route.fulfill(jsonCors(payload));
  });
}

/** Mock same-origin `/api/shuogpt/users/me` used by AppStoreProvider hydration. */
export async function mockBrowserMe(page: Page): Promise<void> {
  await page.route(OWN_BROWSER_ME, async (route: Route) => {
    await route.fulfill(jsonCors(DEFAULT_ME));
  });
}

/** Seed a logged-in workbench session before app code runs. */
export async function seedAuthenticatedUser(page: Page): Promise<void> {
  await page.addInitScript(
    ([tokenKey, userKey, user]) => {
      localStorage.setItem(tokenKey, "e2e-token");
      localStorage.setItem(userKey, JSON.stringify(user));
    },
    [TOKEN_KEY, USER_CACHE_KEY, DEFAULT_USER],
  );
}

/** Write the same test session into the already-loaded origin. */
export async function activateAuthenticatedUser(page: Page): Promise<void> {
  await page.evaluate(
    async ([tokenKey, userKey, trustKey, setupKey, user]) => {
      async function sha256Hex(text: string): Promise<string> {
        const data = new TextEncoder().encode(text);
        const buf = await crypto.subtle.digest("SHA-256", data);
        return Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      }
      const parts = [
        navigator.userAgent,
        navigator.language,
        (navigator.languages || []).join(","),
        String(screen.width),
        String(screen.height),
        String(screen.colorDepth),
        String(window.devicePixelRatio || 1),
        Intl.DateTimeFormat().resolvedOptions().timeZone || "",
        String(navigator.hardwareConcurrency || 0),
        String((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0),
        String(navigator.maxTouchPoints || 0),
        String(screen.orientation?.type || ""),
      ];
      const envHash = await sha256Hex(parts.join("|"));
      localStorage.setItem(tokenKey, "e2e-token");
      localStorage.setItem(userKey, JSON.stringify(user));
      localStorage.setItem(
        trustKey,
        JSON.stringify({
          [user.id]: {
            userId: user.id,
            email: user.email,
            envHash,
            verifiedAt: Date.now(),
          },
        }),
      );
      localStorage.setItem(setupKey, JSON.stringify({ [user.id]: Date.now() }));
    },
    [TOKEN_KEY, USER_CACHE_KEY, DEVICE_TRUST_KEY, TOTP_SETUP_KEY, DEFAULT_USER],
  );
}

/** Seed `localStorage[ENDPOINT_KEY]` before any app code runs. */
export async function seedEndpoint(page: Page, value: string): Promise<void> {
  await page.addInitScript(
    ([key, val]) => {
      localStorage.setItem(key, val);
    },
    [ENDPOINT_KEY, value],
  );
}

/** Read `localStorage[ENDPOINT_KEY]` from the page. */
export async function readEndpoint(page: Page): Promise<string | null> {
  return page.evaluate((k) => localStorage.getItem(k), ENDPOINT_KEY);
}

/**
 * Install the full hermetic mock stack (guard + external health + same-origin health) in a
 * deterministic order. Use from `test.beforeEach` when a spec needs the
 * standard baseline; individual tests can still add more routes on top.
 */
export async function installStandardMocks(
  page: Page,
  opts: { health?: Partial<HealthFixture> } = {},
): Promise<{ healthHits: string[] }> {
  await guardRealNetwork(page);
  await seedAuthenticatedUser(page);
  const healthHits = await mockHealth(page);
  await mockBrowserHealth(page, opts.health);
  await mockBrowserMe(page);
  return { healthHits };
}
