import path from "node:path";
import { link, mkdir, rename, stat, unlink } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";

import { MEDIA_CONFIG } from "../config.js";
import { inspectMedia } from "../media-inspector.js";
import type { ConversionMediaType } from "./supported-formats.js";

const execute = promisify(execFile);

export interface ConversionOptions {
  inputPath: string;
  outputPath: string;
  arguments?: string[];
  overwrite?: boolean;
  mediaType: ConversionMediaType;
}

async function validateGeneratedOutput(
  outputPath: string,
  mediaType: ConversionMediaType,
): Promise<void> {
  const outputStats = await stat(outputPath);
  if (!outputStats.isFile() || outputStats.size === 0) {
    throw new Error("FFmpeg did not produce a non-empty output file.");
  }

  const output = await inspectMedia(outputPath);
  const hasExpectedStream = output.streams.some((stream) => {
    if (mediaType === "audio") {
      return stream.codec_type === "audio";
    }

    if (mediaType === "image") {
      return (
        stream.codec_type === "video" &&
        Number.isFinite(stream.width) &&
        Number.isFinite(stream.height) &&
        stream.width! > 0 &&
        stream.height! > 0
      );
    }

    return (
      stream.codec_type === "video" &&
      !stream.disposition?.attached_pic &&
      Number.isFinite(stream.width) &&
      Number.isFinite(stream.height) &&
      stream.width! > 0 &&
      stream.height! > 0
    );
  });

  if (!hasExpectedStream) {
    throw new Error(`Output does not contain a valid ${mediaType} stream.`);
  }
}

export async function runFFmpeg(
  options: ConversionOptions,
): Promise<void> {
  const outputDirectory = path.dirname(options.outputPath);

  await mkdir(outputDirectory, { recursive: true });

  try {
    await stat(options.outputPath);
    if (options.overwrite !== true) {
      throw new Error(`Output file already exists: ${options.outputPath}`);
    }
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      error.message === `Output file already exists: ${options.outputPath}`
    ) {
      throw error;
    }
    if (error instanceof Error && "code" in error && error.code !== "ENOENT") {
      throw error;
    }
  }

  const outputName = path.parse(options.outputPath);
  const temporaryOutputPath = path.join(
    outputDirectory,
    `.${outputName.name}.converse-${randomUUID()}${outputName.ext}`,
  );
  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-n",
    "-i",
    options.inputPath,
    ...(options.arguments ?? []),
    temporaryOutputPath,
  ];

  try {
    try {
      await execute(MEDIA_CONFIG.ffmpegPath, args, { maxBuffer: 10 * 1024 * 1024 });
    } catch (error: unknown) {
      const details =
        error instanceof Error && "stderr" in error
          ? String(error.stderr).trim()
          : "";
      const message = details
        ? details.split("\n").slice(-8).join("\n")
        : error instanceof Error
          ? error.message
          : "Unknown FFmpeg error.";
      throw new Error(`Media conversion failed: ${message}`);
    }

    try {
      await validateGeneratedOutput(temporaryOutputPath, options.mediaType);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unknown output error.";
      throw new Error(`Media conversion produced an invalid output: ${message}`);
    }

    if (options.overwrite === true) {
      await rename(temporaryOutputPath, options.outputPath);
    } else {
      try {
        await link(temporaryOutputPath, options.outputPath);
      } catch (error: unknown) {
        if (error instanceof Error && "code" in error && error.code === "EEXIST") {
          throw new Error(`Output file already exists: ${options.outputPath}`);
        }
        throw error;
      }
      await unlink(temporaryOutputPath);
    }
  } finally {
    await unlink(temporaryOutputPath).catch(() => undefined);
  }
}
