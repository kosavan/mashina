// Build frontend/ and run a test instance on 127.0.0.1 with a disposable data folder.
// node docs/assets/capture.mjs [port] [--video]   (requires Playwright Chromium, FFmpeg for video)
import assert from "node:assert/strict";
import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(
  new URL("../../frontend/package.json", import.meta.url),
)("@playwright/test");
const assets = fileURLToPath(new URL(".", import.meta.url));
const port = Number(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? 8000,
);
const names = {
  en: ["Explore the demo garage", "My garage", "Analytics"],
  ru: ["Посмотреть демогараж", "Мой гараж", "Аналитика"],
  de: ["Demo-Garage erkunden", "Meine Garage", "Auswertung"],
};

const browser = await chromium.launch();
const button = (parent, name) =>
  parent.getByRole("button", { name, exact: true });

async function ready(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter((img) => img.complete || img.loading !== "lazy")
        .map((img) => img.decode()),
    );
    if (document.documentElement.scrollWidth > innerWidth)
      throw Error("Page overflow");
  });
}

async function capture(locale) {
  const [demo, title, analytics] = names[locale];
  const out = join(assets, locale);
  await mkdir(out, { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 390, height: 875 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  await page.goto("http://127.0.0.1:" + port);
  await page
    .getByLabel("Язык / Language", { exact: true })
    .selectOption(locale);
  await button(page, demo).click();
  await page.getByRole("heading", { name: title, exact: true }).waitFor();
  const session = await (
    await page.request.get(new URL("/api/v1/session", page.url()).href)
  ).json();
  assert.equal(session.demo, true);
  await page.locator(".vehicle-grid").waitFor();
  await ready(page);
  const mobile = await page.screenshot({ animations: "disabled" });

  const cover = await browser.newPage({
    viewport: { width: 1600, height: 840 },
  });
  await cover.goto(new URL("./cover.html?" + locale, import.meta.url).href);
  await cover.locator("img").evaluate(
    (img, src) => {
      img.src = src;
    },
    "data:image/png;base64," + mobile.toString("base64"),
  );
  await ready(cover);
  await cover.screenshot({ path: join(out, "mashina-overview.png") });
  await cover.close();

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator(".sidebar").waitFor();
  await ready(page);
  const shot = { fullPage: true, scale: "css", animations: "disabled" };
  await page.screenshot({ path: join(out, "garage.png"), ...shot });
  await button(page.locator(".sidebar"), analytics).click();
  const select = page.locator(".analytics-filters select").first();
  const volvo = await select
    .locator("option")
    .filter({ hasText: "Volvo XC60" })
    .getAttribute("value");
  await select.selectOption(volvo);
  await page.locator(".recharts-surface").first().waitFor();
  await ready(page);
  await page.screenshot({ path: join(out, "analytics.png"), ...shot });
  if (locale === "en" && process.argv.includes("--video"))
    await video(page, volvo, out);
  await page.request.post(new URL("/api/v1/logout", page.url()).href, {
    headers: { "X-CSRF-Token": session.csrf },
  });
  await page.close();
  console.log(locale + " demo captured");
}

// Record clicks in the same isolated garage. Only the mobile interaction is retained.
async function video(source, volvo, out) {
  const size = { width: 450, height: 800 };
  const page = await browser.newPage({
    storageState: await source.context().storageState(),
    viewport: size,
    isMobile: true,
    hasTouch: true,
    colorScheme: "dark",
    recordVideo: { dir: join(assets, "../../.cache/video"), size },
  });
  page.setDefaultTimeout(5000);
  const recording = page.video();
  await page.goto(source.url());
  await page.locator(".vehicle-grid").waitFor();
  await ready(page);
  const started = Date.now();
  await page.screenshot({
    path: join(assets, "../../.cache/video/poster.png"),
  });

  // The recorder does not show finger taps. Mark the actual target briefly.
  async function tap(target, hold = 850) {
    await target.scrollIntoViewIfNeeded();
    await page.waitForTimeout(hold);
    await target.evaluate((element) => {
      const r = element.getBoundingClientRect();
      const finger = document.createElement("i");
      finger.style.cssText =
        "position:fixed;pointer-events:none;width:40px;height:40px;border-radius:50%;background:#c1ee7970;border:2px solid #ecffcf;z-index:2147483647;";
      finger.style.left = r.left + r.width / 2 - 20 + "px";
      finger.style.top = r.top + r.height / 2 - 20 + "px";
      document.body.append(finger);
      finger.animate(
        [{ transform: "scale(.6)" }, { transform: "scale(1.35)", opacity: 0 }],
        550,
      ).onfinish = () => finger.remove();
    });
    await page.waitForTimeout(200);
    await target.tap();
  }
  await tap(button(page, "Add record"), 1450);
  await tap(page.getByRole("button", { name: /^Fill-up / }));
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Vehicle", exact: true })
    .selectOption(volvo);
  for (const [label, value] of [
    ["Liters", "39"],
    ["Amount, ₽", "2730"],
    ["Odometer, km", "59650"],
  ]) {
    const field = dialog.getByLabel(label, { exact: true });
    await tap(field, 650);
    await field.selectText();
    await field.pressSequentially(value, { delay: 150 });
    await page.waitForTimeout(450);
  }
  await tap(dialog.getByLabel("Full tank", { exact: true }));
  await tap(button(dialog, "Save"), 1250);
  await dialog.waitFor({ state: "hidden", timeout: 5000 });
  await tap(button(page, "Dismiss notification"), 950);
  await tap(button(page.locator(".bottom-nav"), "Analytics"), 480);
  await page.locator(".analytics-filters select").first().selectOption(volvo);
  await page.getByText("Fuel in detail", { exact: true }).waitFor();
  await page.waitForTimeout(1450);
  await page.getByText("Fuel in detail", { exact: true }).evaluate((el) =>
    window.scrollBy({
      top: el.getBoundingClientRect().top - 50,
      behavior: "smooth",
    }),
  );
  await page.waitForTimeout(3700);
  const seconds = (Date.now() - started) / 1000;
  await page.close();

  function convert(...args) {
    const result = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], {
      stdio: "inherit",
      windowsHide: true,
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0);
  }
  convert(
    "-sseof",
    String(-seconds),
    "-i",
    await recording.path(),
    "-an",
    "-vf",
    "setpts=(PTS-STARTPTS)*" +
      20 / seconds +
      ",fps=25,tpad=stop_mode=clone:stop_duration=2",
    "-t",
    "20",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "16",
    "-movflags",
    "+faststart",
    join(out, "fill-up-demo.mp4"),
  );
  convert(
    "-i",
    join(assets, "../../.cache/video/poster.png"),
    "-q:v",
    "88",
    join(out, "fill-up-demo.webp"),
  );
}

try {
  for (const locale in names) await capture(locale);
  // Preserve the original unlocalized image URLs used by older links.
  for (const file of ["analytics.png", "garage.png", "mashina-overview.png"]) {
    const locale = file === "mashina-overview.png" ? "en" : "ru";
    await copyFile(join(assets, locale, file), join(assets, file));
  }
} finally {
  await browser.close();
}
