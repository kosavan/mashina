import {
  Suspense,
  lazy,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Bell,
  CarFront,
  ChartNoAxesCombined,
  Check,
  CircleDot,
  Clock3,
  Fuel,
  LayoutGrid,
  Menu,
  Plus,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import {
  Garage,
  VehiclePage,
  Timeline,
  FuelPage,
  Maintenance,
  Reminders,
} from "../src/Views";
import { RecordForm } from "../src/Forms";
import { BrandMark } from "../src/BrandMark";
import { Button } from "../src/components/ui/button";
import { Sheet } from "../src/components/ui/dialog";
import { AppContext, type AppModel } from "../src/context";
import { tr } from "../src/i18n";
import { createUuid } from "../src/uuid";
import { defaults } from "../src/preferences";
import type { Page } from "../src/types";
import { kindNames } from "../src/utils";
import "../src/app-shell-polish.css";
import { Appearance, DemoBar, useTelegramBack } from "./controls";
import { cloud, telegram, say, paint, supports } from "./bridge";
import { api as unavailable } from "./reports";
import type { GarageSession } from "./session";

const Analytics = lazy(() => import("../src/Analytics"));
const OwnershipTools = lazy(() => import("../src/OwnershipTools"));
const Renewals = lazy(() => import("../src/VehicleRenewals"));

const navigation = [
  ["garage", "Мой гараж", LayoutGrid],
  ["timeline", "История", Clock3],
  ["fuel", "Заправки", Fuel],
  ["maintenance", "Обслуживание", Wrench],
  ["tires", "Шины", CircleDot],
  ["analytics", "Аналитика", ChartNoAxesCombined],
  ["renewals", "Регистрация и страховка", ShieldCheck],
  ["reminders", "Напоминания", Bell],
] as const;
const quick = [
  ["fuel", "Литры, стоимость и пробег", Fuel],
  ["expense", "Любая покупка для автомобиля", Plus],
  ["maintenance", "Работы, запчасти и документы", Wrench],
  ["odometer", "Зафиксировать показание одометра", CarFront],
  ["note", "Важное, что хочется сохранить", Clock3],
] as const;

function Screen({ page }: { page: Page }) {
  switch (page) {
    case "vehicle":
      return <VehiclePage />;
    case "timeline":
      return <Timeline />;
    case "fuel":
      return <FuelPage />;
    case "maintenance":
      return <Maintenance />;
    case "tires":
      return <OwnershipTools tiresOnly />;
    case "analytics":
    case "fuel-analytics":
      return <Analytics key={page} fuel={page === "fuel-analytics"} />;
    case "renewals":
      return <Renewals />;
    case "reminders":
      return <Reminders />;
    default:
      return <Garage />;
  }
}

export default function Demo({ account }: { account: GarageSession }) {
  const client = useQueryClient();
  const [{ state, prefs }, render] = useState(account.view);
  const [selected, setSelected] = useState(state.vehicles[0].id);
  const [page, navigate] = useState<Page>("garage");
  const [menu, showMenu] = useState(false);
  const [modal, openForm] = useState<Parameters<AppModel["open"]>>();
  const [toast, message] = useState<{ text: string; action?: () => void }>();
  const [confirming, confirmReset] = useState(false);
  const [pending, setPending] = useState(false);
  const [layout, update] = useState(defaults);
  const shortcut =
    navigation.find(([id]) => id === layout.shortcut) ?? navigation[1];
  const Shortcut = shortcut[2];
  const active =
    page === "vehicle"
      ? "garage"
      : page === "fuel-analytics"
        ? "analytics"
        : page;
  const setPage = useCallback((page: Page) => {
    showMenu(false);
    navigate(page);
  }, []);
  const back = useCallback(
    () => setPage(page === "fuel-analytics" ? "fuel" : "garage"),
    [page, setPage],
  );
  useTelegramBack(page === "garage" ? undefined : back);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = () =>
      paint(
        layout.system
          ? cloud && telegram
            ? telegram.colorScheme
            : media.matches
              ? "dark"
              : "light"
          : prefs.theme,
      );
    sync();
    media.addEventListener("change", sync);
    if (cloud) telegram?.onEvent("themeChanged", sync);
    return () => {
      media.removeEventListener("change", sync);
      if (cloud) telegram?.offEvent("themeChanged", sync);
    };
  }, [layout.system, prefs.theme]);
  useEffect(() => {
    const style = document.documentElement.style;
    if (layout.accent) {
      style.setProperty("--accent", layout.accent);
      style.setProperty(
        "--signal",
        "light-dark(color-mix(in srgb, var(--accent) 45%, black), var(--accent))",
      );
    } else {
      style.removeProperty("--accent");
      style.removeProperty("--signal");
    }
    function feedback(event: Event) {
      if (
        event.target instanceof Element &&
        event.target.closest("button") &&
        supports("6.1")
      )
        telegram?.HapticFeedback?.selectionChanged();
    }
    if (layout.haptic) document.addEventListener("click", feedback);
    return () => document.removeEventListener("click", feedback);
  }, [layout.haptic, layout.accent]);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(
      () => message(undefined),
      toast.action ? 15000 : 5500,
    );
    return () => clearTimeout(timeout);
  }, [toast]);
  const notify = useCallback(
    (text: string, action?: () => void) => message({ text, action }),
    [],
  );
  const fail = (error: Error) => notify(error.message);
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["garage-statistics"] });
  };
  const save: AppModel["save"] = async (
    entity,
    data,
    record,
    action = record ? "update" : "create",
  ) => {
    const result = await account.save({
      operation_id: createUuid(),
      id: record?.id ?? createUuid(),
      expected_version: record?.version,
      entity,
      data,
      action,
    });
    render(result.view);
    await refresh();
    return result.record;
  };
  async function resetDemo() {
    setPending(true);
    try {
      const fresh = await account.reset();
      await refresh();
      render(fresh);
      update(defaults);
      setSelected(fresh.state.vehicles[0].id);
      setPage("garage");
      notify(tr("Демогараж восстановлен"));
    } catch (error) {
      fail(error as Error);
    } finally {
      setPending(false);
      confirmReset(false);
    }
  }
  const open: AppModel["open"] = (...args) => openForm(args);
  const model: AppModel = {
    state,
    page,
    setPage,
    selected,
    setSelected,
    open,
    save,
    refresh,
    notify,
    resetDemo,
    layout: {
      data: layout,
      update: (patch) => update((data) => ({ ...data, ...patch })),
    },
    session: { id: account.id, username: "Demo", csrf: "", demo: true },
    queue: [],
    sync: refresh,
    upload: unavailable,
    logout: unavailable,
    updateSession: unavailable,
  };
  const sidebar = (
    <>
      <button className="wordmark" onClick={() => setPage("garage")}>
        <span className="brand-mark">
          <BrandMark />
        </span>
        MASHINA
      </button>
      <nav aria-label={tr("Главная навигация")}>
        {navigation.map(([id, label, Icon]) => (
          <button
            key={id}
            className={"nav-item" + (active === id ? " active" : "")}
            aria-current={active === id ? "page" : undefined}
            onClick={() => setPage(id)}
          >
            <Icon size={19} />
            <span>{tr(label)}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="owner-note">
          <ShieldCheck size={19} />
          <div>
            {tr("Демо-гараж")}
            <small>
              {cloud
                ? say(
                    "Изменения хранятся в Telegram. Используйте вымышленные данные.",
                    "Changes are saved in Telegram. Use fictional data only.",
                  )
                : say(
                    "Изменения исчезнут при перезагрузке страницы.",
                    "Changes disappear when you reload this page.",
                  )}
            </small>
          </div>
        </div>
      </div>
    </>
  );
  const more = () => showMenu(true);
  const add = () => open("quick");
  const close = () => openForm(undefined);
  return (
    <AppContext.Provider value={model}>
      <div className="app-shell">
        <aside className="sidebar">{sidebar}</aside>
        <Dialog.Root open={menu} onOpenChange={showMenu}>
          <Dialog.Portal>
            <Dialog.Overlay className="menu-backdrop app-drawer-overlay" />
            <Dialog.Content
              className="sidebar sidebar-open app-mobile-drawer"
              aria-describedby={undefined}
            >
              <Dialog.Title className="sr-only">
                {tr("Главная навигация")}
              </Dialog.Title>
              <Dialog.Close
                className="mobile-menu-close icon-button"
                aria-label={tr("Закрыть меню")}
              >
                <X />
              </Dialog.Close>
              {sidebar}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="main-wrapper">
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="mobile-menu icon-button"
                aria-label={tr("Открыть меню")}
                onClick={more}
              >
                <Menu size={21} />
              </button>
              <button
                className="compact-brand"
                onClick={() => setPage("garage")}
              >
                <BrandMark />
                MASHINA
              </button>
              <strong>
                {tr(
                  navigation.find(([id]) => active === id)?.[1] ?? "Мой гараж",
                )}
              </strong>
            </div>
            <div className="topbar-right">
              <Appearance
                prefs={prefs}
                bot={account.botUsername}
                notify={notify}
                change={(patch) => {
                  if (patch.theme) model.layout.update({ system: false });
                  account
                    .change(patch)
                    .then((view) => {
                      render(view);
                      void client.invalidateQueries();
                    })
                    .catch(fail);
                }}
              />
              <button className="desktop-fab" onClick={add}>
                <Plus size={17} />
                {tr("Добавить запись")}
              </button>
            </div>
          </header>
          <DemoBar reset={() => confirmReset(true)} />
          <main>
            <Suspense
              fallback={
                <div className="skeleton-panel" role="status">
                  {tr("Загрузка…")}
                </div>
              }
            >
              <Screen page={page} />
            </Suspense>
          </main>
          <footer className="main-footer">
            <span>MASHINA · {tr("Демо-гараж")}</span>
            <span>
              {cloud
                ? say("Только вымышленные данные", "Fictional data only")
                : say("Изменения до перезагрузки", "Changes last until reload")}
            </span>
          </footer>
        </div>
        <nav className="bottom-nav" aria-label={tr("Мобильная навигация")}>
          <button
            className={active === "garage" ? "active" : ""}
            onClick={() => setPage("garage")}
          >
            <LayoutGrid size={21} />
            <span>{tr("Гараж")}</span>
          </button>
          <button
            className={active === shortcut[0] ? "active" : ""}
            onClick={() => setPage(shortcut[0])}
          >
            <Shortcut size={21} />
            <span>{tr(shortcut[1])}</span>
          </button>
          <button
            className="quick-add-mobile"
            aria-label={tr("Добавить запись")}
            onClick={add}
          >
            <Plus size={27} />
          </button>
          <button
            className={active === "analytics" ? "active" : ""}
            onClick={() => setPage("analytics")}
          >
            <ChartNoAxesCombined size={21} />
            <span>{tr("Аналитика")}</span>
          </button>
          <button onClick={more}>
            <Menu size={21} />
            <span>{tr("Ещё")}</span>
          </button>
        </nav>
        {modal?.[0] === "quick" ? (
          <Sheet open onClose={close} title={tr("Что запишем?")}>
            <p className="muted sheet-intro">
              {say(
                "В демогараже используйте вымышленные данные.",
                "Use fictional data in this demo garage.",
              )}
            </p>
            <div className="quick-actions">
              {quick.map(([kind, desc, Icon]) => (
                <button key={kind} onClick={() => open(kind)}>
                  <span className={"event-icon " + kind}>
                    <Icon size={22} />
                  </span>
                  <span>
                    <strong>
                      {kind === layout.favorite ? "★ " : ""}
                      {kindNames[kind]}
                    </strong>
                    <small>
                      {kind === "maintenance"
                        ? say("Работы и запчасти", "Labour and parts")
                        : tr(desc)}
                    </small>
                  </span>
                  <ArrowUpRight size={18} />
                </button>
              ))}
            </div>
          </Sheet>
        ) : (
          modal && (
            <RecordForm
              type={modal[0]}
              record={modal[1]}
              onClose={close}
              {...modal[2]}
            />
          )
        )}
        {confirming && (
          <Sheet
            open
            onClose={() => {
              if (!pending) confirmReset(false);
            }}
            title={tr("Сбросить демо")}
          >
            <div className="tg-reset">
              <p>
                {say(
                  "Ваши изменения в демогараже будут удалены. Volvo XC60 и Porsche 911 вернутся к исходным данным.",
                  "Your demo edits will be erased. The Volvo XC60 and Porsche 911 will return to their original state.",
                )}
              </p>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={resetDemo}
              >
                {tr("Сбросить демо")}
              </Button>
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => confirmReset(false)}
              >
                {tr("Отмена")}
              </Button>
            </div>
          </Sheet>
        )}
        {toast && (
          <div className="toast">
            <Check size={17} />
            <span role="status">{toast.text}</span>
            {toast.action && (
              <button
                onClick={() => {
                  message(undefined);
                  toast.action?.();
                }}
              >
                {tr("Отменить")}
              </button>
            )}
            <button
              aria-label={tr("Закрыть уведомление")}
              onClick={() => message(undefined)}
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </AppContext.Provider>
  );
}
