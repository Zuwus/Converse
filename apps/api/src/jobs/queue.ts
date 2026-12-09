import { Queue } from "bullmq";
import { MEDIA_PROCESSING_QUEUE, type MediaProcessingJobPayload } from "@converse/shared";
import { redisConnection } from "../redis/connection.js";

export const mediaProcessingQueue = new Queue<MediaProcessingJobPayload>(process.env.MEDIA_PROCESSING_QUEUE_NAME ?? MEDIA_PROCESSING_QUEUE, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 1_000 },
    removeOnComplete: { age: 86_400, count: 1_000 },
    removeOnFail: false,
  },
});
