import { pathToFileURL } from "node:url";
import { checkDatabaseConnection, pool } from "./db/database.js";
import { checkRedisConnection, redisConnection } from "./redis/connection.js";
import { buildApiServer } from "./jobs/app.js";
import { JobRepository } from "./jobs/repository.js";
import { mediaProcessingQueue } from "./jobs/queue.js";

const app = buildApiServer({ repository: new JobRepository(pool), queue: mediaProcessingQueue });
app.addHook("onClose", async () => {
  await Promise.all([mediaProcessingQueue.close(), pool.end(), redisConnection.quit()]);
});

// Start server
export const start = async () => {
  try {
    await checkDatabaseConnection();
    app.log.info("PostgreSQL connection established.");

    await checkRedisConnection();
    app.log.info("Redis connection established.");

    await app.listen({
      port: Number(process.env.PORT ?? 3000),
      host: "0.0.0.0",
    });
  } catch (error) {
    app.log.error(error);
    await app.close();
    process.exitCode = 1;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void start();
