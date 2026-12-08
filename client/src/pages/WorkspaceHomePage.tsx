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
  ArrowRightIcon,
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
      {/* Compact Welcome & Quick Action Header */}
      <section className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-[var(--cf-text-primary)] sm:text-2xl">
                {sectionTitle}
              </h1>
              {user && (
                <span className="rounded-full border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[var(--cf-brand-primary)]">
                  {user.role}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">
              Welcome back, {user?.fullName}. Pick a service category to report
              an issue or jump directly into tickets awaiting action.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/requests?new=1"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)]"
            >
              <PlusIcon className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">Report Issue</span>
            </Link>
            {isStaffOrAdmin && (
              <Link
                to="/staff"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-subtle)]"
              >
                <QueueIcon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Staff Queue</span>
              </Link>
            )}
            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-subtle)]"
              >
                <ChartBarIcon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Admin Metrics</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Action Needed Spotlight (surfaces real pending responses or escalations) */}
      {!loading && needsAttention.length > 0 && (
        <section
          aria-label="Items needing your response"
          className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)]/60 p-5 shadow-[var(--cf-shadow-xs)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlertIcon className="h-4 w-4 text-[var(--cf-brand-primary)]" />
              <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
                Needs Your Attention ({needsAttention.length})
              </h2>
            </div>
            <Link
              to={isStaffOrAdmin ? "/staff" : "/requests"}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
            >
              <span>View all</span>
              <ArrowRightIcon className="h-3.5 w-3.5" />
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
                  className="flex flex-col justify-between rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-3.5 text-xs transition hover:border-[var(--cf-brand-primary)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[var(--cf-text-muted)]">
                      {item.ticketCode}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <PriorityBadge priority={item.priority} />
                      <RequestStateBadge state={item.state} />
                    </div>
                  </div>
                  <p className="mt-1.5 truncate text-sm font-medium text-[var(--cf-text-primary)]">
                    {item.title}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--cf-text-muted)]">
                    {item.building} · {formatRelativeAge(item.createdAt)}
                  </p>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Service Catalog Launcher */}
      <section aria-label="Campus service catalog">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              Service Catalog
            </h2>
            <p className="text-xs text-[var(--cf-text-muted)]">
              Select an area below to open a pre-categorized maintenance or IT
              request.
            </p>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICE_CATALOG.map((svc) => {
            const Icon = CATEGORY_ICON_MAP[svc.category];
            return (
              <Link
                key={svc.category}
                to={`/requests?new=1&category=${svc.category}`}
                className="group flex flex-col justify-between rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-4 shadow-[var(--cf-shadow-xs)] transition hover:border-[var(--cf-brand-primary)]"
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
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)]">
                  <span>Start Request</span>
                  <ArrowRightIcon className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Authorized Requests */}
      <section className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <InboxIcon className="h-4 w-4 text-[var(--cf-text-muted)]" />
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              Recent Activity ({tickets.length})
            </h2>
          </div>
          <Link
            to={isStaffOrAdmin ? "/staff" : "/requests"}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cf-brand-primary)] hover:underline whitespace-nowrap"
          >
            <span>Open full list</span>
            <ArrowRightIcon className="h-3.5 w-3.5" />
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
              description="Submit your first campus maintenance or IT ticket using the Service Catalog above."
              action={
                <Link
                  to="/requests?new=1"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  <span>Report Issue</span>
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
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs transition hover:bg-[var(--cf-bg-subtle)]/50 px-2 rounded-[var(--cf-radius-md)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[var(--cf-text-muted)]">
                          {item.ticketCode}
                        </span>
                        <span className="truncate text-sm font-medium text-[var(--cf-text-primary)]">
                          {item.title}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--cf-text-muted)]">
                        {item.building}
                        {item.locationDetail ? ` · ${item.locationDetail}` : ""}{" "}
                        · {formatCategoryLabel(item.normalizedCategory)} ·{" "}
                        {formatRelativeAge(item.createdAt)}
                      </p>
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
