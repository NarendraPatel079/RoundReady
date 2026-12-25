---
name: js-conventions
description: >-
  Project conventions for JavaScript/TypeScript backend and frontend code in
  RoundReady: path alias imports (no `../` backtracking), Tailwind CSS v4
  styling (no standard component CSS files), and atomic `utils/` folder
  structure. Apply whenever creating or editing files under `backend/` or
  `frontend/`.
---

# JS/TS Backend & Frontend Conventions

Follow these rules for all code inside `backend/` and `frontend/`.

## 1. Path Alias Imports (No Backtracking `../` Paths)

Never use relative parent-directory imports (`../`, `../../`, etc.) in `.ts`, `.tsx`, `.js`, or `.jsx` source or test files. Always use the configured defined path aliases.

### Backend (`backend/`) — Node.js Native Subpath Imports (`#`)
Defined in `backend/package.json` under `"imports"` (with `"development"` pointing to `./src/*` and `"default"` pointing to `./dist/*`), and mirrored in `backend/vitest.config.ts` for tests.

- `#config` → `src/config.ts` / `dist/config.js`
- `#app` → `src/app.ts` / `dist/app.js`
- `#utils/<name>` → `src/utils/<name>.ts` / `dist/utils/<name>.js`
- `#<module>` → `src/<module>.ts` / `dist/<module>.js`

```ts
// Good
import { createApp } from "#app";
import { loadConfig } from "#config";
import { parsePositiveInt } from "#utils/parsePositiveInt";

// Bad
import { createApp } from "../app.js";
import { parsePositiveInt } from "../../utils/parsePositiveInt.js";
```

When adding a new top-level folder in `backend/src/` (e.g. `routes/`, `middleware/`, `services/`), add its matching `#<folder>/*` entry to both `backend/package.json` `"imports"` and `backend/vitest.config.ts` `resolve.alias`.

### Frontend (`frontend/`) — TypeScript & Vite `@/` Alias
Defined in `frontend/tsconfig.json` (`compilerOptions.paths`) and `frontend/vite.config.ts` (`resolve.alias`).

- `@/*` → `src/*`
- `@app-config` → `../app.config.json`

```ts
// Good
import { App } from "@/App";
import { fetchSystemHealth } from "@/api/health";
import { normalizeBaseUrl } from "@/utils/normalizeBaseUrl";
import appConfig from "@app-config";

// Bad
import { fetchSystemHealth } from "../api/health";
import appConfig from "../../app.config.json";
```

## 2. Tailwind CSS v4 (No Standard Component CSS)

The frontend uses **Tailwind CSS v4** via `@tailwindcss/vite` (imported once via `@import "tailwindcss";` in `frontend/src/index.css`).

- Do **not** add standard component `.css` files (like `App.css`, `Chat.css`, or `Sidebar.css`).
- Style components with Tailwind utility classes directly in JSX, using `dark:` variants for dark mode and responsive prefixes (`sm:`, `md:`, `lg:`) for mobile/desktop layouts.
- Only add `@theme` tokens or minimal base rules in `frontend/src/index.css` when utility classes cannot express them (e.g., typography or design tokens).

## 3. Atomic `utils/` Folder Structure

All reusable helper/utility functions live in a dedicated `utils/` folder (`backend/src/utils/` and `frontend/src/utils/`).

- **One focused function per file** (atomic structure), named after its main export in `camelCase` (e.g. `parsePositiveInt.ts`, `normalizeBaseUrl.ts`, `getErrorMessage.ts`).
- Do **not** dump unrelated helpers into a single `utils.ts` or `helpers.ts` file.
- Keep utilities pure and small whenever possible; co-locate unit tests alongside them (`<utilName>.test.ts`).
- Always import utilities through the configured alias (`#utils/<name>` in backend, `@/utils/<name>` in frontend).
