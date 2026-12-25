import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const appConfigPath = path.resolve(import.meta.dirname, "../app.config.json");
const appConfig = JSON.parse(fs.readFileSync(appConfigPath, "utf-8")) as {
  name: string;
  version: string;
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "inject-app-title",
      transformIndexHtml(html) {
        return html.replace(/%APP_NAME%/g, appConfig.name);
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@app-config": appConfigPath,
    },
  },
  server: {
    port: 8100,
    strictPort: true,
    fs: {
      // Allow Vite dev server to import the centralized root app.config.json.
      allow: [path.resolve(import.meta.dirname, "..")],
    },
  },
  preview: {
    port: 8100,
    strictPort: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/setupTests.ts",
    globals: true,
  },
});
