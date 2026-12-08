import { useCallback, useEffect, useState, type FormEvent } from "react";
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
import { AgentTracePanel } from "../components/AgentTracePanel";
import { EmergencyNotice } from "../components/EmergencyNotice";
import { PriorityBadge, RequestStateBadge } from "../components/StatusBadge";

const FILTER_OPTIONS: readonly { label: string; value: RequestState | "ALL" }[] =
  [
    { label: "All Authorized", value: "ALL" },
    { label: "Needs Human Review", value: "needs_human_review" },
    { label: "Assigned", value: "assigned" },
    { label: "In Progress", value: "in_progress" },
    { label: "Resolved", value: "resolved" },
  ];

export function StaffQueuePage() {
  const { token, user } = useAuth();
  const [filterState, setFilterState] = useState<RequestState | "ALL">("ALL");
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [policies, setPolicies] = useState<ServicePolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RequestDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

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

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Staff Queue &amp; Human Review Console
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Authorized scope:{" "}
              <span className="font-mono font-medium text-slate-900">
                {user?.queueScope === "*"
                  ? "All queues (admin)"
                  : (user?.queueScope ?? "none")}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh Queue
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilterState(opt.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                filterState === opt.value
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="text-base font-semibold text-slate-900">
            Authorized Tickets ({requests.length})
          </h2>

          {loading && (
            <p className="mt-4 text-sm text-slate-500">Loading queue...</p>
          )}
          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}
          {!loading && !error && requests.length === 0 && (
            <p className="mt-4 text-sm text-slate-500">
              No requests match this queue filter.
            </p>
          )}

          <ul className="mt-4 space-y-2.5">
            {requests.map((item) => {
              const active = item.id === selectedId;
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
                    className={`w-full rounded-xl border p-3.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      active
                        ? "border-blue-600 bg-blue-50/50"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-600">
                        {item.ticketCode}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <RequestStateBadge state={item.state} />
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-slate-900">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {item.requesterName ?? "Requester"} · {item.building} ·{" "}
                      <span className="font-mono">
                        {item.assignedQueue ?? "unassigned"}
                      </span>
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          {!detail && !detailLoading && (
            <p className="text-sm text-slate-500">
              Select a ticket to approve human review escalations, override
              category/queue, or post staff progress updates.
            </p>
          )}

          {mutationError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
            >
              {mutationError}
            </div>
          )}
          {mutationSuccess && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
            >
              {mutationSuccess}
            </div>
          )}

          {detail && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="font-mono text-xs font-semibold text-slate-500">
                    {detail.request.ticketCode} ·{" "}
                    {detail.request.requesterName ?? "Requester"}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">
                    {detail.request.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {detail.request.building}
                    {detail.request.locationDetail
                      ? ` · ${detail.request.locationDetail}`
                      : ""}{" "}
                    · Category:{" "}
                    <span className="font-mono">
                      {detail.request.normalizedCategory}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <PriorityBadge priority={detail.request.priority} />
                  <RequestStateBadge state={detail.request.state} />
                </div>
              </div>

              {detail.request.emergencyFlagged && <EmergencyNotice />}

              <p className="text-sm text-slate-700">
                {detail.request.description}
              </p>

              {detail.request.state === "needs_human_review" && (
                <form
                  onSubmit={handleHumanDecision}
                  className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-4"
                >
                  <h3 className="text-sm font-semibold text-rose-950">
                    Human-in-the-Loop Triage Decision
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="decision-action"
                        className="block text-xs font-medium text-slate-700"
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
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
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
                        className="block text-xs font-medium text-slate-700"
                      >
                        Category Override
                      </label>
                      <select
                        id="decision-category"
                        value={overrideCategory}
                        onChange={(e) => {
                          const cat = e.target.value as ServiceCategory | "";
                          setOverrideCategory(cat);
                          const match = policies.find(
                            (p) => p.category === cat
                          );
                          if (match) setOverrideQueue(match.queueName);
                        }}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        {SERVICE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="decision-priority"
                        className="block text-xs font-medium text-slate-700"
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
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        {REQUEST_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="decision-queue"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Queue Assignment
                      </label>
                      <input
                        id="decision-queue"
                        type="text"
                        value={overrideQueue}
                        onChange={(e) => setOverrideQueue(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="decision-reason"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Approval / Override Reason
                    </label>
                    <input
                      id="decision-reason"
                      type="text"
                      required
                      value={decisionReason}
                      onChange={(e) => setDecisionReason(e.target.value)}
                      placeholder="Document why this ticket is approved, overridden, or returned"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={mutationBusy}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {mutationBusy ? "Saving Decision..." : "Record Review Decision"}
                  </button>
                </form>
              )}

              {(detail.request.state === "assigned" ||
                detail.request.state === "in_progress") && (
                <form
                  onSubmit={handleStatusUpdate}
                  className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4"
                >
                  <h3 className="text-sm font-semibold text-slate-900">
                    Staff Work Execution &amp; Status Update
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="staff-next-state"
                        className="block text-xs font-medium text-slate-700"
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
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        {detail.request.state === "assigned" && (
                          <option value="in_progress">in_progress</option>
                        )}
                        {detail.request.state === "in_progress" && (
                          <option value="resolved">resolved</option>
                        )}
                        <option value="needs_human_review">
                          needs_human_review
                        </option>
                        {detail.request.state === "assigned" && (
                          <option value="closed">closed</option>
                        )}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="staff-reason"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Audit Reason
                      </label>
                      <input
                        id="staff-reason"
                        type="text"
                        required
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        placeholder="e.g., Dispatched technician / verified fix"
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="staff-notes"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Resolution / Work Notes (optional)
                    </label>
                    <textarea
                      id="staff-notes"
                      rows={2}
                      value={resolutionNotes}
                      onChange={(e) => setResolutionNotes(e.target.value)}
                      placeholder="Summary of repair, parts replaced, or verification..."
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={mutationBusy}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {mutationBusy ? "Updating..." : "Update Ticket Status"}
                  </button>
                </form>
              )}

              <AgentTracePanel detail={detail} loading={detailLoading} />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
