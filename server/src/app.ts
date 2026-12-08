import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { AppConfig } from "./config/env.js";
import { InMemoryAuthStore, type AuthStore } from "./auth/store.js";
import {
  createDatabaseHealthChecker,
  type DatabaseHealthChecker,
} from "./db/pool.js";
import { createHealthRouter } from "./routes/health.js";
import { createAuthRouter } from "./routes/auth.js";

export interface CreateAppOptions {
  authStore?: AuthStore;
  dbHealthChecker?: DatabaseHealthChecker;
}

export function createApp(
  config: AppConfig,
  options: CreateAppOptions = {}
): express.Express {
  const app = express();
  const authStore = options.authStore ?? new InMemoryAuthStore();
  const dbHealthChecker =
    options.dbHealthChecker ?? createDatabaseHealthChecker(null);

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: config.CORS_ORIGIN,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: false,
    })
  );
  app.use(express.json({ limit: "64kb" }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.NODE_ENV === "test" ? 1000 : 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many authentication requests; try again later." },
  });

  app.use("/api/health", createHealthRouter(config, dbHealthChecker));
  app.use("/api/auth", authLimiter, createAuthRouter(config, authStore));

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
