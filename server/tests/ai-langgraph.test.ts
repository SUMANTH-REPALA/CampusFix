import { describe, expect, it } from "vitest";
import { createCampusFixFoundationGraph } from "../src/agent/foundationGraph.js";
import {
  createSdkInteractionRunner,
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

  it("enforces hard timeout when transport ignores AbortSignal and handles persistent HTTP 503 fallback", async () => {
    let observedAbortedSignal = false;
    const hungTransportAdapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      timeoutMs: 25,
      maxRetries: 0,
      runner: {
        createStructuredInteraction({ signal }) {
          signal?.addEventListener("abort", () => {
            observedAbortedSignal = true;
          });
          // Deliberately ignores AbortSignal and never resolves
          return new Promise(() => {});
        },
      },
    });

    const startedAt = Date.now();
    const timeoutRes = await hungTransportAdapter.classifyWithFallback({
      title: "Elevator stuck between floors",
      building: "Library Annex",
      locationDetail: "North elevator",
      description: "Elevator stopped moving and alarm light is flashing.",
    });
    const elapsedMs = Date.now() - startedAt;

    expect(observedAbortedSignal).toBe(true);
    expect(elapsedMs).toBeLessThan(1_000);
    expect(timeoutRes.usedFallback).toBe(true);
    expect(timeoutRes.attempts).toBe(1);
    expect(timeoutRes.classification.abstain).toBe(true);
    expect(timeoutRes.classification.needsReview).toBe(true);
    expect(timeoutRes.errorSummary).toMatch(/timeout exceeded \(25ms\)/i);

    let outageCalls = 0;
    const http503Adapter = new GeminiClassificationAdapter({
      model: "gemini-3.8-flash",
      timeoutMs: 1_000,
      maxRetries: 1,
      retryDelayMs: 5,
      runner: {
        async createStructuredInteraction() {
          outageCalls += 1;
          throw Object.assign(
            new Error("Upstream HTTP 503 Service Unavailable"),
            { status: 503 }
          );
        },
      },
    });

    const serviceUnavailableRes = await http503Adapter.classifyWithFallback({
      title: "Projector offline in Room 202",
      building: "Academic Block B",
      locationDetail: "Room 202",
      description: "Ceiling projector shows no signal from lecture podium.",
    });

    expect(outageCalls).toBe(2);
    expect(serviceUnavailableRes.usedFallback).toBe(true);
    expect(serviceUnavailableRes.attempts).toBe(2);
    expect(serviceUnavailableRes.classification.abstain).toBe(true);
    expect(serviceUnavailableRes.classification.needsReview).toBe(true);
    expect(serviceUnavailableRes.errorSummary).toContain("503");
  });

  it("disables SDK internal retries and bounds SDK timeout in createSdkInteractionRunner", async () => {
    let capturedParams: Record<string, unknown> | undefined;
    let capturedOptions: Record<string, unknown> | undefined;

    const runner = createSdkInteractionRunner("mock-api-key", 4_500, {
      interactions: {
        async create(params, options) {
          capturedParams = params;
          capturedOptions = options as Record<string, unknown>;
          return {
            output_text: JSON.stringify({
              category: "IT_HARDWARE",
              summary: "Projector lamp fault in Room 202.",
              priority: "MEDIUM",
              confidence: 0.87,
              rationale: "Hardware display device issue.",
              missingInfo: [],
              abstain: false,
              needsReview: false,
              safetySignals: [],
            }),
          };
        },
      },
    });

    const controller = new AbortController();
    const res = await runner.createStructuredInteraction({
      model: "gemini-3.8-flash",
      input: "Projector broken",
      jsonSchema: getClassificationJsonSchema(),
      signal: controller.signal,
    });

    expect(res.outputText).toBeTruthy();
    expect(capturedParams).toMatchObject({
      model: "gemini-3.8-flash",
      store: false,
      automatic_continuation: false,
    });
    expect(capturedOptions).toMatchObject({
      retries: { strategy: "none" },
      timeout_ms: 4_500,
      signal: controller.signal,
    });
  });
});
