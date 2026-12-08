import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type {
  AdminDashboardMetrics,
  RequestRecord,
} from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import { fetchAdminDashboard, fetchRequests } from "../lib/api";
import { PriorityBadge, RequestStateBadge } from "../components/StatusBadge";

export function AdminDashboardPage() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState<AdminDashboardMetrics | null>(null);
  const [escalated, setEscalated] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([
      fetchAdminDashboard(token),
      fetchRequests(token, { state: "needs_human_review" }),
    ])
      .then(([dashboardData, escalatedItems]) => {
        if (cancelled) return;
        setMetrics(dashboardData);
        setEscalated(escalatedItems);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load admin metrics"
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, refreshTick]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Loading PostgreSQL-derived operations metrics...
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
      >
        {error ?? "Unable to load admin metrics."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Admin Operations Dashboard
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Live database-derived metrics across processed, pending, and
              escalated campus service requests.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRefreshTick((t) => t + 1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh Metrics
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">Total Requests</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {metrics.totals.all}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <p className="text-xs font-medium text-emerald-800">Processed</p>
            <p className="mt-1 text-2xl font-bold text-emerald-950">
              {metrics.totals.processed}
            </p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
            <p className="text-xs font-medium text-blue-800">Pending</p>
            <p className="mt-1 text-2xl font-bold text-blue-950">
              {metrics.totals.pending}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
            <p className="text-xs font-medium text-rose-800">Escalated</p>
            <p className="mt-1 text-2xl font-bold text-rose-950">
              {metrics.totals.escalated}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <p className="text-xs font-medium text-amber-800">
              Emergency Flagged
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-950">
              {metrics.totals.emergencyFlagged}
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Escalated Requests ({escalated.length})
            </h2>
            <Link
              to="/staff"
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Open Staff Review Queue →
            </Link>
          </div>

          {escalated.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No tickets currently waiting for human review.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {escalated.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-700">
                      {item.ticketCode}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <PriorityBadge priority={item.priority} />
                      <RequestStateBadge state={item.state} />
                    </div>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    {item.building} · Queue:{" "}
                    <span className="font-mono">
                      {item.assignedQueue ?? "triage-human-review"}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Breakdown by Category &amp; State
          </h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 text-xs">
            <div>
              <h3 className="font-medium uppercase tracking-wide text-slate-500">
                By Category
              </h3>
              <ul className="mt-2 space-y-1.5">
                {Object.entries(metrics.byCategory).map(([cat, count]) => (
                  <li
                    key={cat}
                    className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5"
                  >
                    <span className="font-mono text-slate-800">{cat}</span>
                    <span className="font-semibold text-slate-900">
                      {count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-medium uppercase tracking-wide text-slate-500">
                By State
              </h3>
              <ul className="mt-2 space-y-1.5">
                {Object.entries(metrics.byState).map(([state, count]) => (
                  <li
                    key={state}
                    className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5"
                  >
                    <span className="font-mono text-slate-800">{state}</span>
                    <span className="font-semibold text-slate-900">
                      {count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">
          Configured Service Policies ({metrics.policies.length})
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead>
              <tr className="text-slate-500">
                <th className="py-2 pr-4 font-medium">Category</th>
                <th className="py-2 pr-4 font-medium">Queue</th>
                <th className="py-2 pr-4 font-medium">Min Confidence</th>
                <th className="py-2 pr-4 font-medium">Auto-Route</th>
                <th className="py-2 pr-4 font-medium">SLA Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {metrics.policies.map((pol) => (
                <tr key={pol.id}>
                  <td className="py-2 pr-4 font-mono font-medium">
                    {pol.category}
                  </td>
                  <td className="py-2 pr-4 font-mono">{pol.queueName}</td>
                  <td className="py-2 pr-4">
                    {Math.round(pol.minConfidence * 100)}%
                  </td>
                  <td className="py-2 pr-4">
                    {pol.allowAutoRoute ? "Enabled" : "Disabled"}
                  </td>
                  <td className="py-2 pr-4">{pol.slaTargetHours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">
          Recent Append-Only Audit Events ({metrics.recentAuditEvents.length})
        </h2>
        {metrics.recentAuditEvents.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No audit events yet.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-xs">
            {metrics.recentAuditEvents.map((ev) => (
              <li
                key={ev.id}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">
                    {ev.ticketCode ?? ev.requestId} ·{" "}
                    {ev.fromState ? `${ev.fromState} → ` : "init → "}
                    {ev.toState}
                  </span>
                  <span className="text-slate-500">
                    {ev.actorRole} · {new Date(ev.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-700">{ev.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
