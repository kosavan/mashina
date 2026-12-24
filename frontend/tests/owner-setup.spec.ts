import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

// Keep first-run scenarios independent of the suite's shared owner and database.
test.use({ serviceWorkers: "block", reducedMotion: "reduce" });

test("a missing or invalid installer code offers a retry without exposing a registration form", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  let method = "unconfigured";
  await page.route("**/api/v1/setup", async (route) => {
    if (method === "offline") return route.abort();
    return route.fulfill({ json: { required: true, method } });
  });
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Проверить снова" });
  await expect(page.getByRole("status")).toContainText(
    "Код установки ещё не задан.",
  );
  await expect(page.getByRole("status")).toContainText(
    "MASHINA_BOOTSTRAP_TOKEN",
  );
  await expect(
    page.getByRole("button", { name: "Посмотреть демогараж" }),
  ).toBeEnabled();
  await expect(page.locator("form")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  method = "invalid";
  await retry.click();
  await expect(page.getByRole("status")).toContainText(
    "Неверный формат кода установки.",
  );
  await expect(page.locator("form")).toHaveCount(0);
  method = "offline";
  await retry.click();
  await expect(page.getByRole("alert")).toContainText("Сервер недоступен.");
  method = "installer";
  await retry.click();
  await expect(
    page.getByLabel("Имя пользователя", { exact: true }),
  ).toBeFocused();
  await expect(
    page.getByLabel("Одноразовый код установки"),
  ).toHaveAccessibleDescription(/настроек установки/);
});

test("a slow status check cannot submit to login; setup handles retry, throttling and another owner's completion", async ({
  page,
}) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  const attempts = [403, 422, 429, 409];
  const fields: string[][] = [];
  await page.route("**/api/v1/setup", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      await ready;
      return route.fulfill({ json: { required: true, method: "installer" } });
    }
    fields.push(Object.keys(request.postDataJSON()).sort());
    const status = attempts.shift() ?? 500;
    return route.fulfill({
      status,
      json: {
        detail:
          status === 429 ? "Слишком много попыток. Подождите 5 минут." : "",
      },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Подождите…");
  await expect(page.locator("form")).toHaveCount(0);
  release();
  await page.locator(".language-picker select").selectOption("en");
  const user = page.getByLabel("Username", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  const code = page.getByLabel("One-time setup code", { exact: true });
  await expect(code).toHaveAttribute("type", "password");
  await expect(code).toHaveAccessibleDescription(/installation settings/);
  await expect(page.locator(".auth-panel")).not.toContainText(
    ".bootstrap-token",
  );
  await user.fill("new-owner");
  await password.fill(randomUUID());
  await code.fill(randomUUID());
  expect(fields).toHaveLength(0);
  await code.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Check the setup code");
  await expect(code).toBeFocused();
  await expect(user).toHaveValue("new-owner");
  expect(fields).toEqual([
    ["bootstrap_token", "locale", "password", "username"],
  ]);
  const submit = page.getByRole("button", { name: "Create my garage" });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("password must differ");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("Wait 5 minutes");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText(
    "An owner already exists",
  );
  await expect(code).toHaveCount(0);
  await expect(user).toBeFocused();
  await expect(password).toHaveValue("");
  await expect(password).toHaveAttribute("autocomplete", "current-password");
});

test("legacy status and file-based setup retain their local code instructions", async ({
  page,
}) => {
  let method: "file" | undefined;
  await page.route("**/api/v1/setup", (route) =>
    route.fulfill({ json: { required: true, method } }),
  );
  for (const value of [undefined, "file"] as const) {
    method = value;
    await page.goto("/");
    await expect(
      page.getByLabel("Одноразовый код установки"),
    ).toHaveAccessibleDescription(/\.bootstrap-token/);
  }
});
