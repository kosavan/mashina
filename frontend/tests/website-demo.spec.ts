import { expect, test } from "@playwright/test";
import { existsSync } from "node:fs";

const site = new URL("../../dist-site/", import.meta.url);
test.skip(
  !process.env.CI && !existsSync(site),
  "Build the website first with python tools/build_site.py from the repository root.",
);

test("the public fill-up demo works locally until the visitor chooses GitHub", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route(/^https?:\/\//, async (route) => {
    requests.push(route.request().url());
    await route.fulfill({ contentType: "text/html", body: "" });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(new URL("guides/en/demo.html", site).href);
  const reading = page.locator("#reading");
  const litres = page.locator("#litres");
  const full = page.locator("#full");
  const submit = page.getByRole("button", { name: "Log fill-up" });
  const result = page.getByRole("status");
  const current = page.locator("#current");
  const previous = page.locator("#previous");

  async function checkCycle() {
    await expect(result).toContainText("39 L · 520 km");
    await expect(result).toContainText("7.5 L/100 km");
    await expect(current).toHaveText(/59[,\s]?650 km/);
    await expect(previous).toHaveText(/59[,\s]?650 km/);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }

  await expect(reading).toHaveValue("59650");
  await expect(litres).toHaveValue("39");
  await expect(full).toBeChecked();
  await submit.click();
  await checkCycle();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(result).toBeEmpty();
  await expect(reading).toHaveValue("59650");
  await expect(litres).toHaveValue("39");
  await expect(current).toHaveText(/59[,\s]?130 km/);
  await expect(previous).toHaveText(/59[,\s]?130 km/);

  for (const [km, fuel] of [
    ["59129", "39"],
    ["59330", "0"],
    ["59330", "1.2.3"],
  ]) {
    await reading.fill(km);
    await litres.fill(fuel);
    await submit.click();
    await expect(result).toContainText("Enter a higher whole odometer reading");
    await expect(current).toHaveText(/59[,\s]?130 km/);
  }

  await reading.fill("59330");
  await litres.fill("10,5");
  await full.uncheck();
  await submit.click();
  await expect(result).toContainText("Partial fill");
  await expect(result).not.toContainText("L/100 km");
  await expect(current).toHaveText(/59[,\s]?330 km/);
  await expect(previous).toHaveText(/59[,\s]?130 km/);
  await reading.fill("59650");
  await litres.fill("28.5");
  await full.check();
  await submit.click();
  await checkCycle();

  expect(requests).toEqual([]);
  await page.getByRole("link", { name: "Star on GitHub" }).click();
  await expect(page).toHaveURL("https://github.com/kosavan/mashina");
});

test("the public guides switch languages and recalculate locally on a phone", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route(/^https?:\/\//, async (route) => {
    requests.push(route.request().url());
    await route.abort();
  });
  await page.setViewportSize({ width: 360, height: 800 });

  async function checkLayout() {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }

  await page.goto(new URL("index.html", site).href);
  await checkLayout();
  await page.locator(".locale summary").click();
  await expect(page.locator(".guide-languages a:visible")).toHaveCount(8);
  await page.getByRole("link", { name: "Русский" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await checkLayout();
  await page.locator("header").getByRole("link", { name: "Статьи", exact: true }).click();
  await checkLayout();
  await page.getByRole("link", { name: /Калькулятор расхода топлива/ }).click();
  await checkLayout();
  const result = page.getByRole("status");
  await expect(result).toContainText("7,5 л/100 км");
  await page.getByRole("spinbutton", { name: "Расстояние" }).fill("0");
  await page.getByRole("button", { name: "Рассчитать" }).click();
  await expect(result).toContainText("Введите положительные числа");
  await page.locator("summary").click();
  await page.getByRole("link", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("combobox").selectOption("mi");
  await expect(result).toBeEmpty();
  await page.getByRole("button", { name: "Calculate" }).click();
  await expect(result).toContainText("4.66 L/100 km");
  await checkLayout();
  expect(requests).toEqual([]);
});

test("every home page keeps the chosen language in the browser demo", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const language of ["en", "ru", "de", "fr", "es", "ar", "hi", "zh-Hans"]) {
    await page.goto(new URL("index.html", site).href);
    await page.locator(".locale summary").click();
    await page.locator(`.guide-languages a[lang="${language}"]`).click();
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    if (language === "ar") await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator(".hero-car").click();
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await page.locator("#fill-up button[type=submit]").click();
    const result = page.locator("#result");
    const litre = await result.getAttribute("data-litre");
    const km = await result.getAttribute("data-km");
    expect(litre && km).toBeTruthy();
    await expect(result.locator("strong")).toContainText(`${litre}/100 ${km}`);
  }
});
