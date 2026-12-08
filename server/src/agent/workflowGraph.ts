import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type {
  ClassificationOutput,
  RequestPriority,
  RequestRecord,
  ServicePolicy,
  UserRole,
} from "@campusfix/shared";
import type { PostgresAgentRepository } from "../db/repositories.js";
import {
  evaluateDeterministicRoutingPolicy,
  type CampusFixTools,
  type DeterministicPolicyDecision,
} from "./tools.js";

const WORKFLOW_PLAN_STEPS = [
  "Validate intake and persist initial request ticket",
  "Run schema-validated AI classification (with deterministic fallback)",
  "Look up active category service policy and SLA rules",
  "Evaluate deterministic safety, confidence, and risk policy",
  "Persist routing decision (assigned, clarification, or human review)",
];

const WorkflowGraphState = Annotation.Root({
  requesterId: Annotation<string>,
  requesterRole: Annotation<UserRole>,
  title: Annotation<string>,
  description: Annotation<string>,
  building: Annotation<string>,
  locationDetail: Annotation<string | undefined>,
  categoryHint: Annotation<string | undefined>,
  urgencyHint: Annotation<RequestPriority | undefined>,
  clientRequestId: Annotation<string | undefined>,
  existingRequestId: Annotation<string | undefined>,

  request: Annotation<RequestRecord | null>,
  duplicate: Annotation<boolean>,
  executionId: Annotation<string | null>,
  stepCounter: Annotation<number>,

  classification: Annotation<ClassificationOutput | null>,
  modelId: Annotation<string | null>,
  usedFallback: Annotation<boolean>,
  errorSummary: Annotation<string | null>,

  policy: Annotation<ServicePolicy | null>,
  decision: Annotation<DeterministicPolicyDecision | null>,
});

export interface RunWorkflowInput {
  requesterId: string;
  requesterRole: UserRole;
  title: string;
  description: string;
  building: string;
  locationDetail?: string;
  categoryHint?: string;
  urgencyHint?: RequestPriority;
  clientRequestId?: string;
  existingRequest?: RequestRecord;
}

export interface RunWorkflowResult {
  request: RequestRecord;
  duplicate: boolean;
  executionId: string | null;
  usedFallback: boolean;
}

/**
 * Builds and runs the bounded 5-node LangGraph service triage workflow.
 * No unbounded loops: execution flows once through intake -> classify -> policy -> decision -> persist.
 */
export class CampusFixWorkflowRunner {
  constructor(
    private readonly tools: CampusFixTools,
    private readonly agentRepo: PostgresAgentRepository,
    private readonly modelId: string | null = null
  ) {}

  async run(input: RunWorkflowInput): Promise<RunWorkflowResult> {
    let createdExecutionId: string | null = null;
    const graph = new StateGraph(WorkflowGraphState)
      .addNode("create_and_plan", async (state) => {
        if (input.existingRequest) {
          const executionId = await this.agentRepo.createExecution({
            requestId: input.existingRequest.id,
            graphName: "campusfix_service_triage_v1",
            planSteps: WORKFLOW_PLAN_STEPS,
            modelId: this.modelId,
          });
          createdExecutionId = executionId;
          return {
            request: input.existingRequest,
            duplicate: false,
            executionId,
            stepCounter: 0,
          };
        }

        const createRes = await this.tools.createRequest({
          requesterId: state.requesterId,
          requesterRole: state.requesterRole,
          title: state.title,
          description: state.description,
          building: state.building,
          locationDetail: state.locationDetail,
          categoryHint: state.categoryHint,
          urgencyHint: state.urgencyHint,
          clientRequestId: state.clientRequestId,
        });

        if (createRes.output.duplicate) {
          return {
            request: createRes.output.request,
            duplicate: true,
            executionId: null,
            stepCounter: 0,
          };
        }

        const executionId = await this.agentRepo.createExecution({
          requestId: createRes.output.request.id,
          graphName: "campusfix_service_triage_v1",
          planSteps: WORKFLOW_PLAN_STEPS,
          modelId: this.modelId,
        });
        createdExecutionId = executionId;

        await this.agentRepo.appendToolTrace({
          executionId,
          requestId: createRes.output.request.id,
          stepIndex: 0,
          toolName: "create_request",
          sanitizedInputSummary: createRes.sanitizedInputSummary,
          observedResultSummary: createRes.observedResultSummary,
          status: createRes.status,
          durationMs: createRes.durationMs,
        });

        return {
          request: createRes.output.request,
          duplicate: false,
          executionId,
          stepCounter: 1,
        };
      })
      .addNode("classify_issue", async (state) => {
        const res = await this.tools.classifyRequest({
          title: state.title,
          description: state.description,
          building: state.building,
          locationDetail: state.locationDetail,
          categoryHint: state.categoryHint,
        });

        if (state.executionId && state.request) {
          await this.agentRepo.appendToolTrace({
            executionId: state.executionId,
            requestId: state.request.id,
            stepIndex: state.stepCounter,
            toolName: "classify_request",
            sanitizedInputSummary: res.sanitizedInputSummary,
            observedResultSummary: res.observedResultSummary,
            status: res.status,
            durationMs: res.durationMs,
          });
        }

        return {
          classification: res.output.classification,
          modelId: res.output.model,
          usedFallback: res.output.usedFallback,
          errorSummary: res.output.errorSummary,
          stepCounter: state.stepCounter + 1,
        };
      })
      .addNode("lookup_policy", async (state) => {
        const category = state.classification?.category ?? "UNKNOWN";
        const res = await this.tools.lookupServicePolicy({ category });

        if (state.executionId && state.request) {
          await this.agentRepo.appendToolTrace({
            executionId: state.executionId,
            requestId: state.request.id,
            stepIndex: state.stepCounter,
            toolName: "lookup_service_policy",
            sanitizedInputSummary: res.sanitizedInputSummary,
            observedResultSummary: res.observedResultSummary,
            status: res.status,
            durationMs: res.durationMs,
          });
        }

        return {
          policy: res.output,
          stepCounter: state.stepCounter + 1,
        };
      })
      .addNode("evaluate_policy", async (state) => {
        const decision = evaluateDeterministicRoutingPolicy({
          title: state.title,
          description: state.description,
          building: state.building,
          locationDetail: state.locationDetail,
          urgencyHint: state.urgencyHint,
          classification: state.classification!,
          policy: state.policy!,
        });

        return { decision };
      })
      .addNode("route_and_persist", async (state) => {
        const decision = state.decision!;
        const classification = state.classification!;
        const request = state.request!;

        const res = await this.tools.assignOrEscalateRequest({
          requestId: request.id,
          normalizedCategory: decision.normalizedCategory,
          priority: decision.priority,
          nextState: decision.nextState,
          assignedQueue: decision.assignedQueue,
          aiSummary: classification.summary,
          aiConfidence: classification.confidence,
          aiRationale: classification.rationale,
          missingInfo: decision.missingInfo,
          requiresHumanReview: decision.requiresHumanReview,
          emergencyFlagged: decision.emergencyFlagged,
          reason: decision.reason,
          metadata: {
            usedFallback: state.usedFallback,
            modelId: state.modelId,
            detectedSafetyKeywords: decision.detectedSafetyKeywords,
          },
        });

        if (state.executionId) {
          await this.agentRepo.appendToolTrace({
            executionId: state.executionId,
            requestId: request.id,
            stepIndex: state.stepCounter,
            toolName: "assign_or_escalate_request",
            sanitizedInputSummary: res.sanitizedInputSummary,
            observedResultSummary: res.observedResultSummary,
            status: res.status,
            durationMs: res.durationMs,
          });

          await this.agentRepo.completeExecution({
            executionId: state.executionId,
            status: state.usedFallback ? "fallback" : "completed",
            usedFallback: state.usedFallback,
            errorSummary: state.errorSummary,
          });
        }

        return {
          request: res.output,
          stepCounter: state.stepCounter + 1,
        };
      })
      .addEdge(START, "create_and_plan")
      .addConditionalEdges("create_and_plan", (state) =>
        state.duplicate ? END : "classify_issue"
      )
      .addEdge("classify_issue", "lookup_policy")
      .addEdge("lookup_policy", "evaluate_policy")
      .addEdge("evaluate_policy", "route_and_persist")
      .addEdge("route_and_persist", END)
      .compile();

    let finalState;
    try {
      finalState = await graph.invoke({
        requesterId: input.requesterId,
        requesterRole: input.requesterRole,
        title: input.title,
        description: input.description,
        building: input.building,
        locationDetail: input.locationDetail,
        categoryHint: input.categoryHint,
        urgencyHint: input.urgencyHint,
        clientRequestId: input.clientRequestId,
        existingRequestId: input.existingRequest?.id,
        request: null,
        duplicate: false,
        executionId: null,
        stepCounter: 0,
        classification: null,
        modelId: null,
        usedFallback: false,
        errorSummary: null,
        policy: null,
        decision: null,
      });
    } catch (err) {
      if (createdExecutionId) {
        try {
          await this.agentRepo.completeExecution({
            executionId: createdExecutionId,
            status: "failed",
            usedFallback: false,
            errorSummary:
              err instanceof Error
                ? err.message.slice(0, 240)
                : "Workflow execution failed",
          });
        } catch {
          // Preserve original error if database trace completion also fails
        }
      }
      throw err;
    }

    return {
      request: finalState.request!,
      duplicate: finalState.duplicate,
      executionId: finalState.executionId,
      usedFallback: finalState.usedFallback,
    };
  }
}
