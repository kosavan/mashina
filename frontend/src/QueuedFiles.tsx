import { useEffect, useState } from "react";
import { filesChanged, type PendingFile } from "./eventFiles";
import { changeEventFile, eventFilesFor } from "./offline";
import { useApp } from "./context";
import { Button } from "./components/ui/button";
import { tr } from "./i18n";
import "./intake.css";

export function useQueuedFiles(owner?: string) {
  const [snapshot, setSnapshot] = useState<{
    owner: string;
    files: PendingFile[];
  }>();
  useEffect(() => {
    if (!owner) return;
    let active = true;
    const read = () => {
      void eventFilesFor(owner)
        .then((files) => {
          if (active) setSnapshot({ owner, files });
        })
        .catch(() => {});
    };
    read();
    window.addEventListener(filesChanged, read);
    document.addEventListener("visibilitychange", read);
    return () => {
      active = false;
      window.removeEventListener(filesChanged, read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [owner]);
  return snapshot && snapshot.owner === owner ? snapshot.files : [];
}

export function QueuedFiles({ items }: { items: PendingFile[] }) {
  const { session, notify, sync, state } = useApp();
  async function change(item: PendingFile, retry: boolean) {
    if (
      !retry &&
      !confirm(
        tr(
          "Удалить локальный черновик? Несохранённые изменения будут потеряны.",
        ),
      )
    )
      return;
    try {
      await changeEventFile(session.id, item.draft_id, retry);
      if (retry) await sync();
    } catch (failure) {
      notify((failure as Error).message);
    }
  }
  if (!items.length) return null;
  return (
    <details
      className="info-box queued-files"
      open={items.some((item) => item.error)}
    >
      <summary>{tr("Вложения на устройстве · {0}", [items.length])}</summary>
      <ul className="receipt-list">
        {items.map((item) => (
          <li key={item.draft_id}>
            <div>
              <strong>{item.file.name}</strong>
              <p>
                {state.vehicles.find((v) => v.id === item.vehicle_id)?.name}
              </p>
              <p role={item.error ? "alert" : "status"}>
                {item.error ? tr(item.error) : tr("Ожидает синхронизации")}
              </p>
            </div>
            <div className="intake-actions">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const link = document.createElement("a");
                  const url = URL.createObjectURL(item.file);
                  link.href = url;
                  link.download = item.file.name;
                  link.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                {tr("Скачать черновик")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!navigator.onLine}
                onClick={() => void change(item, true)}
              >
                {tr("Повторить")}
              </Button>
              {item.error && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void change(item, false)}
                >
                  {tr("Удалить черновик")}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
