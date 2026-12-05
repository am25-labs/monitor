import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  define: process.env.WORKERS_CI_COMMIT_SHA
    ? { "import.meta.env.VITE_GIT_SHA": JSON.stringify(process.env.WORKERS_CI_COMMIT_SHA) }
    : undefined,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
});
