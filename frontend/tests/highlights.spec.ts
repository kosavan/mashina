import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { closeDemoSession } from "./demo-session";
test("repeat opens a new expense and keeps the original intact", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await expect(
    page.getByRole("heading", { name: "Мой гараж", exact: true }),
  ).toBeVisible();
  const session = await (await page.request.get("/api/v1/session")).json();
  const state = async () => (await page.request.get("/api/v1/state")).json();
  const car = (await state()).vehicles[0];
  const id = randomUUID();
  const description = "Мойка 121";
  const added = await page.request.post("/api/v1/mutate", {
    headers: { "X-CSRF-Token": session.csrf },
    data: {
      operation_id: randomUUID(),
      id,
      entity: "event",
      action: "create",
      data: {
        kind: "expense",
        vehicle_id: car.id,
        occurred_at: new Date().toISOString().slice(0, 16),
        description,
        category: "Прочее",
        amount: "123.45",
        currency: car.currency,
      },
    },
  });
  expect(added.ok()).toBeTruthy();
  await page.reload();
  await page
    .locator(".event-main")
    .filter({ hasText: description })
    .first()
    .click({ timeout: 6000 });
  await page.getByRole("button", { name: "Повторить расход" }).click();
  const amount = page.locator('input[name="amount"]');
  await expect(amount).toHaveValue(/123\.45/);
  await amount.fill("200");
  await page.locator('form button[type="submit"]').last().click();
  await expect
    .poll(async () =>
      (await state()).events
        .filter((e: { description: string }) => e.description === description)
        .map((e: { id: string; amount_minor: number }) => [
          e.id === id,
          e.amount_minor,
        ])
        .sort(),
    )
    .toEqual([
      [false, 20000],
      [true, 12345],
    ]);
  await page
    .locator(".toast")
    .getByRole("button", { name: "Отменить" })
    .click();
  await expect
    .poll(async () =>
      (await state()).events
        .filter(
          (e: { deleted?: boolean; description: string }) =>
            !e.deleted && e.description === description,
        )
        .map((e: { id: string; amount_minor: number }) => [
          e.id,
          e.amount_minor,
        ]),
    )
    .toEqual([[id, 12345]]);
});
test.afterEach(({ page }) => closeDemoSession(page));
test("highlights hide money by default and export a local card", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await page
    .getByRole("button", { name: "Аналитика", exact: true })
    .first()
    .click();
  await page.setViewportSize({ width: 360, height: 800 });
  const panel = page.locator(".highlights");
  await panel.locator("summary").click();
  const toggle = panel.getByRole("checkbox");
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(panel.locator("canvas")).toHaveAttribute(
    "aria-label",
    /Расходы за период/,
  );
  await toggle.uncheck();
  await expect(panel.locator("canvas")).not.toHaveAttribute(
    "aria-label",
    /Расходы за период/,
  );
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: /PNG/ }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
});
