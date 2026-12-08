import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useSearchParams } from "react-router-dom";
import {
  REQUEST_PRIORITIES,
  SERVICE_CATEGORIES,
  type RequestDetailResponse,
  type RequestPriority,
  type RequestRecord,
  type ServiceCategory,
  type ServicePolicy,
} from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import {
  fetchPolicies,
  fetchRequestDetail,
  fetchRequests,
  submitHumanDecision,
  submitStaffStatusUpdate,
} from "../lib/api";
import {
  computeSlaStatus,
  formatCategoryLabel,
  formatQueueLabel,
  formatRelativeAge,
  formatStateLabel,
  formatTimestamp,
  PRIORITY_LABELS,
  PRIORITY_WEIGHT,
  STAFF_REPAIR_TAGS,
} from "../lib/formatters";
import { useAutoRefresh } from "../lib/useAutoRefresh";
import { AgentTracePanel } from "../components/AgentTracePanel";
import { EmergencyNotice } from "../components/EmergencyNotice";
import { CardSkeleton, EmptyState } from "../components/EmptyState";
import { TicketStepper } from "../components/TicketStepper";
import {
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  RefreshIcon,
  SearchIcon,
  ShieldAlertIcon,
  WrenchIcon,
} from "../components/Icons";
import {
  CategoryChip,
  PriorityBadge,
  RequestStateBadge,
} from "../components/StatusBadge";

type WorkBucket = "remaining" | "active" | "cleared" | "all";
type StaffDetailTab = "actions" | "trace";

const WORK_TABS: readonly { id: WorkBucket; label: string }[] = [
  { id: "remaining", label: "Remaining" },
  { id: "active", label: "Active Work" },
  { id: "cleared", label: "Worked & Cleared" },
  { id: "all", label: "All" },
];

export function StaffQueuePage() {
  const { token, user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkedTicketId = searchParams.get("ticket");
  const urlTab = searchParams.get("tab") as WorkBucket | null;

  const [workBucket, setWorkBucket] = useState<WorkBucket>(
    urlTab && ["remaining", "active", "cleared", "all"].includes(urlTab)
      ? urlTab
      : deepLinkedTicketId
        ? "all"
        : "remaining"
  );
  const [categoryFilter, setCategoryFilter] = useState<ServiceCategory | "ALL">(
    "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sortByPriority, setSortByPriority] = useState(true);

  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [policies, setPolicies] = useState<ServicePolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(
    deepLinkedTicketId
  );
  const [detailTab, setDetailTab] = useState<StaffDetailTab>("actions");
  const [detail, setDetail] = useState<RequestDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRefreshTick, setDetailRefreshTick] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  const [decision, setDecision] = useState<
    "approve" | "request_clarification" | "reject"
  >("approve");
  const [overrideCategory, setOverrideCategory] = useState<
    ServiceCategory | ""
  >("");
  const [overridePriority, setOverridePriority] = useState<
    RequestPriority | ""
  >("");
  const [overrideQueue, setOverrideQueue] = useState("");
  const [decisionReason, setDecisionReason] = useState("");

  const [nextState, setNextState] = useState<
    "in_progress" | "resolved" | "needs_human_review" | "closed"
  >("in_progress");
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [statusReason, setStatusReason] = useState("");

  const [mutationBusy, setMutationBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mutationSuccess, setMutationSuccess] = useState<string | null>(null);

  const policyByCategory = useMemo(
    () => new Map(policies.map((p) => [p.category, p])),
    [policies]
  );

  const [prevUrlKey, setPrevUrlKey] = useState(searchParams.toString());
  const currentUrlKey = searchParams.toString();
  if (currentUrlKey !== prevUrlKey) {
    setPrevUrlKey(currentUrlKey);
    if (deepLinkedTicketId) {
      setSelectedId(deepLinkedTicketId);
      setWorkBucket("all");
    } else if (
      urlTab &&
      ["remaining", "active", "cleared", "all"].includes(urlTab)
    ) {
      setWorkBucket(urlTab);
    }
  }

  const loadQueue = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const [items, policyList] = await Promise.all([
          fetchRequests(token),
          fetchPolicies(token).catch(() => [] as ServicePolicy[]),
        ]);
        setRequests(items);
        setPolicies(policyList);
        setSelectedId((prev) =>
          prev && items.some((r) => r.id === prev)
            ? prev
            : (items[0]?.id ?? null)
        );
        setDetailRefreshTick((t) => t + 1);
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error ? err.message : "Failed to load queue tickets"
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useAutoRefresh(() => loadQueue(true), Boolean(token));

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([
      fetchRequests(token),
      fetchPolicies(token).catch(() => [] as ServicePolicy[]),
    ])
      .then(([items, policyList]) => {
        if (cancelled) return;
        setRequests(items);
        setPolicies(policyList);
        setError(null);
        setSelectedId((prev) =>
          prev && items.some((r) => r.id === prev)
            ? prev
            : (items[0]?.id ?? null)
        );
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed to load work queue"
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !selectedId) return;
    let cancelled = false;
    fetchRequestDetail(token, selectedId)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setOverrideCategory(res.request.normalizedCategory);
        setOverridePriority(res.request.priority);
        const matchedPol = policyByCategory.get(res.request.normalizedCategory);
        const defaultTeam =
          res.request.assignedQueue === "triage-human-review" &&
          res.request.normalizedCategory !== "UNKNOWN" &&
          matchedPol
            ? matchedPol.queueName
            : (res.request.assignedQueue ?? "");
        setOverrideQueue(defaultTeam);
        if (res.request.state === "assigned" || res.request.state === "reopened") {
          setNextState("in_progress");
        } else if (res.request.state === "in_progress") {
          setNextState("resolved");
        }
        setDetailLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setMutationError(
          err instanceof Error ? err.message : "Failed to load ticket detail"
        );
        setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, selectedId, detailRefreshTick, policyByCategory]);

  const bucketCounts = useMemo(() => {
    let remaining = 0;
    let active = 0;
    let cleared = 0;
    for (const r of requests) {
      if (
        r.state === "needs_human_review" ||
        r.state === "assigned" ||
        r.state === "reopened" ||
        r.state === "needs_clarification" ||
        r.state === "submitted"
      ) {
        remaining++;
      } else if (r.state === "in_progress") {
        active++;
      } else if (r.state === "resolved" || r.state === "closed") {
        cleared++;
      }
    }
    return { remaining, active, cleared, all: requests.length };
  }, [requests]);

  const visibleTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = requests.filter((r) => {
      if (workBucket === "remaining") {
        if (
          r.state !== "needs_human_review" &&
          r.state !== "assigned" &&
          r.state !== "reopened" &&
          r.state !== "needs_clarification" &&
          r.state !== "submitted"
        ) {
          return false;
        }
      } else if (workBucket === "active") {
        if (r.state !== "in_progress") return false;
      } else if (workBucket === "cleared") {
        if (r.state !== "resolved" && r.state !== "closed") return false;
      }

      if (categoryFilter !== "ALL" && r.normalizedCategory !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.ticketCode.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.building.toLowerCase().includes(q) ||
        (r.requesterName ?? "").toLowerCase().includes(q)
      );
    });

    if (sortByPriority) {
      filtered.sort((a, b) => {
        const diff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        if (diff !== 0) return diff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }
    return filtered;
  }, [requests, workBucket, categoryFilter, searchQuery, sortByPriority]);

  function selectBucket(bucket: WorkBucket) {
    setWorkBucket(bucket);
    const next = new URLSearchParams(searchParams);
    next.set("tab", bucket);
    next.delete("ticket");
    setSearchParams(next, { replace: true });
  }

  async function handleHumanDecision(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !detail) return;
    setMutationError(null);
    setMutationSuccess(null);

    if (decisionReason.trim().length < 3) {
      setMutationError("Enter a brief reason (at least 3 characters).");
      return;
    }

    setMutationBusy(true);
    try {
      const updated = await submitHumanDecision(token, detail.request.id, {
        decision,
        overrideCategory: overrideCategory || undefined,
        overridePriority: overridePriority || undefined,
        overrideQueue: overrideQueue.trim() || undefined,
        reason: decisionReason.trim(),
      });
      setDetail(updated);
      if (updated.request.state === "assigned") {
        setNextState("in_progress");
      } else if (updated.request.state === "in_progress") {
        setNextState("resolved");
      }
      setDecisionReason("");
      setMutationSuccess("Review decision saved.");
      await loadQueue();
    } catch (err) {
      setMutationError(
        err instanceof Error ? err.message : "Failed to save decision"
      );
    } finally {
      setMutationBusy(false);
    }
  }

  async function runQuickTransition(
    targetState: "in_progress" | "resolved" | "needs_human_review" | "closed",
    defaultReason: string
  ) {
    if (!token || !detail) return;
    setMutationError(null);
    setMutationSuccess(null);
    setMutationBusy(true);
    try {
      const updated = await submitStaffStatusUpdate(token, detail.request.id, {
        nextState: targetState,
        resolutionNotes: resolutionNotes.trim() || undefined,
        reason: statusReason.trim() || defaultReason,
      });
      setDetail(updated);
      setStatusReason("");
      setResolutionNotes("");
      setNextState(targetState === "in_progress" ? "resolved" : "in_progress");
      setMutationSuccess(
        targetState === "in_progress"
          ? "Work started."
          : "Marked as resolved."
      );
      await loadQueue();
    } catch (err) {
      setMutationError(
        err instanceof Error ? err.message : "Failed to update status"
      );
    } finally {
      setMutationBusy(false);
    }
  }

  async function handleStatusUpdate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !detail) return;
    setMutationError(null);
    setMutationSuccess(null);

    if (statusReason.trim().length < 3) {
      setMutationError("Enter a short update reason (at least 3 characters).");
      return;
    }

    setMutationBusy(true);
    try {
      const updated = await submitStaffStatusUpdate(token, detail.request.id, {
        nextState,
        resolutionNotes: resolutionNotes.trim() || undefined,
        reason: statusReason.trim(),
      });
      setDetail(updated);
      if (updated.request.state === "assigned") {
        setNextState("in_progress");
      } else if (updated.request.state === "in_progress") {
        setNextState("resolved");
      }
      setStatusReason("");
      setResolutionNotes("");
      setMutationSuccess("Status updated.");
      await loadQueue();
    } catch (err) {
      setMutationError(
        err instanceof Error ? err.message : "Failed to update status"
      );
    } finally {
      setMutationBusy(false);
    }
  }

  function handleCopyCode(code: string) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  const matchedPolicy = detail
    ? policyByCategory.get(detail.request.normalizedCategory)
    : undefined;

  const detailSla =
    detail && matchedPolicy
      ? computeSlaStatus(
          detail.request.createdAt,
          matchedPolicy.slaTargetHours,
          detail.request.state
        )
      : null;

  return (
    <div className="space-y-5">
      {/* Technician Queue Controls */}
      <section className="cf-glass rounded-[var(--cf-radius-lg)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
              Work Queue
            </h1>
            <p className="mt-0.5 text-xs text-[var(--cf-text-muted)]">
              {formatQueueLabel(user?.queueScope)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSortByPriority((prev) => !prev)}
              className="min-h-[34px] rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-3 py-1.5 text-xs font-medium text-[var(--cf-text-primary)] transition hover:bg-white"
            >
              Sort: {sortByPriority ? "Priority" : "Newest"}
            </button>
            <button
              type="button"
              onClick={() => void loadQueue()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-primary)] transition hover:bg-white"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {WORK_TABS.map((tab) => {
              const count = bucketCounts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectBucket(tab.id)}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-[var(--cf-radius-md)] px-3 py-1.5 text-xs font-medium transition ${
                    workBucket === tab.id
                      ? "bg-[var(--cf-brand-primary)] text-white"
                      : "border border-[var(--cf-border-default)] bg-white/70 text-[var(--cf-text-secondary)] hover:bg-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      workBucket === tab.id
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 text-[var(--cf-text-secondary)]"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {(user?.role === "admin" || user?.queueScope === "*") && (
              <select
                id="staff-category-filter"
                name="staffCategoryFilter"
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as ServiceCategory | "ALL")
                }
                className="min-h-[34px] rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-2.5 py-1 text-xs text-[var(--cf-text-primary)]"
              >
                <option value="ALL">All categories</option>
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {formatCategoryLabel(cat)}
                  </option>
                ))}
              </select>
            )}

            <div className="relative w-full sm:w-60">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
              <input
                id="staff-queue-search"
                name="staffQueueSearch"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search work queue"
                placeholder="Search problem..."
                className="block min-h-[34px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 py-1.5 pl-8 pr-3 text-xs text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Master-Detail Work Console */}
      <section className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="cf-glass rounded-[var(--cf-radius-lg)] p-4 sm:p-5 lg:col-span-5">
          <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
            {WORK_TABS.find((t) => t.id === workBucket)?.label ?? "Queue"} (
            {visibleTickets.length})
          </h2>

          {loading && (
            <div className="mt-4">
              <CardSkeleton rows={3} />
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] p-3 text-sm text-[var(--cf-danger-text)]"
            >
              {error}
            </div>
          )}
          {!loading && !error && visibleTickets.length === 0 && (
            <div className="mt-4">
              <EmptyState
                title="No items here"
                description="Switch work tabs above to inspect other tasks."
              />
            </div>
          )}

          <ul className="mt-4 max-h-[640px] space-y-2 overflow-y-auto pr-1">
            {visibleTickets.map((item) => {
              const active = item.id === selectedId;
              const pol = policyByCategory.get(item.normalizedCategory);
              const slaInfo = pol
                ? computeSlaStatus(item.createdAt, pol.slaTargetHours, item.state)
                : null;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setMutationError(null);
                      setMutationSuccess(null);
                      setDetailLoading(true);
                      setSelectedId(item.id);
                    }}
                    className={`w-full rounded-[var(--cf-radius-md)] border p-3.5 text-left transition ${
                      active
                        ? "border-[var(--cf-brand-primary)] bg-[var(--cf-bg-nav-active)] shadow-xs"
                        : "cf-glass-subtle hover:bg-white/85"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 text-sm font-medium text-[var(--cf-text-primary)]">
                        {item.title}
                      </p>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <RequestStateBadge state={item.state} />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[var(--cf-text-muted)] tabular-nums">
                      <span>{formatRelativeAge(item.createdAt)}</span>
                      {slaInfo && (
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            slaInfo.tone === "overdue"
                              ? "bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)]"
                              : slaInfo.tone === "soon"
                                ? "bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)]"
                                : "bg-white/75 text-[var(--cf-text-secondary)]"
                          }`}
                        >
                          <ClockIcon className="h-2.5 w-2.5" />
                          {slaInfo.label}
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Right Detail Panel (Reveals Ticket ID, Location & Work Controls on Click) */}
        <div className="cf-glass rounded-[var(--cf-radius-lg)] p-5 lg:col-span-7">
          {!detail && !detailLoading && (
            <EmptyState
              title="Select a task"
              description="Click an issue in the queue to see location details and log work."
            />
          )}

          {mutationError && (
            <div
              role="alert"
              className="mb-4 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--cf-danger-text)]"
            >
              {mutationError}
            </div>
          )}
          {mutationSuccess && (
            <div
              role="status"
              className="mb-4 rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] px-3.5 py-2.5 text-sm text-[var(--cf-success-text)]"
            >
              {mutationSuccess}
            </div>
          )}

          {detail && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--cf-border-default)] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-white/80 px-2 py-0.5 font-mono text-xs font-semibold text-[var(--cf-text-secondary)]">
                      {detail.request.ticketCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(detail.request.ticketCode)}
                      aria-label="Copy reference ID"
                      className="inline-flex items-center gap-1 rounded border border-[var(--cf-border-default)] bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-[var(--cf-text-secondary)] hover:bg-white"
                    >
                      {copiedCode ? (
                        <>
                          <CheckIcon className="h-3 w-3 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <CopyIcon className="h-3 w-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    <span className="text-xs text-[var(--cf-text-muted)]">
                      {detail.request.requesterName ?? "User"} (
                      {formatTimestamp(detail.request.createdAt)})
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold text-[var(--cf-text-primary)]">
                    {detail.request.title}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--cf-text-secondary)]">
                    <CategoryChip category={detail.request.normalizedCategory} />
                    <span>
                      {detail.request.building}
                      {detail.request.locationDetail
                        ? `, ${detail.request.locationDetail}`
                        : ""}
                    </span>
                    {detailSla && (
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium ${
                          detailSla.tone === "overdue"
                            ? "border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)]"
                            : detailSla.tone === "soon"
                              ? "border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)]"
                              : "border-[var(--cf-border-default)] bg-white/75 text-[var(--cf-text-secondary)]"
                        }`}
                      >
                        <ClockIcon className="h-3 w-3" />
                        {detailSla.label}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <PriorityBadge priority={detail.request.priority} />
                  <RequestStateBadge state={detail.request.state} />
                </div>
              </div>

              <TicketStepper state={detail.request.state} />

              {detail.request.emergencyFlagged && <EmergencyNotice />}

              {/* Tabs */}
              <div
                role="tablist"
                aria-label="Work order panels"
                className="flex gap-1 border-b border-[var(--cf-border-default)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === "actions"}
                  onClick={() => setDetailTab("actions")}
                  className={`border-b-2 px-3 py-2 text-xs font-semibold transition ${
                    detailTab === "actions"
                      ? "border-[var(--cf-brand-primary)] text-[var(--cf-brand-primary)]"
                      : "border-transparent text-[var(--cf-text-muted)] hover:text-[var(--cf-text-primary)]"
                  }`}
                >
                  Work &amp; Triage
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === "trace"}
                  onClick={() => setDetailTab("trace")}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
                    detailTab === "trace"
                      ? "border-[var(--cf-brand-primary)] text-[var(--cf-brand-primary)]"
                      : "border-transparent text-[var(--cf-text-muted)] hover:text-[var(--cf-text-primary)]"
                  }`}
                >
                  <span>History</span>
                  <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] text-[var(--cf-text-secondary)] tabular-nums">
                    {detail.auditEvents.length}
                  </span>
                </button>
              </div>

              {detailTab === "actions" ? (
                <div className="space-y-4">
                  <p className="text-sm leading-relaxed text-[var(--cf-text-secondary)]">
                    {detail.request.description}
                  </p>

                  {/* 1-Click Start Work Quick Action when Assigned or Reopened */}
                  {(detail.request.state === "assigned" ||
                    detail.request.state === "reopened") && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--cf-radius-lg)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)] p-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cf-info-text)]">
                        <WrenchIcon className="h-4 w-4" />
                        <span>
                          {detail.request.state === "reopened"
                            ? "Reopened by requester — resume repair"
                            : "Ready to start repair"}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={mutationBusy}
                        onClick={() =>
                          void runQuickTransition(
                            "in_progress",
                            detail.request.state === "reopened"
                              ? "Technician resumed repair on reopened ticket"
                              : "Technician started active repair"
                          )
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:opacity-60"
                      >
                        <WrenchIcon className="h-3.5 w-3.5" />
                        <span>Start Work</span>
                      </button>
                    </div>
                  )}

                  {/* Fallback Triage Actions when waiting clarification or submitted */}
                  {(detail.request.state === "needs_clarification" ||
                    detail.request.state === "submitted") && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--cf-radius-lg)] border border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] p-4">
                      <p className="text-xs font-medium text-[var(--cf-warning-text)]">
                        {detail.request.state === "needs_clarification"
                          ? "Awaiting additional details from requester."
                          : "Awaiting triage routing completion."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={mutationBusy}
                          onClick={() =>
                            void runQuickTransition(
                              "needs_human_review",
                              "Escalated for supervisor review"
                            )
                          }
                          className="min-h-[34px] rounded-[var(--cf-radius-md)] border border-[var(--cf-warning-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--cf-warning-text)] hover:bg-amber-50 disabled:opacity-60"
                        >
                          Move to Review
                        </button>
                        <button
                          type="button"
                          disabled={mutationBusy}
                          onClick={() =>
                            void runQuickTransition(
                              "closed",
                              "Closed incomplete request after review"
                            )
                          }
                          className="min-h-[34px] rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-secondary)] hover:bg-slate-50 disabled:opacity-60"
                        >
                          Close Invalid
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Review Gate Form */}
                  {(detail.request.state === "needs_human_review" ||
                    detail.request.state === "reopened") && (
                    <form
                      onSubmit={handleHumanDecision}
                      className="space-y-3.5 rounded-[var(--cf-radius-lg)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)]/60 p-4 sm:p-5"
                    >
                      <div className="flex items-center gap-2">
                        <ShieldAlertIcon className="h-4 w-4 shrink-0 text-[var(--cf-danger-solid)]" />
                        <h3 className="text-sm font-semibold text-[var(--cf-danger-text)]">
                          Review Decision Required
                        </h3>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="decision-action"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Decision
                          </label>
                          <select
                            id="decision-action"
                            value={decision}
                            onChange={(e) =>
                              setDecision(
                                e.target.value as
                                  | "approve"
                                  | "request_clarification"
                                  | "reject"
                              )
                            }
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="approve">Approve &amp; Assign</option>
                            <option value="request_clarification">
                              Request Location / Info
                            </option>
                            <option value="reject">Close Invalid / Duplicate</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="decision-category"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Category
                          </label>
                          <select
                            id="decision-category"
                            value={overrideCategory}
                            onChange={(e) => {
                              const cat = e.target.value as
                                | ServiceCategory
                                | "";
                              setOverrideCategory(cat);
                              const match = policies.find(
                                (p) => p.category === cat
                              );
                              if (match) setOverrideQueue(match.queueName);
                            }}
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                          >
                            {SERVICE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {formatCategoryLabel(cat)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="decision-priority"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Urgency
                          </label>
                          <select
                            id="decision-priority"
                            value={overridePriority}
                            onChange={(e) =>
                              setOverridePriority(
                                e.target.value as RequestPriority | ""
                              )
                            }
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                          >
                            {REQUEST_PRIORITIES.map((p) => (
                              <option key={p} value={p}>
                                {PRIORITY_LABELS[p]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="decision-queue"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Team
                          </label>
                          <select
                            id="decision-queue"
                            value={overrideQueue}
                            onChange={(e) => setOverrideQueue(e.target.value)}
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="">Default Team</option>
                            {policies.map((p) => (
                              <option key={p.id} value={p.queueName}>
                                {formatQueueLabel(p.queueName)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="decision-reason"
                          className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                        >
                          Notes *
                        </label>
                        <input
                          id="decision-reason"
                          type="text"
                          required
                          value={decisionReason}
                          onChange={(e) => setDecisionReason(e.target.value)}
                          placeholder="Reason for approval, clarification, or closure"
                          className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={mutationBusy}
                        className="min-h-[38px] rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:opacity-60"
                      >
                        {mutationBusy ? "Saving..." : "Save Decision"}
                      </button>
                    </form>
                  )}

                  {/* Active Work Execution & Quick Resolution */}
                  {(detail.request.state === "assigned" ||
                    detail.request.state === "in_progress") && (
                    <form
                      onSubmit={handleStatusUpdate}
                      className="cf-glass-subtle space-y-3 rounded-[var(--cf-radius-lg)] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[var(--cf-text-primary)]">
                          Update Work Progress
                        </h3>
                        {detail.request.state === "in_progress" && (
                          <button
                            type="button"
                            disabled={mutationBusy}
                            onClick={() =>
                              void runQuickTransition(
                                "resolved",
                                "Repair completed and verified"
                              )
                            }
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                          >
                            <CheckCircleIcon className="h-3.5 w-3.5" />
                            <span>Mark Fixed</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {STAFF_REPAIR_TAGS.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => {
                              setResolutionNotes((prev) =>
                                prev ? `${prev}; ${tag}` : tag
                              );
                              if (!statusReason.trim()) setStatusReason(tag);
                            }}
                            className="rounded-full border border-[var(--cf-border-default)] bg-white/85 px-2.5 py-1 text-[11px] font-medium text-[var(--cf-text-secondary)] hover:bg-white"
                          >
                            + {tag}
                          </button>
                        ))}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="staff-next-state"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Next Status
                          </label>
                          <select
                            id="staff-next-state"
                            value={nextState}
                            onChange={(e) =>
                              setNextState(
                                e.target.value as
                                  | "in_progress"
                                  | "resolved"
                                  | "needs_human_review"
                                  | "closed"
                              )
                            }
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                          >
                            {detail.request.state === "assigned" && (
                              <option value="in_progress">
                                {formatStateLabel("in_progress")}
                              </option>
                            )}
                            {detail.request.state === "in_progress" && (
                              <option value="resolved">
                                {formatStateLabel("resolved")}
                              </option>
                            )}
                            <option value="needs_human_review">
                              Escalate for Review
                            </option>
                            {detail.request.state === "assigned" && (
                              <option value="closed">
                                {formatStateLabel("closed")}
                              </option>
                            )}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="staff-reason"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Summary *
                          </label>
                          <input
                            id="staff-reason"
                            type="text"
                            required
                            value={statusReason}
                            onChange={(e) => setStatusReason(e.target.value)}
                            placeholder="Brief note of action taken"
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="staff-notes"
                          className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                        >
                          Repair notes (shared with requester)
                        </label>
                        <textarea
                          id="staff-notes"
                          rows={2}
                          value={resolutionNotes}
                          onChange={(e) => setResolutionNotes(e.target.value)}
                          placeholder="Parts replaced, settings adjusted, or verification done..."
                          className="mt-1 block w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={mutationBusy}
                        className="min-h-[38px] rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:opacity-60"
                      >
                        {mutationBusy ? "Saving..." : "Save Update"}
                      </button>
                    </form>
                  )}

                  {detail.request.resolutionNotes && (
                    <p className="rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] px-3.5 py-2.5 text-xs text-[var(--cf-success-text)]">
                      <strong>Repair notes:</strong>{" "}
                      {detail.request.resolutionNotes}
                    </p>
                  )}
                </div>
              ) : (
                <AgentTracePanel detail={detail} loading={detailLoading} />
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
