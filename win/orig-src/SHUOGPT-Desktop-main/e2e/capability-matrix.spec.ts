/**
 * Capability list contract — 工作台能力一览（收敛口径，禁止「全栈安全」夸大）.
 *
 * Locks:
 *   - Ordered #01 → #07 title contract (DOM = visual = a11y order).
 *   - #06/#07 marked pending formal Terms (locked badge).
 *   - 375px mobile renders single column.
 *   - 1280px viewport renders 4 columns with 24px gap.
 *
 * Hermetic: no network mocks required — the matrix is public on the landing
 * route ("/") when unauthenticated. Tests never depend on animations.
 */
import { expect, test } from "@playwright/test";

const EXPECTED_TITLES = [
  "会话无痕复制",
  "实时聊天流托管",
  "AI 智能沙盒",
  "多通道安全接入",
  "自备号码底库",
  "链路 / 环境（客户自备）",
  "环境指纹（客户自备）",
] as const;

test.describe("capability matrix", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        window.localStorage.removeItem("mgpt.auth");
        window.localStorage.removeItem("shuogpt.auth");
      } catch {
        /* ignore */
      }
    });
  });

  test("renders 7 cards in the exact #01→#07 order (a11y = DOM = visual)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");

    const grid = page.getByTestId("capability-matrix-grid");
    await expect(grid).toBeVisible();

    const cards = grid.locator('[data-testid^="capability-card-"]');
    await expect(cards).toHaveCount(7);

    for (let i = 0; i < EXPECTED_TITLES.length; i++) {
      const n = i + 1;
      const card = grid.getByTestId(`capability-card-${n}`);
      await expect(card).toBeVisible();
      await expect(card.getByLabel(`能力 ${n}`)).toContainText(EXPECTED_TITLES[i]);
    }

    const domTestIds = await cards.evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid")),
    );
    expect(domTestIds).toEqual([
      "capability-card-1",
      "capability-card-2",
      "capability-card-3",
      "capability-card-4",
      "capability-card-5",
      "capability-card-6",
      "capability-card-7",
    ]);

    await expect(grid.getByTestId("capability-card-6")).toContainText("待正式条款");
    await expect(grid.getByTestId("capability-card-7")).toContainText("待正式条款");
  });

  test("renders a single column at 375px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto("/");

    const grid = page.getByTestId("capability-matrix-grid");
    await expect(grid).toBeVisible();
    const style = await grid.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { cols: cs.gridTemplateColumns, gap: cs.gap || cs.columnGap };
    });
    expect(style.cols.split(" ").length).toBe(1);
  });

  test("renders four columns with 24px gap at 1280px", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");

    const grid = page.getByTestId("capability-matrix-grid");
    await expect(grid).toBeVisible();
    const style = await grid.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { cols: cs.gridTemplateColumns, gap: cs.columnGap || cs.gap };
    });
    expect(style.cols.split(" ").length).toBe(4);
    expect(style.gap).toBe("24px");
  });
});
