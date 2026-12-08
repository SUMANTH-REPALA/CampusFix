import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { RequestRecord, ServicePolicy } from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import { fetchPolicies, fetchRequests } from "../lib/api";
import {
  computeSlaStatus,
  formatQueueLabel,
  formatRelativeAge,
  PRIORITY_WEIGHT,
} from "../lib/formatters";
import { useAutoRefresh } from "../lib/useAutoRefresh";
import {
  CheckCircleIcon,
  ClockIcon,
  QueueIcon,
  RefreshIcon,
  ShieldAlertIcon,
  WrenchIcon,
} from "../components/Icons";
import { PriorityBadge, RequestStateBadge } from "../components/StatusBadge";
import { CardSkeleton, EmptyState } from "../components/EmptyState";

export function StaffOverviewPage() {
  const { user, token } = useAuth();
  const [tickets, setTickets] = useState<RequestRecord[]>([]);
  const [policies, setPolicies] = useState<ServicePolicy[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLoading(true);
      try {
        const [items, pols] = await Promise.all([
          fetchRequests(token),
          fetchPolicies(token).catch(() => [] as ServicePolicy[]),
        ]);
        setTickets(items);
        setPolicies(pols);
      } catch {
        // Ignore silent background polling failure
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.all([
      fetchRequests(token),
      fetchPolicies(token).catch(() => [] as ServicePolicy[]),
    ])
      .then(([items, pols]) => {
        if (!active) return;
        setTickets(items);
        setPolicies(pols);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useAutoRefresh(() => loadOverview(true), Boolean(token));

  const policyByCategory = useMemo(
    () => new Map(policies.map((p) => [p.category, p])),
    [policies]
  );

  const buckets = useMemo(() => {
    const review = tickets.filter(
      (t) => t.state === "needs_human_review" || t.state === "reopened"
    );
    const queued = tickets.filter(
      (t) =>
        t.state === "assigned" ||
        t.state === "needs_clarification" ||
        t.state === "submitted"
    );
    const active = tickets.filter((t) => t.state === "in_progress");
    const cleared = tickets.filter(
      (t) => t.state === "resolved" || t.state === "closed"
    );
    const remainingSorted = [...review, ...queued].sort(
      (a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
    );
    return {
      review,
      queued,
      active,
      cleared,
      remainingSorted,
      recentWorked: [...active, ...cleared],
    };
  }, [tickets]);

  return (
    <div className="space-y-6">
      {/* Technician Workspace Header (No New-Request clutter) */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-[var(--cf-text-primary)] sm:text-2xl">
              {formatQueueLabel(user?.queueScope)}
            </h1>
            {user && (
              <p className="mt-0.5 text-sm text-[var(--cf-text-secondary)]">
                Welcome back, {user.fullName}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview(false)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-3 py-2 text-xs font-semibold text-[var(--cf-text-secondary)] transition hover:bg-white"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
            <Link
              to="/staff"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--cf-brand-primary-hover)]"
            >
              <QueueIcon className="h-4 w-4 shrink-0" />
              <span>Open Work Queue</span>
            </Link>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/staff?tab=remaining"
            className="rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] p-4 transition hover:bg-white/90"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[var(--cf-danger-text)]">
              <span>Needs Review</span>
              <ShieldAlertIcon className="h-4 w-4" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-danger-text)] tabular-nums">
              {buckets.review.length}
            </p>
          </Link>

          <Link
            to="/staff?tab=remaining"
            className="rounded-[var(--cf-radius-md)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)] p-4 transition hover:bg-white/90"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[var(--cf-info-text)]">
              <span>Remaining Queue</span>
              <ClockIcon className="h-4 w-4" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-info-text)] tabular-nums">
              {buckets.queued.length}
            </p>
          </Link>

          <Link
            to="/staff?tab=active"
            className="cf-glass-subtle rounded-[var(--cf-radius-md)] p-4 transition hover:bg-white/90"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[var(--cf-brand-primary)]">
              <span>Active Work</span>
              <WrenchIcon className="h-4 w-4" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-text-primary)] tabular-nums">
              {buckets.active.length}
            </p>
          </Link>

          <Link
            to="/staff?tab=cleared"
            className="rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] p-4 transition hover:bg-white/90"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[var(--cf-success-text)]">
              <span>Worked &amp; Cleared</span>
              <CheckCircleIcon className="h-4 w-4" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-success-text)] tabular-nums">
              {buckets.cleared.length}
            </p>
          </Link>
        </div>
      </section>

      {loading ? (
        <CardSkeleton rows={4} />
      ) : (
        <section className="grid gap-6 lg:grid-cols-2">
          {/* Remaining Problems to Solve */}
          <div className="cf-glass rounded-[var(--cf-radius-lg)] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
                Remaining Problems ({buckets.remainingSorted.length})
              </h2>
              <Link
                to="/staff?tab=remaining"
                className="text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline"
              >
                View all
              </Link>
            </div>

            {buckets.remainingSorted.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="Queue clear"
                  description="No remaining problems wait for review or repair."
                />
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {buckets.remainingSorted.slice(0, 6).map((item) => {
                  const pol = policyByCategory.get(item.normalizedCategory);
                  const sla = pol
                    ? computeSlaStatus(
                        item.createdAt,
                        pol.slaTargetHours,
                        item.state
                      )
                    : null;
                  return (
                    <li key={item.id}>
                      <Link
                        to={`/staff?ticket=${item.id}`}
                        className="cf-glass-subtle flex flex-col gap-2 rounded-[var(--cf-radius-md)] p-3.5 text-xs transition hover:border-[var(--cf-brand-primary)] hover:bg-white/85"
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
                        <div className="flex items-center justify-between text-[11px] text-[var(--cf-text-muted)] tabular-nums">
                          <span>{formatRelativeAge(item.createdAt)}</span>
                          {sla && (
                            <span
                              className={
                                sla.tone === "overdue"
                                  ? "font-semibold text-[var(--cf-danger-text)]"
                                  : sla.tone === "soon"
                                    ? "font-semibold text-[var(--cf-warning-text)]"
                                    : ""
                              }
                            >
                              {sla.label}
                            </span>
                          )}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Active & Recently Worked / Cleared */}
          <div className="cf-glass rounded-[var(--cf-radius-lg)] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
                Recent Work &amp; Cleared ({buckets.recentWorked.length})
              </h2>
              <Link
                to="/staff?tab=cleared"
                className="text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline"
              >
                History
              </Link>
            </div>

            {buckets.recentWorked.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No active or cleared jobs"
                  description="Start an assigned problem from Remaining Problems to log progress."
                />
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {buckets.recentWorked.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <Link
                      to={`/staff?ticket=${item.id}`}
                      className="cf-glass-subtle flex flex-col gap-2 rounded-[var(--cf-radius-md)] p-3.5 text-xs transition hover:border-[var(--cf-brand-primary)] hover:bg-white/85"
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
                      <p className="text-[11px] text-[var(--cf-text-muted)] tabular-nums">
                        {formatRelativeAge(item.updatedAt)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
