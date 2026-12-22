import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

describe("private push behavior", () => {
  it("keeps the language across worker restarts and ignores arbitrary remote content", async () => {
    const stored = new Map<string, Response>();
    const shown: NotificationOptions[] = [];
    const dictionaries = { ru: "Напоминание", ar: "تذكير بالصيانة" };
    const code = readFileSync(
      new URL("../public/sw.js", import.meta.url),
      "utf8",
    ).replace("/* LOCALIZED_REMINDERS */ {}", JSON.stringify(dictionaries));
    function worker() {
      const handlers: Record<string, (event: any) => void> = {};
      runInNewContext(code, {
        Response,
        caches: {
          open: async () => ({
            put: async (key: string, value: Response) => stored.set(key, value),
            match: async (key: string) => stored.get(key)?.clone(),
          }),
        },
        self: {
          addEventListener(type: string, handler: (event: any) => void) {
            handlers[type] = handler;
          },
          registration: {
            showNotification(_: string, options: NotificationOptions) {
              shown.push(options);
            },
          },
        },
      });
      return async (type: string, data: object) => {
        let pending: Promise<unknown> = Promise.resolve();
        handlers[type]({
          data,
          waitUntil(task: Promise<unknown>) {
            pending = task;
          },
        });
        await pending;
      };
    }
    await worker()("message", { type: "mashina-locale", locale: "ar" });
    await worker()("message", {
      type: "mashina-locale",
      locale: "constructor",
    });
    await worker()("push", { lang: "ru", body: "SECRET" });
    expect(shown[0]).toMatchObject({
      lang: "ar",
      dir: "rtl",
      body: dictionaries.ar,
    });
    await worker()("message", { type: "mashina-locale", locale: "ru" });
    await worker()("push", { locale: "ar" });
    expect(shown[1]).toMatchObject({
      lang: "ru",
      dir: "ltr",
      body: dictionaries.ru,
    });
  });
  it("ignores private remote payload and external click targets", async () => {
    const handlers: Record<string, (event: any) => void> = {};
    const shown: any[] = [];
    const opened: string[] = [];
    const self = {
      location: { origin: "https://garage.example.com" },
      addEventListener: (type: string, handler: (event: any) => void) => {
        handlers[type] = handler;
      },
      registration: {
        showNotification: async (...args: any[]) => {
          shown.push(args);
        },
      },
      clients: {
        matchAll: async () => [],
        openWindow: async (url: string) => {
          opened.push(url);
        },
      },
    };
    runInNewContext(
      readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"),
      { self, URL },
    );
    let pending: Promise<unknown> = Promise.resolve();
    handlers.push({
      data: {
        json: () => ({
          title: "PRIVATE VIN",
          body: "SECRET",
          url: "https://evil.example.com",
        }),
      },
      waitUntil: (promise: Promise<unknown>) => {
        pending = promise;
      },
    });
    await pending;
    expect(JSON.stringify(shown)).not.toContain("SECRET");
    expect(shown[0][0]).toBe("MASHINA");
    expect(shown[0][1].lang).toBe("ru");
    handlers.notificationclick({
      notification: { close() {}, data: { url: "https://evil.example.com" } },
      waitUntil: (promise: Promise<unknown>) => {
        pending = promise;
      },
    });
    await pending;
    expect(opened).toEqual(["https://garage.example.com/"]);
  });
});
