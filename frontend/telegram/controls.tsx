import { useEffect, useState } from "react";
import {
  Maximize,
  Minimize,
  Sun,
  Moon,
  Share2,
  Download,
  Github,
  RotateCcw,
} from "lucide-react";
import { telegram, external, say, share, supports } from "./bridge";
import { tr } from "../src/i18n";
import type { Preferences } from "./snapshot";

export function Appearance({
  prefs,
  change,
  bot,
  notify,
}: {
  prefs: Preferences;
  change: (patch: Partial<Preferences>) => void;
  bot?: string;
  notify: (msg: string) => void;
}) {
  const [full, setFull] = useState(!!telegram?.isFullscreen);
  useEffect(() => {
    if (!supports("8.0")) return;
    const update = () => setFull(!!telegram?.isFullscreen);
    const failed = () =>
      notify(
        say("Полноэкранный режим недоступен", "Fullscreen is unavailable"),
      );
    telegram?.onEvent("fullscreenChanged", update);
    telegram?.onEvent("fullscreenFailed", failed);
    return () => {
      telegram?.offEvent("fullscreenChanged", update);
      telegram?.offEvent("fullscreenFailed", failed);
    };
  }, [notify]);
  const ru = prefs.locale === "ru";
  return (
    <>
      <button
        className="icon-button tg-language"
        aria-label={ru ? "English" : "Русский"}
        onClick={() => change({ locale: ru ? "en" : "ru" })}
      >
        {ru ? "EN" : "RU"}
      </button>
      <button
        className="icon-button"
        aria-label={tr("Сменить тему")}
        onClick={() =>
          change({ theme: prefs.theme === "dark" ? "light" : "dark" })
        }
      >
        {prefs.theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      {supports("8.0") && (
        <button
          className="icon-button"
          aria-label={
            full
              ? say("Выйти из полноэкранного режима", "Exit fullscreen")
              : say("На весь экран", "Fullscreen")
          }
          onClick={() =>
            full ? telegram?.exitFullscreen() : telegram?.requestFullscreen()
          }
        >
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
      )}
      <button
        className="icon-button"
        aria-label={say("Поделиться демо", "Share demo")}
        onClick={() => share(bot)}
      >
        <Share2 size={18} />
      </button>
    </>
  );
}

export function DemoBar({ reset }: { reset: () => void }) {
  return (
    <div className="demo-banner">
      <span>
        <i /> {say("ДЕМО", "DEMO")}
        <span className="demo-description">
          {say("Вымышленные данные", "Fictional data")}
        </span>
      </span>
      <button onClick={() => external("https://github.com/kosavan/mashina")}>
        <Github size={15} />
        GitHub
      </button>
      <button
        onClick={() =>
          external(
            "https://kosavan.github.io/mashina/" + say("ru/", "") + "#install",
          )
        }
      >
        <Download size={15} />
        {say("Установить", "Install")}
      </button>
      <button onClick={reset} aria-label={tr("Сбросить демо")}>
        <RotateCcw size={14} />
        {say("Сбросить", "Reset")}
      </button>
    </div>
  );
}

// Radix handles Escape (including dirty-form confirmation). Telegram Back
// closes the topmost dialog first, then navigates within the demo.
export function useTelegramBack(back: (() => void) | undefined) {
  useEffect(() => {
    if (!supports("6.1") || !telegram) return;
    const button = telegram.BackButton;
    const dialog = () =>
      document.querySelector('[role="dialog"][data-state="open"]');
    const sync = () => {
      if (dialog() || back) button.show();
      else button.hide();
    };
    const navigate = () => {
      if (dialog())
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
          }),
        );
      else back?.();
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true });
    button.onClick(navigate);
    sync();
    return () => {
      observer.disconnect();
      button.offClick(navigate);
    };
  }, [back]);
}
