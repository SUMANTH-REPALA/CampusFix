import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useSearchParams } from "react-router-dom";
import {
  CreateRequestInputSchema,
  REQUEST_PRIORITIES,
  type RequestDetailResponse,
  type RequestPriority,
  type RequestRecord,
  type ServiceCategory,
} from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import {
  fetchRequestDetail,
  fetchRequests,
  submitClarification,
  submitRequest,
  submitRequesterAction,
} from "../lib/api";
import {
  formatCategoryLabel,
  formatRelativeAge,
  formatTimestamp,
  PRIORITY_LABELS,
  SERVICE_CATALOG,
} from "../lib/formatters";
import { AgentTracePanel } from "../components/AgentTracePanel";
import { EmergencyNotice } from "../components/EmergencyNotice";
import { EmptyState } from "../components/EmptyState";
import { TicketStepper } from "../components/TicketStepper";
import {
  BuildingIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  ElectricalIcon,
  HardwareIcon,
  HvacIcon,
  NetworkIcon,
  PlumbingIcon,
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
    label: "Wi-Fi Outage (Central Library)",
    title: "[DEMO] Wi-Fi offline in Library Room 204",
    building: "Central Library",
    locationDetail: "Room 204",
    categoryHint: "IT_NETWORK",
    urgencyHint: "MEDIUM" as RequestPriority,
    description:
      "Synthetic demo preset: Campus Wi-Fi drops repeatedly across Library Room 204 workstations.",
  },
  {
    label: "Electrical Hazard (Block C)",
    title: "[DEMO] Burning smell and sparking switch in Lab 102",
    building: "Engineering Block C",
    locationDetail: "Lab 102",
    categoryHint: "ELECTRICAL",
    urgencyHint: "CRITICAL" as RequestPriority,
    description:
      "Synthetic demo preset: Wall switch shows sparking and burning smell near Engineering Block C Lab 102.",
  },
  {
    label: "Missing Room Detail (Plumbing)",
    title: "[DEMO] Water leak reported near restroom sink",
    building: "Science Wing",
    locationDetail: "",
    categoryHint: "PLUMBING",
    urgencyHint: "MEDIUM" as RequestPriority,
    description:
      "Synthetic demo preset: Steady faucet leak noticed in Science Wing, exact floor/room omitted.",
  },
] as const;

const CONTEXT_TAGS = [
  "Started just now",
  "Earlier today",
  "Recurring issue",
  "Blocking class or lab",
] as const;

const HAZARD_REGEX = /\b(fire|smoke|gas leak|spark|sparks|sparking|live wire|shock|flood|flooding)\b/i;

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

type HistoryFilter = "ALL" | "ACTION_NEEDED" | "ACTIVE" | "COMPLETED";
type DetailTab = "overview" | "trace";

export function RequestsPage() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("ALL");

  const [drawerOpen, setDrawerOpen] = useState(
    () => searchParams.get("new") === "1"
  );
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(
    () => searchParams.get("ticket")
  );
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [detail, setDetail] = useState<RequestDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [title, setTitle] = useState("");
  const [building, setBuilding] = useState("");
  const [locationDetail, setLocationDetail] = useState("");
  const [categoryHint, setCategoryHint] = useState(
    () => searchParams.get("category") ?? "IT_NETWORK"
  );
  const [urgencyHint, setUrgencyHint] = useState<RequestPriority>("MEDIUM");
  const [selectedContextTags, setSelectedContextTags] = useState<string[]>([]);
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

  // Sync URL query overrides cleanly when query params change externally
  const searchKey = searchParams.toString();
  const [prevSearchKey, setPrevSearchKey] = useState(searchKey);
  if (searchKey !== prevSearchKey) {
    setPrevSearchKey(searchKey);
    const newFlag = searchParams.get("new");
    const catParam = searchParams.get("category");
    const ticketParam = searchParams.get("ticket");
    if (newFlag === "1") {
      setDrawerOpen(true);
    }
    if (catParam) {
      setCategoryHint(catParam);
    }
    if (ticketParam) {
      setSelectedId(ticketParam);
    }
  }

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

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

  // Real pre-submit duplicate check against existing non-closed tickets (Notion Section 20D)
  const potentialDuplicates = useMemo(() => {
    const titleWords = title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    const bldg = building.trim().toLowerCase();
    if (titleWords.length === 0 && bldg.length < 3) return [];

    return requests
      .filter((r) => r.state !== "closed")
      .filter((r) => {
        const bMatch = bldg.length >= 3 && r.building.toLowerCase().includes(bldg);
        const tMatch = titleWords.some((w) => r.title.toLowerCase().includes(w));
        return (bMatch && tMatch) || (titleWords.length >= 2 && titleWords.filter((w) => r.title.toLowerCase().includes(w)).length >= 2);
      })
      .slice(0, 2);
  }, [requests, title, building]);

  const showsDynamicSafetyNotice =
    urgencyHint === "CRITICAL" ||
    HAZARD_REGEX.test(title) ||
    HAZARD_REGEX.test(description);

  function closeDrawer() {
    setDrawerOpen(false);
    setPresetMenuOpen(false);
    if (searchParams.has("new") || searchParams.has("category")) {
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      next.delete("category");
      setSearchParams(next, { replace: true });
    }
  }

  function applyPreset(preset: (typeof SYNTHETIC_PRESETS)[number]) {
    setTitle(preset.title);
    setBuilding(preset.building);
    setLocationDetail(preset.locationDetail);
    setCategoryHint(preset.categoryHint);
    setUrgencyHint(preset.urgencyHint);
    setDescription(preset.description);
    setSelectedContextTags([]);
    setSubmitError(null);
    setPresetMenuOpen(false);
    draftClientRequestIdRef.current = crypto.randomUUID();
  }

  function toggleContextTag(tag: string) {
    setSelectedContextTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setSubmitError(null);
    setSubmitMessage(null);

    const enrichedDescription =
      selectedContextTags.length > 0 && description.trim().length > 0
        ? `${description.trim()} [Context: ${selectedContextTags.join(", ")}]`
        : description;

    const payload = {
      title,
      building,
      locationDetail: locationDetail.trim() ? locationDetail.trim() : undefined,
      categoryHint: categoryHint || undefined,
      urgencyHint,
      description: enrichedDescription,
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
      setDetailTab("overview");
      setTitle("");
      setBuilding("");
      setLocationDetail("");
      setDescription("");
      setSelectedContextTags([]);
      setSubmitMessage(
        `Ticket ${created.request.ticketCode} persisted (${created.request.state}).`
      );
      draftClientRequestIdRef.current = crypto.randomUUID();
      closeDrawer();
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

  function handleCopyTicketCode(code: string) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  return (
    <div className="space-y-5">
      {/* Clean Page Header */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-5 py-4 shadow-[var(--cf-shadow-xs)]">
        <div>
          <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
            Maintenance &amp; IT Requests
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-text-secondary)]">
            Track submitted issues, reply to clarifications, and inspect AI
            routing traces.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadList()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)]"
          >
            <RefreshIcon className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubmitError(null);
              setDrawerOpen(true);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)]"
          >
            <PlusIcon className="h-4 w-4 shrink-0" />
            <span>Report Issue</span>
          </button>
        </div>
      </section>

      {submitMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-[var(--cf-radius-md)] border border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] px-4 py-2.5 text-sm text-[var(--cf-success-text)]"
        >
          <span>{submitMessage}</span>
          <button
            type="button"
            onClick={() => setSubmitMessage(null)}
            aria-label="Dismiss confirmation"
            className="rounded p-1 hover:bg-emerald-100"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Calm Master-Detail Inbox */}
      <section className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Ticket List */}
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-4 shadow-[var(--cf-shadow-xs)] sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
              My Submitted Requests ({requests.length})
            </h2>
            <span className="text-xs text-[var(--cf-text-muted)] tabular-nums">
              {filteredRequests.length} shown
            </span>
          </div>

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
                placeholder="Search ticket code, title, or building..."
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
                    ? "Click Report Issue to submit a maintenance or IT problem."
                    : "Clear your search filter or switch tabs to see all submitted tickets."
                }
                action={
                  requests.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(true)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <PlusIcon className="h-3.5 w-3.5" />
                      <span>Report Issue</span>
                    </button>
                  ) : undefined
                }
              />
            </div>
          )}

          <ul className="mt-4 max-h-[620px] space-y-2 overflow-y-auto pr-1">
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
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--cf-text-muted)]">
                      <span className="inline-flex items-center gap-1 truncate">
                        <BuildingIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {item.building}
                          {item.locationDetail
                            ? ` · ${item.locationDetail}`
                            : ""}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatRelativeAge(item.createdAt)}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Right Tabbed Ticket Inspector */}
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-xs)] lg:col-span-7">
          {!selectedId && !detailLoading && (
            <EmptyState
              title="Select a ticket to inspect"
              description="Choose a request from the list to view progress, respond to clarification prompts, or inspect the AI routing trace."
            />
          )}

          {detail && (
            <div className="space-y-5">
              {/* Ticket Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--cf-border-default)] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--cf-text-muted)]">
                      {detail.request.ticketCode}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyTicketCode(detail.request.ticketCode)
                      }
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
                      · {formatTimestamp(detail.request.createdAt)}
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

              {/* Visual Progress Stepper */}
              <TicketStepper state={detail.request.state} />

              {detail.request.emergencyFlagged && <EmergencyNotice />}

              {/* Detail View Tabs */}
              <div
                role="tablist"
                aria-label="Request detail views"
                className="flex gap-1 border-b border-[var(--cf-border-default)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === "overview"}
                  onClick={() => setDetailTab("overview")}
                  className={`border-b-2 px-3 py-2 text-xs font-semibold transition ${
                    detailTab === "overview"
                      ? "border-[var(--cf-brand-primary)] text-[var(--cf-brand-primary)]"
                      : "border-transparent text-[var(--cf-text-muted)] hover:text-[var(--cf-text-primary)]"
                  }`}
                >
                  Overview &amp; Actions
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

              {detailTab === "overview" ? (
                <div className="space-y-4">
                  <dl className="grid gap-3 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/60 p-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <dt className="font-medium text-[var(--cf-text-muted)]">
                        Category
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
                        {detail.request.requiresHumanReview
                          ? "Required"
                          : "Routine Auto-Route"}
                      </dd>
                    </div>
                  </dl>

                  <div className="space-y-2.5 text-sm text-[var(--cf-text-secondary)]">
                    <p className="leading-relaxed">
                      {detail.request.description}
                    </p>
                    {detail.request.aiRationale && (
                      <p className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/50 px-3.5 py-2.5 text-xs text-[var(--cf-text-secondary)]">
                        <strong className="text-[var(--cf-text-primary)]">
                          Triage note:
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
                </div>
              ) : (
                <AgentTracePanel
                  detail={detail}
                  loading={detailLoading}
                  error={detailError}
                />
              )}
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

      {/* Guided Issue Report Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Report a Campus Issue"
        >
          <div
            className="fixed inset-0"
            onClick={closeDrawer}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] shadow-[var(--cf-shadow-md)]">
            {/* Drawer Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cf-border-default)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
                  Report Maintenance or IT Issue
                </h2>
                <p className="text-xs text-[var(--cf-text-muted)]">
                  Structured intake routes tickets to the right campus queue
                  with policy safeguards.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setPresetMenuOpen((prev) => !prev)}
                    aria-expanded={presetMenuOpen}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-[var(--cf-radius-sm)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-muted)]"
                  >
                    <SparklesIcon className="h-3.5 w-3.5" />
                    <span>Sample presets</span>
                  </button>
                  {presetMenuOpen && (
                    <div className="absolute right-0 z-20 mt-1.5 w-64 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-1.5 shadow-[var(--cf-shadow-md)]">
                      {SYNTHETIC_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className="block w-full rounded px-2.5 py-2 text-left text-xs font-medium text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-nav-active)]"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close report drawer"
                  className="flex h-8 w-8 items-center justify-center rounded-[var(--cf-radius-md)] text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-subtle)]"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Drawer Body + Sticky Footer */}
            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {submitError && (
                <div
                  role="alert"
                  className="rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--cf-danger-text)]"
                >
                  {submitError}
                </div>
              )}

              {/* Visual Service Category Grid */}
              <div>
                <span className="block text-xs font-semibold text-[var(--cf-text-primary)]">
                  Service Category
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {SERVICE_CATALOG.map((svc) => {
                    const Icon = CATEGORY_ICON_MAP[svc.category];
                    const selected = categoryHint === svc.category;
                    return (
                      <button
                        key={svc.category}
                        type="button"
                        onClick={() => setCategoryHint(svc.category)}
                        className={`flex flex-col items-start rounded-[var(--cf-radius-md)] border p-2.5 text-left text-xs transition ${
                          selected
                            ? "border-[var(--cf-brand-primary)] bg-[var(--cf-bg-nav-active)] text-[var(--cf-brand-primary)]"
                            : "border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="font-mono text-[10px] opacity-75">
                            {svc.slaHours}h
                          </span>
                        </div>
                        <span className="mt-1.5 font-semibold text-[var(--cf-text-primary)]">
                          {svc.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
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
                    className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)]"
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
                    className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)]"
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
                    className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)]"
                  />
                </div>

                {/* Live Pre-Submit Similar Ticket Hint */}
                {potentialDuplicates.length > 0 && (
                  <div className="sm:col-span-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)]/70 p-3 text-xs">
                    <p className="font-semibold text-[var(--cf-info-text)]">
                      Similar open ticket already reported
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {potentialDuplicates.map((dup) => (
                        <li
                          key={dup.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate text-[var(--cf-text-primary)]">
                            <span className="font-mono font-semibold">
                              {dup.ticketCode}
                            </span>{" "}
                            · {dup.title} ({dup.building})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(dup.id);
                              closeDrawer();
                            }}
                            className="shrink-0 font-semibold text-[var(--cf-brand-primary)] hover:underline"
                          >
                            View
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label
                    htmlFor="req-urgency"
                    className="block text-xs font-semibold text-[var(--cf-text-primary)]"
                  >
                    Urgency level
                  </label>
                  <div
                    id="req-urgency"
                    className="mt-1.5 grid grid-cols-4 gap-2"
                  >
                    {REQUEST_PRIORITIES.map((prio) => (
                      <button
                        key={prio}
                        type="button"
                        onClick={() => setUrgencyHint(prio)}
                        className={`min-h-[36px] rounded-[var(--cf-radius-md)] border px-2 py-1.5 text-xs font-semibold transition ${
                          urgencyHint === prio
                            ? prio === "CRITICAL"
                              ? "border-[var(--cf-danger-solid)] bg-[var(--cf-danger-solid)] text-white"
                              : "border-[var(--cf-brand-primary)] bg-[var(--cf-brand-primary)] text-white"
                            : "border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-muted)]"
                        }`}
                      >
                        {PRIORITY_LABELS[prio]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <span className="block text-xs font-semibold text-[var(--cf-text-primary)]">
                    Impact &amp; timing context (optional)
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {CONTEXT_TAGS.map((tag) => {
                      const active = selectedContextTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleContextTag(tag)}
                          className={`min-h-[28px] rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                            active
                              ? "border-[var(--cf-brand-primary)] bg-[var(--cf-bg-nav-active)] text-[var(--cf-brand-primary)]"
                              : "border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)]"
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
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
                    placeholder="Describe what happened, safety impact, and exact location clues..."
                    className="mt-1.5 block w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)]"
                  />
                </div>
              </div>

                {showsDynamicSafetyNotice && <EmergencyNotice compact />}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-5 py-3.5">
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="min-h-[38px] rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[38px] rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? "Submitting & Running Agent..."
                    : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
