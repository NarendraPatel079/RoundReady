---
name: react-best-practices
description: >-
  Best practices and folder/workflow standards for React 19 + TypeScript +
  Vite + Tailwind CSS v4 frontend development in RoundReady. Apply whenever
  creating, refactoring, or reviewing components, hooks, API clients, state,
  forms, or tests under `frontend/`.
---

# React Best Practices (`frontend/`)

Follow these standards alongside [js-conventions](../js-conventions/SKILL.md) (`@/` and `@app-config` aliases, Tailwind CSS v4 only, atomic `utils/`).

## 1. Folder Structure (Feature-Friendly & Atomic)

Keep `frontend/src/` predictable and flat enough to scan:

```text
frontend/src/
├── api/          # Typed HTTP/SSE clients (no JSX, no React hooks)
├── components/   # Reusable UI components (PascalCase, one component per file)
├── features/     # Domain slices when a screen grows (e.g. features/chat/, features/auth/)
├── hooks/        # Reusable custom hooks (use*.ts, one hook per file)
├── types/        # Shared TypeScript interfaces/types across features
├── utils/        # Pure atomic utility functions (camelCase, one function per file)
├── config.ts     # Centralized env & @app-config re-exports
├── index.css     # Tailwind CSS v4 entry (@import "tailwindcss";)
├── main.tsx      # App mount only
└── App.tsx       # Top-level routing / shell
```

- Start simple: keep a component inside its feature folder until reused in 2+ places, then lift it to `components/`.
- Co-locate tests next to the file they test (`Component.test.tsx`, `utilName.test.ts`, `useHook.test.ts`).

## 2. Components & React 19 Purity

- **Pure rendering:** Components and hooks must return the same JSX for the same props/state/context. Never mutate props, state, or external variables during render.
- **No side effects in render:** Network calls, timers, subscriptions, and DOM mutations belong in event handlers, React 19 Actions, or `useEffect`.
- **Small, focused components:** Keep components concise and single-purpose. Extract repeated JSX or complex state transitions into child components or custom hooks.
- **Pass `ref` as a regular prop:** In React 19, avoid `forwardRef` for new components; accept `ref` directly in props.
- **Use semantic HTML & accessibility:** Prefer `<button>`, `<main>`, `<nav>`, `<label htmlFor>`, proper heading hierarchy, `aria-labelledby`/`aria-live` for dynamic status/streaming output, and visible keyboard focus states.
- **Native metadata:** React 19 hoists `<title>` and `<meta>` tags rendered in components when dynamic page titles are needed.

## 3. State, Derived Values & Effects

- **Derive instead of duplicating:** If a value can be calculated from props or existing state during render, compute it inline — do not store it in `useState` and sync it with `useEffect`.
- **Minimal state:** Keep state as close as possible to the component that uses it. Lift state only when siblings truly share it.
- **Discriminated unions for async state:** Model mutually exclusive states explicitly (e.g. `{ kind: "idle" } | { kind: "loading" } | { kind: "ready"; data } | { kind: "error"; message }`) instead of juggling overlapping booleans (`isLoading`, `isError`, `hasData`).
- **Use `useEffect` sparingly:** Only use `useEffect` to synchronize with external systems (fetching on mount, subscriptions, media queries, event listeners). Always:
  - Include every reactive dependency (exhaustive deps).
  - Return a cleanup function (e.g. `controller.abort()`, `clearTimeout`, `removeEventListener`).
- **React 19 Actions for forms/mutations:** Prefer `useActionState`, `useFormStatus`, and `useOptimistic` over hand-rolled `isSubmitting`/`error` state triplets when handling form submissions and async mutations.
- **No premature memoization:** Do not wrap everything in `useMemo`/`useCallback`. Add them only when stabilizing a dependency (e.g. `useEffect` dep), passing props to expensive memoized trees, or fixing a measured bottleneck.

## 4. Hooks Rules

- Call hooks only at the top level of React function components or custom hooks — never inside loops, conditions, or nested functions (React 19's `use()` API is the documented exception for conditional resource/context reads).
- Name custom hooks `use<Purpose>` and keep each hook in its own file under `hooks/` (or `features/<name>/hooks/`).

## 5. API Calls, Streaming & Error Handling

- Keep `fetch` logic in `frontend/src/api/` with explicit request/response TypeScript types — never scatter raw `fetch()` URLs inside components.
- Always pass and wire an `AbortSignal` so unmounted views or **Stop** buttons cancel in-flight requests and streams cleanly; ignore `AbortError` instead of flashing error banners.
- Check `response.ok` explicitly and throw clean errors (parsed via `@/utils/getErrorMessage`).
- Handle all UI states explicitly: loading, empty, success, error, and disabled-while-pending.
- Never trust or render unsanitized HTML (`dangerouslySetInnerHTML`); use safe Markdown/code rendering components when displaying LLM output.
- Never embed secrets in `VITE_*` variables — Vite bundles them publicly into client JavaScript.

## 6. Styling (Tailwind CSS v4)

- Style exclusively with Tailwind utility classes (mobile-first: base styles for mobile, then `sm:`, `md:`, `lg:`).
- Always include `dark:` variants when setting background, border, or text colors so light and dark system themes both stay readable.
- Avoid long duplicated class strings by extracting small reusable UI components (e.g. `Button`, `StatusBadge`), not component `.css` files.

## 7. TypeScript & Workflow Checklist

- Use strict TypeScript (no `any`; use `unknown` + narrowing at external boundaries like `catch` or JSON parsing).
- Prefer explicit prop interfaces and narrow union types.
- Comment on *why*, not *what*.
- Before finishing any frontend change, run inside `frontend/` (uppercase drive letter on Windows):
  1. `npm.cmd run typecheck` (`npm run typecheck` on macOS/Linux)
  2. `npm.cmd test`
  3. `npm.cmd run build`
- Add or update Testing Library tests covering the happy path, empty/loading/degraded state, and error state. Mock `fetch` cleanly and restore mocks in `afterEach`.
