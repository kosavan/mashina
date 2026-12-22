import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const assets = [
  "favicon.svg",
  "volvo-demo.webp",
  "porsche-demo.webp",
  "volvo.svg",
  "porsche.svg",
  "fonts/Onest.woff2",
  "fonts/Unbounded.woff2",
  "fonts/Onest-OFL.txt",
  "fonts/Unbounded-OFL.txt",
];

export default defineConfig({
  root: path("./"),
  publicDir: false,
  envDir: false,
  preview: {
    headers: JSON.parse(
      readFileSync(path("../../telegram/tgcloud.jsonc"), "utf8"),
    ).static.headers[0].set,
  },
  resolve: {
    alias: [
      // Only Russian (source strings) and English are available in this target.
      {
        find: /^\.\/locales\/(de|zh|ar|es|fr|hi)\.json$/,
        replacement: path("../src/locales/en.json"),
      },
      { find: /^\.\/(offline|api)$/, replacement: path("./reports.ts") },
      {
        find: /^\.\/(ReceiptInbox|BankImport|Sharing|SaleReport|VinLookup|Notifications|MachineAccess)$/,
        replacement: path("./unavailable.ts"),
      },
    ],
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "isolated-mini-app",
      configResolved(config) {
        if (config.mode !== "telegram")
          throw new Error("Use npm run build:telegram");
      },
      generateBundle() {
        for (const id of this.getModuleIds()) {
          if (/\/src\/(api|offline|App|main)\.tsx?$/.test(id))
            this.error("Production entry point in Telegram build: " + id);
        }
        for (const fileName of assets)
          this.emitFile({
            type: "asset",
            fileName,
            source: readFileSync(path("../public/" + fileName)),
          });
      },
    },
  ],
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    outDir: path("../../telegram/dist/"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/\/locales\/.*\.json$/.test(id))
            return "locale-" + id.split("/").pop()?.replace(".json", "");
          if (id.endsWith("/vehicleCatalog.json")) return "vehicle-catalog";
          if (id.endsWith("/telegram/seed.json")) return "garage-seed";
        },
      },
    },
  },
});
