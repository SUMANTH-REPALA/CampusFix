import { describe, expect, it } from "vitest";
import {
  CreateRequestInputSchema,
  isValidStateTransition,
  REQUEST_STATES,
  USER_ROLES,
} from "@campusfix/shared";
import { buildApiUrl } from "../src/lib/api";
import {
  formatCategoryLabel,
  formatStateLabel,
  formatSummaryChips,
  PRIORITY_WEIGHT,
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
      "Facilities — General"
    );
    expect(formatStateLabel("needs_human_review")).toBe("Needs Human Review");
    expect(PRIORITY_WEIGHT.CRITICAL).toBeGreaterThan(PRIORITY_WEIGHT.HIGH);
    expect(
      formatSummaryChips({
        confidence: 0.35,
        slaTargetHours: 24,
        usedFallback: true,
        requestId: "hidden-uuid",
      })
    ).toEqual([
      { key: "Confidence", value: "35%" },
      { key: "SLA", value: "24h" },
      { key: "Fallback", value: "Yes" },
    ]);
  });
});
