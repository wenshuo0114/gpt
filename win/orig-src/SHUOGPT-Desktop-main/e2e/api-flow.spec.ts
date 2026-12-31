import { test } from "@playwright/test";
import {
  activateAuthenticatedUser,
  DEFAULT_USER,
  installStandardMocks,
  seedEndpoint,
  TOKEN_KEY,
  USER_CACHE_KEY,
} from "./helpers/mocks";
import {
  expectDiagnosticsDashboard,
  expectDiagnosticsRunCompletes,
  expectEndpointMigrated,
  expectLegacyFetchesRewritten,
  expectNoLiveEgress,
  waitForDiagnosticsLoaded,
} from "./helpers/assertions";

/**
 * SHUOGPT API-flow E2E — hermetic.
 *
 * Mocks live in `./helpers/mocks.ts`; regression assertions live in
 * `./helpers/assertions.ts`. Specs stay declarative — one assertion per
 * invariant — so timing / wording drift between tests is impossible.
 */

let healthHits: string[] = [];

test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: "http://localhost:8081",
        localStorage: [
          { name: TOKEN_KEY, value: "e2e-token" },
          { name: USER_CACHE_KEY, value: JSON.stringify(DEFAULT_USER) },
        ],
      },
    ],
  },
});

test.beforeEach(async ({ page }) => {
  ({ healthHits } = await installStandardMocks(page));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await activateAuthenticatedUser(page);
});

test("legacy endpoints in localStorage cannot override production HTTPS", async ({
  page,
}) => {
  await seedEndpoint(page, "https://api.messiahgpt.de");
  await page.goto("/diagnostics", { waitUntil: "domcontentloaded" });
  await expectEndpointMigrated(page);
});

test("runtime fetch to legacy/HTTP hosts resolves to https://api.shuogpt.com", async ({
  page,
}) => {
  await page.goto("/diagnostics", { waitUntil: "domcontentloaded" });
  await expectLegacyFetchesRewritten(page, healthHits);
  await expectNoLiveEgress(page);
});

test("diagnostics dashboard shows resolved URL and metrics", async ({
  page,
}) => {
  await page.goto("/diagnostics", { waitUntil: "domcontentloaded" });
  await waitForDiagnosticsLoaded(page);
  await expectDiagnosticsDashboard(page);
  await expectDiagnosticsRunCompletes(page);
});
