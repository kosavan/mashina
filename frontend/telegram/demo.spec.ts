import { test, expect, type Page } from "@playwright/test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

// Only the Telegram boundary is simulated. Run the deployable endpoint and
// the production Vite output together with Telegram's exact hosting headers.
const sdk = new URL("../../telegram/tests/fake-sdk.js", import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    return name === "sdk"
      ? { shortCircuit: true, url: sdk }
      : next(name, context);
  },
});
const entry = new URL(
  "../../telegram/tgcloud/endpoints/garage.js",
  import.meta.url,
).href;
const { default: garage } = await import(entry);

const fakeWebApp = `
const events = {};
window.mock={
  links:[],back:false,
  emit(name){ for(const fn of events[name]??[])fn(); }
};
window.Telegram={WebApp:{
  initData:'test',initDataUnsafe:{user:{language_code:'ru', id:99999}},
  colorScheme:'dark',safeAreaInset:{top:28,bottom:22},contentSafeAreaInset:{top:42},
  isVersionAtLeast(){return true}, ready(){}, expand(){},
  showConfirm(_message,done){queueMicrotask(()=>done(mock.accept!==false))},
  setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},
  openTelegramLink(url){mock.links.push(url)},openLink(url){mock.links.push(url)},
  onEvent(name,fn){(events[name]??=new Set()).add(fn)},offEvent(name,fn){events[name]?.delete(fn)},
  requestFullscreen(){this.isFullscreen=true;mock.emit('fullscreenChanged')},
  exitFullscreen(){this.isFullscreen=false;mock.emit('fullscreenChanged')},
  BackButton:{show(){mock.back=true},hide(){mock.back=false},onClick(fn){mock.go=fn},offClick(){delete mock.go}},
  Serverless:{call(name,input,cb){window.endpoint(name,input).then(({error,data})=>cb(error,data))}}
}};
`;
type MockWindow = Window & {
  mock: {
    links: string[];
    accept?: boolean;
    go: () => void;
    back: boolean;
    emit: (name: string) => void;
  };
};
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      (url.pathname.startsWith("/api/") && url.pathname !== "/api/garage") ||
      !["127.0.0.1", "telegram.org"].includes(url.hostname)
    )
      errors.push(request.url());
  });
});
test.afterEach(() => expect(errors).toEqual([]));
async function start(page: Page, id: number) {
  const user = { id };
  await page.exposeFunction(
    "endpoint",
    async (name: string, input: unknown) => {
      expect(name).toBe("garage");
      try {
        return { data: await garage(input, { initData: { user } }) };
      } catch (e) {
        return {
          error: { parameters: (e as { parameters: unknown }).parameters },
        };
      }
    },
  );
  await page.route("https://telegram.org/js/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: fakeWebApp }),
  );
  await page.goto("/");
  await expect(page.locator(".vehicle-open")).toHaveCount(2);
  return user;
}
async function quick(page: Page, kind: string) {
  await button(page, "Добавить запись").first().click();
  await page.locator(".quick-actions ." + kind).click();
  await expect(page.locator('[name="description"]')).toBeVisible();
  await expect(page.locator('input[type="file"]:visible')).toHaveCount(0);
}
async function save(page: Page) {
  await page.locator('.form-footer [type="submit"]').click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
const history = (page: Page) =>
  page.locator(".bottom-nav").getByText("История").click();
const totals = (page: Page) =>
  page.locator(".analytics-metrics .metric-value").first();
async function waitForGarageImages(page: Page) {
  // WebKit can cancel decode() while the restored garage replaces an image.
  // Check both current elements on every poll, including after a reload.
  const images = page.locator(".vehicle-cover img");
  await expect(images).toHaveCount(2);
  await expect
    .poll(() =>
      images.evaluateAll((elements) =>
        elements.map((image) =>
          image instanceof HTMLImageElement && image.complete
            ? image.naturalWidth > 0
            : false,
        ),
      ),
    )
    .toEqual([true, true]);
}
async function charts(page: Page) {
  await page.locator(".bottom-nav").getByText("Аналитика").click();
  await button(page, "Всё время").click();
  await expect(
    page.locator(".analytics-chart-grid .recharts-surface").first(),
  ).toBeVisible();
  await expect(totals(page)).toBeVisible();
}
test("mobile shell, Telegram controls, links and both themes", async ({
  page,
}, testInfo) => {
  await start(page, 1001);
  await expect(button(page, "Открыть Volvo XC60")).toBeVisible();
  await expect(button(page, "Открыть Porsche 911")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await waitForGarageImages(page);
  await page.screenshot({ path: testInfo.outputPath("garage.png") });
  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const bars = await page.evaluate(() => [
    document.querySelector(".topbar-right")!.getBoundingClientRect().top,
    innerHeight -
      document.querySelector(".bottom-nav")!.getBoundingClientRect().bottom,
  ]);
  expect(bars[0]).toBeGreaterThanOrEqual(70);
  expect(bars[1]).toBeGreaterThanOrEqual(22);
  await button(page, "На весь экран").click();
  await button(page, "Выйти из полноэкранного режима").click();
  await button(page, "GitHub").click();
  await button(page, "Установить").click();
  await button(page, "Поделиться демо").click();
  const links = await page.evaluate(
    () => (window as unknown as MockWindow).mock.links,
  );
  expect(links.slice(0, 2)).toEqual([
    "https://github.com/kosavan/mashina",
    "https://kosavan.github.io/mashina/ru/#install",
  ]);
  expect(new URL(links[2]).searchParams.get("url")).toBe(
    "https://t.me/ExampleBot?startapp",
  );
  await button(page, "Открыть Volvo XC60").click();
  await expect(page.locator(".vehicle-profile h1")).toHaveText("Volvo XC60");
  await page.evaluate(() => (window as unknown as MockWindow).mock.go());
  await expect(page.locator(".vehicle-open")).toHaveCount(2);
  await button(page, "Добавить запись").click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as MockWindow).mock.back),
    )
    .toBe(true);
  await page.evaluate(() => (window as unknown as MockWindow).mock.go());
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(page, "Сменить тему").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await button(page, "English").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/garage/i);
  await waitForGarageImages(page);
  await page.screenshot({ path: testInfo.outputPath("english.png") });
});
test("expenses, edits, analytics, two accounts in the same webview and reset", async ({
  page,
}, testInfo) => {
  const user = await start(page, 1002);
  await charts(page);
  const number = async () =>
    Number(
      (await totals(page).innerText())
        .replace(/[^0-9,]/g, "")
        .replace(",", "."),
    );
  const before = await number();
  await page.screenshot({ path: testInfo.outputPath("analytics.png") });
  await page.locator(".analytics-chart-grid").first().scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    window.scrollTo(
      0,
      document.querySelector(".analytics-chart-grid")!.getBoundingClientRect()
        .top +
        scrollY -
        80,
    ),
  );
  await page.screenshot({
    path: testInfo.outputPath("charts.png"),
    animations: "disabled",
  });
  await quick(page, "expense");
  await page.locator('[name="amount"]').fill("1245");
  await page.locator('[name="description"]').fill("Тестовая мойка");
  await save(page);
  await expect.poll(number).toBe(before + 1245);
  await history(page);
  await button(page, "Редактировать Тестовая мойка").click();
  await page.locator('[name="amount"]').fill("1450");
  await save(page);
  await charts(page);
  await expect.poll(number).toBe(before + 1450);
  await page
    .getByLabel("Автомобиль аналитики")
    .selectOption({ label: "Porsche 911" });
  await expect.poll(number).toBeLessThan(before);
  user.id = 1003;
  await page.reload();
  await history(page);
  await expect(page.getByText("Тестовая мойка")).toHaveCount(0);
  await quick(page, "expense");
  await page.locator('[name="amount"]').fill("200");
  await page.locator('[name="description"]').fill("Второй гараж");
  await save(page);
  user.id = 1002;
  await page.reload();
  await history(page);
  await expect(page.getByText("Тестовая мойка")).toBeVisible();
  await button(page, "Сбросить демо").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Сбросить демо" })
    .click();
  await expect(page.locator(".vehicle-open")).toHaveCount(2);
  await page.reload();
  await charts(page);
  await expect.poll(number).toBe(before);
  user.id = 1003;
  await page.reload();
  await history(page);
  await expect(page.getByText("Второй гараж")).toBeVisible();
});
test("fill-ups, maintenance, editing old expenses and restoring deletions", async ({
  page,
}) => {
  await start(page, 1004);
  await history(page);
  await button(page, "Редактировать Бережная мойка кузова").first().click();
  await expect(page.locator('[name="odometer"]')).toHaveValue("");
  await page.locator('[name="description"]').fill("Старая мойка");
  await save(page);
  await quick(page, "fuel");
  await page.locator('[name="odometer"]').fill("60000");
  await page.locator(".fuel-amount-fields input").nth(0).fill("40");
  await page.locator(".fuel-amount-fields input").nth(2).fill("65.23");
  await page.locator('[name="full"]').check();
  await page.locator('[name="description"]').fill("Полный бак");
  await save(page);
  await expect(
    page.locator(".event-row").filter({ hasText: "Полный бак" }).first(),
  ).toContainText(/2\s?609,20?/);
  await quick(page, "maintenance");
  await page.locator('[name="amount"]').fill("3500");
  await page.locator('[name="description"]').fill("Замена свечей");
  await save(page);
  await page.reload();
  await history(page);
  await expect(page.getByText("Замена свечей", { exact: true })).toBeVisible();
  await expect(page.getByText("Старая мойка", { exact: true })).toBeVisible();
  await page.getByText("Полный бак", { exact: true }).first().click();
  await page.evaluate(() => {
    (window as unknown as MockWindow).mock.accept = false;
  });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Удалить/ })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as MockWindow).mock.accept = true;
  });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Удалить/ })
    .click();
  await expect(page.getByText("Полный бак", { exact: true })).toHaveCount(0);
  await button(page, "Отменить").click();
  await expect(page.getByText("Полный бак", { exact: true })).toBeVisible();
});
test("outside Telegram an isolated disposable preview needs no network services", async ({
  page,
}) => {
  await page.route("https://telegram.org/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".vehicle-open")).toHaveCount(2);
  await quick(page, "expense");
  await page.locator('[name="amount"]').fill("200");
  await page.locator('[name="description"]').fill("Сеанс");
  await save(page);
  await history(page);
  await expect(page.getByText("Сеанс", { exact: true })).toBeVisible();
  await page.reload();
  await history(page);
  await expect(page.getByText("Сеанс", { exact: true })).toHaveCount(0);
});

test("menu, service tabs, reminders and the second vehicle", async ({
  page,
}, testInfo) => {
  await start(page, 1005);
  await button(page, "Открыть Porsche 911").click();
  await expect(page.locator(".vehicle-profile h1")).toHaveText("Porsche 911");
  await expect(
    page.getByRole("region", { name: "Кузов и повреждения" }),
  ).toBeVisible();
  const visit = async (name: string) => {
    await button(page, "Ещё").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name, exact: true })
      .click();
  };
  await visit("Обслуживание");
  await expect(page.getByRole("tab")).toHaveCount(4);
  await page.getByRole("tab", { name: "Бюджет" }).click();
  await expect(page.locator(".forecast-panel").first()).toBeVisible();
  await visit("Заправки");
  await button(page, "Графики и расход").click();
  await expect(
    page.getByLabel("Автомобиль аналитики").locator("option:checked"),
  ).toHaveText("Porsche 911");
  await visit("Напоминания");
  await expect(page.locator(".reminder-card").first()).toBeVisible();
  await visit("Мой гараж");
  await page.setViewportSize({ width: 1320, height: 1040 });
  await page
    .locator(".vehicle-cover img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    );
  await page.screenshot({ path: testInfo.outputPath("desktop.png") });
});

test("a stale write cannot cross accounts and preserves form input", async ({
  page,
}) => {
  const user = await start(page, 1006);
  await quick(page, "expense");
  await page.locator('[name="amount"]').fill("320");
  await page
    .locator('[name="description"]')
    .fill("Сохранить после повторного входа");
  user.id = 1007;
  await page.locator('.form-footer [type="submit"]').click();
  await expect(page.getByRole("alert")).toContainText("Сеанс истёк");
  await expect(page.locator('[name="amount"]')).toHaveValue("320");
  await page.reload();
  await history(page);
  await expect(page.getByText("Сохранить после повторного входа")).toHaveCount(
    0,
  );
});

// Optional interoperability run with a local copy of the official JS SDK.
// Intercept only the Telegram HTTP boundary. Never send test data externally.
if (process.env.TELEGRAM_SDK_PATH)
  test("official Telegram SDK sends and receives a garage envelope", async ({
    page,
  }) => {
    const sdkSource = readFileSync(process.env.TELEGRAM_SDK_PATH!, "utf8");
    await page.route("https://telegram.org/js/**", (route) =>
      route.fulfill({ contentType: "text/javascript", body: sdkSource }),
    );
    const actions: string[] = [];
    await page.route("**/api/garage", async (route) => {
      const request = route.request();
      expect(request.method()).toBe("POST");
      const input = request.postDataJSON();
      actions.push(input.action);
      const result = await garage(input, { initData: { user: { id: 1008 } } });
      await route.fulfill({ json: { ok: true, result } });
    });
    const hash = new URLSearchParams({
      tgWebAppVersion: "9.5",
      tgWebAppPlatform: "ios",
      tgWebAppData: "query_id=local-test",
    });
    await page.goto("/#" + hash);
    await expect(page.locator(".vehicle-open")).toHaveCount(2);
    await quick(page, "expense");
    await page.locator('[name="amount"]').fill("112");
    await page.locator('[name="description"]').fill("Проверка SDK");
    await save(page);
    await page.reload();
    await history(page);
    await expect(page.getByText("Проверка SDK")).toBeVisible();
    expect(actions).toEqual(["load", "save", "load"]);
  });
