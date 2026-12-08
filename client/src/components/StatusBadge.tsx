import type { RequestPriority, RequestState } from "@campusfix/shared";
import { formatCategoryLabel } from "../lib/formatters";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  ShieldAlertIcon,
} from "./Icons";

const STATE_STYLES: Record<
  RequestState,
  { label: string; className: string; dotClass: string }
> = {
  submitted: {
    label: "Submitted",
    className:
      "bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)] border-[var(--cf-border-default)]",
    dotClass: "bg-slate-500",
  },
  needs_clarification: {
    label: "Needs Clarification",
    className:
      "bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)] border-[var(--cf-warning-border)]",
    dotClass: "bg-amber-600",
  },
  needs_human_review: {
    label: "Needs Human Review",
    className:
      "bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)] border-[var(--cf-danger-border)]",
    dotClass: "bg-rose-600",
  },
  assigned: {
    label: "Assigned",
    className:
      "bg-[var(--cf-info-bg)] text-[var(--cf-info-text)] border-[var(--cf-info-border)]",
    dotClass: "bg-blue-600",
  },
  in_progress: {
    label: "In Progress",
    className:
      "bg-[var(--cf-brand-primary-subtle)] text-[var(--cf-brand-primary-hover)] border-[var(--cf-info-border)]",
    dotClass: "bg-blue-700",
  },
  resolved: {
    label: "Resolved",
    className:
      "bg-[var(--cf-success-bg)] text-[var(--cf-success-text)] border-[var(--cf-success-border)]",
    dotClass: "bg-emerald-600",
  },
  closed: {
    label: "Closed",
    className:
      "bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)] border-[var(--cf-border-strong)]",
    dotClass: "bg-slate-600",
  },
  reopened: {
    label: "Reopened",
    className:
      "bg-orange-50 text-orange-900 border-orange-200",
    dotClass: "bg-orange-600",
  },
};

const PRIORITY_STYLES: Record<RequestPriority, string> = {
  LOW: "bg-[var(--cf-bg-subtle)] text-[var(--cf-text-secondary)] border-[var(--cf-border-default)]",
  MEDIUM:
    "bg-[var(--cf-info-bg)] text-[var(--cf-info-text)] border-[var(--cf-info-border)]",
  HIGH: "bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)] border-[var(--cf-warning-border)]",
  CRITICAL:
    "bg-[var(--cf-danger-solid)] text-[var(--cf-text-inverse)] border-[var(--cf-danger-solid)]",
};

export function RequestStateBadge({ state }: { state: RequestState }) {
  const cfg = STATE_STYLES[state];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${cfg.className}`}
    >
      {state === "resolved" ? (
        <CheckCircleIcon className="h-3.5 w-3.5 shrink-0" />
      ) : state === "needs_human_review" ? (
        <ShieldAlertIcon className="h-3.5 w-3.5 shrink-0" />
      ) : state === "needs_clarification" ? (
        <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${cfg.dotClass}`}
        />
      )}
      <span>{cfg.label}</span>
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: RequestPriority }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--cf-radius-sm)] border px-2 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap ${PRIORITY_STYLES[priority]}`}
    >
      {priority === "CRITICAL" && (
        <AlertTriangleIcon className="h-3 w-3 shrink-0" />
      )}
      <span>{priority}</span>
    </span>
  );
}

export function CategoryChip({ category }: { category: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--cf-radius-sm)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--cf-text-secondary)]">
      {formatCategoryLabel(category)}
    </span>
  );
}

export function SlaBadge({ hours }: { hours: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[var(--cf-radius-sm)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--cf-text-muted)] tabular-nums">
      <ClockIcon className="h-3 w-3 shrink-0" />
      <span>{hours}h SLA</span>
    </span>
  );
}
