import { test, expect } from "@playwright/test";
import { closeDemoSession } from "./demo-session";
test.use({
  extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.177" },
  viewport: { width: 360, height: 800 },
});
test.afterEach(({ page }) => closeDemoSession(page));
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await expect(page.locator(".vehicle-card").first()).toBeVisible();
});
test("personal layout, search and system map on a narrow phone", async ({
  page,
}) => {
  await page
    .locator(".garage-tools")
    .getByRole("button", { name: "Настроить" })
    .click();
  await page.getByLabel("Последние события").uncheck();
  await page.locator(".layout-options select").first().selectOption("tires");
  await page.reload();
  await expect(page.locator(".bottom-nav")).toContainText("Шины");
  await expect(page.locator(".recent-panel")).toHaveCount(0);
  const name = await page
    .locator(".vehicle-card")
    .first()
    .getByRole("heading")
    .first()
    .innerText();
  await page.getByRole("button", { name: "Поиск по гаражу" }).click();
  await page.getByRole("searchbox").fill(name);
  await page.locator(".garage-results>button").first().click();
  await page.locator(".systems summary").click();
  await page.locator(".system-map button").nth(2).click();
  await expect(page.locator(".systems h3")).toContainText("Тормоза");
  await expect(page.locator(".system-choice").nth(2)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    await page
      .locator(".systems")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});
test("widget deep link opens one form, voice suggestions require review", async ({
  page,
}) => {
  // A widget launches a fresh WebView. A same-document hash change followed
  // immediately by reload could consume the link before the new page opened.
  await page.goto("about:blank");
  await page.goto("/#fuel");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.locator(".voice-entry summary").click();
  await page
    .locator(".voice-entry input")
    .fill("АЗС Север, 42 литра 2800 рублей пробег 84520");
  await page.getByRole("button", { name: "Перенести в форму" }).click();
  await expect(page.locator(".fuel-amount-grid input").first()).toHaveValue(
    "42",
  );
  await expect(page.locator('input[name="odometer"]')).toHaveValue("84520");
  await expect(page.locator('input[name="station"]')).toHaveValue("Север");
  expect(new URL(page.url()).hash).toBe("");
  await page.reload();
  await expect(page.locator(".vehicle-card").first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("energy comparison uses explicit assumptions", async ({ page }) => {
  await page
    .locator(".bottom-nav")
    .getByRole("button", { name: "Аналитика" })
    .click();
  await page.locator(".highlights>summary").click();
  await page.locator(".highlights details summary").click();
  await page.locator('.highlights input[placeholder="15 000"]').fill("10000");
  for (const [i, v] of ["10", "60", "8", "50"].entries())
    await page.locator(".energy-grid input").nth(i).fill(v);
  await expect(page.locator(".highlights")).toContainText(/20\s?000/);
});
