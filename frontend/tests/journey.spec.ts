import { test, expect, type Page } from "@playwright/test";
import { closeDemoSession } from "./demo-session";
import type { State } from "../src/types";

test.use({
  viewport: { width: 390, height: 844 },
  serviceWorkers: "block",
  extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.229" },
});
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await expect(page.locator(".vehicle-card").first()).toBeVisible();
});
test.afterEach(async ({ page }) => closeDemoSession(page));

async function expense(page: Page) {
  await page
    .getByRole("button", { name: "Добавить запись", exact: true })
    .click();
  await page.getByRole("button", { name: /^Расход/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[name=amount]").fill("1234.56");
  await dialog.locator("[name=description]").first().fill("Проверка мойки");
  return dialog;
}
async function count(page: Page) {
  const state: State = await (await page.request.get("/api/v1/state")).json();
  return state.events.filter(
    (e) => e.description === "Проверка мойки" && !e.deleted,
  ).length;
}
test("double tap saves once when the state read after commit fails", async ({
  page,
}) => {
  const sheet = await expense(page);
  let writes = 0;
  page.on("response", (response) => {
    if (response.url().endsWith("/mutate")) writes++;
  });
  await page.route("**/api/v1/state", (route) =>
    writes
      ? route.fulfill({ status: 503, json: { detail: "temporary" } })
      : route.continue(),
  );
  await sheet
    .getByRole("button", { name: "Сохранить", exact: true })
    .dblclick();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText(/Запись принята/)).toBeVisible();
  expect(await count(page)).toBe(1);
  await page.unroute("**/api/v1/state");
  await page.getByRole("button", { name: "Обновить список" }).click();
  await expect(page.getByText(/Запись принята/)).toHaveCount(0);
  expect(writes).toBe(1);
});
test("a lost acknowledgement replays the original IDs and permits a deliberate second expense", async ({
  page,
}) => {
  const ids: string[] = [];
  await page.route("**/api/v1/mutate", async (route) => {
    const data = route.request().postDataJSON();
    ids.push(data.id + "/" + data.operation_id);
    if (ids.length === 1) {
      expect((await route.fetch()).ok()).toBeTruthy();
      await route.fulfill({ status: 504, json: { detail: "temporary" } });
    } else await route.continue();
  });
  const sheet = await expense(page);
  await sheet.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => ids.length).toBeGreaterThanOrEqual(2);
  expect(new Set(ids).size).toBe(1);
  expect(await count(page)).toBe(1);
  await expense(page);
  await sheet.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect.poll(() => count(page)).toBe(2);
  expect(new Set(ids).size).toBe(2);
});
test("Back can keep unsaved fields; search returns to the exact reminder", async ({
  page,
}) => {
  const sheet = await expense(page);
  let asked = false;
  page.once("dialog", async (d) => {
    asked = true;
    await d.dismiss();
  });
  await page.goBack();
  await expect.poll(() => asked).toBe(true);
  await expect(sheet.locator("input[name=amount]")).toHaveValue("1234.56");
  page.once("dialog", (d) => d.accept());
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await page.getByRole("button", { name: "Поиск по гаражу" }).click();
  await page.getByRole("searchbox").fill("масла");
  await page
    .getByRole("button", { name: /^Напоминания ·/ })
    .first()
    .click();
  await page.getByRole("button", { name: "К поиску" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("масла");
});
test("sale report previews the same bytes and discards stale disclosures", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Открыть Volvo XC60" })
    .first()
    .click();
  await page.getByRole("button", { name: "Отчёт для продажи" }).click();
  const sheet = page.getByRole("dialog");
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/sale-report")) requests++;
  });
  await sheet.getByRole("button", { name: "Предпросмотр PDF" }).click();
  const link = sheet.getByRole("link", { name: "Скачать PDF" });
  await expect(link).toBeVisible();
  const sameFile = await link.getAttribute("href");
  expect(sameFile).toMatch(/^blob:/);
  expect(
    await sheet
      .getByRole("link", { name: "Открыть PDF отдельно" })
      .getAttribute("href"),
  ).toBe(sameFile);
  if (await page.evaluate(() => navigator.pdfViewerEnabled === false)) {
    await expect(sheet.locator("iframe")).toHaveCount(0);
    await expect(
      sheet.getByText(/Встроенный просмотр недоступен/),
    ).toBeVisible();
  } else
    expect(await sheet.locator("iframe").getAttribute("src")).toBe(sameFile);
  expect(requests).toBe(1);
  await sheet.getByText("Настроить состав").click();
  await sheet.getByRole("checkbox", { name: /^Финансовые суммы/ }).check();
  await expect(link).toHaveCount(0);
  await sheet.getByRole("button", { name: /Покупателю/ }).click();
  await expect(sheet.getByRole("checkbox", { checked: true })).toHaveCount(0);
});
