import path from "node:path";
import { mkdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { MEDIA_CONFIG } from "../config.js";

const execute = promisify(execFile);

export interface ConversionOptions {
  inputPath: string;
  outputPath: string;
  arguments?: string[];
  overwrite?: boolean;
}

export async function runFFmpeg(
  options: ConversionOptions,
): Promise<void> {
  const outputDirectory = path.dirname(options.outputPath);

  await mkdir(outputDirectory, { recursive: true });

  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    options.overwrite === true ? "-y" : "-n",
    "-i",
    options.inputPath,
    ...(options.arguments ?? []),
    options.outputPath,
  ];

  try {
    await execute(MEDIA_CONFIG.ffmpegPath, args);
  } catch (error: unknown) {
    const details =
      error instanceof Error && "stderr" in error
        ? String(error.stderr).trim()
        : "";

    if (
      !options.overwrite &&
      details.toLowerCase().includes("already exists")
    ) {
      throw new Error(
        `Output file already exists: ${options.outputPath}`,
      );
    }

    const message = details
      ? details.split("\n").slice(-8).join("\n")
      : error instanceof Error
        ? error.message
        : "Unknown FFmpeg error.";

    throw new Error(`Media conversion failed: ${message}`);
  }
}