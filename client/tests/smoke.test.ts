import { describe, expect, it } from "vitest";
import { REQUEST_STATES, USER_ROLES } from "@campusfix/shared";
import { buildApiUrl } from "../src/lib/api";

describe("Client API & shared contract smoke test", () => {
  it("normalizes relative API paths cleanly", () => {
    expect(buildApiUrl("api/health")).toBe("/api/health");
    expect(buildApiUrl("/api/auth/login")).toBe("/api/auth/login");
  });

  it("exposes canonical states and roles from @campusfix/shared", () => {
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
  });
});
