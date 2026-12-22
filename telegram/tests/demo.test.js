import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

// Run the actual entry points. Redirect only Telegram's virtual SDK module.
const sdk = new URL("./fake-sdk.js", import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    return name === "sdk"
      ? { shortCircuit: true, url: sdk }
      : next(name, context);
  },
});
const { api, cache, kv, EndpointError } = await import("./fake-sdk.js");
const { default: garage } = await import("../tgcloud/endpoints/garage.js");
const { default: message } = await import("../tgcloud/handlers/message.js");

const user = (id) => ({ initData: { user: { id } } });
const one = user(11);
const two = user(22);
const load = (ctx = one) => garage({ action: "load" }, ctx);
const data = {
  format: 1,
  day: "2026-12-22",
  changes: {
    events: [{ id: "demo", version: 1, description: "ТО 🚗", odometer: null }],
  },
  locale: "ru",
  theme: "dark",
};
const save = { action: "save", scope: "11", revision: 0, data };
const reset = { action: "reset", scope: "11", revision: 1 };
const error = (code) => (e) =>
  e instanceof EndpointError && e.parameters.code === code;

beforeEach(() => {
  cache.clear();
  kv.clear();
});

test("the verified user selects the only readable and writable garage", async () => {
  for (const ctx of [undefined, {}, user("11"), user(0), user(-1), user(1.5)]) {
    await assert.rejects(garage(save, ctx), error("UNAUTHORIZED"));
    await assert.rejects(
      garage({ action: "load", user: { id: 11 } }, ctx),
      error("UNAUTHORIZED"),
    );
  }
  assert.deepEqual(await load(), {
    revision: 0,
    data: null,
    botUsername: "ExampleBot",
    scope: "11",
  });
  assert.deepEqual(await garage(save, one), { revision: 1 });
  assert.deepEqual((await load()).data, data);
  const second = await garage({ action: "load", scope: "11", userId: 11 }, two);
  assert.equal(second.scope, "22");
  assert.equal(second.data, null);
  await assert.rejects(garage(save, two), error("UNAUTHORIZED"));
  await assert.rejects(garage(reset, two), error("UNAUTHORIZED"));
  assert.deepEqual((await load()).data, data);
});

test("retries are idempotent and a reset clears only that user, preserving the revision", async () => {
  await garage(save, one);
  await garage({ ...save, scope: "22" }, two);
  assert.deepEqual(await garage(save, one), { revision: 1 });
  assert.deepEqual(await garage(reset, one), { revision: 2 });
  assert.deepEqual(await garage(reset, one), { revision: 2 });
  assert.deepEqual((await load(two)).data, data);
  assert.equal((await load()).data, null);
  await assert.rejects(garage(save, one), error("CONFLICT"));
  await assert.rejects(
    garage({ ...save, revision: 1 }, one),
    error("CONFLICT"),
  );
  assert.deepEqual(await garage({ ...save, revision: 2 }, one), {
    revision: 3,
  });
  await assert.rejects(garage(reset, one), error("CONFLICT"));
});

test("concurrent writers cannot clobber first or subsequent saves", async () => {
  for (const revision of [0, 1]) {
    const calls = ["ru", "en"].map((locale) =>
      garage({ ...save, revision, data: { ...data, locale } }, one),
    );
    const results = await Promise.allSettled(calls);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.ok(
      error("CONFLICT")(results.find((r) => r.status === "rejected").reason),
    );
    const stored = await load();
    assert.equal(stored.revision, revision + 1);
    assert.equal(
      stored.data.locale,
      results[0].status === "fulfilled" ? "ru" : "en",
    );
  }
});

test("a lagging read cannot lose changes or revert a reset", async (t) => {
  await garage(save, one);
  const fresh = kv.get;
  const stale = await fresh("mashina:garage:11");
  t.mock.method(kv, "get", async (key, options) =>
    options?.consistent ? fresh(key) : stale,
  );
  await garage(reset, one);
  assert.equal((await load()).data, null);
  await assert.rejects(
    garage({ ...save, revision: 1 }, one),
    error("CONFLICT"),
  );
  assert.deepEqual(await garage({ ...save, revision: 2 }, one), {
    revision: 3,
  });
});

test("invalid inputs and oversized UTF-8 data never overwrite a saved delta", async () => {
  await garage(save, one);
  for (const changes of [
    { action: "delete" },
    { revision: -1 },
    { revision: "1" },
    ...[
      null,
      [],
      { ...data, day: "2025-02-29" },
      { ...data, format: 2 },
      { ...data, theme: "unknown" },
      { ...data, locale: "de" },
      { ...data, changes: null },
      { ...data, changes: { constructor: {} } },
      { ...data, changes: { attachments: [] } },
      {
        ...data,
        changes: { vehicles: [{ id: "v", version: 1, photo_id: "photo" }] },
      },
      { ...data, changes: { events: [{ id: "e", version: 0 }] } },
      {
        ...data,
        changes: { events: [...data.changes.events, ...data.changes.events] },
      },
    ].map((data) => ({ data })),
  ]) {
    await assert.rejects(
      garage({ ...save, revision: 1, ...changes }, one),
      error("INVALID"),
    );
  }
  for (const character of ["Я", "🚗", '"']) {
    const large = {
      ...data,
      changes: {
        settings: { note: character.repeat(character === '"' ? 20000 : 31000) },
      },
    };
    await assert.rejects(
      garage({ ...save, revision: 1, data: large }, one),
      error("TOO_LARGE"),
    );
  }
  assert.deepEqual((await load()).data, data);
});

test("failing Bot API lookup does not block the garage", async (t) => {
  t.mock.method(api, "getMe", async () => {
    throw new Error("offline");
  });
  await garage(save, one);
  const result = await load();
  assert.equal(result.botUsername, undefined);
  assert.deepEqual(result.data, data);
});

test("private /start opens the bot's own Main Mini App in Russian or English", async (t) => {
  const send = t.mock.method(api, "sendMessage", async () => {});
  const getMe = t.mock.method(api, "getMe");
  const base = { chat: { id: 11, type: "private" }, text: "/start" };
  await message({ ...base, chat: { type: "group" } });
  await message({ ...base, text: "/startgame" });
  await message({ ...base, text: undefined });
  assert.equal(send.mock.calls.length, 0);
  await message({ ...base, from: { language_code: "ru" } });
  await message({
    ...base,
    from: { language_code: "en" },
    text: "/start demo",
  });
  assert.equal(send.mock.calls.length, 2);
  assert.equal(getMe.mock.calls.length, 1);
  for (const [index, call] of send.mock.calls.entries()) {
    const reply = call.arguments[0];
    assert.equal(reply.chat_id, 11);
    assert.match(reply.text, /Volvo XC60/);
    assert.match(reply.text, /Porsche 911/);
    const button = reply.reply_markup.inline_keyboard[0][0];
    assert.match(button.text, index === 0 ? /Открыть/ : /Open/);
    assert.equal(button.url, "https://t.me/ExampleBot?startapp");
  }
});
