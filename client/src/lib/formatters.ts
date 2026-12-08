import type {
  RequestPriority,
  RequestState,
  ServiceCategory,
} from "@campusfix/shared";

export const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  ELECTRICAL: "Electrical Systems",
  PLUMBING: "Plumbing & Water",
  HVAC: "HVAC & Climate",
  FACILITIES_GENERAL: "General Facilities",
  IT_NETWORK: "IT Network & Wi-Fi",
  IT_HARDWARE: "IT Hardware & AV",
  UNKNOWN: "General Triage",
};

export interface ServiceCatalogEntry {
  category: Exclude<ServiceCategory, "UNKNOWN">;
  label: string;
  description: string;
  slaHours: number;
}

export const SERVICE_CATALOG: readonly ServiceCatalogEntry[] = [
  {
    category: "IT_NETWORK",
    label: "IT Network & Wi-Fi",
    description: "Wi-Fi dropouts, ethernet ports, access points",
    slaHours: 8,
  },
  {
    category: "ELECTRICAL",
    label: "Electrical Systems",
    description: "Lights, outlets, switches, power panels",
    slaHours: 12,
  },
  {
    category: "PLUMBING",
    label: "Plumbing & Water",
    description: "Faucet leaks, restrooms, drainage, water supply",
    slaHours: 12,
  },
  {
    category: "HVAC",
    label: "HVAC & Climate",
    description: "Air conditioning, vents, heating, airflow",
    slaHours: 24,
  },
  {
    category: "IT_HARDWARE",
    label: "IT Hardware & AV",
    description: "Projectors, lab computers, classroom audio",
    slaHours: 24,
  },
  {
    category: "FACILITIES_GENERAL",
    label: "General Facilities",
    description: "Doors, locks, windows, furniture, room repairs",
    slaHours: 24,
  },
];

export const CATEGORY_QUICK_TIPS: Readonly<
  Record<Exclude<ServiceCategory, "UNKNOWN">, string>
> = {
  IT_NETWORK:
    "Quick check: toggle Wi-Fi off and on once, or verify your device isn't on a guest/hotspot network.",
  ELECTRICAL:
    "Safety first: avoid touching wet switches, loose outlets, or warm breaker panels.",
  PLUMBING:
    "If water is actively overflowing onto electrical outlets, contact campus security right away.",
  HVAC:
    "Note whether adjacent rooms share the same temperature issue to speed up inspection.",
  IT_HARDWARE:
    "Mention projector model or podium input (HDMI / USB-C) if reporting classroom AV.",
  FACILITIES_GENERAL:
    "Include door number or closest landmark so technicians locate the fixture quickly.",
};

export const STAFF_REPAIR_TAGS: readonly string[] = [
  "Replaced faulty part",
  "Reset and tested",
  "Adjusted / tightened fixture",
  "Cleared obstruction",
  "Safety check completed",
];

export const USER_CLOSE_CHIPS: readonly string[] = [
  "Fixed and working properly",
  "Resolved cleanly, thank you",
];

export const USER_REOPEN_CHIPS: readonly string[] = [
  "Same issue returned",
  "Problem still persists",
];

export function formatUserStatusSummary(
  state: RequestState,
  assignedQueue: string | null | undefined
): string {
  const team = formatQueueLabel(assignedQueue);
  switch (state) {
    case "submitted":
      return "Received and queued for routing.";
    case "needs_clarification":
      return "More location or problem details are needed before dispatch.";
    case "needs_human_review":
      return "Under supervisor review before assigning a technician.";
    case "assigned":
      return `Assigned to ${team}. Awaiting technician pickup.`;
    case "in_progress":
      return `${team} is actively working on this request.`;
    case "resolved":
      return "Technician marked this fixed. Confirm below or reopen if needed.";
    case "closed":
      return "Completed and closed.";
    case "reopened":
      return "Reopened for follow-up inspection.";
  }
}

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

const ROLE_LABELS: Record<string, string> = {
  requester: "User",
  staff: "Technician",
  admin: "Admin",
  system: "System",
};

const QUEUE_LABELS: Record<string, string> = {
  "facilities-electrical": "Electrical Team",
  "facilities-plumbing": "Plumbing Team",
  "facilities-hvac": "HVAC Team",
  "facilities-general": "General Facilities",
  "campus-it-network": "IT Network Team",
  "campus-it-hardware": "IT Hardware Team",
  "triage-human-review": "Review Desk",
  "*": "All Teams",
};

const TOOL_LABELS: Record<string, string> = {
  classify_request: "Categorize Issue",
  lookup_service_policy: "Check Service Policy",
  create_request: "Save Request",
  assign_or_escalate_request: "Route Request",
  get_authorized_requests: "Load Requests",
  update_request_status: "Update Status",
};

export function formatCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category as ServiceCategory] ?? category;
}

export function formatRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

export function formatQueueLabel(queue: string | null | undefined): string {
  if (!queue) return "Personal Requests";
  return QUEUE_LABELS[queue] ?? queue;
}

export function formatToolLabel(toolName: string): string {
  return TOOL_LABELS[toolName] ?? toolName;
}

export function humanizeSystemText(text: string): string {
  let out = text;
  for (const [slug, label] of Object.entries(QUEUE_LABELS)) {
    if (slug !== "*") {
      out = out.replaceAll(slug, label);
    }
  }
  for (const [code, label] of Object.entries(CATEGORY_LABELS)) {
    out = out.replaceAll(code, label);
  }
  return out;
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

export function formatRelativeAge(
  iso: string,
  nowMs: number = Date.now()
): string {
  const created = new Date(iso).getTime();
  if (Number.isNaN(created)) return "";
  const diffMin = Math.max(0, Math.floor((nowMs - created) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export interface SlaStatusInfo {
  label: string;
  tone: "ok" | "soon" | "overdue" | "done";
}

export function computeSlaStatus(
  createdAt: string,
  slaTargetHours: number,
  state: RequestState,
  nowMs: number = Date.now()
): SlaStatusInfo {
  if (state === "resolved" || state === "closed") {
    return { label: "Completed", tone: "done" };
  }
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) {
    return { label: `${slaTargetHours}h target`, tone: "ok" };
  }
  const elapsedHours = (nowMs - created) / 3_600_000;
  const remainingHours = slaTargetHours - elapsedHours;
  if (remainingHours < 0) {
    return {
      label: `${Math.ceil(Math.abs(remainingHours))}h overdue`,
      tone: "overdue",
    };
  }
  if (remainingHours <= 2) {
    return {
      label: `${Math.max(1, Math.round(remainingHours))}h left`,
      tone: "soon",
    };
  }
  return {
    label: `${Math.round(remainingHours)}h left`,
    tone: "ok",
  };
}

export interface SummaryChip {
  key: string;
  value: string;
}

const NOISE_TELEMETRY_KEYS = new Set([
  "requestId",
  "requesterRole",
  "alwaysReviewHighRisk",
  "hasClientRequestId",
  "hasLocationDetail",
  "titleLength",
  "descriptionLength",
  "duplicate",
]);

export function formatSummaryChips(
  record: Record<string, unknown>
): SummaryChip[] {
  const labelMap: Record<string, string> = {
    building: "Building",
    category: "Category",
    matchedCategory: "Matched category",
    normalizedCategory: "Category",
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
    missingInfoCount: "Missing items",
    safetySignalCount: "Safety signals",
  };

  const chips: SummaryChip[] = [];

  for (const [k, raw] of Object.entries(record)) {
    if (NOISE_TELEMETRY_KEYS.has(k) || raw === null || raw === undefined) {
      continue;
    }
    const label = labelMap[k] ?? k;
    let display: string;

    if (k === "confidence" || k === "minConfidence") {
      display =
        typeof raw === "number" ? `${Math.round(raw * 100)}%` : String(raw);
    } else if (k === "slaTargetHours") {
      display = `${String(raw)}h`;
    } else if (k === "assignedQueue" || k === "queueName") {
      display = formatQueueLabel(String(raw));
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
