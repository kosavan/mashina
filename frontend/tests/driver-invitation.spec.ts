import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test.use({ extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.219" } });

test("one-time invitation can be revoked and grants only the chosen vehicle to a new driver", async ({
  page,
  browser,
}) => {
  const request = page.request;
  const setup = await (await request.get("/api/v1/setup")).json();
  const login = await request.post(
    setup.required ? "/api/v1/setup" : "/api/v1/login",
    {
      data: {
        username: "browser-owner",
        password: "browser-test-password",
        bootstrap_token: "browser-test-bootstrap-only",
      },
    },
  );
  expect(login.ok()).toBeTruthy();
  const headers = { "X-CSRF-Token": (await login.json()).csrf };
  const key = randomUUID().slice(0, 8);
  const name = "Семейный автомобиль " + key;
  const car = randomUUID();
  const saved = await request.post("/api/v1/mutate", {
    headers,
    data: {
      operation_id: randomUUID(),
      id: car,
      entity: "vehicle",
      action: "create",
      data: { name },
    },
  });
  expect(saved.ok()).toBeTruthy();
  await page.goto("/");
  await page.getByRole("heading", { name, exact: true }).click();
  await page.getByRole("button", { name: "Доступ", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const create = dialog.getByRole("button", {
    name: "Создать одноразовый код",
  });
  await create.click();
  const field = dialog.getByLabel("Код приглашения");
  await expect(field).toBeVisible();
  await dialog.getByRole("button", { name: "Отозвать код" }).click();
  await expect(field).toHaveCount(0);
  await create.click();
  const code = await field.inputValue();
  const driver = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  try {
    await driver.goto("/");
    await driver
      .getByRole("button", { name: "У меня есть приглашение" })
      .click();
    await driver
      .getByLabel("Имя пользователя", { exact: true })
      .fill("new-driver-" + key);
    await driver
      .getByLabel("Пароль", { exact: true })
      .fill("browser-driver-password");
    await driver.getByLabel("Код приглашения").fill(code);
    await driver.getByRole("button", { name: "Принять приглашение" }).click();
    await expect(
      driver.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    const state = await (await driver.request.get("/api/v1/state")).json();
    expect(state.vehicles).toHaveLength(1);
    expect(state.vehicles[0]).toMatchObject({ id: car, role: "driver" });
    expect(
      await driver.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await driver.close();
  }
});
