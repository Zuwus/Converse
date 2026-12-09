import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { Worker, type Job } from "bullmq";
import { Redis } from "ioredis";
import pg from "pg";
import { MEDIA_PROCESSING_QUEUE, isSafeStorageKey, type MediaProcessingJobPayload, type ProcessingStatus } from "@converse/shared";
import { processBatch, type BatchItem } from "./batch/index.js";
import { inspectMedia } from "./media-inspector.js";
import { JobRepository } from "./job-repository.js";

const MIME_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", tif: "image/tiff", tiff: "image/tiff", bmp: "image/bmp",
  mp3: "audio/mpeg", wav: "audio/wav", aac: "audio/aac", flac: "audio/flac", ogg: "audio/ogg", opus: "audio/opus", m4a: "audio/mp4",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska", avi: "video/x-msvideo", mpeg: "video/mpeg", "3gp": "video/3gpp",
};

function resolveStorageKey(root: string, key: string): string {
  if (!isSafeStorageKey(key)) throw new Error("Database contains an invalid media storage key.");
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, key);
  if (!resolved.startsWith(`${resolvedRoot}${path.sep}`)) throw new Error("Media storage key escaped the configured storage root.");
  return resolved;
}

export async function processQueuedJob(
  jobId: string,
  repository: JobRepository,
  storageRoot = path.resolve(process.cwd(), "../../storage"),
): Promise<void> {
  const job = await repository.claimJob(jobId);
  if (!job) return; // already cancelled or terminal
  const inputPath = resolveStorageKey(storageRoot, job.sourceStorageKey);
  const extension = job.outputFormat.toLowerCase();
  const outputKey = `outputs/${job.id}.${extension}`;
  const outputPath = resolveStorageKey(storageRoot, outputKey);
  await mkdir(path.dirname(outputPath), { recursive: true });

  let persistenceError: unknown;
  let pending = Promise.resolve();
  const item: BatchItem = {
    id: job.id,
    inputPath,
    outputPath,
    mediaType: job.mediaType,
    settings: { ...job.settings, overwrite: true } as never,
  } as BatchItem;
  const summary = await processBatch({ batchId: job.batchId, items: [item], concurrency: 1 }, {
    onItemStatusChange: (result) => {
      let status: ProcessingStatus | undefined;
      if (result.status === "validating") status = "inspecting";
      if (result.status === "processing") status = "processing";
      if (status) pending = pending.then(() => repository.setStatus(job.id, status!, 0)).catch((error: unknown) => { persistenceError = error; });
    },
  });
  await pending;
  if (persistenceError) throw persistenceError;
  if (summary.failedCount > 0) {
    await repository.setStatus(job.id, "failed", 0, summary.items[0]?.errorMessage ?? "Media conversion failed.");
    return;
  }

  const outputStats = await stat(outputPath);
  const metadata = await inspectMedia(outputPath);
  if (metadata.streams.length === 0) throw new Error("Converted output did not contain a media stream.");
  const filenameBase = path.basename(job.originalName, path.extname(job.originalName)).replace(/[\x00-\x1f]/g, "_") || "converted";
  await repository.addOutput(job.id, {
    storageKey: outputKey,
    fileName: `${filenameBase}.${extension}`,
    mimeType: MIME_TYPES[extension] ?? "application/octet-stream",
    size: outputStats.size,
  });
  await repository.setStatus(job.id, "completed", 100);
}

export async function startQueueWorker(): Promise<{ close(): Promise<void> }> {
  const databaseUrl = process.env.DATABASE_URL;
  const redisUrl = process.env.REDIS_URL;
  if (!databaseUrl || !redisUrl) throw new Error("DATABASE_URL and REDIS_URL are required to start the media worker.");
  const { Pool } = pg;
  const pool = new Pool({ connectionString: databaseUrl, max: 5, connectionTimeoutMillis: 5_000 });
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
  const repository = new JobRepository(pool);
  const worker = new Worker<MediaProcessingJobPayload>(process.env.MEDIA_PROCESSING_QUEUE_NAME ?? MEDIA_PROCESSING_QUEUE,
    async (job: Job<MediaProcessingJobPayload>) => processQueuedJob(job.data.jobId, repository),
    { connection: redis, concurrency: 2 },
  );
  worker.on("failed", async (job, error) => {
    console.error("[CONVERSE Worker] Queue attempt failed:", error.message);
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      await repository.setStatus(job.data.jobId, "failed", 0, error.message).catch((dbError: unknown) => {
        console.error("[CONVERSE Worker] Could not persist terminal failure:", dbError);
      });
    }
  });
  worker.on("error", (error) => console.error("[CONVERSE Worker] Queue worker error:", error));
  return { close: async () => { await worker.close(); await Promise.all([pool.end(), redis.quit()]); } };
}
