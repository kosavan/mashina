import { useEffect, useState } from "react";
export const defaults = {
  spending: true,
  alerts: true,
  recent: true,
  alertsFirst: false,
  system: false,
  haptic: false,
  accent: "",
  shortcut: "timeline",
  favorite: "",
};
export type Preferences = typeof defaults;
export function usePreferences(id?: string) {
  const key = "mashina-layout:" + id;
  const [saved, set] = useState<{ key: string; data: Preferences }>();
  const data = saved?.key === key ? saved.data : defaults;
  useEffect(() => {
    if (!id) return;
    try {
      const stored = JSON.parse(localStorage.getItem(key) || "{}");
      const data = { ...defaults };
      for (const [k, v] of Object.entries(defaults))
        if (typeof stored[k] === typeof v)
          Object.assign(data, { [k]: stored[k] });
      set({ key, data });
    } catch {
      set({ key, data: defaults });
    }
  }, [id, key]);
  function update(change: Partial<Preferences>) {
    const next = { ...data, ...change };
    set({ key, data: next });
    localStorage.setItem(key, JSON.stringify(next));
  }
  return { data, update };
}
