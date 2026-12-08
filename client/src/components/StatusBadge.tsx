import type { RequestPriority, RequestState } from "@campusfix/shared";

const STATE_STYLES: Record<RequestState, { label: string; className: string }> =
  {
    submitted: {
      label: "Submitted",
      className: "bg-slate-100 text-slate-800 border-slate-200",
    },
    needs_clarification: {
      label: "Needs Clarification",
      className: "bg-amber-50 text-amber-800 border-amber-200",
    },
    needs_human_review: {
      label: "Needs Human Review",
      className: "bg-rose-50 text-rose-800 border-rose-200",
    },
    assigned: {
      label: "Assigned",
      className: "bg-blue-50 text-blue-800 border-blue-200",
    },
    in_progress: {
      label: "In Progress",
      className: "bg-indigo-50 text-indigo-800 border-indigo-200",
    },
    resolved: {
      label: "Resolved",
      className: "bg-emerald-50 text-emerald-800 border-emerald-200",
    },
    closed: {
      label: "Closed",
      className: "bg-slate-200 text-slate-700 border-slate-300",
    },
    reopened: {
      label: "Reopened",
      className: "bg-orange-50 text-orange-800 border-orange-200",
    },
  };

const PRIORITY_STYLES: Record<RequestPriority, string> = {
  LOW: "bg-slate-100 text-slate-700 border-slate-200",
  MEDIUM: "bg-sky-50 text-sky-800 border-sky-200",
  HIGH: "bg-amber-50 text-amber-900 border-amber-200",
  CRITICAL: "bg-rose-600 text-white border-rose-700",
};

export function RequestStateBadge({ state }: { state: RequestState }) {
  const cfg = STATE_STYLES[state];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: RequestPriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLES[priority]}`}
    >
      {priority}
    </span>
  );
}
