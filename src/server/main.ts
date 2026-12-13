import { resolve } from "node:path";
import { startApp } from "./app";

const app = startApp({
  port: Number(process.env.PORT ?? 8080),
  dataDir: resolve(process.env.DATA_DIR ?? "./data"),
  revision: process.env.REVISION ?? "development",
  // Unset in development, where Vite serves the client.
  staticDir: process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined,
});

console.log(`Kohaat listening on ${app.url}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.stop().then(() => process.exit(0));
  });
}
