import { expect, type Page } from "@playwright/test";
import {
  ENDPOINT_KEY,
  LEGACY_HEALTH_TARGETS,
  PROD,
  readEndpoint,
} from "./mocks";

/**
 * Reusable regression assertions.
 *
 * Each helper encapsulates one invariant of the API-hardening contract so
 * specs stay declarative and drift in wording / timeouts is impossible.
 */

/**
 * Wait for all web fonts declared on the page to finish loading.
 *
 * Prevents flaky click/coordinate assertions caused by the FOUT swap from
 * fallback (Arial / system-ui) to our custom stack (Inter Tight, Fraunces,
 * Noto Sans SC, JetBrains Mono). Call inside `test.beforeEach` after
 * `page.goto(...)` and before any interaction that depends on layout.
 */
export async function waitForFonts(
  page: Page,
  { timeout = 5_000 }: { timeout?: number } = {},
): Promise<void> {
  await page.waitForFunction(
    () => (document as Document & { fonts?: FontFaceSet }).fonts?.status === "loaded",
    undefined,
    { timeout },
  );
  await page.evaluate(async () => {
    await (document as Document & { fonts?: FontFaceSet }).fonts?.ready;
  });
}



/** Legacy editable endpoint storage cannot override the displayed site-config API base. */
export async function expectEndpointMigrated(
  page: Page,
  { timeout = 5_000 }: { timeout?: number } = {},
): Promise<void> {
  await expect(page.getByText("Endpoint:")).toBeVisible({ timeout });
  await expect(page.locator(`footer code[title="${PROD}"]`)).toBeVisible();
  await expect(page.locator("footer code").filter({ hasText: "api.messiahgpt.de" })).toHaveCount(0);
  expect(ENDPOINT_KEY).toBe("mgpt.endpoint");
  expect(await readEndpoint(page)).not.toBe(PROD);
}

/**
 * All legacy/HTTP health probes resolve via the fetch rewriter to
 * `${PROD}/health`. Pass the `healthHits` array returned by
 * `installStandardMocks`.
 */
export async function expectLegacyFetchesRewritten(
  page: Page,
  healthHits: string[],
  targets: readonly string[] = LEGACY_HEALTH_TARGETS,
): Promise<void> {
  await page.waitForFunction(() =>
    Boolean((globalThis as Record<string, unknown>).__SHUO_RUNTIME_GUARD__),
  );
  const before = healthHits.length;
  const results = await page.evaluate(async (urls) => {
    const out: number[] = [];
    for (const u of urls) {
      try {
        const r = await fetch(u);
        out.push(r.status);
      } catch {
        out.push(-1);
      }
    }
    return out;
  }, [...targets]);

  expect(results).toEqual(targets.map(() => 200));
  const newHits = healthHits.slice(before);
  expect(newHits.length).toBe(targets.length);
  for (const u of newHits) expect(u.startsWith(`${PROD}/`)).toBe(true);
}

/**
 * Confirms the guard route intercepted at least one call to a non-mocked
 * legacy origin — useful as a negative assertion in specs that shouldn't
 * hit anything outside `${PROD}`.
 */
export async function expectNoLiveEgress(
  page: Page,
  probe = "https://api2.juejuezi.vip/__probe__",
): Promise<void> {
  const status = await page.evaluate(async (u) => {
    try {
      const r = await fetch(u);
      return r.status;
    } catch {
      return -1;
    }
  }, probe);
  // guardRealNetwork fulfils with 599; anything else means egress leaked.
  expect(status).toBe(599);
}

export interface DiagnosticsExpectations {
  api?: string;
  db?: string;
  channels?: string;
  latency?: string;
  rateLimit?: string;
}

/**
 * Wait for the dashboard's first-paint state to settle (`loading` → `ok`
 * or `error`). Prefer this over `page.waitForLoadState('networkidle')`,
 * which is flaky when background polling is present.
 */
export async function waitForDiagnosticsLoaded(
  page: Page,
  { timeout = 10_000 }: { timeout?: number } = {},
): Promise<void> {
  const root = page.getByTestId("diagnostics-dashboard");
  await expect(root).toHaveAttribute("data-loaded", "true", { timeout });
}

/** Diagnostics dashboard shows the resolved URL and the expected metrics. */
export async function expectDiagnosticsDashboard(
  page: Page,
  expected: DiagnosticsExpectations = {},
): Promise<void> {
  const {
    api = "在线",
    db = "正常",
    channels = "7",
    latency = "310 ms",
    rateLimit = "3",
  } = expected;

  await expect(page.getByTestId("diagnostics-url")).toHaveText(
    `/api/shuogpt/health → ${PROD}/health`,
  );
  await expect(page.getByTestId("metric-api")).toContainText(api);
  await expect(page.getByTestId("metric-db")).toContainText(db);
  await expect(page.getByTestId("metric-channels")).toContainText(channels);
  await expect(page.getByTestId("metric-latency")).toContainText(latency);
  await expect(page.getByTestId("metric-rate-limit")).toContainText(rateLimit);
}

/** Trigger a manual diagnostics run and wait for the completion banner. */
export async function expectDiagnosticsRunCompletes(page: Page): Promise<void> {
  await page.getByTestId("diagnostics-run").click();
  await expect(page.getByTestId("diagnostics-status")).toContainText(
    "诊断完成",
  );
}
