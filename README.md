# CampusFix — Campus Operations & Service Automation Platform

> **Eligibility Notice:** Pre-event code-reuse rules, official rubric weights, and final submission cutoff for NIAT Build to Ship are **not yet confirmed**. Keep this repository local/private and do not represent it as event-eligible or submit it until organizer rules are explicitly confirmed.

## Purpose & Hackathon MVP Scope

CampusFix is designed to grow into a college-wide operations and service automation platform. For the hackathon MVP, scope is strictly bounded to **one complete workflow**: **campus maintenance and IT service requests** (intake → structured AI classification → deterministic policy routing → human review where required → staff updates → admin dashboard).

Future campus departments (hostel, library, transport, events, assets, preventive maintenance, multi-campus) are explicitly out of scope for this MVP.

## Current Foundation Status (Honest Baseline)

- **Authentication store:** Currently **in-memory only** (`InMemoryAuthStore` in `server/src/auth/store.ts`). Users reset on server restart, and **database persistence is not yet implemented**.
- **PostgreSQL (`pg`):** `pg.Pool` is configured and ready (`server/src/db/pool.ts`) with bounded pool sizing (`PG_POOL_MAX`, default `5`) and TLS certificate verification (`rejectUnauthorized: true` on non-local hosts). `/api/health` distinguishes `not_configured`, `connected` (`SELECT 1`), and `unavailable`, and explicitly reports `persistenceImplemented: false`.
- **Database migration:** `supabase/migrations/20261208045913_initial_campusfix_schema.sql` is **local only and has not been applied** to the hosted Supabase project (`pgndlvqofguakgqjvsof`).
- **AI & Agent Layer:** `server/src/ai/geminiAdapter.ts` (`@google/genai` Interactions API + Zod) and `server/src/agent/foundationGraph.ts` (2-node LangGraph.js `StateGraph`) are foundation modules only; full workflow execution and live Gemini verification are deferred to Batch 2.

```text
[Browser: React 19 + Vite 8 + Tailwind v4]
        |  (Bearer JWT; zero secrets in client)
        v
[Express 5 + Zod + jose + bcryptjs]
   |-- GET /api/health  (distinguishes configured vs SELECT 1 connected vs unavailable)
   |-- POST /api/auth/login & GET /api/auth/me  (InMemoryAuthStore in Batch 1)
   |-- [LangGraph.js Foundation StateGraph] ---> [@google/genai Interactions API]
   |
   v  (pg.Pool via DATABASE_URL — persistence & queries wired in Batch 2)
[Isolated Supabase PostgreSQL 17 (Migration Local Only — Not Yet Applied)]
```

## Database Connection Setup (For Next Milestone)

CampusFix uses the Node.js `pg` driver with `pg.Pool` (server-side only), **not** the Supabase Data REST API (`anon`/`authenticated` Data API access is closed via RLS and `REVOKE ALL`).

1. **Local Windows / persistent Express development (IPv4-compatible):**
   Copy the exact **Session pooler** URI from **Supabase Dashboard → CampusFix (`pgndlvqofguakgqjvsof`) → Connect → Session pooler**. Never invent the pooler hostname, username, or password. Non-local `DATABASE_URL` URIs enforce TLS certificate verification (`rejectUnauthorized: true`); insecure parameters such as `sslmode=disable`, `sslmode=prefer`, or `sslmode=no-verify` are rejected at startup.
2. **Production hosting:** Verify the hosting platform's network (IPv6 vs. IPv4, long-lived server vs. serverless) before choosing Direct IPv6, Session pooler (`5432`), or Transaction pooler (`6543`).
3. **Secrets safety:** Enter `DATABASE_URL`, `GEMINI_API_KEY`, `JWT_SECRET`, and optional `DEMO_SEED_PASSWORD` only in your local gitignored `.env` file (copied from `.env.example`). Never commit `.env`, print secrets, or expose them in `VITE_*` variables.

## Local Setup

1. Install dependencies from the repository root:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` locally (do not commit `.env`):
   ```bash
   cp .env.example .env
   ```
   Supported variables:
   - `NODE_ENV` (`development` | `test` | `production`), `PORT` (default `4000`), `CORS_ORIGIN` (default `http://localhost:5173`)
   - `JWT_SECRET` (random string, minimum 32 characters)
   - `DEMO_SEED_PASSWORD` (optional local-only password for synthetic `@campusfix.demo` accounts; refused in `production`)
   - `GEMINI_API_KEY` (backend-only; synthetic data only on Free tier), `GEMINI_MODEL` (default `gemini-3.8-flash`)
   - `DATABASE_URL` (server-only `postgres://` or `postgresql://` URI), `PG_POOL_MAX` (default `5`, max `10`)
   - `VITE_API_BASE_URL` (optional public API base URL; leave empty locally to use Vite `/api` proxy)

## Scripts

- `npm run dev` — start Express API (`:4000`) and Vite client (`:5173`)
- `npm run typecheck` — TypeScript check across `shared`, `server`, and `client`
- `npm run lint` — ESLint across the repository
- `npm test` — Vitest unit/integration tests (`server` + `client`)
- `npm run build` — build `shared`, `server`, and `client`
