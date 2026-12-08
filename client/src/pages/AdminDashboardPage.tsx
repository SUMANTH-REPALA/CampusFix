import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type {
  AdminDashboardMetrics,
  RequestPriority,
  RequestRecord,
  RequestState,
} from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import { fetchAdminDashboard, fetchRequests } from "../lib/api";
import {
  formatCategoryLabel,
  formatStateLabel,
  formatTimestamp,
  PRIORITY_LABELS,
} from "../lib/formatters";
import {
  PriorityBadge,
  RequestStateBadge,
  SlaBadge,
} from "../components/StatusBadge";
import {
  ArrowRightIcon,
  RefreshIcon,
  SearchIcon,
} from "../components/Icons";
import { CardSkeleton, EmptyState } from "../components/EmptyState";

export function AdminDashboardPage() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState<AdminDashboardMetrics | null>(null);
  const [allTickets, setAllTickets] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [snapshotTimeMs, setSnapshotTimeMs] = useState(() => Date.now());

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([fetchAdminDashboard(token), fetchRequests(token)])
      .then(([dashboardData, ticketItems]) => {
        if (cancelled) return;
        setMetrics(dashboardData);
        setAllTickets(ticketItems);
        setSnapshotTimeMs(Date.now());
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

  const escalated = useMemo(
    () => allTickets.filter((t) => t.state === "needs_human_review"),
    [allTickets]
  );

  // Real open-work ageing bands derived strictly from stored open ticket timestamps (Notion Section 20D)
  const ageingBands = useMemo(() => {
    const openTickets = allTickets.filter(
      (t) => t.state !== "resolved" && t.state !== "closed"
    );
    let under4h = 0;
    let from4to24h = 0;
    let over24h = 0;
    for (const t of openTickets) {
      const ageHours = (snapshotTimeMs - new Date(t.createdAt).getTime()) / 3_600_000;
      if (ageHours < 4) under4h++;
      else if (ageHours <= 24) from4to24h++;
      else over24h++;
    }
    return {
      openTotal: openTickets.length,
      under4h,
      from4to24h,
      over24h,
    };
  }, [allTickets, snapshotTimeMs]);

  const filteredAuditEvents = useMemo(() => {
    if (!metrics) return [];
    const q = auditFilter.trim().toLowerCase();
    if (!q) return metrics.recentAuditEvents;
    return metrics.recentAuditEvents.filter((ev) => {
      return (
        (ev.ticketCode ?? ev.requestId).toLowerCase().includes(q) ||
        ev.actorRole.toLowerCase().includes(q) ||
        ev.toState.toLowerCase().includes(q) ||
        ev.reason.toLowerCase().includes(q)
      );
    });
  }, [metrics, auditFilter]);

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton rows={4} />
        <CardSkeleton rows={4} />
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div
        role="alert"
        className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] p-6 text-sm text-[var(--cf-danger-text)]"
      >
        {error ?? "Unable to load admin metrics."}
      </div>
    );
  }

  const totalAll = Math.max(metrics.totals.all, 1);
  const completionPct = Math.round((metrics.totals.processed / totalAll) * 100);
  const reopenedCount = metrics.byState.reopened ?? 0;

  return (
    <div className="space-y-6">
      {/* KPI Header Card */}
      <section className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
              Admin Operations Dashboard
            </h1>
            <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">
              Database-derived operational totals, open-work ageing, priority
              balance, and service-policy thresholds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRefreshTick((t) => t + 1);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-subtle)]"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            <span>Refresh Metrics</span>
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
              Total Requests
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-text-primary)] tabular-nums">
              {metrics.totals.all}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-text-muted)]">
              Processed + Pending + Escalated
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)]/60 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-success-text)]">
              Processed
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-success-text)] tabular-nums">
              {metrics.totals.processed}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-success-text)]/80">
              {completionPct}% completed
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)]/60 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-info-text)]">
              Pending
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-info-text)] tabular-nums">
              {metrics.totals.pending}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-info-text)]/80">
              Assigned or in progress
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)]/60 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-danger-text)]">
              Escalated
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-danger-text)] tabular-nums">
              {metrics.totals.escalated}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-danger-text)]/80">
              Needs human review
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)]/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-warning-text)]">
              Emergency Flagged
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-warning-text)] tabular-nums">
              {metrics.totals.emergencyFlagged}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-warning-text)]/80">
              Safety hazard hold
            </p>
          </div>
        </div>

        {/* Operational Health Row: Open-Work Ageing + Reopen / Priority */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-3.5 text-xs">
            <p className="font-semibold text-[var(--cf-text-primary)]">
              Open-Work Ageing ({ageingBands.openTotal} open)
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="rounded bg-[var(--cf-bg-subtle)] px-2 py-1.5">
                <p className="font-semibold text-[var(--cf-text-primary)]">
                  {ageingBands.under4h}
                </p>
                <p className="text-[10px] text-[var(--cf-text-muted)]">&lt; 4h</p>
              </div>
              <div className="rounded bg-[var(--cf-bg-subtle)] px-2 py-1.5">
                <p className="font-semibold text-[var(--cf-text-primary)]">
                  {ageingBands.from4to24h}
                </p>
                <p className="text-[10px] text-[var(--cf-text-muted)]">4–24h</p>
              </div>
              <div className="rounded bg-[var(--cf-warning-bg)] px-2 py-1.5">
                <p className="font-semibold text-[var(--cf-warning-text)]">
                  {ageingBands.over24h}
                </p>
                <p className="text-[10px] text-[var(--cf-warning-text)]">
                  &gt; 24h
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-3.5 text-xs">
            <p className="font-semibold text-[var(--cf-text-primary)]">
              Priority Distribution
            </p>
            <div className="mt-2 grid grid-cols-4 gap-1.5 text-center tabular-nums">
              {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as RequestPriority[]).map(
                (p) => (
                  <div
                    key={p}
                    className="rounded bg-[var(--cf-bg-subtle)] px-1.5 py-1.5"
                  >
                    <p className="font-semibold text-[var(--cf-text-primary)]">
                      {metrics.byPriority[p] ?? 0}
                    </p>
                    <p className="text-[10px] text-[var(--cf-text-muted)]">
                      {PRIORITY_LABELS[p]}
                    </p>
                  </div>
                )
              )}
            </div>
          </div>

          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-3.5 text-xs">
            <p className="font-semibold text-[var(--cf-text-primary)]">
              Closure Quality
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-center tabular-nums">
              <div className="rounded bg-[var(--cf-success-bg)]/60 px-2 py-1.5">
                <p className="font-semibold text-[var(--cf-success-text)]">
                  {completionPct}%
                </p>
                <p className="text-[10px] text-[var(--cf-success-text)]">
                  Resolved/Closed
                </p>
              </div>
              <div className="rounded bg-[var(--cf-bg-subtle)] px-2 py-1.5">
                <p className="font-semibold text-[var(--cf-text-primary)]">
                  {reopenedCount}
                </p>
                <p className="text-[10px] text-[var(--cf-text-muted)]">
                  Reopened
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Escalated Requests + Proportional Breakdown */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              Escalated Requests ({escalated.length})
            </h2>
            <Link
              to="/staff"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
            >
              <span>Open Staff Review Queue</span>
              <ArrowRightIcon className="h-3.5 w-3.5 shrink-0" />
            </Link>
          </div>

          {escalated.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No pending escalations"
                description="All human-review tickets have been triaged."
              />
            </div>
          ) : (
            <ul className="mt-4 max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
              {escalated.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/staff?ticket=${item.id}`}
                    className="block rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)]/40 p-3 text-xs transition hover:bg-[var(--cf-danger-bg)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--cf-text-secondary)]">
                        {item.ticketCode}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <RequestStateBadge state={item.state} />
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[var(--cf-text-primary)]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[var(--cf-text-muted)]">
                      {item.building} · Queue:{" "}
                      <span className="font-mono">
                        {item.assignedQueue ?? "triage-human-review"}
                      </span>
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] lg:col-span-6">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Breakdown by State &amp; Category
          </h2>
          <p className="mt-0.5 text-xs text-[var(--cf-text-muted)]">
            Proportional distribution across all {metrics.totals.all} stored
            requests.
          </p>

          <div className="mt-4 grid gap-5 sm:grid-cols-2 text-xs">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
                By Workflow State
              </h3>
              <ul className="mt-2.5 space-y-2.5">
                {Object.entries(metrics.byState).map(([state, count]) => {
                  const pct = Math.round((count / totalAll) * 100);
                  return (
                    <li key={state}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[var(--cf-text-primary)]">
                          {formatStateLabel(state as RequestState)}
                        </span>
                        <span className="font-mono font-semibold text-[var(--cf-text-secondary)] tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[var(--cf-bg-subtle)]">
                        <div
                          className={`h-full rounded-full ${
                            state === "needs_human_review"
                              ? "bg-[var(--cf-danger-solid)]"
                              : state === "resolved" || state === "closed"
                                ? "bg-[var(--cf-brand-accent)]"
                                : "bg-[var(--cf-brand-primary)]"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
                By Service Category
              </h3>
              <ul className="mt-2.5 space-y-2.5">
                {Object.entries(metrics.byCategory).map(([cat, count]) => {
                  const pct = Math.round((count / totalAll) * 100);
                  return (
                    <li key={cat}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-[var(--cf-text-primary)]">
                          {formatCategoryLabel(cat)}
                        </span>
                        <span className="shrink-0 font-mono font-semibold text-[var(--cf-text-secondary)] tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[var(--cf-bg-subtle)]">
                        <div
                          className="h-full rounded-full bg-slate-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Configured Service Policies — Responsive Table (Desktop) + Card Grid (Mobile) */}
      <section className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Configured Service Policies ({metrics.policies.length})
          </h2>
          <span className="text-xs text-[var(--cf-text-muted)]">
            Deterministic routing thresholds &amp; SLA targets
          </span>
        </div>

        {/* Mobile Cards */}
        <div className="mt-4 grid gap-2.5 md:hidden">
          {metrics.policies.map((pol) => (
            <div
              key={pol.id}
              className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/60 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--cf-text-primary)]">
                  {formatCategoryLabel(pol.category)}
                </span>
                <SlaBadge hours={pol.slaTargetHours} />
              </div>
              <p className="mt-1 font-mono text-[11px] text-[var(--cf-text-muted)]">
                {pol.queueName}
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[var(--cf-text-secondary)]">
                <span>
                  Min confidence:{" "}
                  <strong>{Math.round(pol.minConfidence * 100)}%</strong>
                </span>
                <span>
                  Auto-route:{" "}
                  <strong>{pol.allowAutoRoute ? "Enabled" : "Disabled"}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="mt-3 hidden overflow-x-auto md:block">
          <table className="min-w-full divide-y divide-[var(--cf-border-default)] text-left text-xs">
            <thead>
              <tr className="text-[var(--cf-text-muted)]">
                <th className="py-2.5 pr-4 font-semibold">Category</th>
                <th className="py-2.5 pr-4 font-semibold">Assigned Queue</th>
                <th className="py-2.5 pr-4 font-semibold">Min Confidence</th>
                <th className="py-2.5 pr-4 font-semibold">Auto-Route</th>
                <th className="py-2.5 pr-4 font-semibold">SLA Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cf-border-default)]/70 text-[var(--cf-text-primary)]">
              {metrics.policies.map((pol) => (
                <tr key={pol.id}>
                  <td className="py-2.5 pr-4 font-medium">
                    {formatCategoryLabel(pol.category)}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-[var(--cf-text-secondary)]">
                    {pol.queueName}
                  </td>
                  <td className="py-2.5 pr-4 tabular-nums">
                    {Math.round(pol.minConfidence * 100)}%
                  </td>
                  <td className="py-2.5 pr-4">
                    <span
                      className={`inline-flex rounded px-2 py-0.5 text-[11px] font-medium ${
                        pol.allowAutoRoute
                          ? "bg-[var(--cf-success-bg)] text-[var(--cf-success-text)]"
                          : "bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)]"
                      }`}
                    >
                      {pol.allowAutoRoute ? "Enabled" : "Disabled"}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4">
                    <SlaBadge hours={pol.slaTargetHours} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Append-Only Audit Feed */}
      <section className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Recent Append-Only Audit Events ({filteredAuditEvents.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
            <input
              id="admin-audit-search"
              name="adminAuditSearch"
              type="search"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              aria-label="Filter audit events"
              placeholder="Filter by ticket, role, reason..."
              className="block min-h-[34px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)]"
            />
          </div>
        </div>

        {filteredAuditEvents.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No matching audit events"
              description="Try clearing the search filter to inspect recent transitions."
            />
          </div>
        ) : (
          <ul className="mt-4 max-h-[380px] space-y-2 overflow-y-auto pr-1 text-xs">
            {filteredAuditEvents.map((ev) => (
              <li
                key={ev.id}
                className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/60 px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[var(--cf-text-primary)]">
                    {ev.ticketCode ?? ev.requestId} ·{" "}
                    {ev.fromState ? `${ev.fromState} → ` : "init → "}
                    {ev.toState}
                  </span>
                  <span className="text-[var(--cf-text-muted)]">
                    <span className="rounded bg-[var(--cf-bg-surface)] px-1.5 py-0.5 font-mono uppercase">
                      {ev.actorRole}
                    </span>{" "}
                    · {formatTimestamp(ev.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-[var(--cf-text-secondary)]">
                  {ev.reason}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
