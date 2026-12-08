import { Router } from "express";
import type { AppConfig } from "../config/env.js";
import { authenticate, requireRoles } from "../middleware/auth.js";
import type {
  PostgresPolicyRepository,
  PostgresRequestRepository,
} from "../db/repositories.js";

export interface AdminRouterDeps {
  requestRepo: PostgresRequestRepository;
  policyRepo: PostgresPolicyRepository;
}

export function createAdminRouter(
  config: AppConfig,
  deps: AdminRouterDeps | null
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

  router.get(
    "/dashboard",
    requireRoles("admin"),
    async (_req, res, next) => {
      try {
        const policies = await deps!.policyRepo.listAll();
        const metrics = await deps!.requestRepo.getAdminDashboardMetrics(policies);
        res.status(200).json(metrics);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/policies",
    requireRoles("staff", "admin"),
    async (_req, res, next) => {
      try {
        const policies = await deps!.policyRepo.listAll();
        res.status(200).json({ policies });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
