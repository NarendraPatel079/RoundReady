# React 19 Study Notes (Sample)

## Component Purity and Effects
React 19 expects components and hooks to remain pure: given the same props, state, and context, they must return the same JSX without mutating external variables during render.

Side effects such as fetching data, timers, and subscriptions belong inside event handlers, React 19 Actions, or `useEffect`. Whenever an effect starts an async request, always pass an `AbortController` signal and call `controller.abort()` inside the cleanup function so stale responses never overwrite newer state.

## Derived State Rule
Do not copy props into `useState` and synchronize them with `useEffect`. If a value can be calculated from existing props or state, compute it directly during render. Use discriminated unions (for example `idle | loading | ready | error`) instead of multiple overlapping booleans.

## React 19 Forms and Refs
In React 19, `forwardRef` is no longer required for new components because `ref` can be accepted directly as a regular prop. For form mutations, prefer `useActionState`, `useFormStatus`, and `useOptimistic` instead of manually tracking separate `isSubmitting` and `error` state variables.

## Frontend Performance Checklist
- Keep state as close as possible to the component that uses it to limit unnecessary re-renders.
- Do not wrap every function in `useCallback` or `useMemo` prematurely; optimize when stabilizing effect dependencies or after measuring a real bottleneck.
- Code-split heavy libraries such as Markdown renderers or syntax highlighters when bundle size exceeds 500 kB.
