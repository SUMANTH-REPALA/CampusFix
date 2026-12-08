import {
  END,
  START,
  StateGraph,
  StateSchema,
  type GraphNode,
} from "@langchain/langgraph";
import { z } from "zod";
import { RequestStateSchema } from "@campusfix/shared";

/**
 * Bounded LangGraph.js foundation state for CampusFix.
 * Batch 1 establishes the embedded StateGraph boundary inside Express;
 * Batch 2 attaches the full classification, policy lookup, and DB tool nodes.
 */
export const FoundationGraphState = new StateSchema({
  requestTitle: z.string(),
  actorRole: z.enum(["requester", "staff", "admin"]),
  planSteps: z.array(z.string()).default([]),
  currentState: RequestStateSchema.default("submitted"),
  readyForBatch2Workflow: z.boolean().default(false),
});

const preparePlanNode: GraphNode<typeof FoundationGraphState> = (state) => {
  return {
    planSteps: [
      `Validate intake for "${state.requestTitle}" (actor=${state.actorRole})`,
      "Batch 2 node placeholder: classify_request via Gemini Interactions",
      "Batch 2 node placeholder: lookup_service_policy & deterministic routing",
    ],
  };
};

const verifyBoundaryNode: GraphNode<typeof FoundationGraphState> = () => {
  return {
    currentState: "submitted",
    readyForBatch2Workflow: true,
  };
};

export function createCampusFixFoundationGraph() {
  return new StateGraph(FoundationGraphState)
    .addNode("preparePlan", preparePlanNode)
    .addNode("verifyBoundary", verifyBoundaryNode)
    .addEdge(START, "preparePlan")
    .addEdge("preparePlan", "verifyBoundary")
    .addEdge("verifyBoundary", END)
    .compile();
}
