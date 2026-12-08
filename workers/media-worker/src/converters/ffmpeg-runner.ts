import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { MEDIA_CONFIG } from "../config.js";

const execute = promisify(execFile);

export interface ConversionOptions {
  inputPath: string;
  outputPath: string;
  arguments?: string[];
}

export async function runFFmpeg(
  options: ConversionOptions,
): Promise<void> {
  const args = [
    "-y",
    "-i",
    options.inputPath,
    ...(options.arguments ?? []),
    options.outputPath,
  ];

  await execute(MEDIA_CONFIG.ffmpegPath, args);
}