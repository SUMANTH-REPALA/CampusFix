import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { Pool } from "pg";
import type { AppConfig } from "./config/env.js";
import { InMemoryAuthStore, type AuthStore } from "./auth/store.js";
import {
  GeminiClassificationAdapter,
  type GeminiInteractionRunner,
} from "./ai/geminiAdapter.js";
import { createCampusFixTools } from "./agent/tools.js";
import { CampusFixWorkflowRunner } from "./agent/workflowGraph.js";
import {
  createDatabaseHealthChecker,
  type DatabaseHealthChecker,
} from "./db/pool.js";
import {
  PostgresAgentRepository,
  PostgresPolicyRepository,
  PostgresRequestRepository,
  PostgresUserRepository,
} from "./db/repositories.js";
import { createHealthRouter } from "./routes/health.js";
import { createAuthRouter } from "./routes/auth.js";
import { createRequestsRouter } from "./routes/requests.js";
import { createAdminRouter } from "./routes/admin.js";

export interface CreateAppOptions {
  authStore?: AuthStore;
  dbPool?: Pool | null;
  dbHealthChecker?: DatabaseHealthChecker;
  geminiRunner?: GeminiInteractionRunner;
  reviewerRateLimitMax?: number;
}

export function createApp(
  config: AppConfig,
  options: CreateAppOptions = {}
): express.Express {
  const app = express();
  const dbPool = options.dbPool ?? null;
  const authStore =
    options.authStore ??
    (dbPool ? new PostgresUserRepository(dbPool) : new InMemoryAuthStore());
  const dbHealthChecker =
    options.dbHealthChecker ?? createDatabaseHealthChecker(dbPool);

  let requestsDeps = null;
  let adminDeps = null;
  if (dbPool) {
    const policyRepo = new PostgresPolicyRepository(dbPool);
    const requestRepo = new PostgresRequestRepository(dbPool);
    const agentRepo = new PostgresAgentRepository(dbPool);
    const geminiAdapter = new GeminiClassificationAdapter({
      apiKey: config.GEMINI_API_KEY,
      model: config.GEMINI_MODEL,
      runner: options.geminiRunner,
    });
    const tools = createCampusFixTools({
      geminiAdapter,
      policyRepo,
      requestRepo,
    });
    const workflowRunner = new CampusFixWorkflowRunner(
      tools,
      agentRepo,
      config.GEMINI_MODEL
    );
    requestsDeps = { requestRepo, policyRepo, tools, workflowRunner };
    adminDeps = { requestRepo, policyRepo };
  }

  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: config.CORS_ORIGIN,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Reviewer-Code"],
      credentials: false,
    })
  );
  app.use(express.json({ limit: "64kb" }));

  const reviewerAuthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max:
      options.reviewerRateLimitMax ??
      (config.NODE_ENV === "test" ? 1000 : 12),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: "Too many reviewer access attempts; try again later.",
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.NODE_ENV === "test" ? 1000 : 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many authentication requests; try again later." },
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.NODE_ENV === "test" ? 1000 : 250,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many API requests; try again later." },
  });

  app.use("/api/health", createHealthRouter(config, dbHealthChecker));
  app.use("/api/auth/demo", reviewerAuthLimiter);
  app.use("/api/auth/reviewer-demo", reviewerAuthLimiter);
  app.use("/api/auth", authLimiter, createAuthRouter(config, authStore));
  app.use("/api/requests", apiLimiter, createRequestsRouter(config, requestsDeps));
  app.use("/api/admin", apiLimiter, createAdminRouter(config, adminDeps));

  app.use((_req, res) => {
    res.status(404).json({ error: "Route not found" });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      "status" in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({ error: "Malformed JSON request body" });
      return;
    }
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
