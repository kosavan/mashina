import { useEffect, useState } from "react";

type Destination = "import" | "budget" | "receipts";
let pending: Destination | undefined;
const listeners = new Set<(tab: Destination) => void>();

// A one-shot intent, including when Maintenance is still loading its lazy chunk.
export function requestOwnershipTab(tab: Destination) {
  if (!listeners.size) pending = tab;
  else for (const select of listeners) select(tab);
}

export function useOwnershipTab(tiresOnly: boolean) {
  const [tab, select] = useState<string>("work");
  useEffect(() => {
    if (tiresOnly) return;
    listeners.add(select);
    if (pending) {
      select(pending);
      pending = undefined;
    }
    return () => {
      listeners.delete(select);
    };
  }, [tiresOnly]);
  return [tab, select] as const;
}
