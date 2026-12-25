import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
  },
  resolve: {
    alias: {
      "#config": path.resolve(import.meta.dirname, "src/config.ts"),
      "#app": path.resolve(import.meta.dirname, "src/app.ts"),
      "#models": path.resolve(import.meta.dirname, "src/models"),
      "#repositories": path.resolve(import.meta.dirname, "src/repositories"),
      "#services": path.resolve(import.meta.dirname, "src/services"),
      "#controllers": path.resolve(import.meta.dirname, "src/controllers"),
      "#routes": path.resolve(import.meta.dirname, "src/routes"),
      "#middleware": path.resolve(import.meta.dirname, "src/middleware"),
      "#schemas": path.resolve(import.meta.dirname, "src/schemas"),
      "#types": path.resolve(import.meta.dirname, "src/types"),
      "#utils": path.resolve(import.meta.dirname, "src/utils"),
    },
  },
});
