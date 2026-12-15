import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { closeDemoSession } from "./demo-session";
test.use({ extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.204" } });
test.afterEach(async ({ page }) => closeDemoSession(page));

test("offline care schedule survives reload and syncs once", async ({
  page,
  context,
}) => {
  const setup = await (await page.request.get("/api/v1/setup")).json();
  const auth = await page.request.post(
    setup.required ? "/api/v1/setup" : "/api/v1/login",
    {
      data: {
        username: "browser-owner",
        password: "browser-test-password",
        bootstrap_token: "browser-test-bootstrap-only",
      },
    },
  );
  expect(auth.ok()).toBeTruthy();
  const session = await auth.json();
  const name = "Offline care " + randomUUID().slice(0, 6);
  for (const [entity, data] of [
    ["settings", { locale: "ru" }],
    ["vehicle", { name }],
  ]) {
    const res = await page.request.post("/api/v1/mutate", {
      headers: { "X-CSRF-Token": session.csrf },
      data: {
        entity,
        data,
        action: "create",
        id: randomUUID(),
        operation_id: randomUUID(),
      },
    });
    expect(res.ok()).toBeTruthy();
  }
  await page.goto("/");
  const open = page.getByRole("button", {
    name: "Открыть " + name,
    exact: true,
  });
  await open.click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  const panel = page.locator(".care-panel");
  await panel.getByRole("button", { name: /Ближайшее ТО/ }).click();
  const dialog = page.getByRole("dialog");
  const click = (name: string) =>
    dialog.getByRole("button", { name, exact: true }).click();
  await click("Добавить");
  await click("Воздушный фильтр");
  await click("Сохранить");
  await expect(dialog.getByRole("article")).toContainText("Воздушный фильтр");
  await page.reload();
  await open.click();
  await panel.getByRole("button", { name: /Ближайшее ТО/ }).click();
  await expect(dialog.getByRole("article")).toContainText("Воздушный фильтр");
  await context.setOffline(false);
  await expect
    .poll(async () => {
      const state = await (await page.request.get("/api/v1/state")).json();
      const car = state.vehicles.find((v: { name: string }) => v.name === name);
      return [car.version, car.care?.schedules?.length];
    })
    .toEqual([2, 1]);
});

test("parts, warranty reminders, diagnosis, workshop handoff and fluid alerts", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  const car = page
    .locator(".vehicle-card")
    .filter({ hasText: "Volvo" })
    .first();
  await car.getByRole("button", { name: /^Открыть/ }).click();
  const panel = page.locator(".care-panel");
  const dialog = page.getByRole("dialog");
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  await panel.getByRole("button", { name: /Установленные детали/ }).click();
  await button("Добавить").click();
  await dialog.getByLabel("Название", { exact: true }).fill("Тестовая деталь");
  await dialog.getByLabel("Позиция установки").fill("A1");
  await expect(
    dialog.getByText("Предыдущая деталь ещё на гарантии"),
  ).toBeVisible();
  await dialog.getByLabel("Позиция установки").fill("A2");
  await dialog.getByLabel("ТО / ремонт").selectOption({ index: 1 });
  await button("Сохранить").click();
  await expect(
    dialog.getByText("Тестовая деталь", { exact: true }),
  ).toBeVisible();
  await button("Закрыть").click();
  await panel.getByRole("button", { name: /Гарантии/ }).click();
  await button("Настроить напоминание").click();
  await expect(button("Настроить напоминание")).toHaveCount(0);
  await button("Закрыть").click();
  await panel.getByRole("button", { name: /Неисправности/ }).click();
  await button("Изменить").click();
  await dialog.getByLabel("Результат диагностики").fill("Осмотр выполнен");
  await button("Сохранить").click();
  await expect(dialog.getByText(/Осмотр выполнен/)).toBeVisible();
  await button("В задачи СТО").click();
  await expect(button("ТО / ремонт")).toBeVisible();
  await button("Закрыть").click();
  await panel.getByRole("button", { name: /Доливки/ }).click();
  await button("Добавить").click();
  await dialog.getByLabel("Название", { exact: true }).fill("Моторное масло");
  await dialog.getByLabel("Объём, мл").fill("600");
  await dialog.getByLabel(/Порог/).fill("50");
  await dialog.getByLabel(/Пробег/).fill("59200");
  await button("Сохранить").click();
  await expect(dialog.getByText("Выше порога")).toBeVisible();
});
test("service schedule and technical passport survive a mobile reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Посмотреть демогараж" }).click();
  const car = page.locator(".vehicle-card").first();
  await car.getByRole("button", { name: /^Открыть/ }).click();
  const panel = page.locator(".care-panel");
  const dialog = page.getByRole("dialog");
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  await panel.getByRole("button", { name: /Ближайшее ТО/ }).click();
  await button("Добавить").click();
  await button("Моторное масло").click();
  await dialog.getByLabel("Название", { exact: true }).fill("Контроль масла");
  await dialog.getByRole("checkbox").first().check();
  await button("Сохранить").click();
  await expect(
    dialog.getByText("Контроль масла", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("progressbar", { name: "Контроль масла" }),
  ).toBeVisible();
  await button("Закрыть").click();
  await panel.getByRole("button", { name: /Технический паспорт/ }).click();
  await button("Добавить").click();
  await button("Аккумулятор").click();
  await dialog.getByLabel("Значение").fill("60 Ah");
  await button("Сохранить").click();
  await expect(dialog.getByText("60 Ah")).toBeVisible();
  await page.reload();
  if (!(await panel.isVisible()))
    await car.getByRole("button", { name: /^Открыть/ }).click();
  await panel.getByRole("button", { name: /Технический паспорт/ }).click();
  await expect(dialog.getByText("60 Ah")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
