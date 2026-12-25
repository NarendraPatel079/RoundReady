import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface AppMetadata {
  name: string;
  version: string;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
// Works from both backend/src/utils (tsx/vitest) and backend/dist/utils (node dist/server.js).
const DEFAULT_APP_CONFIG_PATH = path.resolve(currentDir, "../../../app.config.json");

export function loadAppMetadata(configPath: string = DEFAULT_APP_CONFIG_PATH): AppMetadata {
  try {
    const raw = fs.readFileSync(configPath, "utf-8");
    const parsed = JSON.parse(raw) as { name?: string; version?: string };
    return {
      name: parsed.name ?? "RoundReady",
      version: parsed.version ?? "0.1.0",
    };
  } catch {
    return { name: "RoundReady", version: "0.1.0" };
  }
}
