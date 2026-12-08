import {
  useCallback,
  useEffect,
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
import { AgentTracePanel } from "../components/AgentTracePanel";
import { EmergencyNotice } from "../components/EmergencyNotice";
import { PriorityBadge, RequestStateBadge } from "../components/StatusBadge";

const SYNTHETIC_PRESETS = [
  {
    label: "Synthetic Demo: Wi-Fi Outage",
    title: "[DEMO] Wi-Fi offline in Library Room 204",
    building: "Central Library",
    locationDetail: "Room 204",
    categoryHint: "IT_NETWORK",
    urgencyHint: "MEDIUM" as RequestPriority,
    description:
      "Synthetic demo preset: Campus Wi-Fi drops repeatedly across Library Room 204 workstations.",
  },
  {
    label: "Synthetic Demo: Electrical Hazard",
    title: "[DEMO] Burning smell and sparking switch in Lab 102",
    building: "Engineering Block C",
    locationDetail: "Lab 102",
    categoryHint: "ELECTRICAL",
    urgencyHint: "CRITICAL" as RequestPriority,
    description:
      "Synthetic demo preset: Wall switch shows sparking and burning smell near Engineering Block C Lab 102.",
  },
  {
    label: "Synthetic Demo: Missing Room Detail",
    title: "[DEMO] Water leak reported near restroom sink",
    building: "Science Wing",
    locationDetail: "",
    categoryHint: "PLUMBING",
    urgencyHint: "MEDIUM" as RequestPriority,
    description:
      "Synthetic demo preset: Steady faucet leak noticed in Science Wing, exact floor/room omitted.",
  },
] as const;

export function RequestsPage() {
  const { token } = useAuth();
  const { health } = useHealthStatus();

  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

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

  function applyPreset(preset: (typeof SYNTHETIC_PRESETS)[number]) {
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
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Maintenance &amp; IT Requests
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Submit campus maintenance or IT issues for schema-validated triage,
              deterministic safety checks, and queue routing.
            </p>
          </div>
          {health && !health.ai.configured && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900">
              Gemini live API not configured locally · deterministic fallback active
            </span>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SYNTHETIC_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {submitError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {submitError}
          </div>
        )}
        {submitMessage && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
          >
            {submitMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="req-title"
              className="block text-sm font-medium text-slate-700"
            >
              Issue title
            </label>
            <input
              id="req-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Flickering overhead light in Study Hall"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="req-building"
              className="block text-sm font-medium text-slate-700"
            >
              Building / Campus Area
            </label>
            <input
              id="req-building"
              type="text"
              required
              value={building}
              onChange={(e) => setBuilding(e.target.value)}
              placeholder="e.g., Academic Block B"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="req-location"
              className="block text-sm font-medium text-slate-700"
            >
              Room / Floor / Exact Location
            </label>
            <input
              id="req-location"
              type="text"
              value={locationDetail}
              onChange={(e) => setLocationDetail(e.target.value)}
              placeholder="e.g., Floor 2, Room 204"
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="req-category"
              className="block text-sm font-medium text-slate-700"
            >
              Category hint (optional)
            </label>
            <select
              id="req-category"
              value={categoryHint}
              onChange={(e) => setCategoryHint(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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
              htmlFor="req-urgency"
              className="block text-sm font-medium text-slate-700"
            >
              Urgency hint
            </label>
            <select
              id="req-urgency"
              value={urgencyHint}
              onChange={(e) =>
                setUrgencyHint(e.target.value as RequestPriority)
              }
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {REQUEST_PRIORITIES.map((prio) => (
                <option key={prio} value={prio}>
                  {prio}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="req-description"
              className="block text-sm font-medium text-slate-700"
            >
              Detailed description
            </label>
            <textarea
              id="req-description"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened, safety impact, and since when..."
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {submitting ? "Submitting & Running Agent..." : "Submit Request"}
            </button>
          </div>
        </form>
      </section>

      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              My Submitted Requests ({requests.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadList()}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Refresh
            </button>
          </div>

          {listLoading && (
            <p className="mt-4 text-sm text-slate-500">Loading requests...</p>
          )}
          {listError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
            >
              {listError}
            </div>
          )}
          {!listLoading && !listError && requests.length === 0 && (
            <p className="mt-4 text-sm text-slate-500">
              No requests found for your account yet. Submit your first request
              above.
            </p>
          )}

          <ul className="mt-4 space-y-2.5">
            {requests.map((item) => {
              const active = item.id === selectedId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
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
                      {item.building}
                      {item.locationDetail ? ` · ${item.locationDetail}` : ""} ·{" "}
                      {item.normalizedCategory}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          {!selectedId && !detailLoading && (
            <p className="text-sm text-slate-500">
              Select a request from the list to inspect routing details, agent
              tool traces, and audit events.
            </p>
          )}

          {detail && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="font-mono text-xs font-semibold text-slate-500">
                    {detail.request.ticketCode}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">
                    {detail.request.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {detail.request.building}
                    {detail.request.locationDetail
                      ? ` · ${detail.request.locationDetail}`
                      : ""}{" "}
                    · Queue:{" "}
                    <span className="font-mono font-medium">
                      {detail.request.assignedQueue ?? "unassigned"}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <PriorityBadge priority={detail.request.priority} />
                  <RequestStateBadge state={detail.request.state} />
                </div>
              </div>

              {detail.request.emergencyFlagged && <EmergencyNotice />}

              <div className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <span className="font-medium text-slate-500">Category</span>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900">
                    {detail.request.normalizedCategory}
                  </p>
                </div>
                <div>
                  <span className="font-medium text-slate-500">
                    AI Confidence
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {detail.request.aiConfidence !== null
                      ? `${Math.round(detail.request.aiConfidence * 100)}%`
                      : "N/A"}
                  </p>
                </div>
                <div>
                  <span className="font-medium text-slate-500">
                    Human Review
                  </span>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {detail.request.requiresHumanReview ? "Required" : "No"}
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-sm text-slate-700">
                <p>{detail.request.description}</p>
                {detail.request.aiRationale && (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <strong>Triage rationale:</strong>{" "}
                    {detail.request.aiRationale}
                  </p>
                )}
                {detail.request.resolutionNotes && (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    <strong>Staff resolution notes:</strong>{" "}
                    {detail.request.resolutionNotes}
                  </p>
                )}
              </div>

              {actionError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  {actionError}
                </div>
              )}

              {detail.request.state === "needs_clarification" && (
                <form
                  onSubmit={handleClarify}
                  className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4"
                >
                  <h3 className="text-sm font-semibold text-amber-950">
                    Clarification Requested
                  </h3>
                  {detail.request.missingInfo.length > 0 && (
                    <ul className="list-inside list-disc text-xs text-amber-900">
                      {detail.request.missingInfo.map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="clarify-building"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Building
                      </label>
                      <input
                        id="clarify-building"
                        type="text"
                        value={clarifyBuilding}
                        onChange={(e) => setClarifyBuilding(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="clarify-location"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Room / Exact Location
                      </label>
                      <input
                        id="clarify-location"
                        type="text"
                        required
                        value={clarifyLocation}
                        onChange={(e) => setClarifyLocation(e.target.value)}
                        placeholder="e.g., Room 105"
                        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="clarify-notes"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Clarification notes
                    </label>
                    <input
                      id="clarify-notes"
                      type="text"
                      required
                      value={clarifyNotes}
                      onChange={(e) => setClarifyNotes(e.target.value)}
                      placeholder="Add missing room/location or problem context"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                  >
                    {actionBusy
                      ? "Re-evaluating..."
                      : "Submit Clarification & Re-route"}
                  </button>
                </form>
              )}

              {detail.request.state === "resolved" && (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <h3 className="text-sm font-semibold text-emerald-950">
                    Confirm Resolution or Reopen
                  </h3>
                  <div>
                    <label
                      htmlFor="requester-action-reason"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Feedback / Reason
                    </label>
                    <input
                      id="requester-action-reason"
                      type="text"
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      placeholder="e.g., Confirmed fixed, thank you"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleRequesterAction("closed")}
                      className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      Confirm &amp; Close
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleRequesterAction("reopened")}
                      className="rounded-lg border border-orange-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-50 disabled:opacity-60"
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
