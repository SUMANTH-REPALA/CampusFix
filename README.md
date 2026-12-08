# CampusFix — Campus Operations & Service Automation Platform

> **Eligibility Notice:** Pre-event code-reuse rules, official rubric weights, and final submission cutoff for NIAT Build to Ship are **not yet confirmed**. Keep this repository local/private and do not represent it as event-eligible or submit it until organizer rules are explicitly confirmed.

## Purpose & Hackathon MVP Scope

CampusFix is designed to grow into a college-wide operations and service automation platform. For the hackathon MVP (**Batch 1–2**), scope is strictly bounded to **one complete workflow**: **campus maintenance and IT service requests** (intake → structured AI classification → deterministic policy routing → human review where required → staff updates → admin dashboard).

Future campus departments (hostel, library, transport, events, assets, preventive maintenance, multi-campus) are explicitly out of scope for this MVP.

## Architecture Overview (Batch 1 Foundation)

- **Frontend (`client/`):** React 19, Vite, React Router, Tailwind CSS v4 (zero secrets or DB credentials in browser code).
- **Backend (`server/`):** Node.js, Express 5, TypeScript, Zod validation, `helmet`, strict CORS, rate-limited `/api/auth`, server-verified JWT (`jose`), `bcryptjs`.
- **Shared (`shared/`):** Canonical request states, roles, and Zod contracts.
- **Database (`supabase/migrations/`):** Local PostgreSQL 17 migration targeting isolated Supabase project `CampusFix` (`pgndlvqofguakgqjvsof`, `ap-northeast-1`). **Not applied to the hosted database in Batch 1.**
  - **Security Note:** RLS is enabled and closed to `anon`/`authenticated` on all exposed `public` tables. If the Express backend connects using `SUPABASE_SECRET_KEY` (which bypasses RLS), Express enforces every actor, role, ownership, queue-scope, and workflow-transition check in server middleware and repository logic.
- **AI & Agent Layer (`server/src/ai/` & `server/src/agent/`):** `@google/genai` (Interactions API with `response_format` JSON schema + independent Zod validation) and embedded `@langchain/langgraph` (`StateGraph`).

```text
[Browser: React + Vite]
        |  (HTTPS + Bearer JWT)
        v
[Express API + Zod + jose + bcryptjs]
   |-- GET /api/health
   |-- POST /api/auth/login & GET /api/auth/me
   |-- [LangGraph.js Bounded StateGraph] ---> [@google/genai Interactions API]
   |                                                (JSON Schema + Zod validation)
   v
[Isolated Supabase PostgreSQL 17 (Pending Review & Remote Apply)]
```

## Local Setup

1. Install dependencies from the repository root:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` locally and fill in your own secrets:
   ```bash
   cp .env.example .env
   ```
   Required/supported variables in `.env` (never commit `.env` or share secret values):
   - `NODE_ENV` (`development` | `test` | `production`)
   - `PORT` (default `4000`)
   - `CORS_ORIGIN` (default `http://localhost:5173`)
   - `JWT_SECRET` (random string, minimum 32 characters)
   - `GEMINI_API_KEY` (backend-only; synthetic data only on Free tier)
   - `GEMINI_MODEL` (default `gemini-3.8-flash`)
   - `SUPABASE_URL` & `SUPABASE_SECRET_KEY` (backend-only)
   - `DEMO_SEED_PASSWORD` (optional local-only password for `@campusfix.demo` synthetic users; refused in `production`)
   - `VITE_API_BASE_URL` (optional public API base URL; leave empty locally to use Vite `/api` proxy)

## Scripts

Run from the repository root:

- `npm run dev` — start both Express API (`:4000`) and Vite client (`:5173`)
- `npm run typecheck` — TypeScript check across `shared`, `server`, and `client`
- `npm run lint` — ESLint across the repository
- `npm test` — Vitest unit/integration tests (`server` + `client`)
- `npm run build` — build `shared`, `server`, and `client`

## Current Limitations & Next Batch (Batch 2)

- Database migration `supabase/migrations/20261208045913_initial_campusfix_schema.sql` has **not** been applied to the hosted Supabase database.
- Full ticket CRUD, LangGraph + Gemini classification/policy routing, human approval queue, staff updates, and DB-derived admin metrics are deferred to **Batch 2** after Batch 1 review and remote migration approval.
- Live Gemini API smoke test is `NOT RUN` in Batch 1 (mocked in automated tests; local `.env` secrets not configured).
