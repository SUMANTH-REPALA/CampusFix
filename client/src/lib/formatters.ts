import type {
  RequestPriority,
  RequestState,
  ServiceCategory,
} from "@campusfix/shared";

export const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  ELECTRICAL: "Electrical Systems",
  PLUMBING: "Plumbing & Water",
  HVAC: "HVAC & Climate",
  FACILITIES_GENERAL: "Facilities — General",
  IT_NETWORK: "IT Network & Wi-Fi",
  IT_HARDWARE: "IT Hardware & AV",
  UNKNOWN: "General Triage",
};

export const STATE_LABELS: Record<RequestState, string> = {
  submitted: "Submitted",
  needs_clarification: "Needs Clarification",
  needs_human_review: "Needs Human Review",
  assigned: "Assigned",
  in_progress: "In Progress",
  resolved: "Resolved",
  closed: "Closed",
  reopened: "Reopened",
};

export const PRIORITY_LABELS: Record<RequestPriority, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

export const PRIORITY_WEIGHT: Record<RequestPriority, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export function formatCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category as ServiceCategory] ?? category;
}

export function formatStateLabel(state: RequestState): string {
  return STATE_LABELS[state] ?? state;
}

export function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export interface SummaryChip {
  key: string;
  value: string;
}

export function formatSummaryChips(
  record: Record<string, unknown>
): SummaryChip[] {
  const labelMap: Record<string, string> = {
    building: "Building",
    matchedCategory: "Matched category",
    normalizedCategory: "Category",
    hasClientRequestId: "Idempotency key",
    category: "Category",
    categoryHint: "Hint",
    confidence: "Confidence",
    usedFallback: "Fallback",
    abstain: "Abstained",
    needsReview: "Human review",
    requiresHumanReview: "Human review",
    emergencyFlagged: "Hazard flag",
    assignedQueue: "Queue",
    queueName: "Queue",
    slaTargetHours: "SLA",
    minConfidence: "Policy floor",
    allowAutoRoute: "Auto-route",
    state: "State",
    nextState: "Next state",
    ticketCode: "Ticket",
    priority: "Priority",
    duplicate: "Duplicate",
    hasLocationDetail: "Room detail",
    titleLength: "Title chars",
    descriptionLength: "Notes chars",
    missingInfoCount: "Missing items",
    safetySignalCount: "Safety signals",
  };

  const skipKeys = new Set(["requestId", "requesterRole", "alwaysReviewHighRisk"]);
  const chips: SummaryChip[] = [];

  for (const [k, raw] of Object.entries(record)) {
    if (skipKeys.has(k) || raw === null || raw === undefined) continue;
    const label = labelMap[k] ?? k;
    let display: string;

    if (k === "confidence" || k === "minConfidence") {
      display =
        typeof raw === "number" ? `${Math.round(raw * 100)}%` : String(raw);
    } else if (k === "slaTargetHours") {
      display = `${String(raw)}h`;
    } else if (
      k === "category" ||
      k === "matchedCategory" ||
      k === "normalizedCategory"
    ) {
      display = formatCategoryLabel(String(raw));
    } else if (k === "state" || k === "nextState") {
      display = formatStateLabel(raw as RequestState);
    } else if (typeof raw === "boolean") {
      display = raw ? "Yes" : "No";
    } else {
      display = String(raw);
    }

    chips.push({ key: label, value: display });
    if (chips.length >= 6) break;
  }

  return chips;
}
