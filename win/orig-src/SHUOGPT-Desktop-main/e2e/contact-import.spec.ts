import { expect, test } from "@playwright/test";
import {
  activateAuthenticatedUser,
  DEFAULT_USER,
  installStandardMocks,
  TOKEN_KEY,
  USER_CACHE_KEY,
} from "./helpers/mocks";

const NUMBERS_STORAGE_KEY = "shuo.ops.numbers.v1";

test.setTimeout(60_000);

function makePhoneList(count: number): string {
  return Array.from({ length: count }, (_, i) => `+1 (415) 555-${String(i).padStart(4, "0")}`).join(
    "\n",
  );
}

test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: "http://localhost:8081",
        localStorage: [
          { name: TOKEN_KEY, value: "e2e-token" },
          { name: USER_CACHE_KEY, value: JSON.stringify(DEFAULT_USER) },
          { name: NUMBERS_STORAGE_KEY, value: "[]" },
        ],
      },
    ],
  },
});

test.beforeEach(async ({ page }) => {
  await installStandardMocks(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ([tokenKey, userKey, numbersKey, user]) => {
      localStorage.setItem(tokenKey, "e2e-token");
      localStorage.setItem(userKey, JSON.stringify(user));
      localStorage.setItem(numbersKey, "[]");
    },
    [TOKEN_KEY, USER_CACHE_KEY, NUMBERS_STORAGE_KEY, DEFAULT_USER],
  );
  await activateAuthenticatedUser(page);
  await page.reload({ waitUntil: "domcontentloaded" });
});

test("imports contact numbers and paginates beyond the first 100 rows", async ({ page }) => {
  await page.goto("/contact", { waitUntil: "domcontentloaded" });

  await expect(page.getByTestId("contact-archive-panel")).toBeVisible();
  await page.getByTestId("contact-import-textarea").fill(makePhoneList(505));
  await page.getByTestId("contact-import-submit").click();

  await expect(page.getByText("新增 505")).toBeVisible();
  await page.getByTestId("contact-page-size").selectOption("100");

  await expect(page.getByTestId("contact-pagination")).toContainText("第 1 / 6 页");
  await expect(page.getByTestId("contact-pagination")).toContainText("命中 505 条");
  await expect(page.getByTestId("contact-row")).toHaveCount(100);
  await expect(page.getByText("14155550000")).toBeVisible();

  await page.getByTestId("contact-page-next").click();

  await expect(page.getByTestId("contact-pagination")).toContainText("第 2 / 6 页");
  await expect(page.getByTestId("contact-row")).toHaveCount(100);
  await expect(page.getByText("14155550100")).toBeVisible();
});
