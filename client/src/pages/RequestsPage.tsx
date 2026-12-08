import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  CreateRequestInputSchema,
  REQUEST_PRIORITIES,
  SERVICE_CATEGORIES,
  type RequestDetailResponse,
  type RequestPriority,
  type RequestRecord,
} from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import { useHealthStatus } from "../lib/useHealthStatus";
import {
  fetchRequestDetail,
  fetchRequests,
  submitClarification,
  submitRequest,
  submitRequesterAction,
} from "../lib/api";
import {
  formatCategoryLabel,
  formatTimestamp,
  PRIORITY_LABELS,
} from "../lib/formatters";
import { AgentTracePanel } from "../components/AgentTracePanel";
import { EmergencyNotice } from "../components/EmergencyNotice";
import { EmptyState } from "../components/EmptyState";
import {
  AlertTriangleIcon,
  BuildingIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SparklesIcon,
} from "../components/Icons";
import {
  CategoryChip,
  PriorityBadge,
  RequestStateBadge,
} from "../components/StatusBadge";

const SYNTHETIC_PRESETS = [
  {
    label: "Template: Wi-Fi Outage",
    title: "[DEMO] Wi-Fi offline in Library Room 204",
    building: "Central Library",
    locationDetail: "Room 204",
    categoryHint: "IT_NETWORK",
    urgencyHint: "MEDIUM" as RequestPriority,
    description:
      "Synthetic demo preset: Campus Wi-Fi drops repeatedly across Library Room 204 workstations.",
  },
  {
    label: "Template: Electrical Hazard",
    title: "[DEMO] Burning smell and sparking switch in Lab 102",
    building: "Engineering Block C",
    locationDetail: "Lab 102",
    categoryHint: "ELECTRICAL",
    urgencyHint: "CRITICAL" as RequestPriority,
    description:
      "Synthetic demo preset: Wall switch shows sparking and burning smell near Engineering Block C Lab 102.",
  },
  {
    label: "Template: Missing Room Detail",
    title: "[DEMO] Water leak reported near restroom sink",
    building: "Science Wing",
    locationDetail: "",
    categoryHint: "PLUMBING",
    urgencyHint: "MEDIUM" as RequestPriority,
    description:
      "Synthetic demo preset: Steady faucet leak noticed in Science Wing, exact floor/room omitted.",
  },
] as const;

type HistoryFilter = "ALL" | "ACTION_NEEDED" | "ACTIVE" | "COMPLETED";

export function RequestsPage() {
  const { token } = useAuth();
  const { health } = useHealthStatus();

  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("ALL");
  const [composerOpen, setComposerOpen] = useState(true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RequestDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [building, setBuilding] = useState("");
  const [locationDetail, setLocationDetail] = useState("");
  const [categoryHint, setCategoryHint] = useState("IT_NETWORK");
  const [urgencyHint, setUrgencyHint] = useState<RequestPriority>("MEDIUM");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const draftClientRequestIdRef = useRef<string>(crypto.randomUUID());

  const [clarifyBuilding, setClarifyBuilding] = useState("");
  const [clarifyLocation, setClarifyLocation] = useState("");
  const [clarifyNotes, setClarifyNotes] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!token) return;
    setListLoading(true);
    setListError(null);
    try {
      const items = await fetchRequests(token);
      setRequests(items);
      setSelectedId((prev) =>
        prev && items.some((r) => r.id === prev)
          ? prev
          : (items[0]?.id ?? null)
      );
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : "Failed to load requests"
      );
    } finally {
      setListLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetchRequests(token)
      .then((items) => {
        if (cancelled) return;
        setRequests(items);
        setListError(null);
        setSelectedId((prev) =>
          prev && items.some((r) => r.id === prev)
            ? prev
            : (items[0]?.id ?? null)
        );
        setListLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setListError(
          err instanceof Error ? err.message : "Failed to load requests"
        );
        setListLoading(false);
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
        setDetailError(null);
        setClarifyBuilding(res.request.building);
        setClarifyLocation(res.request.locationDetail ?? "");
        setDetailLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setDetailError(
          err instanceof Error ? err.message : "Failed to load request detail"
        );
        setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, selectedId]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((item) => {
      if (historyFilter === "ACTION_NEEDED") {
        if (
          item.state !== "needs_clarification" &&
          item.state !== "needs_human_review" &&
          item.state !== "resolved"
        ) {
          return false;
        }
      } else if (historyFilter === "ACTIVE") {
        if (
          item.state !== "submitted" &&
          item.state !== "assigned" &&
          item.state !== "in_progress" &&
          item.state !== "reopened"
        ) {
          return false;
        }
      } else if (historyFilter === "COMPLETED") {
        if (item.state !== "closed") {
          return false;
        }
      }

      if (!q) return true;
      return (
        item.ticketCode.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.building.toLowerCase().includes(q) ||
        item.normalizedCategory.toLowerCase().includes(q)
      );
    });
  }, [requests, searchQuery, historyFilter]);

  function applyPreset(preset: (typeof SYNTHETIC_PRESETS)[number]) {
    setComposerOpen(true);
    setTitle(preset.title);
    setBuilding(preset.building);
    setLocationDetail(preset.locationDetail);
    setCategoryHint(preset.categoryHint);
    setUrgencyHint(preset.urgencyHint);
    setDescription(preset.description);
    setSubmitError(null);
    setSubmitMessage(null);
    draftClientRequestIdRef.current = crypto.randomUUID();
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setSubmitError(null);
    setSubmitMessage(null);

    const payload = {
      title,
      building,
      locationDetail: locationDetail.trim() ? locationDetail.trim() : undefined,
      categoryHint: categoryHint || undefined,
      urgencyHint,
      description,
      clientRequestId: draftClientRequestIdRef.current,
    };

    const parsed = CreateRequestInputSchema.safeParse(payload);
    if (!parsed.success) {
      setSubmitError(
        parsed.error.issues[0]?.message ?? "Please review the form fields."
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitRequest(token, parsed.data);
      setSelectedId(created.request.id);
      setDetail(created);
      setTitle("");
      setBuilding("");
      setLocationDetail("");
      setDescription("");
      setSubmitMessage(
        `Ticket ${created.request.ticketCode} persisted (${created.request.state}).`
      );
      draftClientRequestIdRef.current = crypto.randomUUID();
      await loadList();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to submit request"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClarify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !detail) return;
    setActionError(null);
    setActionBusy(true);
    try {
      const updated = await submitClarification(token, detail.request.id, {
        building: clarifyBuilding.trim() || undefined,
        locationDetail: clarifyLocation.trim() || undefined,
        clarificationNotes: clarifyNotes,
      });
      setDetail(updated);
      setClarifyNotes("");
      await loadList();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to submit clarification"
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRequesterAction(nextState: "closed" | "reopened") {
    if (!token || !detail) return;
    setActionError(null);
    if (actionReason.trim().length < 3) {
      setActionError("Please enter a short reason (at least 3 characters).");
      return;
    }
    setActionBusy(true);
    try {
      const updated = await submitRequesterAction(token, detail.request.id, {
        nextState,
        reason: actionReason.trim(),
      });
      setDetail(updated);
      setActionReason("");
      await loadList();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to update request state"
      );
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Guided Issue Intake Composer */}
      <section
        id="intake"
        className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
              Report Maintenance or IT Issue
            </h1>
            <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">
              Describe the problem and location. CampusFix runs a 5-step agent
              triage plan with safety policy verification.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {health && !health.ai.configured && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] px-3 py-1 text-xs font-medium text-[var(--cf-warning-text)]">
                <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Gemini live API not configured locally · deterministic fallback
                  active
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setComposerOpen((prev) => !prev)}
              aria-expanded={composerOpen}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)]"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              <span>{composerOpen ? "Collapse Form" : "New Request"}</span>
            </button>
          </div>
        </div>

        {composerOpen && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--cf-text-muted)]">
                <SparklesIcon className="h-3.5 w-3.5" />
                <span>Quick templates:</span>
              </span>
              {SYNTHETIC_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="min-h-[32px] rounded-[var(--cf-radius-sm)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--cf-text-secondary)] hover:border-[var(--cf-border-strong)] hover:bg-[var(--cf-bg-muted)]/60"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {submitError && (
              <div
                role="alert"
                className="mt-4 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--cf-danger-text)]"
              >
                {submitError}
              </div>
            )}
            {submitMessage && (
              <div
                role="status"
                className="mt-4 rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] px-3.5 py-2.5 text-sm text-[var(--cf-success-text)]"
              >
                {submitMessage}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="mt-4 grid gap-4 sm:grid-cols-2"
            >
              <div className="sm:col-span-2">
                <label
                  htmlFor="req-title"
                  className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                >
                  Issue title *
                </label>
                <input
                  id="req-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Flickering overhead light in Study Hall"
                  className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="req-building"
                  className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                >
                  Building / Campus area *
                </label>
                <input
                  id="req-building"
                  type="text"
                  required
                  value={building}
                  onChange={(e) => setBuilding(e.target.value)}
                  placeholder="e.g., Academic Block B"
                  className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="req-location"
                  className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                >
                  Room / floor / exact location
                </label>
                <input
                  id="req-location"
                  type="text"
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="e.g., Floor 2, Room 204"
                  className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="req-category"
                  className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                >
                  Category hint (optional)
                </label>
                <select
                  id="req-category"
                  value={categoryHint}
                  onChange={(e) => setCategoryHint(e.target.value)}
                  className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] focus:border-[var(--cf-border-focus)] focus:outline-none"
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
                  htmlFor="req-urgency"
                  className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                >
                  Urgency hint
                </label>
                <select
                  id="req-urgency"
                  value={urgencyHint}
                  onChange={(e) =>
                    setUrgencyHint(e.target.value as RequestPriority)
                  }
                  className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] focus:border-[var(--cf-border-focus)] focus:outline-none"
                >
                  {REQUEST_PRIORITIES.map((prio) => (
                    <option key={prio} value={prio}>
                      {PRIORITY_LABELS[prio]} ({prio})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="req-description"
                  className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                >
                  Detailed description *
                </label>
                <textarea
                  id="req-description"
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what happened, safety impact, and when it started..."
                  className="mt-1.5 block w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? "Submitting & Running Agent..."
                    : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        )}
      </section>

      {/* Split Master-Detail History */}
      <section className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left List */}
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
              My Submitted Requests ({requests.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadList()}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--cf-radius-sm)] border border-[var(--cf-border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)]"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {/* Search & Filter Controls */}
          <div className="mt-3 space-y-2.5">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
              <input
                id="requests-search"
                name="requestsSearch"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search my requests"
                placeholder="Search code, title, or building..."
                className="block min-h-[36px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["ALL", "All"],
                  ["ACTION_NEEDED", "Action Needed"],
                  ["ACTIVE", "Active"],
                  ["COMPLETED", "Closed"],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setHistoryFilter(val)}
                  className={`min-h-[28px] rounded-[var(--cf-radius-sm)] px-2.5 py-1 text-xs font-medium transition ${
                    historyFilter === val
                      ? "bg-[var(--cf-brand-primary)] text-white"
                      : "border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-muted)]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {listLoading && (
            <p className="mt-4 text-sm text-[var(--cf-text-muted)]">
              Loading requests...
            </p>
          )}
          {listError && (
            <div
              role="alert"
              className="mt-4 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] p-3 text-sm text-[var(--cf-danger-text)]"
            >
              {listError}
            </div>
          )}
          {!listLoading && !listError && filteredRequests.length === 0 && (
            <div className="mt-4">
              <EmptyState
                title={
                  requests.length === 0
                    ? "No requests submitted yet"
                    : "No matching requests"
                }
                description={
                  requests.length === 0
                    ? "Submit an issue above to run automated triage and inspect the live tool trace."
                    : "Clear your search filter or switch tabs to see all submitted tickets."
                }
              />
            </div>
          )}

          <ul className="mt-4 max-h-[620px] space-y-2.5 overflow-y-auto pr-1">
            {filteredRequests.map((item) => {
              const active = item.id === selectedId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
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
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={item.priority} />
                        <RequestStateBadge state={item.state} />
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[var(--cf-text-primary)]">
                      {item.title}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--cf-text-muted)]">
                      <BuildingIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {item.building}
                        {item.locationDetail ? ` · ${item.locationDetail}` : ""}
                      </span>
                      <span>·</span>
                      <span>{formatCategoryLabel(item.normalizedCategory)}</span>
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Right Detail Panel */}
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] lg:col-span-7">
          {!selectedId && !detailLoading && (
            <EmptyState
              title="Select a ticket to inspect"
              description="Choose any request from the list to review its classification, routing queue, agent tool calls, and audit timeline."
            />
          )}

          {detail && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--cf-border-default)] pb-4">
                <div>
                  <p className="font-mono text-xs font-semibold text-[var(--cf-text-muted)]">
                    {detail.request.ticketCode} ·{" "}
                    {formatTimestamp(detail.request.createdAt)}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-[var(--cf-text-primary)]">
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
                    <span>·</span>
                    <span className="font-mono">
                      {detail.request.assignedQueue ?? "unassigned"}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <PriorityBadge priority={detail.request.priority} />
                  <RequestStateBadge state={detail.request.state} />
                </div>
              </div>

              {detail.request.emergencyFlagged && <EmergencyNotice />}

              <dl className="grid gap-3 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/70 p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <dt className="font-medium text-[var(--cf-text-muted)]">
                    Normalized Category
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--cf-text-primary)]">
                    {formatCategoryLabel(detail.request.normalizedCategory)}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-[var(--cf-text-muted)]">
                    AI Confidence
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--cf-text-primary)] tabular-nums">
                    {detail.request.aiConfidence !== null
                      ? `${Math.round(detail.request.aiConfidence * 100)}%`
                      : "N/A"}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-[var(--cf-text-muted)]">
                    Human Review
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--cf-text-primary)]">
                    {detail.request.requiresHumanReview ? "Required" : "Not needed"}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2.5 text-sm text-[var(--cf-text-secondary)]">
                <p className="leading-relaxed">{detail.request.description}</p>
                {detail.request.aiRationale && (
                  <p className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/60 px-3.5 py-2.5 text-xs text-[var(--cf-text-secondary)]">
                    <strong className="text-[var(--cf-text-primary)]">
                      Triage rationale:
                    </strong>{" "}
                    {detail.request.aiRationale}
                  </p>
                )}
                {detail.request.resolutionNotes && (
                  <p className="rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] px-3.5 py-2.5 text-xs text-[var(--cf-success-text)]">
                    <strong>Staff resolution notes:</strong>{" "}
                    {detail.request.resolutionNotes}
                  </p>
                )}
              </div>

              {actionError && (
                <div
                  role="alert"
                  className="rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--cf-danger-text)]"
                >
                  {actionError}
                </div>
              )}

              {detail.request.state === "needs_clarification" && (
                <form
                  onSubmit={handleClarify}
                  className="space-y-3 rounded-[var(--cf-radius-lg)] border border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] p-4"
                >
                  <h3 className="text-sm font-semibold text-[var(--cf-warning-text)]">
                    Clarification Requested
                  </h3>
                  {detail.request.missingInfo.length > 0 && (
                    <ul className="list-inside list-disc text-xs text-[var(--cf-warning-text)]">
                      {detail.request.missingInfo.map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="clarify-building"
                        className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                      >
                        Building
                      </label>
                      <input
                        id="clarify-building"
                        type="text"
                        value={clarifyBuilding}
                        onChange={(e) => setClarifyBuilding(e.target.value)}
                        className="mt-1 block min-h-[36px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="clarify-location"
                        className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                      >
                        Room / Exact Location *
                      </label>
                      <input
                        id="clarify-location"
                        type="text"
                        required
                        value={clarifyLocation}
                        onChange={(e) => setClarifyLocation(e.target.value)}
                        placeholder="e.g., Room 105"
                        className="mt-1 block min-h-[36px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="clarify-notes"
                      className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                    >
                      Clarification notes *
                    </label>
                    <input
                      id="clarify-notes"
                      type="text"
                      required
                      value={clarifyNotes}
                      onChange={(e) => setClarifyNotes(e.target.value)}
                      placeholder="Add missing room or problem context"
                      className="mt-1 block min-h-[36px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="min-h-[36px] rounded-[var(--cf-radius-md)] bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
                  >
                    {actionBusy
                      ? "Re-evaluating..."
                      : "Submit Clarification & Re-route"}
                  </button>
                </form>
              )}

              {detail.request.state === "resolved" && (
                <div className="space-y-3 rounded-[var(--cf-radius-lg)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] p-4">
                  <h3 className="text-sm font-semibold text-[var(--cf-success-text)]">
                    Confirm Resolution or Reopen
                  </h3>
                  <div>
                    <label
                      htmlFor="requester-action-reason"
                      className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                    >
                      Feedback / Reason *
                    </label>
                    <input
                      id="requester-action-reason"
                      type="text"
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      placeholder="e.g., Confirmed fixed, thank you"
                      className="mt-1 block min-h-[36px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleRequesterAction("closed")}
                      className="min-h-[36px] rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                    >
                      Confirm &amp; Close
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleRequesterAction("reopened")}
                      className="min-h-[36px] rounded-[var(--cf-radius-md)] border border-orange-300 bg-[var(--cf-bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-50 disabled:opacity-60"
                    >
                      Issue Persists — Reopen
                    </button>
                  </div>
                </div>
              )}

              <AgentTracePanel
                detail={detail}
                loading={detailLoading}
                error={detailError}
              />
            </div>
          )}

          {!detail && detailLoading && (
            <AgentTracePanel detail={null} loading={true} />
          )}
          {!detail && detailError && (
            <AgentTracePanel detail={null} error={detailError} />
          )}
        </div>
      </section>
    </div>
  );
}
