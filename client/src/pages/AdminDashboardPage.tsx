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
  formatQueueLabel,
  formatRelativeAge,
  formatRoleLabel,
  formatStateLabel,
  formatTimestamp,
  humanizeSystemText,
  PRIORITY_LABELS,
} from "../lib/formatters";
import { useAutoRefresh } from "../lib/useAutoRefresh";
import {
  PriorityBadge,
  RequestStateBadge,
  SlaBadge,
} from "../components/StatusBadge";
import { BuildingIcon, RefreshIcon, SearchIcon } from "../components/Icons";
import { CardSkeleton, EmptyState } from "../components/EmptyState";

function escapeCsvCell(value: string): string {
  const safe = value.replaceAll('"', '""');
  return `"${safe}"`;
}

export function AdminDashboardPage() {
  const { token } = useAuth();
  const [metrics, setMetrics] = useState<AdminDashboardMetrics | null>(null);
  const [allTickets, setAllTickets] = useState<RequestRecord[]>([]);
  const [escalatedTickets, setEscalatedTickets] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [snapshotTimeMs, setSnapshotTimeMs] = useState(() => Date.now());

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([
      fetchAdminDashboard(token),
      fetchRequests(token),
      fetchRequests(token, { requiresHumanReview: true }),
    ])
      .then(([dashboardData, ticketItems, escalatedItems]) => {
        if (cancelled) return;
        setMetrics(dashboardData);
        setAllTickets(ticketItems);
        setEscalatedTickets(escalatedItems);
        setSnapshotTimeMs(Date.now());
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load operations dashboard"
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, refreshTick]);

  useAutoRefresh(() => {
    setRefreshTick((t) => t + 1);
  }, Boolean(token));

  const escalated = useMemo(() => {
    const byId = new Map<string, RequestRecord>();
    for (const item of escalatedTickets) {
      byId.set(item.id, item);
    }
    for (const item of allTickets) {
      if (
        item.state === "needs_human_review" ||
        item.state === "reopened"
      ) {
        byId.set(item.id, item);
      }
    }
    return [...byId.values()];
  }, [escalatedTickets, allTickets]);

  const ageingBands = useMemo(() => {
    const openTickets = allTickets.filter(
      (t) => t.state !== "resolved" && t.state !== "closed"
    );
    let under4h = 0;
    let from4to24h = 0;
    let over24h = 0;
    for (const t of openTickets) {
      const ageHours =
        (snapshotTimeMs - new Date(t.createdAt).getTime()) / 3_600_000;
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

  const buildingHotspots = useMemo(() => {
    const map = new Map<string, { total: number; open: number }>();
    for (const t of allTickets) {
      const entry = map.get(t.building) ?? { total: 0, open: 0 };
      entry.total += 1;
      if (t.state !== "resolved" && t.state !== "closed") {
        entry.open += 1;
      }
      map.set(t.building, entry);
    }
    return [...map.entries()]
      .map(([building, counts]) => ({ building, ...counts }))
      .sort((a, b) => b.open - a.open || b.total - a.total)
      .slice(0, 5);
  }, [allTickets]);

  const teamWorkload = useMemo(() => {
    const map = new Map<string, { open: number; solved: number }>();
    for (const t of allTickets) {
      const team = formatQueueLabel(t.assignedQueue);
      const entry = map.get(team) ?? { open: 0, solved: 0 };
      if (t.state === "resolved" || t.state === "closed") {
        entry.solved += 1;
      } else {
        entry.open += 1;
      }
      map.set(team, entry);
    }
    return [...map.entries()]
      .map(([team, counts]) => ({ team, ...counts }))
      .sort((a, b) => b.open - a.open || b.solved - a.solved);
  }, [allTickets]);

  const filteredAuditEvents = useMemo(() => {
    if (!metrics) return [];
    const q = auditFilter.trim().toLowerCase();
    if (!q) return metrics.recentAuditEvents;
    return metrics.recentAuditEvents.filter((ev) => {
      return (
        ev.actorRole.toLowerCase().includes(q) ||
        formatStateLabel(ev.toState).toLowerCase().includes(q) ||
        humanizeSystemText(ev.reason).toLowerCase().includes(q)
      );
    });
  }, [metrics, auditFilter]);

  function handleExportCsv() {
    const header = [
      "Title",
      "Category",
      "Urgency",
      "Status",
      "Team",
      "Building",
      "Created",
    ]
      .map(escapeCsvCell)
      .join(",");

    const rows = allTickets.map((t) =>
      [
        t.title,
        formatCategoryLabel(t.normalizedCategory),
        PRIORITY_LABELS[t.priority],
        formatStateLabel(t.state),
        formatQueueLabel(t.assignedQueue),
        t.building,
        formatTimestamp(t.createdAt),
      ]
        .map(escapeCsvCell)
        .join(",")
    );

    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "campusfix-operations-report.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  if (loading && !metrics) {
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
        {error ?? "Unable to load operations dashboard."}
      </div>
    );
  }

  const totalAll = Math.max(metrics.totals.all, 1);
  const completionPct = Math.round((metrics.totals.processed / totalAll) * 100);
  const reopenedCount = metrics.byState.reopened ?? 0;

  return (
    <div className="space-y-6">
      {/* Admin Operations Header & Executive KPIs (No New-Request controls) */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
            Operations Overview
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[36px] items-center rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-primary)] transition hover:bg-white"
            >
              Export CSV
            </button>
            <Link
              to="/staff"
              className="inline-flex min-h-[36px] items-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--cf-brand-primary-hover)]"
            >
              Escalation Queue
            </Link>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRefreshTick((t) => t + 1);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-primary)] transition hover:bg-white"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="cf-glass-subtle rounded-[var(--cf-radius-md)] p-4">
            <p className="text-xs font-medium text-[var(--cf-text-muted)]">
              Total Requests
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-text-primary)] tabular-nums">
              {metrics.totals.all}
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] p-4">
            <p className="text-xs font-medium text-[var(--cf-success-text)]">
              Solved
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-success-text)] tabular-nums">
              {metrics.totals.processed}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-success-text)]/80">
              {completionPct}% resolution rate
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)] p-4">
            <p className="text-xs font-medium text-[var(--cf-info-text)]">
              Active Queue
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-info-text)] tabular-nums">
              {metrics.totals.pending}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-info-text)]/80">
              Queued or underway
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] p-4">
            <p className="text-xs font-medium text-[var(--cf-danger-text)]">
              Needs Review
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-danger-text)] tabular-nums">
              {metrics.totals.escalated}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-danger-text)]/80">
              Pending approval
            </p>
          </div>
          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] p-4">
            <p className="text-xs font-medium text-[var(--cf-warning-text)]">
              Safety Holds
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--cf-warning-text)] tabular-nums">
              {metrics.totals.emergencyFlagged}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--cf-warning-text)]/80">
              Flagged hazards
            </p>
          </div>
        </div>

        {/* Operational Health Row: Open Ageing, Urgency Mix, Reopen Quality */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="cf-glass-subtle rounded-[var(--cf-radius-md)] p-3.5 text-xs">
            <p className="font-semibold text-[var(--cf-text-primary)]">
              Open Backlog Ageing ({ageingBands.openTotal})
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="rounded bg-white/75 px-2 py-1.5">
                <p className="font-semibold text-[var(--cf-text-primary)]">
                  {ageingBands.under4h}
                </p>
                <p className="text-[10px] text-[var(--cf-text-muted)]">&lt; 4h</p>
              </div>
              <div className="rounded bg-white/75 px-2 py-1.5">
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

          <div className="cf-glass-subtle rounded-[var(--cf-radius-md)] p-3.5 text-xs">
            <p className="font-semibold text-[var(--cf-text-primary)]">
              Urgency Mix
            </p>
            <div className="mt-2 grid grid-cols-4 gap-1.5 text-center tabular-nums">
              {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as RequestPriority[]).map(
                (p) => (
                  <div key={p} className="rounded bg-white/75 px-1.5 py-1.5">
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

          <div className="cf-glass-subtle rounded-[var(--cf-radius-md)] p-3.5 text-xs">
            <p className="font-semibold text-[var(--cf-text-primary)]">
              Fix Quality
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-center tabular-nums">
              <div className="rounded bg-[var(--cf-success-bg)] px-2 py-1.5">
                <p className="font-semibold text-[var(--cf-success-text)]">
                  {completionPct}%
                </p>
                <p className="text-[10px] text-[var(--cf-success-text)]">
                  First-Pass Fix
                </p>
              </div>
              <div className="rounded bg-white/75 px-2 py-1.5">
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

      {/* Building Hotspots & Team Workload */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="cf-glass rounded-[var(--cf-radius-lg)] p-5 lg:col-span-6">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Building Hotspots
          </h2>
          {buildingHotspots.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No building data yet"
                description="Building breakdown appears as requests arrive."
              />
            </div>
          ) : (
            <ul className="mt-4 space-y-3 text-xs">
              {buildingHotspots.map((b) => {
                const pct = Math.round((b.total / totalAll) * 100);
                return (
                  <li key={b.building}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--cf-text-primary)]">
                        <BuildingIcon className="h-3.5 w-3.5 text-[var(--cf-brand-primary)]" />
                        <span>{b.building}</span>
                      </span>
                      <span className="text-[var(--cf-text-secondary)] tabular-nums">
                        {b.open} open / {b.total} total
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/75">
                      <div
                        className="h-full rounded-full bg-[var(--cf-brand-primary)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="cf-glass rounded-[var(--cf-radius-lg)] p-5 lg:col-span-6">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Team Workload
          </h2>
          {teamWorkload.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No active teams"
                description="Team workloads appear once requests are routed."
              />
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5 text-xs">
              {teamWorkload.map((row) => (
                <li
                  key={row.team}
                  className="cf-glass-subtle flex items-center justify-between gap-3 rounded-[var(--cf-radius-md)] px-3.5 py-2.5"
                >
                  <span className="font-semibold text-[var(--cf-text-primary)]">
                    {row.team}
                  </span>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="rounded bg-[var(--cf-info-bg)] px-2 py-0.5 font-medium text-[var(--cf-info-text)]">
                      {row.open} active
                    </span>
                    <span className="rounded bg-[var(--cf-success-bg)] px-2 py-0.5 font-medium text-[var(--cf-success-text)]">
                      {row.solved} solved
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Awaiting Review + Status/Category Distribution */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="cf-glass rounded-[var(--cf-radius-lg)] p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              Awaiting Review ({escalated.length})
            </h2>
            <Link
              to="/staff"
              className="text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
            >
              Open Queue
            </Link>
          </div>

          {escalated.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="All caught up"
                description="No escalations await supervisor approval."
              />
            </div>
          ) : (
            <ul className="mt-4 max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
              {escalated.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/staff?ticket=${item.id}`}
                    className="block rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)]/70 p-3 text-xs transition hover:bg-white/90"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 text-sm font-medium text-[var(--cf-text-primary)]">
                        {item.title}
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <RequestStateBadge state={item.state} />
                      </div>
                    </div>
                    <p className="mt-1.5 text-[11px] text-[var(--cf-text-muted)] tabular-nums">
                      {formatRelativeAge(item.createdAt)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="cf-glass rounded-[var(--cf-radius-lg)] p-5 lg:col-span-6">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Breakdown ({metrics.totals.all})
          </h2>

          <div className="mt-4 grid gap-5 sm:grid-cols-2 text-xs">
            <div>
              <h3 className="text-xs font-semibold text-[var(--cf-text-muted)]">
                By Status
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
                        <span className="font-semibold text-[var(--cf-text-secondary)] tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-white/70">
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
              <h3 className="text-xs font-semibold text-[var(--cf-text-muted)]">
                By Category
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
                        <span className="shrink-0 font-semibold text-[var(--cf-text-secondary)] tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-white/70">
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

      {/* All Incoming & Latest Requests */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Recent Incoming Requests ({allTickets.length})
          </h2>
          <Link
            to="/staff?tab=all"
            className="text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
          >
            Open All Tickets
          </Link>
        </div>

        {allTickets.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No requests logged yet"
              description="New requests submitted by users appear here immediately."
            />
          </div>
        ) : (
          <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {allTickets.slice(0, 8).map((item) => (
              <li key={item.id}>
                <Link
                  to={`/staff?ticket=${item.id}`}
                  className="cf-glass-subtle flex flex-col gap-1.5 rounded-[var(--cf-radius-md)] p-3.5 text-xs transition hover:border-[var(--cf-brand-primary)] hover:bg-white/85"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 text-sm font-medium text-[var(--cf-text-primary)]">
                      {item.title}
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <PriorityBadge priority={item.priority} />
                      <RequestStateBadge state={item.state} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--cf-text-muted)]">
                    <span>
                      {formatQueueLabel(item.assignedQueue)}, {item.building}
                    </span>
                    <span className="tabular-nums">
                      {formatRelativeAge(item.createdAt)}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Service Policies */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5">
        <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
          Service Policies ({metrics.policies.length})
        </h2>

        <div className="mt-4 grid gap-2.5 md:hidden">
          {metrics.policies.map((pol) => (
            <div
              key={pol.id}
              className="cf-glass-subtle rounded-[var(--cf-radius-md)] p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--cf-text-primary)]">
                  {formatCategoryLabel(pol.category)}
                </span>
                <SlaBadge hours={pol.slaTargetHours} />
              </div>
              <p className="mt-1 text-[11px] text-[var(--cf-text-muted)]">
                {formatQueueLabel(pol.queueName)}
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[var(--cf-text-secondary)]">
                <span>
                  Review floor:{" "}
                  <strong>{Math.round(pol.minConfidence * 100)}%</strong>
                </span>
                <span>
                  Auto-assign:{" "}
                  <strong>{pol.allowAutoRoute ? "Yes" : "Manual"}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 hidden overflow-x-auto md:block">
          <table className="min-w-full divide-y divide-[var(--cf-border-default)] text-left text-xs">
            <thead>
              <tr className="text-[var(--cf-text-muted)]">
                <th className="py-2.5 pr-4 font-semibold">Category</th>
                <th className="py-2.5 pr-4 font-semibold">Assigned Team</th>
                <th className="py-2.5 pr-4 font-semibold">Review Floor</th>
                <th className="py-2.5 pr-4 font-semibold">Auto-Assign</th>
                <th className="py-2.5 pr-4 font-semibold">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cf-border-default)]/70 text-[var(--cf-text-primary)]">
              {metrics.policies.map((pol) => (
                <tr key={pol.id}>
                  <td className="py-2.5 pr-4 font-medium">
                    {formatCategoryLabel(pol.category)}
                  </td>
                  <td className="py-2.5 pr-4 text-[var(--cf-text-secondary)]">
                    {formatQueueLabel(pol.queueName)}
                  </td>
                  <td className="py-2.5 pr-4 tabular-nums">
                    {Math.round(pol.minConfidence * 100)}%
                  </td>
                  <td className="py-2.5 pr-4">
                    <span
                      className={`inline-flex rounded px-2 py-0.5 text-[11px] font-medium ${
                        pol.allowAutoRoute
                          ? "bg-[var(--cf-success-bg)] text-[var(--cf-success-text)]"
                          : "bg-white/75 text-[var(--cf-text-secondary)]"
                      }`}
                    >
                      {pol.allowAutoRoute ? "Yes" : "Manual"}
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

      {/* Activity Log */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
            Activity Log ({filteredAuditEvents.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
            <input
              id="admin-audit-search"
              name="adminAuditSearch"
              type="search"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              aria-label="Filter activity log"
              placeholder="Filter by role, status, or reason..."
              className="block min-h-[34px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 py-1.5 pl-8 pr-3 text-xs text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {filteredAuditEvents.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No matching activity"
              description="Clear the filter to inspect recent status changes."
            />
          </div>
        ) : (
          <ul className="mt-4 max-h-[340px] space-y-2 overflow-y-auto pr-1 text-xs">
            {filteredAuditEvents.map((ev) => (
              <li key={ev.id}>
                <Link
                  to={`/staff?ticket=${ev.requestId}`}
                  className="cf-glass-subtle block rounded-[var(--cf-radius-md)] px-3.5 py-2.5 transition hover:border-[var(--cf-brand-primary)] hover:bg-white/85"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--cf-text-primary)]">
                      {ev.requestTitle
                        ? `${ev.requestTitle} — ${formatStateLabel(ev.toState)}`
                        : formatStateLabel(ev.toState)}
                    </span>
                    <div className="flex items-center gap-2 text-[var(--cf-text-muted)]">
                      <span className="rounded bg-white/80 px-1.5 py-0.5 font-medium">
                        {formatRoleLabel(ev.actorRole)}
                      </span>
                      <span className="tabular-nums">
                        {formatTimestamp(ev.createdAt)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-[var(--cf-text-secondary)]">
                    {humanizeSystemText(ev.reason)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
