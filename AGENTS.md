# AGENTS.md — AI Interview Coach

Full project brief: [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md). Read it before starting any phase.

## Hard Rules
1. **Free services only.** Never add anything requiring payment or a credit card. If something is unavailable or paid, stop and propose a free alternative before coding.
2. **Verify current official docs** before using any library, model, or service. Do not rely on memory for versions, model names, or free-tier limits.
3. **One phase at a time.** Stop at the end of each phase. Start the next phase only when the user writes exactly: `APPROVED, START PHASE <number>`.
4. **Plan before coding.** Present an implementation plan for the phase and wait for explicit user approval before writing code.
5. **No secrets in code or Git.** Commit `.env.example` files with placeholders only.
6. **No Databricks runtime dependency.** Databricks is strictly a separate learning track (`databricks/`).
7. **Minimal, readable code.** Comment on *why*, not *what*. Do not add unrequested features. Keep everything inside this single root folder and Git repository.
8. **Ask, do not guess.** If a requirement is unclear or conflicting, ask the user before proceeding.

## Coding Conventions & Agent Skills (JS/TS)
Read the relevant skill under `.agents/skills/` before creating or editing code:
- [.agents/skills/js-conventions/SKILL.md](.agents/skills/js-conventions/SKILL.md) — **No `../` imports** (`#` subpath imports in `backend/`, `@/` and `@app-config` in `frontend/`), **Tailwind CSS v4 only** (no component `.css` files), and **atomic `utils/` folders** (one focused function per file).
- [.agents/skills/react-best-practices/SKILL.md](.agents/skills/react-best-practices/SKILL.md) — React 19 purity, state/effects, hooks, API/streaming cleanup, accessibility, Tailwind layout, and testing workflow for `frontend/`.
- [.agents/skills/node-best-practices/SKILL.md](.agents/skills/node-best-practices/SKILL.md) — Node.js 22+ & Express 5 layered architecture, async error handling, config/secrets, security, timeouts, TypeScript 7 ESM, and testing workflow for `backend/`.

## Per-Phase Deliverables
Every phase must deliver:
1. Goal and plain-English concept explanation before the plan.
2. Working code with automated tests, deployed to the live environment.
3. Exact run/test steps, expected results, and one deliberate break-and-observe exercise.
4. Topic README under `README/` (see Documentation Rules below).
5. 8 interview questions with short answers, followed by a quiz on 3 of them (wait for user replies).
6. Summary of what changed, known limits, what comes next — then STOP.

## Documentation Rules
- Directory: `README/` at the repository root.
- Files: `README/00-index.md` plus one file per topic (e.g., `README/00-setup.md`, `README/01-llm-basics.md`, `README/03-rag.md`).
- Required sections in every topic README:
  - What it is
  - Why it is used here
  - Architecture/flow diagram (Mermaid)
  - How the code works (with file paths)
  - How to run and test
  - Common errors
  - Trade-offs
  - Interview questions
  - Official doc links
  - `Last updated` date
- **Keep docs in sync:** Whenever a phase modifies earlier behavior, update every affected earlier README in the same phase and add a `Change history` line explaining what changed and why.
- A phase is **not complete** until all affected READMEs are updated and listed in the phase summary.
