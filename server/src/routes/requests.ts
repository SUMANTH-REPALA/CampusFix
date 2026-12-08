import { Router, type Response } from "express";
import { z } from "zod";
import {
  ClarifyRequestInputSchema,
  CreateRequestInputSchema,
  HumanDecisionInputSchema,
  RequesterActionInputSchema,
  RequestStateSchema,
  ServiceCategorySchema,
  StaffStatusUpdateInputSchema,
} from "@campusfix/shared";
import type { AppConfig } from "../config/env.js";
import {
  authenticate,
  requireRoles,
  type AuthenticatedRequest,
} from "../middleware/auth.js";
import {
  DomainConflictError,
  type PostgresPolicyRepository,
  type PostgresRequestRepository,
} from "../db/repositories.js";
import type { CampusFixTools } from "../agent/tools.js";
import type { CampusFixWorkflowRunner } from "../agent/workflowGraph.js";

export interface RequestsRouterDeps {
  requestRepo: PostgresRequestRepository;
  policyRepo: PostgresPolicyRepository;
  tools: CampusFixTools;
  workflowRunner: CampusFixWorkflowRunner;
}

const UuidSchema = z.string().uuid("Valid UUID request id is required");

const ListQuerySchema = z.object({
  state: RequestStateSchema.optional(),
  category: ServiceCategorySchema.optional(),
  queue: z.string().trim().min(1).max(80).optional(),
  requiresHumanReview: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

function handleRouteError(err: unknown, res: Response): boolean {
  if (err instanceof DomainConflictError) {
    res.status(err.statusCode).json({ error: err.message });
    return true;
  }
  return false;
}

export function createRequestsRouter(
  config: AppConfig,
  deps: RequestsRouterDeps | null
): Router {
  const router = Router();
  const requireAuth = authenticate(config.JWT_SECRET);

  router.use(requireAuth, (_req, res, next) => {
    if (!deps) {
      res.status(503).json({
        error: "Database persistence is not configured on this server",
      });
      return;
    }
    next();
  });

  router.get("/", async (req: AuthenticatedRequest, res, next) => {
    try {
      const queryParsed = ListQuerySchema.safeParse(req.query);
      if (!queryParsed.success) {
        res.status(400).json({
          error: "Invalid request query parameters",
          details: queryParsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await deps!.tools.getAuthorizedRequests({
        actor: req.auth!,
        filters: queryParsed.data,
      });
      res.status(200).json({ requests: result.output });
    } catch (err) {
      if (!handleRouteError(err, res)) next(err);
    }
  });

  router.post("/", async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = CreateRequestInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid maintenance/IT request payload",
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const runResult = await deps!.workflowRunner.run({
        requesterId: req.auth!.id,
        requesterRole: req.auth!.role,
        title: parsed.data.title,
        description: parsed.data.description,
        building: parsed.data.building,
        locationDetail: parsed.data.locationDetail,
        categoryHint: parsed.data.categoryHint,
        urgencyHint: parsed.data.urgencyHint,
        clientRequestId: parsed.data.clientRequestId,
      });

      const detail = await deps!.requestRepo.getAuthorizedRequestDetail(
        req.auth!,
        runResult.request.id
      );

      res.status(runResult.duplicate ? 200 : 201).json({
        ...detail,
        duplicate: runResult.duplicate,
        usedFallback: runResult.usedFallback,
      });
    } catch (err) {
      if (!handleRouteError(err, res)) next(err);
    }
  });

  router.get("/:id", async (req: AuthenticatedRequest, res, next) => {
    try {
      const idParsed = UuidSchema.safeParse(req.params.id);
      if (!idParsed.success) {
        res.status(400).json({ error: "Invalid request identifier" });
        return;
      }

      const detail = await deps!.requestRepo.getAuthorizedRequestDetail(
        req.auth!,
        idParsed.data
      );
      res.status(200).json(detail);
    } catch (err) {
      if (!handleRouteError(err, res)) next(err);
    }
  });

  router.post(
    "/:id/clarify",
    requireRoles("requester", "admin"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idParsed = UuidSchema.safeParse(req.params.id);
        if (!idParsed.success) {
          res.status(400).json({ error: "Invalid request identifier" });
          return;
        }

        const parsed = ClarifyRequestInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid clarification payload",
            details: parsed.error.flatten().fieldErrors,
          });
          return;
        }

        const updatedRes = await deps!.tools.updateRequestStatus({
          actor: req.auth!,
          requestId: idParsed.data,
          nextState: "submitted",
          reason: "Requester provided requested clarification details",
          clarifiedBuilding: parsed.data.building,
          clarifiedLocationDetail: parsed.data.locationDetail,
          clarificationNotes: parsed.data.clarificationNotes,
          metadata: {
            clarifiedByRole: req.auth!.role,
          },
        });

        await deps!.workflowRunner.run({
          requesterId: updatedRes.output.requesterId,
          requesterRole: "requester",
          title: updatedRes.output.title,
          description: updatedRes.output.description,
          building: updatedRes.output.building,
          locationDetail: updatedRes.output.locationDetail ?? undefined,
          categoryHint: updatedRes.output.categoryHint ?? undefined,
          urgencyHint: updatedRes.output.urgencyHint ?? undefined,
          existingRequest: updatedRes.output,
        });

        const detail = await deps!.requestRepo.getAuthorizedRequestDetail(
          req.auth!,
          idParsed.data
        );
        res.status(200).json(detail);
      } catch (err) {
        if (!handleRouteError(err, res)) next(err);
      }
    }
  );

  router.post(
    "/:id/decision",
    requireRoles("staff", "admin"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idParsed = UuidSchema.safeParse(req.params.id);
        if (!idParsed.success) {
          res.status(400).json({ error: "Invalid request identifier" });
          return;
        }

        const parsed = HumanDecisionInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid human decision payload",
            details: parsed.error.flatten().fieldErrors,
          });
          return;
        }

        const {
          decision,
          overrideCategory,
          overridePriority,
          overrideQueue,
          reason,
        } = parsed.data;

        const existingDetail =
          await deps!.requestRepo.getAuthorizedRequestDetail(
            req.auth!,
            idParsed.data
          );

        const targetCategory =
          overrideCategory ?? existingDetail.request.normalizedCategory;

        let resolvedQueue = overrideQueue;
        if (
          decision === "approve" &&
          (!resolvedQueue ||
            (resolvedQueue === "triage-human-review" &&
              targetCategory !== "UNKNOWN"))
        ) {
          const policy = await deps!.policyRepo.getByCategory(targetCategory);
          if (policy && policy.queueName !== "triage-human-review") {
            resolvedQueue = policy.queueName;
          }
        }

        const nextState =
          decision === "approve"
            ? "assigned"
            : decision === "request_clarification"
              ? "needs_clarification"
              : "closed";

        await deps!.tools.updateRequestStatus({
          actor: req.auth!,
          requestId: idParsed.data,
          nextState,
          allowedFromStates: ["needs_human_review", "reopened"],
          reason,
          overrideCategory,
          overridePriority,
          overrideQueue: resolvedQueue,
          requiresHumanReview: false,
          metadata: {
            humanDecision: decision,
            decidedByRole: req.auth!.role,
          },
        });

        const detail = await deps!.requestRepo.getAuthorizedRequestDetail(
          req.auth!,
          idParsed.data
        );
        res.status(200).json(detail);
      } catch (err) {
        if (!handleRouteError(err, res)) next(err);
      }
    }
  );

  router.post(
    "/:id/status",
    requireRoles("staff", "admin"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idParsed = UuidSchema.safeParse(req.params.id);
        if (!idParsed.success) {
          res.status(400).json({ error: "Invalid request identifier" });
          return;
        }

        const parsed = StaffStatusUpdateInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid status update payload",
            details: parsed.error.flatten().fieldErrors,
          });
          return;
        }

        const { nextState, resolutionNotes, reason } = parsed.data;
        await deps!.tools.updateRequestStatus({
          actor: req.auth!,
          requestId: idParsed.data,
          nextState,
          reason,
          resolutionNotes,
          requiresHumanReview:
            nextState === "needs_human_review" ? true : false,
          metadata: {
            updatedByRole: req.auth!.role,
          },
        });

        const detail = await deps!.requestRepo.getAuthorizedRequestDetail(
          req.auth!,
          idParsed.data
        );
        res.status(200).json(detail);
      } catch (err) {
        if (!handleRouteError(err, res)) next(err);
      }
    }
  );

  router.post(
    "/:id/requester-action",
    requireRoles("requester", "admin"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const idParsed = UuidSchema.safeParse(req.params.id);
        if (!idParsed.success) {
          res.status(400).json({ error: "Invalid request identifier" });
          return;
        }

        const parsed = RequesterActionInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid requester action payload",
            details: parsed.error.flatten().fieldErrors,
          });
          return;
        }

        const { nextState, reason } = parsed.data;
        await deps!.tools.updateRequestStatus({
          actor: req.auth!,
          requestId: idParsed.data,
          nextState,
          reason,
          requiresHumanReview: nextState === "reopened" ? true : false,
          metadata: {
            requesterAction: nextState,
          },
        });

        const detail = await deps!.requestRepo.getAuthorizedRequestDetail(
          req.auth!,
          idParsed.data
        );
        res.status(200).json(detail);
      } catch (err) {
        if (!handleRouteError(err, res)) next(err);
      }
    }
  );

  return router;
}
