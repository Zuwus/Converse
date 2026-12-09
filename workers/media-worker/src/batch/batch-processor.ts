import { randomUUID } from "node:crypto";
import path from "node:path";

import { convertAudio } from "../converters/audio-converter.js";
import { convertImage } from "../converters/image-converter.js";
import { convertVideo } from "../converters/video-converter.js";
import type { ConversionLifecycleHooks } from "../converters/supported-formats.js";
import type {
  BatchItem,
  BatchItemResult,
  BatchItemStatus,
  BatchProcessorOptions,
  BatchRequest,
  BatchSummary,
} from "./batch-types.js";

export const DEFAULT_BATCH_CONCURRENCY = 2;
export const MAX_BATCH_CONCURRENCY = 4;

function normalizedPath(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function validateRequest(request: BatchRequest): number {
  if (!request || !Array.isArray(request.items) || request.items.length === 0) {
    throw new Error("A batch must contain at least one item.");
  }

  if (request.batchId !== undefined && request.batchId.trim().length === 0) {
    throw new Error("Batch ID must not be empty.");
  }

  const concurrency = request.concurrency ?? DEFAULT_BATCH_CONCURRENCY;
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > MAX_BATCH_CONCURRENCY
  ) {
    throw new Error(
      `Batch concurrency must be an integer between 1 and ${MAX_BATCH_CONCURRENCY}.`,
    );
  }

  const ids = new Set<string>();
  const inputs = new Set<string>();
  const outputs = new Set<string>();

  for (const item of request.items) {
    if (!item || typeof item.id !== "string" || item.id.trim().length === 0) {
      throw new Error("Every batch item must have a non-empty ID.");
    }
    if (ids.has(item.id)) {
      throw new Error(`Duplicate batch item ID: ${item.id}`);
    }
    ids.add(item.id);

    if (
      typeof item.inputPath !== "string" ||
      item.inputPath.trim().length === 0 ||
      typeof item.outputPath !== "string" ||
      item.outputPath.trim().length === 0
    ) {
      throw new Error(`Batch item "${item.id}" must have input and output paths.`);
    }
    if (!["image", "audio", "video"].includes(item.mediaType)) {
      throw new Error(`Batch item "${item.id}" has an unsupported media type.`);
    }

    const input = normalizedPath(item.inputPath);
    const output = normalizedPath(item.outputPath);
    if (input === output) {
      throw new Error(
        `Batch item "${item.id}" input and output paths must be different.`,
      );
    }
    if (outputs.has(output)) {
      throw new Error(`Duplicate batch output path: ${item.outputPath}`);
    }
    inputs.add(input);
    outputs.add(output);
  }

  for (const item of request.items) {
    if (outputs.has(normalizedPath(item.inputPath))) {
      throw new Error(
        `Batch output path conflicts with an input path: ${item.inputPath}`,
      );
    }
  }

  return concurrency;
}

function cloneItemResult(item: BatchItem): BatchItemResult {
  const settings = item.settings ? { ...item.settings } : {};
  return { ...item, settings, status: "pending" } as BatchItemResult;
}

function copyResult(item: BatchItemResult): BatchItemResult {
  const settings = item.settings ? { ...item.settings } : {};
  return { ...item, settings } as BatchItemResult;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown conversion error.";
}

function summarize(batchId: string, items: BatchItemResult[]): BatchSummary {
  const completedCount = items.filter((item) => item.status === "completed").length;
  const failedCount = items.filter((item) => item.status === "failed").length;
  const pendingCount = items.filter((item) => item.status === "pending").length;
  const processingCount = items.filter((item) => item.status === "processing").length;

  const overallStatus =
    completedCount === items.length
      ? "completed"
      : failedCount === items.length
        ? "failed"
        : "partial_failure";

  return {
    batchId,
    totalFiles: items.length,
    completedCount,
    failedCount,
    pendingCount,
    processingCount,
    overallStatus,
    items: items.map(copyResult),
  };
}

export async function processBatch(
  request: BatchRequest,
  options: BatchProcessorOptions = {},
): Promise<BatchSummary> {
  const concurrency = validateRequest(request);
  const batchId = request.batchId ?? randomUUID();
  const results = request.items.map(cloneItemResult);

  const notify = (item: BatchItemResult): void => {
    try {
      options.onItemStatusChange?.(copyResult(item));
    } catch {
      // A progress observer must not interrupt conversion work.
    }
  };

  const updateStatus = (
    result: BatchItemResult,
    status: BatchItemStatus,
  ): void => {
    result.status = status;
    if (status === "completed" || status === "failed") {
      result.completedAt = new Date().toISOString();
    }
    notify(result);
  };

  for (const item of results) {
    notify(item);
  }

  let nextItem = 0;
  const processNext = async (): Promise<void> => {
    while (nextItem < results.length) {
      const index = nextItem++;
      const result = results[index]!;
      result.startedAt = new Date().toISOString();
      updateStatus(result, "validating");

      const lifecycle: ConversionLifecycleHooks = {
        onValidated: () => updateStatus(result, "processing"),
      };

      try {
        switch (result.mediaType) {
          case "image":
            await convertImage(
              {
                ...result.settings,
                inputPath: result.inputPath,
                outputPath: result.outputPath,
              },
              lifecycle,
            );
            break;
          case "audio":
            await convertAudio(
              {
                ...result.settings,
                inputPath: result.inputPath,
                outputPath: result.outputPath,
              },
              lifecycle,
            );
            break;
          case "video":
            await convertVideo(
              {
                ...result.settings,
                inputPath: result.inputPath,
                outputPath: result.outputPath,
              },
              lifecycle,
            );
            break;
          default:
            throw new Error("Unsupported batch media type.");
        }

        updateStatus(result, "completed");
      } catch (error: unknown) {
        result.errorMessage = errorMessage(error);
        updateStatus(result, "failed");
      }
    }
  };

  const workerCount = Math.min(concurrency, results.length);
  await Promise.all(Array.from({ length: workerCount }, () => processNext()));

  return summarize(batchId, results);
}
