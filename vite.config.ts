import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    port: 4001,
    strictPort: true,
    host: true,
    allowedHosts: [".decocms.com", "localhost"],
    proxy: {
      "/api": "http://localhost:8789",
      "/mcp": "http://localhost:8789",
      "/media": "http://localhost:8789",
      "/denunciar": "http://localhost:8789",
      "^/(termos|privacidade|reembolso)$": "http://localhost:8789",
      "^/e$": "http://localhost:8789",
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Same app on both pages; natal.html carries its own link preview and season.
    rolldownOptions: { input: ["index.html", "natal.html"] },
  },
});
