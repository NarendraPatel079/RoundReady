# 09 — Production Hardening & Final Deployment Checklist

## What It Is
**Production hardening** layers independent security, reliability, and cost-control checks ("defense in depth") around a working app so no single bug or abusive request takes it down:
- **HTTP security headers (`helmet` v8 + Render static headers):** Prevents MIME sniffing, clickjacking, and removes `X-Powered-By`.
- **Reverse-proxy awareness (`trust proxy`) + tiered rate limiting (`express-rate-limit` v8):** Tracks real client IPs behind Render's proxy and returns clean `HTTP 429` JSON on abusive bursts (while keeping `/health` exempt).
- **Upload hardening (extension + size + magic bytes + filename sanitization):** Blocks spoofed renamed files (`fake.pdf`, `fake.docx`, binary `.md`) and strips path-traversal characters (`../../etc/passwd`).
- **Prompt-injection defence (`<untrusted_source>` fences + detector):** Treats uploaded documents strictly as untrusted data and neutralizes delimiter-escape attempts.
- **Bounded embedding cache (`OrderedDict` LRU+TTL):** Deduplicates repeated queries inside `ai-service` to save free-tier Gemini embedding quota.
- **Structured JSON request logs + `X-Request-Id`:** Correlates requests across logs without ever logging tokens, passwords, file bytes, or raw user messages.

## Why It Is Used Here
RoundReady is publicly deployed on free tiers with strict quotas and processes untrusted user files inside LLM prompts. Phase 9 closes the most common production gaps before calling the app complete: brute-force auth attempts, spoofed file uploads, indirect prompt injection inside PDFs/notes, wasted embedding calls, and opaque logs.

## Architecture / Flow Diagram

```mermaid
flowchart LR
    U["User Browser<br/>(Render Static + Security Headers)"] --> H["Helmet v8 + CORS + trust proxy<br/>+ X-Request-Id JSON Logger"]
    H --> RL["Tiered Rate Limiters<br/>(auth: 10/15m | upload: 15/h | api: 120/15m)<br/>(/health exempt)"]
    RL --> V["Zod Validation + JWT Auth +<br/>sanitizeFilename()"]
    V --> AI["FastAPI AI Service<br/>(X-Internal-Key)"]
    AI --> MB["Magic-Byte Check<br/>(%PDF- | PK\\x03\\x04 | no NUL)"]
    AI --> PI["Prompt-Injection Fence<br/>(<untrusted_source> + sanitizer)"]
    AI --> C["TTL Embedding Cache<br/>(256 entries, 600s TTL)"]
```

## How the Code Works

### Backend (`backend/`, port `8101`)
- [backend/src/utils/sanitizeFilename.ts](../backend/src/utils/sanitizeFilename.ts) + [sanitizeFilename.test.ts](../backend/src/utils/sanitizeFilename.test.ts): Strips path traversal (`../`, `..\\`), control chars, and unsafe symbols (max 120 chars).
- [backend/src/middleware/requestLogger.ts](../backend/src/middleware/requestLogger.ts): Validates/generates `X-Request-Id` and logs single-line JSON `{ level, requestId, method, path, status, durationMs, userId? }` on `finish` (never logs secrets or chat bodies).
- [backend/src/middleware/rateLimiters.ts](../backend/src/middleware/rateLimiters.ts): `apiLimiter` (`120 / 15 min`), `authLimiter` (`10 / 15 min`), `uploadLimiter` (`15 / hour`), returning `{ error, code: "rate_limited" }` with `standardHeaders: "draft-8"`.
- [backend/src/config.ts](../backend/src/config.ts): Adds `trustProxy` (auto-on in production) and `rateLimitEnabled` (auto-off in `test` unless explicitly overridden).
- [backend/src/app.ts](../backend/src/app.ts), [authRoutes.ts](../backend/src/routes/authRoutes.ts), [fileRoutes.ts](../backend/src/routes/fileRoutes.ts), [fileController.ts](../backend/src/controllers/fileController.ts): Wires `trust proxy`, `requestLogger`, `helmet()`, tiered limiters, and `sanitizeFilename()`.
- [backend/src/phase9.test.ts](../backend/src/phase9.test.ts): Verifies Helmet headers, `X-Request-Id`, `429` throttling, and `/health` exemption.

### AI Service (`ai-service/`, port `8102`)
- [ai-service/app/security/prompt_guard.py](../ai-service/app/security/prompt_guard.py): `detect_prompt_injection()` (logs matched rule names only, never raw text) and `fence_untrusted_source()` (escapes breakout tags like `</untrusted_source>`, `[SOURCE`, `[SYSTEM]`).
- [ai-service/app/security/embedding_cache.py](../ai-service/app/security/embedding_cache.py): Thread-safe bounded `OrderedDict` LRU+TTL cache keyed by `(model, normalized_text)` (`256` entries, `600s` TTL).
- [ai-service/app/rag/extractors.py](../ai-service/app/rag/extractors.py): `_verify_magic_bytes()` rejects spoofed `.pdf`, `.docx`, and binary `.txt`/`.md` uploads before parsing.
- [ai-service/app/main.py](../ai-service/app/main.py): Wraps RAG excerpts in `<untrusted_source>` fences and checks/populates `embedding_cache` inside `POST /v1/embeddings/query`.
- [ai-service/tests/test_security.py](../ai-service/tests/test_security.py): Tests spoofed magic bytes, prompt-injection fencing, and embedding cache deduplication + TTL expiry.

### Deployment (`render.yaml`)
- Adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin` response headers to `roundready-frontend`.
- Adds `TRUST_PROXY=true`, `RATE_LIMIT_ENABLED=true`, `EMBEDDING_CACHE_MAX_SIZE=256`, and `EMBEDDING_CACHE_TTL_SECONDS=600`.

## Final Production Deployment Checklist (Render Blueprint)
- [ ] Push repository to GitHub `main` branch (confirm `.env` files are **never** committed — `git status` clean).
- [ ] Confirm GitHub Actions CI passes all 3 jobs (including `python -m scripts.run_evals --mode local`).
- [ ] Deploy via Render Blueprint ([render.yaml](../render.yaml)) — verify secrets are set in the Render Dashboard only (`GEMINI_API_KEY`, `MONGODB_URI`, `JWT_SECRET` ≥ 32 chars, matching `INTERNAL_API_KEY`, optional `LANGSMITH_API_KEY`).
- [ ] Verify MongoDB Atlas M0 has Network Access configured and `vector_index` created (cosine fallback protects you if still building).
- [ ] Confirm `CORS_ORIGIN` on `roundready-backend` matches the exact `roundready-frontend` URL (no trailing slash), and `VITE_API_BASE_URL` on `roundready-frontend` matches `roundready-backend` (triggers static rebuild!).
- [ ] Smoke-test live endpoints: `/health`, `/api/health`, signup/login, streaming chat + Stop, file upload + citation + delete, tool call, MCP popover, LangGraph Plan revision + Approve.
- [ ] Confirm **only sample/anonymized data** is used on free AI tiers.

## How to Run and Test

```powershell
# 1. AI service (tests + offline eval gate)
Set-Location E:\projects\ai-lesson\ai-service; .\.venv\Scripts\pytest -v; .\.venv\Scripts\python -m scripts.run_evals --mode local

# 2. Backend (typecheck + tests + build)
Set-Location E:\projects\ai-lesson\backend; npm.cmd run typecheck; npm.cmd test; npm.cmd run build

# 3. Frontend (typecheck + tests + build)
Set-Location E:\projects\ai-lesson\frontend; npm.cmd run typecheck; npm.cmd test; npm.cmd run build
```

### Deliberate Break-and-Observe Exercise
Rename a plain text file to `fake.pdf` and try uploading it (or test directly with Python):

```powershell
Set-Location E:\projects\ai-lesson\ai-service
.\.venv\Scripts\python -c "from app.rag.extractors import extract_sections; extract_sections('fake.pdf', b'not really a pdf')"
```

**Expected result:** Raises `DocumentExtractionError: Invalid PDF signature. File must be a real PDF.` — even though the extension is `.pdf`!

## Common Errors
- **All users get `429` together behind a proxy:** `TRUST_PROXY` is `false` in production, so `express-rate-limit` sees only the load balancer's IP. Keep `TRUST_PROXY=true` on Render.
- **Legitimate `.pdf` fails magic-byte check:** The file is corrupted or actually HTML/renamed image bytes; re-export as a genuine PDF.
- **Embedding cache serves stale vectors after model swap:** Cache keys include `embedder.model_name`, so switching embedding models automatically isolates entries.

## Trade-offs
| Decision | Upside | Trade-off |
| :--- | :--- | :--- |
| **In-memory rate limiter & embedding cache** | Zero extra infrastructure (no paid Redis!), instant speed | Resets on container restart and is per-instance (fine for single Render free-tier web service; swap to Redis when scaling horizontally) |
| **Regex prompt-injection detector + XML fences** | Zero latency, zero token cost, blocks delimiter escapes deterministically | Cannot catch every creative paraphrased attack — layer with least-privilege tools & human approval (`Phase 6`) |
| **Structured JSON stdout logs** | Works natively with Render log search and zero SaaS cost | No long-term log retention/alerting dashboards without an external log sink |

## Interview Questions
1. **Why do you need `app.set("trust proxy", 1)` when using `express-rate-limit` behind Render or Nginx?**
   Without it, `req.ip` is the reverse proxy's IP — so one abusive user triggers `429` for every single visitor. Trusting 1 proxy hop reads `X-Forwarded-For` safely.
2. **Why isn't checking the file extension (`.pdf`) sufficient for upload security?**
   Anyone can rename an executable or random binary to `.pdf`. Checking **magic bytes** (`%PDF-`, ZIP `PK\x03\x04`, no NUL bytes in text) verifies the actual file format.
3. **What is indirect prompt injection in RAG, and how does RoundReady defend against it?**
   Malicious instructions hidden inside uploaded PDFs/notes try to override the system prompt. RoundReady wraps excerpts in `<untrusted_source>` fences, escapes closing tags, instructs the LLM to treat excerpts strictly as data, and enforces tool validation + human approval.
4. **Why must structured request logs exclude `Authorization`, passwords, and raw chat messages?**
   Logs are often retained longer, indexed broadly, or viewed by support engineers — logging credentials or PII creates a severe data-leak blast radius.
5. **What does the `X-Request-Id` header enable in a multi-service architecture?**
   It ties together frontend failures, backend JSON logs, and downstream troubleshooting using one safe correlation ID.
6. **Why exempt `/health` from rate limiting?**
   Platform health probes (like Render) poll `/health` continuously; throttling it could falsely mark a healthy server as down and trigger restart loops.
7. **What are the limits of in-memory rate limiting and caching?**
   State lives in one Node/Python process, so restarts clear it and multiple replicas do not share counters. At multi-instance scale, move both to a shared store like Redis.
8. **Why is "defense in depth" especially important for agentic AI apps?**
   LLMs are non-deterministic and can be manipulated by untrusted content. Layering perimeter limits, magic-byte validation, prompt fences, strict tool schemas, retry/step caps, and human approval ensures no single failure causes harm.

## Official Doc Links
- [Helmet Documentation](https://helmetjs.github.io/)
- [express-rate-limit Documentation](https://express-rate-limit.mintlify.app/)
- [Express Behind Proxies (`trust proxy`)](https://expressjs.com/en/guide/behind-proxies.html)
- [OWASP Top 10 for LLM Applications (Prompt Injection)](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- [Render Static Site Headers](https://render.com/docs/static-sites#custom-headers)

*Last updated: 2026-12-26*

## Change history
- `2026-12-26` (Phase 9): Created final production-hardening guide and Render deployment checklist covering Helmet v8, tiered `express-rate-limit` v8, `trust proxy`, JSON logging with `X-Request-Id`, `sanitizeFilename`, magic-byte upload checks, `<untrusted_source>` RAG prompt-injection fences, and bounded TTL+LRU query-embedding caching.
