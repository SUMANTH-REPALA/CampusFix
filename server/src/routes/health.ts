import { Router } from "express";
import { HealthResponseSchema, type HealthResponse } from "@campusfix/shared";
import type { AppConfig } from "../config/env.js";
import type { DatabaseHealthChecker } from "../db/pool.js";

export function createHealthRouter(
  config: AppConfig,
  checkDatabaseHealth: DatabaseHealthChecker
): Router {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const db = await checkDatabaseHealth();
      const isHealthy =
        config.NODE_ENV === "production"
          ? db.status === "connected"
          : db.status !== "unavailable";
      const payload: HealthResponse = HealthResponseSchema.parse({
        ok: isHealthy,
        service: "campusfix-api",
        environment: config.NODE_ENV,
        timestamp: new Date().toISOString(),
        database: db,
        ai: {
          configured: Boolean(config.GEMINI_API_KEY),
          model: config.GEMINI_MODEL,
        },
      });

      res.status(isHealthy ? 200 : 503).json(payload);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
