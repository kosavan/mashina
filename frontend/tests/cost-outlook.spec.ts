import { expect, test } from "@playwright/test";
import { closeDemoSession } from "./demo-session";

test.use({
  viewport: { width: 360, height: 800 },
  extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.218" },
});
test.afterEach(async ({ page }) => closeDemoSession(page));

test("monthly comparison opens source rows and the plan links to the correct budget", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await page
    .getByRole("navigation", { name: "Мобильная навигация" })
    .getByRole("button", { name: "Аналитика", exact: true })
    .click();
  await page.getByText("Что изменилось за месяц", { exact: true }).click();
  await page.locator(".outlook-category > button").first().click();
  await expect(page.locator(".outlook-records").first()).toBeVisible();
  await page.getByText("Ближайшие 90 дней", { exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
  await page.getByRole("button", { name: /^Бюджет · / }).click();
  await expect(
    page.getByRole("tab", { name: "Бюджет", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
});

test("Fuelio review, commit, undo and restore work on a small phone", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await page
    .getByRole("navigation", { name: "Мобильная навигация" })
    .getByRole("button", { name: "Ещё", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Обслуживание", exact: true })
    .click();
  await page.getByRole("tab", { name: "Импорт", exact: true }).click();
  const csv = [
    '"## Vehicle"',
    "Name,TankCount",
    "Compact,1",
    '"## Log"',
    "Data,Odo (mi),Fuel (us gallons),Full,Price (optional),Missed,TankNumber,VolumePrice",
    "2025-01-02,1000,10,1,40.25,0,1,4.025",
    '"## Costs"',
    "CostTitle,Date,Odo,Cost,isTemplate",
    "City,2025-01-10,0,10,0",
  ].join("\n");
  await page
    .getByLabel("Выбрать CSV для проверки", { exact: true })
    .setInputFiles({
      name: "example.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
  await expect(page.getByLabel("Единицы в файле")).toHaveValue("mi_us");
  await page.getByLabel("Валюта по умолчанию", { exact: true }).fill("USD");
  await page
    .getByRole("button", { name: "Проверить строки", exact: true })
    .click();
  await expect(page.locator(".import-summary")).toContainText("50,25");
  await page
    .getByLabel("Я проверил исторические показания пробега выбранных строк")
    .check();
  await page
    .getByRole("button", { name: "Подтвердить импорт · 2", exact: true })
    .click();
  await expect(page.locator(".import-batch")).toContainText("50,25");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
  page.on("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Отменить импорт", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Восстановить импорт", exact: true })
    .click();
  await expect(page.locator(".import-batch")).toContainText("Импортировано");
  const state = await (await page.request.get("/api/v1/state")).json();
  const records = state.events.filter(
    (e: { csv_batch_id?: string }) => e.csv_batch_id,
  );
  expect(records).toHaveLength(2);
  expect(
    records.every(
      (e: { version: number; deleted?: boolean }) =>
        e.version === 3 && !e.deleted,
    ),
  ).toBe(true);
});
