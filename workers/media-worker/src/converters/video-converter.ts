import path from "node:path";
import { access, stat } from "node:fs/promises";

import { runFFmpeg } from "./ffmpeg-runner.js";
import { inspectMedia } from "../media-inspector.js";

export interface VideoConversionOptions {
  inputPath: string;
  outputPath: string;
  videoCodec?: string;
  audioCodec?: string;
  preset?: string;
  crf?: number;
  overwrite?: boolean;
}

const SUPPORTED_PRESETS = [
  "ultrafast",
  "superfast",
  "veryfast",
  "faster",
  "fast",
  "medium",
  "slow",
  "slower",
  "veryslow",
];

export async function convertVideo(
  options: VideoConversionOptions,
): Promise<void> {
  try {
    await access(options.inputPath);

    const inputStats = await stat(options.inputPath);

    if (!inputStats.isFile()) {
      throw new Error("Input path is not a file.");
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Input path is not a file."
    ) {
      throw error;
    }

    throw new Error(`Input video does not exist: ${options.inputPath}`);
  }

  if (
    path.resolve(options.inputPath) === path.resolve(options.outputPath)
  ) {
    throw new Error("Input and output paths must be different.");
  }

  if (
    options.crf !== undefined &&
    (!Number.isFinite(options.crf) ||
      options.crf < 0 ||
      options.crf > 51)
  ) {
    throw new Error("Video CRF must be a number between 0 and 51.");
  }

  if (
    options.preset !== undefined &&
    !SUPPORTED_PRESETS.includes(options.preset)
  ) {
    throw new Error(
      `Unsupported video preset: ${options.preset}`,
    );
  }

  const inspection = await inspectMedia(options.inputPath);

  const hasVideoStream = inspection.streams.some(
    (stream) =>
      stream.codec_type === "video" &&
      Number.isFinite(stream.width) &&
      Number.isFinite(stream.height) &&
      stream.width! > 0 &&
      stream.height! > 0,
  );

  if (!hasVideoStream) {
    throw new Error("Input file does not contain a valid video stream.");
  }

  const args: string[] = [];

  if (options.videoCodec) {
    args.push("-c:v", options.videoCodec);
  }

  if (options.audioCodec) {
    args.push("-c:a", options.audioCodec);
  }

  if (options.preset) {
    args.push("-preset", options.preset);
  }

  if (options.crf !== undefined) {
    args.push("-crf", String(options.crf));
  }

  await runFFmpeg({
    inputPath: options.inputPath,
    outputPath: options.outputPath,
    arguments: args,
    overwrite: options.overwrite,
  });
}