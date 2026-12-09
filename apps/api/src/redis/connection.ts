import { Redis } from "ioredis";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("REDIS_URL environment variable is missing.");
}

export const redisConnection = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

redisConnection.on("connect", () => {
  console.log("[CONVERSE API] Redis connection established.");
});

redisConnection.on("error", (error: Error) => {
  console.error("[CONVERSE API] Redis connection error:", error);
});

export async function checkRedisConnection(): Promise<void> {
  const result = await redisConnection.ping();

  if (result !== "PONG") {
    throw new Error("Redis health check failed.");
  }
}