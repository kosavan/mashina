import { getLocale } from "../src/i18n";
import type { Snapshot } from "./snapshot";

type Insets = Partial<Record<"top" | "bottom" | "left" | "right", number>>;
type Failure = { type: string; parameters?: { code?: string } };
type WebApp = {
  initData: string;
  initDataUnsafe?: { user?: { language_code?: string } };
  colorScheme: "light" | "dark";
  isVersionAtLeast: (version: string) => boolean;
  isFullscreen?: boolean;
  safeAreaInset?: Insets;
  contentSafeAreaInset?: Insets;
  viewportStableHeight?: number;
  ready(): void;
  expand(): void;
  requestFullscreen(): void;
  exitFullscreen(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setBottomBarColor(color: string): void;
  onEvent(event: string, callback: () => void): void;
  offEvent(event: string, callback: () => void): void;
  BackButton: {
    show(): void;
    hide(): void;
    onClick(fn: () => void): void;
    offClick(fn: () => void): void;
  };
  openLink(url: string): void;
  openTelegramLink(url: string): void;
  HapticFeedback?: { selectionChanged(): void };
  Serverless?: {
    call(
      name: string,
      input: Request,
      callback: (error: Failure | null, data: Reply) => void,
    ): void;
  };
};
declare global {
  interface Window {
    Telegram?: { WebApp: WebApp };
  }
}
type Request =
  | { action: "load" }
  | ({ scope: string; revision: number } & (
      { action: "reset" } | { action: "save"; data: Snapshot }
    ));
export type Reply = {
  revision: number;
  data: Snapshot | null;
  scope: string;
  botUsername?: string;
};
export const telegram = window.Telegram?.WebApp;
export const cloud = Boolean(telegram?.initData);
export const supports = (version: string) =>
  cloud && Boolean(telegram?.isVersionAtLeast?.(version));
export const say = (ru: string, en: string) => (getLocale() === "ru" ? ru : en);

export function call(input: Request): Promise<Reply> {
  const sdk = telegram?.Serverless;
  if (!cloud || !sdk)
    return Promise.reject(
      new Error(
        say(
          "Откройте демо в обновлённом Telegram.",
          "Open the demo in an up-to-date Telegram client.",
        ),
      ),
    );
  return new Promise((resolve, reject) => {
    const failed = () =>
      reject(
        new Error(
          say(
            "Нет ответа от Telegram. Проверьте соединение и повторите.",
            "Telegram did not respond. Check your connection and try again.",
          ),
        ),
      );
    const timer = setTimeout(failed, 12000);
    try {
      sdk.call("garage", input, (error, result) => {
        clearTimeout(timer);
        if (
          !error &&
          Number.isSafeInteger(result?.revision) &&
          result.revision >= 0
        )
          return resolve(result);
        switch (error?.parameters?.code ?? error?.type) {
          case "CONFLICT":
            return reject(
              new Error(
                say(
                  "Гараж изменился на другом устройстве. Откройте демо заново.",
                  "The garage changed on another device. Reopen the demo.",
                ),
              ),
            );
          case "TOO_LARGE":
            return reject(
              new Error(
                say(
                  "В демогараже закончилось место. Сбросьте демо или установите MASHINA.",
                  "The demo garage is full. Reset the demo or install MASHINA.",
                ),
              ),
            );
          case "UNAUTHORIZED":
            return reject(
              new Error(
                say(
                  "Сеанс истёк. Откройте демо заново в Telegram.",
                  "Session expired. Reopen the demo in Telegram.",
                ),
              ),
            );
          default:
            failed();
        }
      });
    } catch {
      clearTimeout(timer);
      failed();
    }
  });
}

export function prepareViewport() {
  if (!cloud || !telegram) return;
  const update = () => {
    const style = document.documentElement.style;
    for (const side of ["top", "bottom", "left", "right"] as const) {
      const inset =
        (telegram.safeAreaInset?.[side] ?? 0) +
        (telegram.contentSafeAreaInset?.[side] ?? 0);
      style.setProperty("--telegram-" + side, Math.max(0, inset) + "px");
    }
    if (telegram.viewportStableHeight)
      style.setProperty(
        "--telegram-height",
        telegram.viewportStableHeight + "px",
      );
  };
  [
    "viewportChanged",
    "safeAreaChanged",
    "contentSafeAreaChanged",
    "fullscreenChanged",
  ].forEach((event) => telegram.onEvent(event, update));
  update();
  telegram.ready();
  telegram.expand();
}
export function paint(theme: "light" | "dark") {
  const background = theme === "light" ? "#f4f6f2" : "#101412";
  document.documentElement.dataset.theme = theme;
  document
    .querySelector("meta[name=theme-color]")
    ?.setAttribute("content", background);
  if (supports("6.9")) telegram?.setHeaderColor(background);
  if (supports("6.1")) telegram?.setBackgroundColor(background);
  if (supports("7.10")) telegram?.setBottomBarColor(background);
}
export function external(url: string) {
  if (supports("6.1") && telegram) telegram.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
export function share(bot?: string) {
  const url =
    bot && /^[a-zA-Z0-9_]+$/.test(bot)
      ? "https://t.me/" + bot + "?startapp"
      : location.origin + "/";
  const text = say(
    "Попробуйте демогараж MASHINA с Volvo XC60 и Porsche 911",
    "Try the MASHINA demo garage with a Volvo XC60 and a Porsche 911",
  );
  const link = "https://t.me/share/url?" + new URLSearchParams({ url, text });
  if (supports("6.1") && telegram) telegram.openTelegramLink(link);
  else external(link);
}
