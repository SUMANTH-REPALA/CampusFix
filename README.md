# CampusFix — Campus Operations & Service Automation Platform

> **Build to Ship Eligibility & Release Notice:** Organizer-specific rules for **Build to Ship** (exact cutoff/timezone, team eligibility, pre-event code-reuse policy, repository size limits, branch restrictions, and submission portal details) remain **UNKNOWN** until confirmed directly by organizers. Keep secrets local, keep this repository local/private until release gates are explicitly approved, and use synthetic demo data only.

## Problem Statement & MVP Scope

Campus maintenance and IT service requests are often filed as unstructured text across emails or forms, delaying routing, hiding life-safety hazards, and leaving requesters and operations managers without visibility.

CampusFix implements **one complete bounded workflow** aligned to **Theme 6 — Workflow & Business Automation Agents**:
`Requester Intake → Zod Validation → Bounded 5-Node LangGraph Plan → Gemini Structured Classification (with Deterministic Fallback) → Policy & Safety Risk Gatekeeper → PostgreSQL Persistence → Auto-Routing or Human Review → Staff Queue Execution → Requester Close/Reopen → DB-Derived Admin Dashboard & Append-Only Audit Trail`.

Other campus domains (hostel, library, transport, events, assets, preventive maintenance, multi-campus) are explicitly out of scope for this MVP.

## Architecture & Agent Design

```text
[React 19 + Vite 8 + Tailwind CSS v4]
        |  (Bearer JWT; zero secrets or service keys in client bundle)
        v
[Express 5 + TypeScript + Zod + jose + bcryptjs]
   |-- GET  /api/health                  (DB readiness + fail-closed in production)
   |-- POST /api/auth/login, GET /api/auth/me
   |-- /api/requests (POST, GET, GET /:id, /:id/clarify, /:id/decision, /:id/status, /:id/requester-action)
   |-- /api/admin/dashboard, /api/admin/policies
   |
   +--> [Bounded 5-Node LangGraph.js DAG: campusfix_service_triage_v1]
          1. create_and_plan     -> Tool: create_request (idempotent via clientRequestId + pg advisory lock)
          2. classify_issue      -> Tool: classify_request (@google/genai Interactions API + Zod + deterministic fallback)
          3. lookup_policy       -> Tool: lookup_service_policy (service_policies table lookup)
          4. evaluate_policy     -> Deterministic safety keyword, confidence, and risk rules
          5. route_and_persist   -> Tool: assign_or_escalate_request -> assigned | needs_clarification | needs_human_review
          + Authorized Queue & Status Tools: get_authorized_requests, update_request_status
   |
   v  (Server-only pg.Pool via DATABASE_URL; TLS verified on non-local hosts)
[PostgreSQL 17: user_profiles, service_policies, requests, request_audit_events, agent_executions, agent_tool_traces]
```

### Security & Governance Highlights

- **Server-Verified Authentication & RBAC:** HS256 JWTs (`iss: campusfix-api`, `aud: campusfix-client`, 2h expiry) via `jose` and bcrypt password hashing. Ownership (`requester`), queue scope (`staff`), and full operational visibility (`admin`) are enforced server-side on every read/mutation.
- **Deterministic Authority Over AI:** Gemini outputs strict JSON validated with Zod (`ClassificationOutputSchema`), bounded timeouts/retries, and a deterministic fallback when unconfigured or invalid. Life-safety hazards (`fire`, `smoke`, `gas leak`, `sparking`, `live wire`, `electric shock`, `major flood`, `burning smell`), low confidence, abstentions, or `HIGH`/`CRITICAL` policy thresholds always route to `needs_human_review`.
- **PostgreSQL Persistence & Append-Only Protection:** Database triggers (`prevent_append_only_mutation`) reject `UPDATE`, `DELETE`, and `TRUNCATE` on `request_audit_events` and `agent_tool_traces`. RLS `deny_all_*` policies and `REVOKE ALL` lock down Supabase Data API roles (`anon`, `authenticated`). In `production`, server startup and `/api/health` fail closed if PostgreSQL is absent or unreachable.
- **Hosted Schema Boundary:** [20261208045913_initial_campusfix_schema.sql](supabase/migrations/20261208045913_initial_campusfix_schema.sql) has been applied only to the isolated local PostgreSQL 17 test container (`campusfix_local_pg17` on `127.0.0.1:55432`) and has **not** been applied to hosted Supabase (`pgndlvqofguakgqjvsof`).

## Local Setup & Execution

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Start an isolated local PostgreSQL 17 database** (example port `55432`, leaving any existing databases untouched), and apply [20261208045913_initial_campusfix_schema.sql](supabase/migrations/20261208045913_initial_campusfix_schema.sql).
3. **Configure environment locally** (copy `.env.example` to gitignored `.env`, or pass variables in-process; never commit secrets):
   - `NODE_ENV` (`development` | `test` | `production`), `PORT` (default `4000`), `CORS_ORIGIN` (`http://localhost:5173`)
   - `JWT_SECRET` (random string, minimum 32 characters)
   - `DATABASE_URL` (server-only `postgresql://` / `postgres://` URI; non-local URIs enforce TLS certificate verification)
   - `PG_POOL_MAX` (default `5`, max `10`)
   - `GEMINI_API_KEY` (optional backend-only key; deterministic fallback runs safely when omitted), `GEMINI_MODEL` (default `gemini-3.8-flash`)
   - `DEMO_SEED_PASSWORD` (optional non-production local demo password for synthetic `@campusfix.demo` users; refused in `production`)
   - `VITE_API_BASE_URL` (leave empty locally to use Vite `/api` proxy)
4. **Build shared contracts & run locally:**
   ```bash
   npm run build
   npm run dev
   ```
   Open `http://localhost:5173` (synthetic accounts when seeded: `requester@campusfix.demo`, `staff@campusfix.demo`, `itstaff@campusfix.demo`, `admin@campusfix.demo`).

## Verification Scripts

- `npm run typecheck` — TypeScript check across `shared`, `server`, and `client`
- `npm run lint` — ESLint across the repository
- `npm test` — Vitest unit and PostgreSQL integration suites (`server` + `client`)
- `npm run build` — Build `shared`, `server`, and `client` production artifacts
