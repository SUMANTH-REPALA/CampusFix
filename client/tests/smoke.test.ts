import { describe, expect, it } from "vitest";
import {
  CreateRequestInputSchema,
  isValidStateTransition,
  REQUEST_STATES,
  USER_ROLES,
} from "@campusfix/shared";
import { buildApiUrl } from "../src/lib/api";
import {
  computeSlaStatus,
  formatCategoryLabel,
  formatQueueLabel,
  formatRelativeAge,
  formatRoleLabel,
  formatStateLabel,
  formatSummaryChips,
  formatToolLabel,
  formatUserStatusSummary,
  humanizeSystemText,
  PRIORITY_WEIGHT,
  SERVICE_CATALOG,
} from "../src/lib/formatters";

describe("Client API & shared contract smoke test", () => {
  it("normalizes relative API paths cleanly", () => {
    expect(buildApiUrl("api/health")).toBe("/api/health");
    expect(buildApiUrl("/api/auth/login")).toBe("/api/auth/login");
  });

  it("exposes canonical states, roles, and state machine transitions from @campusfix/shared", () => {
    expect(USER_ROLES).toEqual(["requester", "staff", "admin"]);
    expect(REQUEST_STATES).toEqual([
      "submitted",
      "needs_clarification",
      "needs_human_review",
      "assigned",
      "in_progress",
      "resolved",
      "closed",
      "reopened",
    ]);
    expect(isValidStateTransition("needs_human_review", "assigned")).toBe(true);
    expect(isValidStateTransition("assigned", "resolved")).toBe(false);
    expect(isValidStateTransition("reopened", "in_progress")).toBe(true);
    expect(isValidStateTransition("closed", "reopened")).toBe(true);
    expect(
      CreateRequestInputSchema.safeParse({
        title: "Wi-Fi down",
        description: "No connectivity in Room 101",
        building: "Library",
      }).success
    ).toBe(true);
  });

  it("formats categories, states, priorities, and sanitized tool trace chips cleanly", () => {
    expect(formatCategoryLabel("FACILITIES_GENERAL")).toBe(
      "General Facilities"
    );
    expect(formatRoleLabel("requester")).toBe("User");
    expect(formatQueueLabel("facilities-electrical")).toBe("Electrical Team");
    expect(formatToolLabel("classify_request")).toBe("Categorize Issue");
    expect(formatStateLabel("needs_human_review")).toBe("Needs Human Review");
    expect(PRIORITY_WEIGHT.CRITICAL).toBeGreaterThan(PRIORITY_WEIGHT.HIGH);
    expect(
      formatSummaryChips({
        confidence: 0.35,
        slaTargetHours: 24,
        usedFallback: true,
        requestId: "hidden-uuid",
        titleLength: 42,
        descriptionLength: 180,
        hasClientRequestId: true,
      })
    ).toEqual([
      { key: "Confidence", value: "35%" },
      { key: "SLA", value: "24h" },
      { key: "Fallback", value: "Yes" },
    ]);
  });

  it("exposes service catalog entries, relative age formatting, and SLA deadline computation", () => {
    expect(SERVICE_CATALOG).toHaveLength(6);
    expect(SERVICE_CATALOG.map((entry) => entry.category)).toEqual([
      "IT_NETWORK",
      "ELECTRICAL",
      "PLUMBING",
      "HVAC",
      "IT_HARDWARE",
      "FACILITIES_GENERAL",
    ]);

    const nowMs = Date.UTC(2026, 11, 8, 12, 0, 0);
    expect(formatRelativeAge("2026-12-08T11:59:30.000Z", nowMs)).toBe("Just now");
    expect(formatRelativeAge("2026-12-08T11:15:00.000Z", nowMs)).toBe("45m ago");
    expect(formatRelativeAge("2026-12-08T06:00:00.000Z", nowMs)).toBe("6h ago");
    expect(formatRelativeAge("2026-12-06T12:00:00.000Z", nowMs)).toBe("2d ago");

    expect(computeSlaStatus("2026-12-08T06:00:00.000Z", 24, "assigned", nowMs)).toEqual({
      label: "18h left",
      tone: "ok",
    });
    expect(computeSlaStatus("2026-12-07T13:00:00.000Z", 24, "in_progress", nowMs)).toEqual({
      label: "1h left",
      tone: "soon",
    });
    expect(computeSlaStatus("2026-12-07T08:00:00.000Z", 24, "assigned", nowMs)).toEqual({
      label: "4h overdue",
      tone: "overdue",
    });
    expect(computeSlaStatus("2026-12-07T08:00:00.000Z", 24, "resolved", nowMs)).toEqual({
      label: "Completed",
      tone: "done",
    });

    expect(
      formatUserStatusSummary("assigned", "facilities-electrical")
    ).toBe("Assigned to Electrical Team. Awaiting technician pickup.");
    expect(
      humanizeSystemText("Auto-routed routine IT_NETWORK to campus-it-network")
    ).toBe("Auto-routed routine IT Network & Wi-Fi to IT Network Team");
  });
});
