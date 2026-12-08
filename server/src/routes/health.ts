import { Router } from "express";
import { HealthResponseSchema, type HealthResponse } from "@campusfix/shared";
import type { AppConfig } from "../config/env.js";

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    const payload: HealthResponse = HealthResponseSchema.parse({
      ok: true,
      service: "campusfix-api",
      environment: config.NODE_ENV,
      timestamp: new Date().toISOString(),
      database: {
        configured: Boolean(config.SUPABASE_URL && config.SUPABASE_SECRET_KEY),
        engine: "postgresql",
      },
      ai: {
        configured: Boolean(config.GEMINI_API_KEY),
        model: config.GEMINI_MODEL,
      },
    });

    res.status(200).json(payload);
  });

  return router;
}
