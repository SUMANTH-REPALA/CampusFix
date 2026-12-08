import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { RequestRecord } from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import { fetchRequests } from "../lib/api";
import { useHealthStatus } from "../lib/useHealthStatus";
import {
  ArrowRightIcon,
  ChartBarIcon,
  CheckCircleIcon,
  InboxIcon,
  QueueIcon,
  ShieldAlertIcon,
} from "../components/Icons";

interface WorkspaceHomePageProps {
  sectionTitle: string;
}

export function WorkspaceHomePage({ sectionTitle }: WorkspaceHomePageProps) {
  const { user, token } = useAuth();
  const { health, loading: healthLoading, error: healthError } = useHealthStatus();
  const [recentTickets, setRecentTickets] = useState<RequestRecord[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetchRequests(token)
      .then((items) => {
        if (!active) return;
        setRecentTickets(items);
        setTicketsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setTicketsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const needsReviewCount = recentTickets.filter(
    (r) => r.state === "needs_human_review"
  ).length;
  const activeCount = recentTickets.filter(
    (r) => r.state === "assigned" || r.state === "in_progress"
  ).length;
  const needsClarificationCount = recentTickets.filter(
    (r) => r.state === "needs_clarification"
  ).length;
  const resolvedOrClosedCount = recentTickets.filter(
    (r) => r.state === "resolved" || r.state === "closed"
  ).length;

  return (
    <div className="space-y-6">
      {/* Role Header Card */}
      <section className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-6 shadow-[var(--cf-shadow-xs)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-brand-primary)]">
              Authenticated Workspace
            </p>
            <h1 className="mt-1 text-xl font-semibold text-[var(--cf-text-primary)] sm:text-2xl">
              {sectionTitle}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--cf-text-secondary)]">
              Manage campus maintenance and IT requests through schema-validated
              triage, policy checks, and verified human review gates.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/requests"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)]"
            >
              <InboxIcon className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">Open Requests Portal</span>
            </Link>
            {(user?.role === "staff" || user?.role === "admin") && (
              <Link
                to="/staff"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-subtle)]"
              >
                <QueueIcon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Open Staff Queue</span>
              </Link>
            )}
            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-subtle)]"
              >
                <ChartBarIcon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Open Admin Dashboard</span>
              </Link>
            )}
          </div>
        </div>

        {user && (
          <dl className="mt-5 grid gap-3 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/70 p-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-[var(--cf-text-muted)]">
                Signed-in Actor
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--cf-text-primary)]">
                {user.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[var(--cf-text-muted)]">
                Verified Role
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-semibold uppercase text-[var(--cf-brand-primary)]">
                {user.role}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[var(--cf-text-muted)]">
                Queue Scope
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-medium text-[var(--cf-text-primary)]">
                {user.queueScope ?? "own-requests-only"}
              </dd>
            </div>
          </dl>
        )}
      </section>

      {/* Authorized Workload Snapshot */}
      <section aria-label="Authorized workload summary">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-4 shadow-[var(--cf-shadow-xs)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
              Authorized Tickets
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-text-primary)] tabular-nums">
              {ticketsLoading ? "—" : recentTickets.length}
            </p>
            <p className="mt-1 text-xs text-[var(--cf-text-muted)]">
              Visible to your role scope
            </p>
          </div>

          <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)]/50 p-4 shadow-[var(--cf-shadow-xs)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-danger-text)]">
              Needs Human Review
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-danger-text)] tabular-nums">
              {ticketsLoading ? "—" : needsReviewCount}
            </p>
            <p className="mt-1 text-xs text-[var(--cf-danger-text)]/80">
              Low confidence or hazard hold
            </p>
          </div>

          <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)]/50 p-4 shadow-[var(--cf-shadow-xs)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-info-text)]">
              Active Queue Work
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-info-text)] tabular-nums">
              {ticketsLoading ? "—" : activeCount}
            </p>
            <p className="mt-1 text-xs text-[var(--cf-info-text)]/80">
              Assigned or in progress{needsClarificationCount > 0 ? ` · ${needsClarificationCount} clarifying` : ""}
            </p>
          </div>

          <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)]/50 p-4 shadow-[var(--cf-shadow-xs)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-success-text)]">
              Resolved &amp; Closed
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--cf-success-text)] tabular-nums">
              {ticketsLoading ? "—" : resolvedOrClosedCount}
            </p>
            <p className="mt-1 text-xs text-[var(--cf-success-text)]/80">
              Completed outcomes
            </p>
          </div>
        </div>
      </section>

      {/* Two-Column System & Role Guidance */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-6 shadow-[var(--cf-shadow-xs)]">
          <div className="flex items-center gap-2">
            <CheckCircleIcon className="h-4 w-4 text-[var(--cf-brand-accent)]" />
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              Recommended Actions
            </h2>
          </div>
          <ul className="mt-3 space-y-2.5 text-sm text-[var(--cf-text-secondary)]">
            <li className="flex items-center justify-between gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/60 px-3.5 py-2.5">
              <span>Submit a maintenance or IT request and view its 5-step trace</span>
              <Link
                to="/requests"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
              >
                <span>Go</span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </li>
            {(user?.role === "staff" || user?.role === "admin") && (
              <li className="flex items-center justify-between gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/60 px-3.5 py-2.5">
                <span>Inspect queue tickets and update work progress</span>
                <Link
                  to="/staff"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
                >
                  <span>Queue</span>
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </li>
            )}
            {user?.role === "admin" && (
              <li className="flex items-center justify-between gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/60 px-3.5 py-2.5">
                <span>Review escalated items and SLA policies across campus</span>
                <Link
                  to="/admin"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
                >
                  <span>Metrics</span>
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </li>
            )}
          </ul>
        </div>

        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-6 shadow-[var(--cf-shadow-xs)]">
          <div className="flex items-center gap-2">
            <ShieldAlertIcon className="h-4 w-4 text-[var(--cf-brand-primary)]" />
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              Service Readiness &amp; Persistence
            </h2>
          </div>
          {healthLoading && (
            <p className="mt-3 text-sm text-[var(--cf-text-muted)]">
              Checking backend health endpoint...
            </p>
          )}
          {healthError && (
            <div
              role="alert"
              className="mt-3 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] p-3 text-sm text-[var(--cf-danger-text)]"
            >
              {healthError}
            </div>
          )}
          {!healthLoading && !healthError && health && (
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex items-center justify-between border-b border-[var(--cf-border-default)] pb-2">
                <dt className="text-[var(--cf-text-muted)]">Service</dt>
                <dd className="font-mono text-xs font-medium text-[var(--cf-text-primary)]">
                  {health.service} ({health.environment})
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--cf-border-default)] pb-2">
                <dt className="text-[var(--cf-text-muted)]">PostgreSQL</dt>
                <dd className="font-medium text-[var(--cf-text-primary)]">
                  {health.database.status === "connected"
                    ? "Connected (PostgreSQL active)"
                    : health.database.status === "unavailable"
                      ? "Configured, but unavailable"
                      : "Not configured in local .env"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--cf-text-muted)]">AI Classifier</dt>
                <dd className="text-right font-medium text-[var(--cf-text-primary)]">
                  {health.ai.configured
                    ? `${health.ai.model} configured`
                    : `Fallback active (${health.ai.model} key unset)`}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </section>
    </div>
  );
}
