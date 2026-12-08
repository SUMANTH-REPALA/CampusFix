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

  it("retries transient provider timeout once and falls back deterministically when retries exhaust", async () => {
    let transientCalls = 0;
    const recoveringAdapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      timeoutMs: 30,
      maxRetries: 1,
      retryDelayMs: 5,
      runner: {
        async createStructuredInteraction({ signal }) {
          transientCalls += 1;
          if (transientCalls === 1) {
            return await new Promise((_, reject) => {
              signal.addEventListener("abort", () => {
                reject(new Error("Request aborted due to timeout"));
              });
            });
          }
          return {
            outputText: JSON.stringify({
              category: "HVAC",
              summary: "AC vent condensation leak in Lab 104.",
              priority: "MEDIUM",
              confidence: 0.88,
              rationale: "Specific HVAC issue and room.",
              missingInfo: [],
              abstain: false,
              needsReview: false,
              safetySignals: [],
            }),
          };
        },
      },
    });

    const recovered = await recoveringAdapter.classifyWithFallback({
      title: "AC drip in Lab 104",
      building: "Engineering Block",
      locationDetail: "Lab 104",
      description: "Water dripping from HVAC supply duct in Lab 104.",
    });
    expect(recovered.usedFallback).toBe(false);
    expect(recovered.attempts).toBe(2);
    expect(recovered.classification.category).toBe("HVAC");

    const alwaysTimingOutAdapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      timeoutMs: 25,
      maxRetries: 1,
      retryDelayMs: 5,
      runner: {
        async createStructuredInteraction({ signal }) {
          return await new Promise((_, reject) => {
            signal.addEventListener("abort", () => {
              reject(new Error("Request aborted due to timeout"));
            });
          });
        },
      },
    });

    const fallbackRes = await alwaysTimingOutAdapter.classifyWithFallback({
      title: "AC drip in Lab 104",
      building: "Engineering Block",
      locationDetail: "Lab 104",
      description: "Water dripping from HVAC supply duct in Lab 104.",
    });
    expect(fallbackRes.usedFallback).toBe(true);
    expect(fallbackRes.attempts).toBe(2);
    expect(fallbackRes.classification.abstain).toBe(true);
    expect(fallbackRes.classification.needsReview).toBe(true);
    expect(fallbackRes.errorSummary).toMatch(/timeout|abort/i);

    const singleShotAbortAdapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      maxRetries: 0,
      runner: {
        async createStructuredInteraction() {
          throw new DOMException("This operation was aborted", "AbortError");
        },
      },
    });
    const abortFallback = await singleShotAbortAdapter.classifyWithFallback({
      title: "Classroom ceiling light flickering",
      building: "Academic Block A",
      locationDetail: "Room 101",
      description: "A classroom ceiling light is flickering and needs inspection.",
    });
    expect(abortFallback.usedFallback).toBe(true);
    expect(abortFallback.attempts).toBe(1);
    expect(abortFallback.classification.abstain).toBe(true);
    expect(abortFallback.classification.needsReview).toBe(true);
    expect(abortFallback.errorSummary).toContain("aborted");
  });
});
