import { test, expect } from "@playwright/test";
import { waitForFonts } from "./helpers/assertions";
import { installStandardMocks } from "./helpers/mocks";

/**
 * Cross-theme visual regression.
 *
 * Captures the critical zone of each core route under both the Noir (dark)
 * and Edna Light (light) themes so drift in tokens, placeholders, borders,
 * or CJK/tabular typography surfaces immediately. Snapshots are gated on
 * `document.fonts.ready` to avoid FOUT-induced layout jitter, and standard
 * mocks are installed so the assertion is hermetic.
 */

type Theme = "light" | "dark";

const THEMES: readonly Theme[] = ["dark", "light"] as const;

const PAGES: ReadonlyArray<{ name: string; url: string; selector: string }> = [
  { name: "history", url: "/history", selector: "main" },
  { name: "translate", url: "/translate", selector: "main" },
  { name: "bridge", url: "/bridge", selector: "main" },
];

for (const theme of THEMES) {
  test.describe(`theme visual regression :: ${theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await installStandardMocks(page);
      await page.goto("/");
      await page.evaluate((mode) => {
        const root = document.documentElement;
        root.classList.toggle("dark", mode === "dark");
        try {
          window.localStorage.setItem("mgpt.theme", mode);
        } catch {
          /* ignore private-mode denials */
        }
      }, theme);
    });

    for (const target of PAGES) {
      test(`${target.name} critical zone`, async ({ page }) => {
        await page.goto(target.url);
        await waitForFonts(page);

        const region = page.locator(target.selector).first();
        await expect(region).toBeVisible();

        await expect(region).toHaveScreenshot(
          `${theme}-${target.name}-critical-zone.png`,
          {
            maxDiffPixels: 20,
            threshold: 0.1,
            animations: "disabled",
          },
        );
      });
    }
  });
}
