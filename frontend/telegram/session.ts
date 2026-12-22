import type { Mutation, State } from "../src/types";
import { today } from "../src/utils";
import { setLocale } from "../src/i18n";
import { call, cloud, telegram, say } from "./bridge";
import { applyMutation, createGarage } from "./garage";
import { updateReports } from "./reports";
import {
  encode,
  restore,
  forStorage,
  forDisplay,
  type Preferences,
} from "./snapshot";

export async function connect() {
  const defaults: Preferences = {
    locale: (telegram?.initDataUnsafe?.user?.language_code ?? "ru")
      .toLowerCase()
      .startsWith("ru")
      ? "ru"
      : "en",
    theme: cloud && telegram?.colorScheme === "light" ? "light" : "dark",
  };
  await setLocale(defaults.locale);
  if (!cloud && /(?:^|[#&?])tgWebAppData=/.test(location.hash))
    throw new Error(
      say("Не удалось загрузить Telegram.", "Could not load Telegram."),
    );
  const reply = cloud
    ? await call({ action: "load" })
    : { scope: "preview", revision: 0, data: null, botUsername: undefined };
  if (!reply.scope || (cloud && !/^\d+$/.test(reply.scope)))
    throw new Error(say("Сеанс недоступен", "Session unavailable"));
  const { scope, botUsername, data } = reply;
  let revision = reply.revision;
  let day = data?.day ?? today();
  let prefs = data ? { theme: data.theme, locale: data.locale } : defaults;
  let { state, seed } = data ? restore(data) : fresh();
  function fresh() {
    const seed = createGarage(day);
    return { state: seed, seed };
  }
  await setLocale(prefs.locale);

  let busy = false;
  async function commit(next: State, preferences: Preferences, reset = false) {
    if (busy)
      throw new Error(
        say("Дождитесь сохранения", "Please wait for the previous change"),
      );
    busy = true;
    try {
      if (cloud) {
        const result = await call(
          reset
            ? { action: "reset", scope, revision }
            : {
                action: "save",
                scope,
                revision,
                data: encode(next, seed, day, preferences),
              },
        );
        if (result.revision !== revision + 1)
          throw new Error(
            say(
              "Проверьте сохранение, открыв демо заново.",
              "Reopen the demo to verify your changes.",
            ),
          );
        revision = result.revision;
      }
      if (reset) {
        day = today();
        ({ state, seed } = fresh());
      } else state = next;
      prefs = preferences;
      if (prefs.locale !== document.documentElement.lang)
        await setLocale(prefs.locale);
      return view();
    } finally {
      busy = false;
    }
  }
  function view() {
    const display = forDisplay(state, seed);
    updateReports(display);
    return { state: display, prefs, revision };
  }
  return {
    id: "tg-demo-" + scope,
    botUsername,
    view,
    reset: () => commit(state, prefs, true),
    change: (patch: Partial<Preferences>) =>
      commit(state, { ...prefs, ...patch }),
    async save(operation: Mutation) {
      const result = applyMutation(state, forStorage(operation, seed, state));
      return { record: result.record, view: await commit(result.state, prefs) };
    },
  };
}
export type GarageSession = Awaited<ReturnType<typeof connect>>;
