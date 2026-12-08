import { useAuth } from "../context/useAuth";
import { useHealthStatus } from "../lib/useHealthStatus";

interface WorkspaceHomePageProps {
  sectionTitle: string;
}

export function WorkspaceHomePage({ sectionTitle }: WorkspaceHomePageProps) {
  const { user } = useAuth();
  const { health, loading, error } = useHealthStatus();

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-xl font-semibold text-slate-900">
          {sectionTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Stage B, Batch 1 repository &amp; security foundation is active.
          Authenticated role boundaries come exclusively from server-verified
          JWT claims.
        </p>

        {user && (
          <dl className="mt-4 grid gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-slate-500">Actor</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {user.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">
                Verified Role
              </dt>
              <dd className="mt-0.5 font-mono text-slate-900">{user.role}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">
                Queue Scope
              </dt>
              <dd className="mt-0.5 font-mono text-slate-900">
                {user.queueScope ?? "own-requests-only"}
              </dd>
            </div>
          </dl>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Backend Connectivity &amp; Readiness
          </h2>
          {loading && (
            <p className="mt-3 text-sm text-slate-600">
              Checking backend health endpoint...
            </p>
          )}
          {error && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}
          {!loading && !error && health && (
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              <li>
                Service:{" "}
                <span className="font-mono font-medium">{health.service}</span>{" "}
                ({health.environment})
              </li>
              <li>
                PostgreSQL connectivity:{" "}
                <span className="font-medium">
                  {health.database.status === "connected"
                    ? "Connected (SELECT 1 verified)"
                    : health.database.status === "unavailable"
                      ? "Configured, but unavailable"
                      : "Not configured in local .env"}
                </span>
              </li>
              <li>
                Persistence mode:{" "}
                <span className="font-medium">
                  {health.database.persistenceImplemented
                    ? "PostgreSQL active"
                    : "In-memory auth only (DB persistence pending Batch 2)"}
                </span>
              </li>
              <li>
                Gemini AI config:{" "}
                <span className="font-medium">
                  {health.ai.configured
                    ? `Key configured (${health.ai.model}; live call not probed by /health)`
                    : `Not yet configured (${health.ai.model})`}
                </span>
              </li>
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Maintenance &amp; IT Workflow (Empty State — Batch 2)
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            No fake metrics or mock tickets are shown here. Ticket intake,
            LangGraph + Gemini structured classification, deterministic policy
            routing, human review queues, staff updates, and live DB-backed
            admin counts will be wired in Batch 2 after migration review.
          </p>
        </div>
      </section>
    </div>
  );
}
