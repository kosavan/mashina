import { expect, test } from "@playwright/test";
import type { State } from "../src/types";
import { closeDemoSession } from "./demo-session";

test.use({ extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.218" } });
test.afterEach(async ({ page }) => closeDemoSession(page));

test("an oil reminder, a planned replacement and workshop tasks share a single expense", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  await page
    .locator(".sidebar")
    .getByRole("button", { name: "Обслуживание", exact: true })
    .click();
  const panel = page.locator(".service-visits");
  await panel
    .getByLabel("Задача для СТО", { exact: true })
    .fill("Проверить шланг");
  await panel.getByRole("button", { name: "Добавить задачу" }).click();
  await panel.getByRole("checkbox", { name: "Проверить шланг" }).check();
  await panel.getByText("Подготовиться к визиту", { exact: true }).click();
  const prep = panel.locator(".workshop-reference").last();
  await expect(prep).toContainText("Проверить шланг");
  await expect(prep).toContainText("DEMO-FILTER");
  await panel.getByText("Когда меняли?", { exact: true }).click();
  const history = panel.locator(".workshop-reference").first();
  await history.getByRole("searchbox").fill("demo-filter");
  await expect(history).toContainText("Последняя замена");
  await expect(history).toContainText("С момента замены");
  await history.getByRole("searchbox").fill("Замена масла и фильтров");
  await expect(history).toContainText("Упоминания без подтверждения замены");
  await expect(history).toContainText("Нет подтверждённых замен");

  const state = async (): Promise<State> =>
    (await page.request.get("/api/v1/state")).json();
  const before = await state();
  await page.setViewportSize({ width: 360, height: 800 });
  const reminder = page
    .locator(".reminder-card")
    .filter({ hasText: "Замена моторного масла" })
    .first();
  await reminder.getByRole("button", { name: "Записать визит" }).click();
  const dialog = page.getByRole("dialog");
  const picker = dialog.locator(".visit-picker");
  await expect(
    picker.getByRole("checkbox", { name: "Замена моторного масла" }),
  ).toBeChecked();
  await picker.getByRole("checkbox", { name: "Масляный фильтр" }).check();
  await picker.getByRole("checkbox", { name: "Проверить шланг" }).check();
  await expect(picker.locator("summary")).toContainText("3");
  expect(
    await picker.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await dialog.locator("input[name=amount]").fill("289.50");
  await dialog.locator("input[name=odometer]").fill("59130");
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const after = await state();
  const added = after.events.filter(
    (e) => !before.events.some((old) => old.id === e.id),
  );
  expect(added).toHaveLength(1);
  const visit = added[0];
  expect(visit.amount_minor).toBe(28950);
  expect(visit.service_visit?.concern_ids).toHaveLength(1);
  expect(
    after.vehicles.find((v) => v.id === visit.vehicle_id)?.care?.schedules[0]
      .event_ids,
  ).toContain(visit.id);
  expect(
    after.reminders.find((r) => r.visit_history?.event_ids.includes(visit.id))
      ?.due_odometer,
  ).toBe(69130);
  await panel.getByText("Отчёт после ремонта", { exact: true }).click();
  const report = panel.locator(".service-visit-report");
  await expect(report).toContainText("Выполнено за визит");
  await expect(report).toContainText("Масляный фильтр");
  await expect(report).toContainText("Замена моторного масла");
  await expect(report).toContainText("Проверить шланг");
});
