import type { State, Session } from "../src/types";
import { getLocale } from "../src/i18n";
import { analytics, garageStatistics, ownership } from "./analytics";

let current: State;
export function updateReports(state: State) {
  current = state;
}

// The Mini App never falls through to the production API or its offline queue.
export async function api(): Promise<never> {
  throw new Error(
    getLocale() === "ru"
      ? "Доступно в полной версии MASHINA"
      : "Available in the full version of MASHINA",
  );
}
export async function cachedAPI<T>(
  _session: Session,
  path: string,
): Promise<T> {
  const [route, query] = path.split("?");
  const params = new URLSearchParams(query);
  switch (route) {
    case "/garage-statistics":
      return garageStatistics(current) as T;
    case "/analytics":
      return analytics(current, params) as T;
    case "/ownership":
      return ownership(current, params) as T;
    default:
      return api();
  }
}
