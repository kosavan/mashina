type ConfirmationHost = Window & {
  Telegram?: {
    WebApp?: {
      initData: string;
      isVersionAtLeast(version: string): boolean;
      showConfirm?(message: string, done: (accepted: boolean) => void): void;
    };
  };
};

let pending = false;

// Telegram Web embeds the Mini App in an iframe where browser dialogs may
// be blocked. Keep normal browser confirmation and its action synchronous.
export function confirmAction(message: string, accept: () => void) {
  const app =
    import.meta.env.MODE === "telegram"
      ? (window as ConfirmationHost).Telegram?.WebApp
      : undefined;
  if (app?.initData && app.showConfirm && app.isVersionAtLeast("6.2")) {
    if (pending) return;
    pending = true;
    try {
      app.showConfirm(message, (accepted) => {
        pending = false;
        if (accepted) accept();
      });
    } catch {
      // Another native popup may already be open. Never assume consent.
      pending = false;
    }
    return;
  }
  if (window.confirm(message)) accept();
}
