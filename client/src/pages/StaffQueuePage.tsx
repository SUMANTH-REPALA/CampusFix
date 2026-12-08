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
  type RequestState,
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
  formatRelativeAge,
  formatStateLabel,
  formatTimestamp,
  PRIORITY_LABELS,
  PRIORITY_WEIGHT,
} from "../lib/formatters";
import { AgentTracePanel } from "../components/AgentTracePanel";
import { EmergencyNotice } from "../components/EmergencyNotice";
import { EmptyState } from "../components/EmptyState";
import { TicketStepper } from "../components/TicketStepper";
import {
  BuildingIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  RefreshIcon,
  SearchIcon,
  ShieldAlertIcon,
} from "../components/Icons";
import {
  CategoryChip,
  PriorityBadge,
  RequestStateBadge,
} from "../components/StatusBadge";

const FILTER_OPTIONS: readonly { label: string; value: RequestState | "ALL" }[] =
  [
    { label: "All Authorized", value: "ALL" },
    { label: "Needs Human Review", value: "needs_human_review" },
    { label: "Assigned", value: "assigned" },
    { label: "In Progress", value: "in_progress" },
    { label: "Resolved", value: "resolved" },
  ];

type StaffDetailTab = "actions" | "trace";

export function StaffQueuePage() {
  const { token, user } = useAuth();
  const [searchParams] = useSearchParams();
  const deepLinkedTicketId = searchParams.get("ticket");

  const [filterState, setFilterState] = useState<RequestState | "ALL">("ALL");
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

  const [prevDeepLink, setPrevDeepLink] = useState(deepLinkedTicketId);
  if (deepLinkedTicketId !== prevDeepLink) {
    setPrevDeepLink(deepLinkedTicketId);
    if (deepLinkedTicketId) {
      setSelectedId(deepLinkedTicketId);
    }
  }

  const loadQueue = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [items, policyList] = await Promise.all([
        fetchRequests(
          token,
          filterState === "ALL" ? undefined : { state: filterState }
        ),
        fetchPolicies(token).catch(() => [] as ServicePolicy[]),
      ]);
      setRequests(items);
      setPolicies(policyList);
      setSelectedId((prev) =>
        prev && items.some((r) => r.id === prev)
          ? prev
          : (items[0]?.id ?? null)
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load queue tickets"
      );
    } finally {
      setLoading(false);
    }
  }, [token, filterState]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    Promise.all([
      fetchRequests(
        token,
        filterState === "ALL" ? undefined : { state: filterState }
      ),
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
          err instanceof Error ? err.message : "Failed to load queue tickets"
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, filterState]);

  useEffect(() => {
    if (!token || !selectedId) return;
    let cancelled = false;
    fetchRequestDetail(token, selectedId)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setOverrideCategory(res.request.normalizedCategory);
        setOverridePriority(res.request.priority);
        setOverrideQueue(res.request.assignedQueue ?? "");
        if (res.request.state === "assigned") {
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
  }, [token, selectedId]);

  const visibleTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = requests.filter((r) => {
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
  }, [requests, categoryFilter, searchQuery, sortByPriority]);

  async function handleHumanDecision(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !detail) return;
    setMutationError(null);
    setMutationSuccess(null);

    if (decisionReason.trim().length < 3) {
      setMutationError("Decision reason must be at least 3 characters.");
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
      setMutationSuccess(
        `Human review saved: ${updated.request.ticketCode} -> ${updated.request.state}`
      );
      await loadQueue();
    } catch (err) {
      setMutationError(
        err instanceof Error ? err.message : "Failed to record decision"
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
      setMutationError("Status update reason must be at least 3 characters.");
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
      setMutationSuccess(
        `Ticket ${updated.request.ticketCode} updated to ${updated.request.state}`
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
      {/* Queue Controls */}
      <section className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
              Staff Queue &amp; Human Review Console
            </h1>
            <p className="mt-0.5 text-xs text-[var(--cf-text-secondary)]">
              Authorized scope:{" "}
              <span className="font-mono font-semibold text-[var(--cf-brand-primary)]">
                {user?.queueScope === "*"
                  ? "All queues (admin)"
                  : (user?.queueScope ?? "none")}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSortByPriority((prev) => !prev)}
              className="min-h-[34px] rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-muted)]"
            >
              Sort: {sortByPriority ? "Priority (High–Low)" : "Server Order"}
            </button>
            <button
              type="button"
              onClick={() => void loadQueue()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-subtle)]"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Refresh Queue</span>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFilterState(opt.value)}
                className={`min-h-[32px] rounded-[var(--cf-radius-md)] px-3 py-1.5 text-xs font-medium transition ${
                  filterState === opt.value
                    ? "bg-[var(--cf-brand-primary)] text-white"
                    : "border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-muted)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              id="staff-category-filter"
              name="staffCategoryFilter"
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as ServiceCategory | "ALL")
              }
              className="min-h-[34px] rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1 text-xs text-[var(--cf-text-primary)]"
            >
              <option value="ALL">All categories</option>
              {SERVICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {formatCategoryLabel(cat)}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-60">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
              <input
                id="staff-queue-search"
                name="staffQueueSearch"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search queue tickets"
                placeholder="Search ticket, building, requester..."
                className="block min-h-[34px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Split Master-Detail Console */}
      <section className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-4 shadow-[var(--cf-shadow-xs)] sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
              Authorized Tickets ({visibleTickets.length})
            </h2>
          </div>

          {loading && (
            <p className="mt-4 text-sm text-[var(--cf-text-muted)]">
              Loading queue...
            </p>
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
                title="No matching tickets"
                description="No requests match this queue filter."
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
                        ? "border-[var(--cf-brand-primary)] bg-[var(--cf-bg-nav-active)]"
                        : "border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] hover:bg-[var(--cf-bg-subtle)]/70"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--cf-text-muted)]">
                        {item.ticketCode}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <RequestStateBadge state={item.state} />
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[var(--cf-text-primary)]">
                      {item.title}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--cf-text-muted)]">
                      <span className="inline-flex items-center gap-1 truncate">
                        <BuildingIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {item.requesterName ?? "Requester"} · {item.building}
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {slaInfo && (
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              slaInfo.tone === "overdue"
                                ? "bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)]"
                                : slaInfo.tone === "soon"
                                  ? "bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)]"
                                  : "bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)]"
                            }`}
                          >
                            <ClockIcon className="h-2.5 w-2.5" />
                            {slaInfo.label}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Right Detail Panel */}
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] lg:col-span-7">
          {!detail && !detailLoading && (
            <EmptyState
              title="Select a ticket to triage"
              description="Choose a ticket from your authorized queue to inspect SLA status, review escalations, or record work updates."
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
                    <span className="font-mono text-xs font-semibold text-[var(--cf-text-muted)]">
                      {detail.request.ticketCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(detail.request.ticketCode)}
                      aria-label="Copy ticket code"
                      className="inline-flex items-center gap-1 rounded border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-muted)]"
                    >
                      {copiedCode ? (
                        <>
                          <CheckIcon className="h-3 w-3 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <CopyIcon className="h-3 w-3" />
                          <span>Copy ID</span>
                        </>
                      )}
                    </button>
                    <span className="text-xs text-[var(--cf-text-muted)]">
                      · {detail.request.requesterName ?? "Requester"} ·{" "}
                      {formatRelativeAge(detail.request.createdAt)} (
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
                        ? ` · ${detail.request.locationDetail}`
                        : ""}
                    </span>
                    {detailSla && (
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium ${
                          detailSla.tone === "overdue"
                            ? "border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)]"
                            : detailSla.tone === "soon"
                              ? "border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)]"
                              : "border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)]"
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

              {/* Tabs: Triage & Execution | AI Plan & Audit Trace */}
              <div
                role="tablist"
                aria-label="Staff ticket panels"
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
                  Triage &amp; Execution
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
                  <span>AI Plan &amp; Audit Trace</span>
                  <span className="rounded-full bg-[var(--cf-bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--cf-text-secondary)]">
                    {detail.toolTraces.length}
                  </span>
                </button>
              </div>

              {detailTab === "actions" ? (
                <div className="space-y-4">
                  <p className="text-sm leading-relaxed text-[var(--cf-text-secondary)]">
                    {detail.request.description}
                  </p>

                  {detail.request.state === "needs_human_review" && (
                    <form
                      onSubmit={handleHumanDecision}
                      className="space-y-3.5 rounded-[var(--cf-radius-lg)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)]/50 p-4 sm:p-5"
                    >
                      <div className="flex items-start gap-2.5">
                        <ShieldAlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-danger-solid)]" />
                        <div>
                          <h3 className="text-sm font-semibold text-[var(--cf-danger-text)]">
                            Human-in-the-Loop Triage Decision
                          </h3>
                          <p className="mt-0.5 text-xs text-[var(--cf-text-secondary)]">
                            Work cannot be dispatched until an authorized reviewer
                            approves routing, requests details, or closes this
                            escalation.
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-2.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-bg-surface)] p-3 text-xs sm:grid-cols-3">
                        <div>
                          <span className="text-[var(--cf-text-muted)]">
                            AI Confidence
                          </span>
                          <p className="mt-0.5 font-semibold text-[var(--cf-text-primary)] tabular-nums">
                            {detail.request.aiConfidence !== null
                              ? `${Math.round(detail.request.aiConfidence * 100)}%`
                              : "N/A"}
                            {matchedPolicy
                              ? ` (floor ${Math.round(matchedPolicy.minConfidence * 100)}%)`
                              : ""}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--cf-text-muted)]">
                            Safety Hold
                          </span>
                          <p className="mt-0.5 font-semibold text-[var(--cf-text-primary)]">
                            {detail.request.emergencyFlagged
                              ? "Hazard signal detected"
                              : "Policy review threshold"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--cf-text-muted)]">
                            Action Outcome
                          </span>
                          <p className="mt-0.5 font-semibold text-[var(--cf-brand-primary)]">
                            {decision === "approve"
                              ? "Moves to Assigned"
                              : decision === "request_clarification"
                                ? "Returns to Requester"
                                : "Closes Ticket"}
                          </p>
                        </div>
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
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                          >
                            <option value="approve">
                              Approve &amp; Route to Assigned Queue
                            </option>
                            <option value="request_clarification">
                              Request Clarification from Requester
                            </option>
                            <option value="reject">
                              Reject / Close Duplicate or Invalid
                            </option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="decision-category"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Category Override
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
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                          >
                            {SERVICE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {formatCategoryLabel(cat)} ({cat})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="decision-priority"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Priority Override
                          </label>
                          <select
                            id="decision-priority"
                            value={overridePriority}
                            onChange={(e) =>
                              setOverridePriority(
                                e.target.value as RequestPriority | ""
                              )
                            }
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                          >
                            {REQUEST_PRIORITIES.map((p) => (
                              <option key={p} value={p}>
                                {PRIORITY_LABELS[p]} ({p})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="decision-queue"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Queue Assignment
                          </label>
                          <input
                            id="decision-queue"
                            type="text"
                            value={overrideQueue}
                            onChange={(e) => setOverrideQueue(e.target.value)}
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 font-mono text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="decision-reason"
                          className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                        >
                          Approval / Override Reason *
                        </label>
                        <input
                          id="decision-reason"
                          type="text"
                          required
                          value={decisionReason}
                          onChange={(e) => setDecisionReason(e.target.value)}
                          placeholder="Document why this ticket is approved, overridden, or returned"
                          className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={mutationBusy}
                        className="min-h-[38px] rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:opacity-60"
                      >
                        {mutationBusy
                          ? "Saving Decision..."
                          : "Record Review Decision"}
                      </button>
                    </form>
                  )}

                  {(detail.request.state === "assigned" ||
                    detail.request.state === "in_progress") && (
                    <form
                      onSubmit={handleStatusUpdate}
                      className="space-y-3 rounded-[var(--cf-radius-lg)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)]/50 p-4 sm:p-5"
                    >
                      <h3 className="text-sm font-semibold text-[var(--cf-text-primary)]">
                        Staff Work Execution &amp; Status Update
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="staff-next-state"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Next State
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
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                          >
                            {detail.request.state === "assigned" && (
                              <option value="in_progress">
                                {formatStateLabel("in_progress")} (in_progress)
                              </option>
                            )}
                            {detail.request.state === "in_progress" && (
                              <option value="resolved">
                                {formatStateLabel("resolved")} (resolved)
                              </option>
                            )}
                            <option value="needs_human_review">
                              Escalate ({formatStateLabel("needs_human_review")})
                            </option>
                            {detail.request.state === "assigned" && (
                              <option value="closed">
                                {formatStateLabel("closed")} (closed)
                              </option>
                            )}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="staff-reason"
                            className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                          >
                            Audit Reason *
                          </label>
                          <input
                            id="staff-reason"
                            type="text"
                            required
                            value={statusReason}
                            onChange={(e) => setStatusReason(e.target.value)}
                            placeholder="e.g., Dispatched technician / verified fix"
                            className="mt-1 block min-h-[38px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="staff-notes"
                          className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                        >
                          Resolution / Work Notes (optional)
                        </label>
                        <textarea
                          id="staff-notes"
                          rows={2}
                          value={resolutionNotes}
                          onChange={(e) => setResolutionNotes(e.target.value)}
                          placeholder="Summary of repair, parts replaced, or verification..."
                          className="mt-1 block w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={mutationBusy}
                        className="min-h-[38px] rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:opacity-60"
                      >
                        {mutationBusy ? "Updating..." : "Update Ticket Status"}
                      </button>
                    </form>
                  )}

                  {detail.request.resolutionNotes && (
                    <p className="rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] px-3.5 py-2.5 text-xs text-[var(--cf-success-text)]">
                      <strong>Resolution notes:</strong>{" "}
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
