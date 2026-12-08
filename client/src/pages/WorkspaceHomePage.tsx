import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { RequestRecord, ServiceCategory } from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import { fetchRequests } from "../lib/api";
import {
  formatCategoryLabel,
  formatRelativeAge,
  SERVICE_CATALOG,
} from "../lib/formatters";
import {
  BuildingIcon,
  ChartBarIcon,
  ElectricalIcon,
  HardwareIcon,
  HvacIcon,
  InboxIcon,
  NetworkIcon,
  PlumbingIcon,
  PlusIcon,
  QueueIcon,
  ShieldAlertIcon,
} from "../components/Icons";
import { PriorityBadge, RequestStateBadge, SlaBadge } from "../components/StatusBadge";
import { CardSkeleton, EmptyState } from "../components/EmptyState";

interface WorkspaceHomePageProps {
  sectionTitle: string;
}

const CATEGORY_ICON_MAP: Record<
  Exclude<ServiceCategory, "UNKNOWN">,
  typeof ElectricalIcon
> = {
  IT_NETWORK: NetworkIcon,
  ELECTRICAL: ElectricalIcon,
  PLUMBING: PlumbingIcon,
  HVAC: HvacIcon,
  IT_HARDWARE: HardwareIcon,
  FACILITIES_GENERAL: BuildingIcon,
};

export function WorkspaceHomePage({ sectionTitle }: WorkspaceHomePageProps) {
  const { user, token } = useAuth();
  const [tickets, setTickets] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetchRequests(token)
      .then((items) => {
        if (!active) return;
        setTickets(items);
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

  const isStaffOrAdmin = user?.role === "staff" || user?.role === "admin";

  const needsAttention = tickets.filter((t) => {
    if (isStaffOrAdmin) {
      return t.state === "needs_human_review" || t.state === "assigned";
    }
    return t.state === "needs_clarification" || t.state === "resolved";
  });

  const recentList = tickets.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Compact Frosted Workspace Header */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-[var(--cf-text-primary)] sm:text-2xl">
              {sectionTitle}
            </h1>
            {user && (
              <p className="mt-0.5 text-sm text-[var(--cf-text-secondary)]">
                Welcome back, {user.fullName}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/requests?new=1"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--cf-brand-primary-hover)]"
            >
              <PlusIcon className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">New Request</span>
            </Link>
            {isStaffOrAdmin && (
              <Link
                to="/staff"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-4 py-2 text-xs font-semibold text-[var(--cf-text-primary)] transition hover:bg-white"
              >
                <QueueIcon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Staff Queue</span>
              </Link>
            )}
            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-4 py-2 text-xs font-semibold text-[var(--cf-text-primary)] transition hover:bg-white"
              >
                <ChartBarIcon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Operations</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Needs Your Attention (hidden when empty) */}
      {!loading && needsAttention.length > 0 && (
        <section
          aria-label="Items needing attention"
          className="cf-glass rounded-[var(--cf-radius-lg)] border-[var(--cf-info-border)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlertIcon className="h-4 w-4 text-[var(--cf-brand-primary)]" />
              <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
                Needs Attention ({needsAttention.length})
              </h2>
            </div>
            <Link
              to={isStaffOrAdmin ? "/staff" : "/requests"}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
            >
              <span>View all</span>
            </Link>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {needsAttention.slice(0, 4).map((item) => {
              const targetPath = isStaffOrAdmin
                ? `/staff?ticket=${item.id}`
                : `/requests?ticket=${item.id}`;
              return (
                <Link
                  key={item.id}
                  to={targetPath}
                  className="cf-glass-subtle flex flex-col justify-between rounded-[var(--cf-radius-md)] p-3.5 text-xs transition hover:border-[var(--cf-brand-primary)] hover:bg-white/85"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--cf-text-primary)]">
                      {item.title}
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <PriorityBadge priority={item.priority} />
                      <RequestStateBadge state={item.state} />
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-3 text-[11px] text-[var(--cf-text-muted)]">
                    <span>{item.building}</span>
                    <span>{formatCategoryLabel(item.normalizedCategory)}</span>
                    <span className="ml-auto tabular-nums">
                      {formatRelativeAge(item.createdAt)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Service Categories Launcher */}
      <section aria-label="Service categories">
        <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
          Report an Issue
        </h2>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICE_CATALOG.map((svc) => {
            const Icon = CATEGORY_ICON_MAP[svc.category];
            return (
              <Link
                key={svc.category}
                to={`/requests?new=1&category=${svc.category}`}
                className="cf-glass group flex flex-col justify-between rounded-[var(--cf-radius-lg)] p-4 transition hover:border-[var(--cf-brand-primary)] hover:bg-white/88"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-bg-nav-active)] text-[var(--cf-brand-primary)]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <SlaBadge hours={svc.slaHours} />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-[var(--cf-text-primary)] group-hover:text-[var(--cf-brand-primary)]">
                    {svc.label}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--cf-text-secondary)]">
                    {svc.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Requests */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <InboxIcon className="h-4 w-4 text-[var(--cf-text-muted)]" />
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              Recent Activity ({tickets.length})
            </h2>
          </div>
          <Link
            to={isStaffOrAdmin ? "/staff" : "/requests"}
            className="text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
          >
            View all
          </Link>
        </div>

        {loading ? (
          <div className="mt-4">
            <CardSkeleton rows={3} />
          </div>
        ) : recentList.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No requests yet"
              description="Choose a category above to submit a maintenance or IT issue."
              action={
                <Link
                  to="/requests?new=1"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  <span>New Request</span>
                </Link>
              }
            />
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--cf-border-default)]">
            {recentList.map((item) => {
              const target = isStaffOrAdmin
                ? `/staff?ticket=${item.id}`
                : `/requests?ticket=${item.id}`;
              return (
                <li key={item.id}>
                  <Link
                    to={target}
                    className="flex flex-col gap-2 rounded-[var(--cf-radius-md)] px-2.5 py-3 text-xs transition hover:bg-white/75 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--cf-text-primary)]">
                        {item.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--cf-text-muted)]">
                        <span>
                          {item.building}
                          {item.locationDetail ? `, ${item.locationDetail}` : ""}
                        </span>
                        <span>
                          {formatCategoryLabel(item.normalizedCategory)}
                        </span>
                        <span className="tabular-nums">
                          {formatRelativeAge(item.createdAt)}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <PriorityBadge priority={item.priority} />
                      <RequestStateBadge state={item.state} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
