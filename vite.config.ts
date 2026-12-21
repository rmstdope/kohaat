import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const server = "http://localhost:8080";

export default defineConfig({
  root: "src/client",
  plugins: [react()],
  build: { outDir: "../../dist/client", emptyOutDir: true },
  server: {
    proxy: {
      // A plain key is a prefix match, which would also take the client's own /api.ts.
      "^/api/": server,
      "/healthz": server,
      "/release.json": server,
      "/ws": { target: server, ws: true },
    },
  },
});
