import { api, APIError } from "./api";
import type { Mutation, Session } from "./types";
import { createUuid } from "./uuid";
import { restoreFile, type LocalFile } from "./localFile";

export type EventFile<Content = File> = {
  file: Content;
  document_type: string;
};

export type PendingFile<Content = File> = EventFile<Content> & {
  vehicle_id: string;
  event_id: string;
  draft_id: string;
  operation_id: string;
  error?: string;
};

// Use a separate key per file in the existing store. File objects must never
// enter the JSON mutation payload or a conflict export.
const prefix = (owner: string) => `event-file:${owner}:`;
const range = (owner: string) =>
  IDBKeyRange.bound(prefix(owner), prefix(owner) + "\uffff");
export const filesChanged = "mashina:event-files";

export function saveFiles(
  cache: IDBObjectStore,
  owner: string,
  operation: Mutation,
  files: EventFile<LocalFile>[],
) {
  for (const file of files) {
    const queued: PendingFile<LocalFile> = {
      ...file,
      vehicle_id: operation.data.vehicle_id,
      event_id: operation.id,
      operation_id: operation.operation_id,
      draft_id: createUuid(),
    };
    cache.add(queued, prefix(owner) + queued.draft_id);
  }
}

// A rejected edit must never upload a file to a different version until
// the person confirms the retry. Discarding the draft discards its files.
export function resolveFiles(
  cache: IDBObjectStore,
  owner: string,
  operationId: string,
  replacement?: string,
) {
  const cursor = cache.openCursor(range(owner));
  cursor.onsuccess = () => {
    const row = cursor.result;
    if (!row) return;
    if (row.value.operation_id === operationId) {
      if (replacement) row.update({ ...row.value, operation_id: replacement });
      else row.delete();
    }
    row.continue();
  };
}

export function pendingFiles(database: IDBDatabase, owner: string) {
  return new Promise<PendingFile[]>((resolve, reject) => {
    const req = database
      .transaction("cache")
      .objectStore("cache")
      .getAll(range(owner));
    req.onsuccess = () =>
      resolve(
        req.result.map((item: PendingFile<LocalFile | File>) => ({
          ...item,
          file: restoreFile(item.file),
        })),
      );
    req.onerror = () => reject(req.error);
  });
}

export function updateFile(
  database: IDBDatabase,
  owner: string,
  id: string,
  error?: string,
) {
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction("cache", "readwrite");
    const cache = tx.objectStore("cache");
    const key = prefix(owner) + id;
    if (error === undefined) cache.delete(key);
    else {
      const read = cache.get(key);
      read.onsuccess = () => {
        if (read.result) cache.put({ ...read.result, error }, key);
      };
    }
    tx.oncomplete = () => {
      window.dispatchEvent(new Event(filesChanged));
      resolve();
    };
    tx.onabort = () => reject(tx.error);
  });
}

export async function uploadPendingFiles(
  database: IDBDatabase,
  session: Session,
) {
  let uploaded = false;
  for (const item of await pendingFiles(database, session.id)) {
    if (!navigator.onLine) break;
    if (item.error) continue;
    // A conflict might have been resolved in a different tab since the list
    // was read. Check the current file and parent in the same transaction.
    const ready = await new Promise<boolean>((resolve, reject) => {
      const tx = database.transaction(["cache", "outbox"]);
      const current = tx
        .objectStore("cache")
        .get(prefix(session.id) + item.draft_id);
      const check = tx.objectStore("outbox").count(item.operation_id);
      tx.oncomplete = () =>
        resolve(
          current.result?.operation_id === item.operation_id &&
            !current.result.error &&
            check.result === 0,
        );
      tx.onabort = () => reject(tx.error);
    });
    if (!ready) continue;
    const body = new FormData();
    body.set("draft_id", item.draft_id);
    body.set("vehicle_id", item.vehicle_id);
    body.set("event_id", item.event_id);
    body.set("document_type", item.document_type);
    body.set("file", item.file, item.file.name);
    try {
      const response = await api<{ attachment_id: string }>(
        "/receipt-inbox/attach",
        { method: "POST", body },
        session.csrf,
      );
      if (!response.attachment_id) break;
      await updateFile(database, session.id, item.draft_id);
      uploaded = true;
    } catch (error) {
      if (
        !(error instanceof APIError) ||
        error.status >= 500 ||
        [401, 408, 429].includes(error.status)
      )
        break;
      await updateFile(database, session.id, item.draft_id, error.message);
    }
  }
  return uploaded;
}
