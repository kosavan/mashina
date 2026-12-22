import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./style.css";
import App from "./App";
import "./identity.css";
import "./garage.css";
import "./glass.css";
import { getLocale, setLocale, updateWorkerLanguage } from "./i18n";
await setLocale(getLocale());
document.documentElement.dataset.standalone = String(
  matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true,
);
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 60000 },
  },
});
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.addEventListener(
    "controllerchange",
    updateWorkerLanguage,
  );
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
