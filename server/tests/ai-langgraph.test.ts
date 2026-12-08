import { describe, expect, it } from "vitest";
import { createCampusFixFoundationGraph } from "../src/agent/foundationGraph.js";
import {
  GeminiClassificationAdapter,
  getClassificationJsonSchema,
  type GeminiInteractionRunner,
} from "../src/ai/geminiAdapter.js";

describe("Gemini adapter (mocked) and LangGraph.js foundation", () => {
  it("generates JSON schema and validates structured Gemini Interactions output via Zod", async () => {
    const schema = getClassificationJsonSchema();
    expect(schema).toHaveProperty("type", "object");

    const mockRunner: GeminiInteractionRunner = {
      async createStructuredInteraction({ model }) {
        expect(model).toBe("gemini-3.8-flash");
        return {
          outputText: JSON.stringify({
            category: "IT_NETWORK",
            summary: "Wi-Fi access point offline in Lecture Hall 2B.",
            priority: "MEDIUM",
            confidence: 0.91,
            rationale: "Mentions campus Wi-Fi outage in a specific room.",
            missingInfo: [],
            abstain: false,
            needsReview: false,
            safetySignals: [],
          }),
        };
      },
    };

    const adapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      runner: mockRunner,
    });

    const result = await adapter.classifySyntheticRequest({
      title: "No Wi-Fi in Lecture Hall 2B",
      building: "Academic Block B",
      locationDetail: "Room 2B",
      description: "Students cannot connect to campus Wi-Fi since 9 AM.",
    });

    expect(result.classification.category).toBe("IT_NETWORK");
    expect(result.classification.abstain).toBe(false);
  });

  it("rejects malformed or schema-invalid Gemini JSON output", async () => {
    const badJsonAdapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      runner: {
        async createStructuredInteraction() {
          return { outputText: "{not-valid-json" };
        },
      },
    });

    await expect(
      badJsonAdapter.classifySyntheticRequest({
        title: "Flickering tube light",
        building: "Hostel C",
        description: "Corridor light flickering.",
      })
    ).rejects.toThrow(/invalid JSON/i);

    const badSchemaAdapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      runner: {
        async createStructuredInteraction() {
          return {
            outputText: JSON.stringify({
              category: "NOT_A_REAL_CATEGORY",
              confidence: 5,
            }),
          };
        },
      },
    });

    await expect(
      badSchemaAdapter.classifySyntheticRequest({
        title: "Flickering tube light",
        building: "Hostel C",
        description: "Corridor light flickering.",
      })
    ).rejects.toThrow(/schema validation/i);
  });

  it("compiles and runs the bounded LangGraph.js foundation graph", async () => {
    const graph = createCampusFixFoundationGraph();
    const out = await graph.invoke({
      requestTitle: "AC unit leaking in Lab 104",
      actorRole: "requester",
    });

    expect(out.currentState).toBe("submitted");
    expect(out.readyForBatch2Workflow).toBe(true);
    expect(out.planSteps.length).toBeGreaterThanOrEqual(2);
  });
});
