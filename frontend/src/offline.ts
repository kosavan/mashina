import { createUuid } from "./uuid";
import type { Cached, Mutation, Session, State } from "./types";
import type { ReceiptDraft } from "./receiptDraft";
import { currentKm, today } from "./utils";
import { pendingMoney } from "./calculations";
import { projectReminder, reminderStatus } from "./reminders";
import { projectRenewalReminder } from "./renewals";
import { permissionError, scopeKey } from "./permissions";
import { api, APIError } from "./api";

export { api, APIError };
const entityTables = {
  vehicle: "vehicles",
  event: "events",
  category: "categories",
  reminder: "reminders",
  tire_set: "tire_sets",
  budget: "budgets",
  recurring_cost: "recurring_costs",
  body_damage: "body_damages",
} as const;

let database: Promise<IDBDatabase> | undefined;
function db() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("mashina-private-v1", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("cache");
      req.result.createObjectStore("outbox", { keyPath: "operation_id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
async function read<T>(
  store: string,
  key: IDBValidKey,
): Promise<T | undefined> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const req = database.transaction(store).objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function cached(): Promise<Cached | undefined> {
  return read("cache", "current");
}
export async function receiptDrafts(owner: string): Promise<ReceiptDraft[]> {
  return (await read<ReceiptDraft[]>("cache", `receipt-drafts:${owner}`)) || [];
}
export async function updateReceiptDrafts(
  owner: string,
  update: (current: ReceiptDraft[]) => ReceiptDraft[],
) {
  const database = await db();
  return new Promise<ReceiptDraft[]>((resolve, reject) => {
    const tx = database.transaction("cache", "readwrite");
    const cache = tx.objectStore("cache");
    const key = `receipt-drafts:${owner}`;
    const request = cache.get(key);
    let drafts: ReceiptDraft[];
    let exception: unknown;
    request.onsuccess = () => {
      try {
        drafts = update(request.result || []);
        cache.put(drafts, key);
      } catch (error) {
        exception = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(drafts);
    tx.onabort = () =>
      reject(
        exception ||
          new Error(
            "Не удалось сохранить на устройстве. Проверьте свободное место.",
          ),
      );
  });
}
export async function queueFor(owner: string): Promise<Mutation[]> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const req = database.transaction("outbox").objectStore("outbox").getAll();
    req.onsuccess = () =>
      resolve(
        req.result
          .filter((r: { owner: string }) => r.owner === owner)
          .sort(
            (a: { queued_at?: number }, b: { queued_at?: number }) =>
              (a.queued_at || 0) - (b.queued_at || 0),
          )
          .map((r: Mutation & { owner?: string; queued_at?: number }) => {
            const copy = { ...r };
            delete copy.owner;
            delete copy.queued_at;
            return copy;
          }),
      );
    req.onerror = () => reject(req.error);
  });
}
async function commit(
  session: Session,
  state: State,
  operation?: Mutation,
  remove?: string,
) {
  const database = await db();
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction(["cache", "outbox"], "readwrite");
    tx.objectStore("cache").put({ session, state }, "current");
    tx.objectStore("cache").put({ session, state }, session.id);
    if (operation) {
      const outbox = tx.objectStore("outbox");
      const prior = outbox.get(remove ?? operation.operation_id);
      prior.onsuccess = () =>
        outbox.put({
          ...operation,
          owner: session.id,
          queued_at:
            prior.result?.queued_at ??
            Date.now() * 1000 + Math.floor(performance.now() % 1000),
        });
    }
    if (remove) tx.objectStore("outbox").delete(remove);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(
        new Error(
          "Не удалось сохранить на устройстве. Проверьте свободное место.",
        ),
      );
    tx.onabort = () => reject(new Error("Локальное сохранение прервано"));
  });
}
export async function clearLocal() {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(["cache", "outbox"], "readwrite");
    tx.objectStore("cache").clear();
    tx.objectStore("outbox").clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
function project(state: State, operation: Mutation): State {
  if (operation.status === 403 || permissionError(state, operation))
    return state;
  const result = structuredClone(state);
  if (operation.entity === "settings") {
    result.settings = { ...result.settings, ...operation.data };
    return result;
  }
  const rows = (result[entityTables[operation.entity]] ||= []) as any[];
  const index = rows.findIndex((r) => r.id === operation.id);
  const prior = index >= 0 ? rows[index] : {};
  let record = {
    ...prior,
    ...operation.data,
    id: operation.id,
    version: (prior.version || 0) + 1,
    pending: true,
  };
  if (operation.action === "delete") record.deleted = true;
  if (operation.action === "restore") record.deleted = false;
  const fallbackCurrency =
    result.vehicles.find((v) => v.id === record.vehicle_id)?.currency ||
    (typeof result.settings?.currency === "string" &&
      result.settings.currency) ||
    "RUB";
  if (operation.entity === "event") {
    record.currency ||= fallbackCurrency;
    try {
      record.amount_minor = pendingMoney(record);
    } catch {
      record.amount_minor = prior.amount_minor || 0;
    }
    record.items ||= [];
    record.description ||= "";
  }
  if (operation.entity === "body_damage") {
    record.status ||= "observed";
    record.damage_type ||= "scratch";
    record.severity ||= "minor";
    record.photos ||= [];
    record.status_history ||= [];
    record.currency ||= fallbackCurrency;
    if ("estimate" in operation.data) {
      record.estimate_minor =
        operation.data.estimate === ""
          ? null
          : pendingMoney({ amount: operation.data.estimate });
    }
  }
  if (operation.entity === "tire_set") {
    record.tread_measurements = (record.tread_measurements || []).map(
      (m: any) => ({
        ...m,
        depth_tenths:
          "depth_mm" in m
            ? Math.round(Number(String(m.depth_mm).replace(",", ".")) * 10)
            : m.depth_tenths,
      }),
    );
    if ("tread_threshold_mm" in record)
      record.tread_threshold_tenths =
        record.tread_threshold_mm === ""
          ? null
          : Math.round(
              Number(String(record.tread_threshold_mm).replace(",", ".")) * 10,
            );
    record.confirmed_km = (record.intervals || []).reduce(
      (sum: number, row: any) =>
        sum +
        (row.removed_at && row.removed_km !== null
          ? Math.max(0, Number(row.removed_km) - Number(row.mounted_km))
          : 0),
      0,
    );
  }
  if (operation.entity === "budget" || operation.entity === "recurring_cost") {
    record.currency ||= fallbackCurrency;
    record.amount_minor = pendingMoney({ ...record, kind: "expense" });
  }
  if (operation.entity === "vehicle") {
    record.purchase_odometer = Number(record.purchase_odometer || 0);
    record.currency ||=
      (typeof result.settings?.currency === "string" &&
        result.settings.currency) ||
      "RUB";
    record.status ||= "active";
  }
  if (operation.entity === "reminder")
    record = projectReminder(record, operation.action, operation.data);
  if (index >= 0) rows[index] = record;
  else rows.push(record);
  for (const v of result.vehicles)
    v.current_odometer = currentKm(v, result.events);
  for (const reminder of result.reminders) {
    const vehicle = result.vehicles.find((v) => v.id === reminder.vehicle_id);
    Object.assign(reminder, projectRenewalReminder(reminder, result.events));
    if (reminder.warranty_id) {
      const warranty = vehicle?.care?.warranties.find(
        (w) => w.id === reminder.warranty_id,
      );
      const service = result.events.find(
        (e) =>
          e.id === warranty?.event_id &&
          e.vehicle_id === vehicle?.id &&
          !e.deleted &&
          e.kind === "maintenance",
      );
      reminder.due_date = warranty?.until ?? "";
      reminder.due_odometer =
        warranty?.km && service?.odometer != null
          ? service.odometer + warranty.km
          : null;
      if (!service || (!reminder.due_date && reminder.due_odometer == null))
        reminder.enabled = false;
    }
    Object.assign(
      reminder,
      reminderStatus(reminder, vehicle?.current_odometer || 0, today()),
    );
  }
  return result;
}
async function fetchState(session: Session, prior?: Cached) {
  const state = await api<State>("/state");
  if (prior && scopeKey(prior.state) !== scopeKey(state))
    await purgeReports(session.id);
  return state;
}

function projectQueue(base: State, pending: Mutation[]) {
  return pending.reduce(project, base);
}

export async function loadState(session: Session) {
  const prior = await read<Cached>("cache", session.id);
  try {
    const base = await fetchState(session, prior);
    const state = projectQueue(base, await queueFor(session.id));
    await commit(session, state);
    return state;
  } catch (error) {
    if (error instanceof APIError || !prior) throw error;
    return prior.state;
  }
}
export async function enqueue(
  session: Session,
  state: State,
  operation: Mutation,
) {
  const denied = permissionError(state, operation);
  if (denied) throw new Error(denied);
  const next = project(state, operation);
  await commit(session, next, operation);
  navigator.storage?.persist?.().catch(() => {});
  return next;
}
let syncRun: Promise<void> | undefined;
export async function synchronize(
  session: Session,
  onChange: (state: State, queue: Mutation[]) => void,
) {
  // A reconnect must not be discarded while an offline request is still failing.
  // Serialize callers, then check the durable queue again with current connectivity.
  while (syncRun) await syncRun;
  const run = synchronizeOnce(session, onChange);
  syncRun = run;
  try {
    await run;
  } finally {
    if (syncRun === run) syncRun = undefined;
  }
}
async function synchronizeOnce(
  session: Session,
  onChange: (state: State, queue: Mutation[]) => void,
) {
  try {
    const run = async () => {
      // Refresh authorization before projecting or sending previously queued drafts.
      const fresh = await loadState(session);
      const pending = await queueFor(session.id);
      onChange(fresh, pending);
      const blocked = new Set<string>();
      let changed = false;
      for (const operation of pending) {
        const key = operation.entity + operation.id;
        if (operation.error || blocked.has(key)) {
          blocked.add(key);
          continue;
        }
        try {
          await api(
            "/mutate",
            { method: "POST", body: JSON.stringify(operation) },
            session.csrf,
          );
          await commit(session, fresh, undefined, operation.operation_id);
          changed = true;
        } catch (error) {
          if (
            !(error instanceof APIError) ||
            error.status >= 500 ||
            error.status === 408 ||
            error.status === 429
          )
            break;
          blocked.add(key);
          await commit(session, fresh, {
            ...operation,
            error: error.message,
            status: error.status,
          });
          changed = true;
          if (error.status === 401) break;
        }
      }
      if (changed) {
        const remaining = await queueFor(session.id);
        onChange(await loadState(session), remaining);
      }
    };
    if (navigator.locks) await navigator.locks.request("mashina-sync", run);
    else await run();
  } catch (error) {
    // Network errors leave the durable queue untouched. API errors are surfaced on refresh.
    if (!(error instanceof APIError) && navigator.onLine)
      console.debug("MASHINA sync deferred");
  }
}
export async function resolveOperation(
  session: Session,
  operation: Mutation,
  retry: boolean,
) {
  const base = await fetchState(session, await read("cache", session.id));
  const pending = await queueFor(session.id);
  let replacement: Mutation | undefined;
  if (retry) {
    const denied = permissionError(base, operation);
    if (denied) throw new Error(denied);
    const row =
      operation.entity === "settings"
        ? undefined
        : base[entityTables[operation.entity]]?.find(
            (r) => r.id === operation.id,
          );
    replacement = {
      ...operation,
      operation_id: createUuid(),
      expected_version: row?.version,
    };
    delete replacement.error;
    delete replacement.status;
  }
  const remaining = pending.flatMap((entry) =>
    entry.operation_id !== operation.operation_id
      ? [entry]
      : replacement
        ? [replacement]
        : [],
  );
  const state = projectQueue(base, remaining);
  await commit(session, state, replacement, operation.operation_id);
  return state;
}

export async function cachedAPI<T>(session: Session, path: string): Promise<T> {
  const key = `response:${session.id}:${path}`;
  try {
    const result = await api<T>(path);
    const database = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction("cache", "readwrite");
      tx.objectStore("cache").put(result, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return result;
  } catch (error) {
    if (error instanceof APIError) throw error;
    const prior = await read<T>("cache", key);
    if (prior === undefined)
      throw new Error(
        "Нет сохранённого отчёта для этих фильтров. Подключитесь к серверу и откройте раздел ещё раз.",
      );
    return prior;
  }
}

async function purgeReports(owner: string) {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction("cache", "readwrite");
    const store = tx.objectStore("cache");
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      if (
        typeof row.key === "string" &&
        row.key.startsWith(`response:${owner}:`)
      )
        row.delete();
      row.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
