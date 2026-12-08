import { parseEnv } from "./config/env.js";
import { InMemoryAuthStore, seedDemoUsersIfEnabled } from "./auth/store.js";
import { createApp } from "./app.js";

async function bootstrap(): Promise<void> {
  const config = parseEnv(process.env);
  const authStore = new InMemoryAuthStore();

  const seededCount = await seedDemoUsersIfEnabled(authStore, config);

  const app = createApp(config, { authStore });
  app.listen(config.PORT, () => {
    console.info(
      `[campusfix-api] listening on port ${config.PORT} (env=${config.NODE_ENV}, demoUsers=${seededCount})`
    );
  });
}

bootstrap().catch((err: unknown) => {
  const message =
    err instanceof Error ? err.message : "Failed to start server";
  console.error(`[campusfix-api] startup failed: ${message}`);
  process.exit(1);
});
