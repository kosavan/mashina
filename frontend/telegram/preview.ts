import { preview } from "vite";
import { fileURLToPath } from "node:url";

export default async function serveDemo() {
  const server = await preview({
    configFile: fileURLToPath(new URL("./vite.config.ts", import.meta.url)),
    mode: "telegram",
    preview: { host: "127.0.0.1", port: 4176, strictPort: true },
  });
  return async () => {
    await server.close();
  };
}
