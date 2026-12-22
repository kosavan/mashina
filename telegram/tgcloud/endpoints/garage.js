import { EndpointError, kv } from "sdk";
import { botUsername } from "../lib/bot.js";

function fail(code) {
  throw new EndpointError("Demo garage request failed", { code });
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Keep the published format in sync with frontend/telegram/snapshot.ts.
const tables = new Set([
  "vehicles",
  "events",
  "categories",
  "reminders",
  "tire_sets",
  "budgets",
  "recurring_costs",
  "body_damages",
]);

function validateChanges(changes) {
  for (const [table, rows] of Object.entries(changes)) {
    if (table === "settings" && object(rows)) continue;
    if (!tables.has(table) || !Array.isArray(rows)) fail("INVALID");
    const seen = new Set();
    for (const row of rows) {
      if (
        !object(row) ||
        typeof row.id !== "string" ||
        !row.id ||
        seen.has(row.id) ||
        !Number.isSafeInteger(row.version) ||
        row.version < 1 ||
        row.photo_id ||
        (row.demo_image &&
          !["volvo-demo.webp", "porsche-demo.webp"].includes(row.demo_image))
      )
        fail("INVALID");
      seen.add(row.id);
    }
  }
}

function validateData(data) {
  if (
    !object(data) ||
    data.format !== 1 ||
    !["ru", "en"].includes(data.locale) ||
    !["light", "dark"].includes(data.theme) ||
    !object(data.changes) ||
    typeof data.day !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.day) ||
    !Number.isFinite(Date.parse(data.day)) ||
    new Date(data.day).toISOString().slice(0, 10) !== data.day ||
    Object.keys(data).length !== 5
  )
    fail("INVALID");

  // This is a private delta, never a set of commands executed by the server.
  // Store JSON as text to preserve null fields through the KV adapter.
  const payload = JSON.stringify(data, (key, value) => {
    if (["__proto__", "prototype", "constructor"].includes(key))
      fail("INVALID");
    if (typeof value === "number" && !Number.isFinite(value)) fail("INVALID");
    return value;
  });
  let bytes = 0;
  for (const char of payload) {
    const cp = char.codePointAt(0);
    bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
    if (bytes > 60 * 1024) fail("TOO_LARGE");
  }
  validateChanges(data.changes);
  return payload;
}

export default async function (input, ctx) {
  const id = ctx?.initData?.user?.id;
  if (!Number.isSafeInteger(id) || id < 1) fail("UNAUTHORIZED");
  const scope = String(id);
  const key = `mashina:garage:${id}`;
  if (!object(input)) fail("INVALID");
  if (input.action === "load") {
    const [current, username] = await Promise.all([
      kv.get(key, { consistent: true }),
      botUsername().catch(() => undefined),
    ]);
    return {
      scope,
      revision: current?.revision ?? 0,
      data: current?.payload ? JSON.parse(current.payload) : null,
      botUsername: username,
    };
  }

  // A stale WebView must never send one profile's changes to another account.
  // Only the verified ID selects the key, even when scope matches.
  if (input.scope !== scope) fail("UNAUTHORIZED");
  const { action, revision } = input;
  if (
    !["save", "reset"].includes(action) ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    revision >= Number.MAX_SAFE_INTEGER
  )
    fail("INVALID");

  // Retain a revision even on reset, so older sessions cannot resurrect data.
  const next = { revision: revision + 1 };
  if (action === "save") next.payload = validateData(input.data);
  // Most edits can use an ordinary read. CAS below is atomic even when that
  // read lags. Spend a rate-limited consistent read only on a mismatch.
  let current = revision === 0 ? null : await kv.get(key);
  if (revision !== 0 && current?.revision !== revision)
    current = await kv.get(key, { consistent: true });
  if ((current?.revision ?? 0) === revision) {
    try {
      const result = await kv.compareAndSwap(key, current, next);
      if (result.ok) return { revision: next.revision };
      current = result.value;
    } catch (error) {
      if (
        error.type === "LIMIT_EXCEEDED" &&
        error.parameters?.limit === "value_size"
      )
        fail("TOO_LARGE");
      throw error;
    }
  }
  // A successful write may have lost its response. A retry is idempotent.
  if (current?.revision === next.revision && current.payload === next.payload)
    return { revision: next.revision };
  fail("CONFLICT");
}
