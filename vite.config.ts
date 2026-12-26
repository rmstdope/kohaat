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
      // Not the string form: it sets changeOrigin, which rewrites Host, and the
      // server refuses a POST whose Origin and Host differ.
      "^/api/": { target: server },
      // What an AI assistant asks for. A plain string keeps Host, which the addresses are made of.
      "^/(mcp$|oauth/|\\.well-known/)": { target: server },
      "/healthz": server,
      "/release.json": server,
      "/ws": { target: server, ws: true },
    },
  },
});
