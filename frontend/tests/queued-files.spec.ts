import { expect, test, type Page } from "@playwright/test";
import { closeDemoSession } from "./demo-session";

test.use({
  extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.234" },
  serviceWorkers: "block",
});
test.afterEach(async ({ page }) => closeDemoSession(page));

const image = {
  name: "test-event.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYfkAAAAASUVORK5CYII=",
    "base64",
  ),
};

async function state(page: Page) {
  return (await page.request.get("/api/v1/state")).json();
}

async function demo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await expect(page.locator(".vehicle-card").first()).toBeVisible();
}

async function openInbox(page: Page) {
  await expect(page.locator(".vehicle-card").first()).toBeVisible();
  const menu = page
    .locator(".bottom-nav")
    .getByRole("button", { name: "Ещё", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .locator(".sidebar")
    .getByRole("button", { name: "Обслуживание", exact: true })
    .click();
  await page.getByRole("tab", { name: "Чеки", exact: true }).click();
}

test("receipt review creates a fuel log and a maintenance visit with their own photos", async ({
  page,
}) => {
  await demo(page);
  await openInbox(page);
  const before = await state(page);
  for (const kind of ["fuel", "maintenance"]) {
    await page.getByLabel("Добавить фото чека").setInputFiles(image);
    await page
      .getByRole("button", { name: "Проверить чек", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("combobox", { name: "Действие с чеком" })
      .selectOption(kind);
    await dialog.getByLabel("Сумма", { exact: true }).fill("984.13");
    await dialog
      .getByLabel("Описание", { exact: true })
      .fill("Test receipt " + kind);
    if (kind === "fuel") {
      await dialog.getByLabel("Пробег, км", { exact: true }).fill("70000");
      await dialog.getByLabel("Литры", { exact: true }).fill("14.321");
      await dialog.getByLabel("Полный бак", { exact: true }).check();
    }
    await dialog
      .getByRole("button", { name: "Подтвердить", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    const after = await state(page);
    const rows = after.events.filter(
      (e: { description: string }) => e.description === "Test receipt " + kind,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind, amount_minor: 98413 });
    expect(
      after.attachments.filter(
        (a: { event_id: string }) => a.event_id === rows[0].id,
      ),
    ).toHaveLength(1);
  }
  const after = await state(page);
  expect(after.attachments.length).toBe(before.attachments.length + 2);
  expect(after.events.length).toBe(before.events.length + 2);
});

test("offline expense and file resume after a lost upload reply without duplicate writes", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await demo(page);
  await page
    .getByRole("button", { name: "Добавить запись", exact: true })
    .click();
  await page.getByRole("button", { name: /^Расход / }).click();
  const dialog = page.getByRole("dialog");
  const vehicle = dialog.locator("select").first();
  if (!(await vehicle.inputValue())) await vehicle.selectOption({ index: 1 });
  await dialog.locator('[name="amount"]').fill("1234.56");
  const description = "Offline with photo";
  await dialog.locator('[name="description"]').fill(description);
  await context.setOffline(true);
  await dialog.locator('input[name="file"]').setInputFiles(image);
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const pending = page.getByText("Вложения на устройстве · 1");
  await expect(pending).toBeVisible();
  await pending.click();
  await expect(page.getByText(image.name)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();

  // Keep the browser's native multipart stream intact. WebKit strips files
  // from intercepted requests when Playwright forwards them via route.fetch().
  // Simulate a lost reply only after the actual server accepts the upload.
  await page.evaluate(() => {
    const send = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await send(...args);
      if (
        response.ok &&
        response.url.endsWith("/api/v1/receipt-inbox/attach")
      ) {
        await response.arrayBuffer();
        throw new TypeError("Test: upload response lost");
      }
      return response;
    };
  });
  const uploaded = page.waitForResponse((response) =>
    response.url().endsWith("/api/v1/receipt-inbox/attach"),
  );
  await context.setOffline(false);
  expect((await uploaded).ok()).toBe(true);
  await expect(pending).toBeVisible();
  const retry = page.waitForResponse((response) =>
    response.url().endsWith("/api/v1/receipt-inbox/attach"),
  );
  await page.reload();
  expect((await retry).ok()).toBe(true);
  await expect(page.locator(".vehicle-card").first()).toBeVisible();
  await expect(pending).toHaveCount(0);
  const after = await state(page);
  const rows = after.events.filter(
    (e: { description: string }) => e.description === description,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].amount_minor).toBe(123456);
  expect(
    after.attachments.filter(
      (a: { event_id: string }) => a.event_id === rows[0].id,
    ),
  ).toHaveLength(1);
});

test("matching receipt offers attachment without creating another expense", async ({
  page,
}) => {
  await demo(page);
  const before = await state(page);
  const match = before.events.find(
    (e: { amount_minor: number }) => e.amount_minor > 0,
  );
  await openInbox(page);
  await page.getByLabel("Добавить фото чека").setInputFiles(image);
  await page
    .getByRole("button", { name: "Проверить чек", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Автомобиль", exact: true })
    .selectOption(match.vehicle_id);
  await dialog
    .getByLabel("Дата", { exact: true })
    .fill(match.occurred_at.slice(0, 10));
  await dialog
    .getByLabel("Сумма", { exact: true })
    .fill((match.amount_minor / 100).toFixed(2));
  await dialog.getByLabel("Валюта", { exact: true }).fill(match.currency);
  await expect(
    dialog.getByText("Такая сумма уже есть за этот день"),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Прикрепить к записи" })
    .first()
    .click();
  const choice = dialog.getByRole("combobox", {
    name: "Прикрепить к записи",
    exact: true,
  });
  await choice.selectOption(match.id);
  await dialog.getByRole("button", { name: "Продолжить позже" }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await openInbox(page);
  await page
    .getByRole("button", { name: "Проверить чек", exact: true })
    .click();
  await expect(choice).toHaveValue(match.id);
  await dialog.getByRole("button", { name: "Прикрепить к записи" }).click();
  await expect(dialog).toHaveCount(0);
  const after = await state(page);
  expect(after.events).toHaveLength(before.events.length);
  expect(after.attachments).toHaveLength(before.attachments.length + 1);
  expect(
    after.attachments.some(
      (a: { event_id: string; title: string }) =>
        a.event_id === match.id && a.title === image.name,
    ),
  ).toBeTruthy();
});
