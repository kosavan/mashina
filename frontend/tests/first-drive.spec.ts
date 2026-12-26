import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

test.use({
  viewport: { width: 390, height: 844 },
  extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.221" },
});

// Use a new local account for each scenario, even when other suites populated the server.
async function emptyGarage(page: Page) {
  const request = page.request;
  const setup = await (await request.get("/api/v1/setup")).json();
  const admin = await request.post(
    setup.required ? "/api/v1/setup" : "/api/v1/login",
    {
      data: {
        username: "browser-owner",
        password: "browser-test-password",
        bootstrap_token: "browser-test-bootstrap-only",
      },
    },
  );
  expect(admin.ok()).toBeTruthy();
  const credentials = {
    username: "first-drive-" + randomUUID(),
    password: randomUUID(),
  };
  const created = await request.post("/api/v1/users", {
    headers: { "X-CSRF-Token": (await admin.json()).csrf },
    data: credentials,
  });
  expect(created.ok()).toBeTruthy();
  const login = await request.post("/api/v1/login", { data: credentials });
  expect(login.ok()).toBeTruthy();
  const headers = { "X-CSRF-Token": (await login.json()).csrf };
  const state = await (await request.get("/api/v1/state")).json();
  expect(state.vehicles).toHaveLength(0);
  return headers;
}

async function startExpense(page: Page) {
  await page.goto("/");
  await page.locator(".quick-add-mobile").click();
  await page
    .getByRole("button", { name: "Расход Любая покупка для автомобиля" })
    .click();
  return page.getByRole("dialog");
}

test("the first expense continues after creating a car and saves just once", async ({
  page,
}) => {
  await emptyGarage(page);
  const dialog = await startExpense(page);
  await dialog
    .getByLabel("Название автомобиля", { exact: true })
    .fill("Первый автомобиль");
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(dialog.locator("input[name=amount]")).toBeVisible();
  await expect(dialog.locator("input[name=name]")).toHaveCount(0);
  await dialog.locator("input[name=amount]").fill("312.55");
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const state = await (await page.request.get("/api/v1/state")).json();
  expect(state.vehicles).toHaveLength(1);
  expect(state.events).toHaveLength(1);
  expect(state.events[0]).toMatchObject({
    kind: "expense",
    vehicle_id: state.vehicles[0].id,
    amount_minor: 31255,
  });
});

test("an unrelated attachment arriving during sync preserves an unfinished expense", async ({
  page,
}) => {
  const headers = await emptyGarage(page);
  const id = randomUUID();
  const saved = await page.request.post("/api/v1/mutate", {
    headers,
    data: {
      entity: "vehicle",
      action: "create",
      id,
      operation_id: randomUUID(),
      data: { name: "Семейный автомобиль" },
    },
  });
  expect(saved.ok()).toBeTruthy();
  const dialog = await startExpense(page);
  const amount = dialog.locator("input[name=amount]");
  await amount.fill("312.55");
  await dialog.locator("input[name=description]").fill("Мой черновик");
  const file = await page.request.post("/api/v1/attachments", {
    headers,
    multipart: {
      vehicle_id: id,
      title: "Другая запись",
      file: {
        name: "proof.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 test document"),
      },
    },
  });
  expect(file.ok()).toBeTruthy();
  // Gate the refreshed snapshot until the UI has entered sync, then wait for the full cycle.
  const spinner = page.locator(".sync-badge .spin");
  await page.route(
    "**/api/v1/state",
    async (route) => {
      const response = await route.fetch();
      await expect(spinner).toHaveCount(1);
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const refreshed = page.waitForResponse("**/api/v1/state");
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  expect((await (await refreshed).json()).attachments).toHaveLength(1);
  await expect(spinner).toHaveCount(0);
  await expect(amount).toHaveValue("312.55");
  await expect(dialog.locator("input[name=description]")).toHaveValue(
    "Мой черновик",
  );
  await dialog.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const after = await (await page.request.get("/api/v1/state")).json();
  expect(after.events).toHaveLength(1);
  expect(after.events[0]).toMatchObject({
    vehicle_id: id,
    description: "Мой черновик",
    amount_minor: 31255,
  });
});
