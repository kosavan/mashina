import { expect, test } from "@playwright/test";
import { closeDemoSession } from "./demo-session";

test.use({
  extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.210" },
  viewport: { width: 360, height: 800 },
});
test.afterEach(({ page }) => closeDemoSession(page));

test("damage markers match the visible view and monthly expenses support keyboard inspection", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await page.getByRole("button", { name: "Открыть Volvo XC60" }).click();
  const body = page.locator(".body-section");
  for (const [view, title] of [
    ["Слева", "Царапина на двери"],
    ["Спереди", "Скол бампера"],
  ]) {
    await body.getByRole("button", { name: view, exact: true }).click();
    const marker = body.getByRole("button", {
      name: new RegExp("Открыть повреждение: " + title),
    });
    await expect(marker).toHaveText("1");
    const marked = body.locator(".body-issue:has(.body-reference)");
    await expect(marked).toContainText(title);
    await expect(marked.locator(".body-reference")).toHaveText("1");
  }
  await page
    .locator(".bottom-nav")
    .getByRole("button", { name: "Аналитика" })
    .click();
  await page.getByRole("button", { name: "Всё время", exact: true }).click();
  const chart = page.getByRole("application", { name: "Расходы по месяцам" });
  // Focusing scrolls the chart beneath the previous pointer position. Keep hover out of this keyboard test.
  await page.mouse.move(0, 0);
  await chart.focus();
  const month = page.locator(".chart-main .recharts-tooltip-label");
  await expect(month).toBeVisible();
  const first = await month.innerText();
  await chart.press("ArrowRight");
  await expect(month).not.toHaveText(first);
  await chart.press("ArrowLeft");
  await expect(month).toHaveText(first);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
