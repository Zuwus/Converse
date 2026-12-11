import {
  closeStorageProvider,
  createStorageProvider,
} from "@converse/storage";
import { checkDatabaseConnection, pool } from "./db/database.js";
import { buildApiServer } from "./jobs/app.js";
import { mediaProcessingQueue } from "./jobs/queue.js";
import { JobRepository } from "./jobs/repository.js";
import { checkRedisConnection, redisConnection } from "./redis/connection.js";

async function startApi(): Promise<void> {
  const { kind: storageKind, provider: storage } = createStorageProvider();

  if (process.env.NODE_ENV === "production" && storageKind !== "supabase") {
    throw new Error("STORAGE_PROVIDER=supabase is required in production.");
  }

  const app = buildApiServer({
    repository: new JobRepository(pool),
    queue: mediaProcessingQueue,
    storage,
    storageKind,
  });

  await checkDatabaseConnection();
  await checkRedisConnection();

  const port = Number.parseInt(process.env.PORT ?? "3000", 10);
  await app.listen({ host: "0.0.0.0", port });
  console.info(`[CONVERSE API] Listening on port ${port}.`);

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    const results = await Promise.allSettled([
      app.close(),
      mediaProcessingQueue.close(),
      redisConnection.quit(),
      pool.end(),
      closeStorageProvider(storage),
    ]);

    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failed) {
      console.error("[CONVERSE API] Shutdown failed.", failed.reason);
      process.exitCode = 1;
    }
  };

  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

void startApi().catch((error: unknown) => {
  console.error("[CONVERSE API] Startup failed.", error);
  process.exitCode = 1;
});
