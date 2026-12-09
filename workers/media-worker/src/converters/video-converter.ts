import {
  validateInputFile,
  validateDifferentPaths,
  validateOutputFormat,
} from "../validation/input-validator.js";

import { runFFmpeg } from "./ffmpeg-runner.js";
import {
  SUPPORTED_AUDIO_CODECS,
  SUPPORTED_VIDEO_CODECS,
} from "./supported-formats.js";
import type { ConversionLifecycleHooks } from "./supported-formats.js";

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
  lifecycle: ConversionLifecycleHooks = {},
): Promise<void> {
  validateDifferentPaths(options.inputPath, options.outputPath);
  const outputExtension = validateOutputFormat(options.outputPath, "video");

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

  if (
    options.videoCodec !== undefined &&
    !(SUPPORTED_VIDEO_CODECS as readonly string[]).includes(options.videoCodec)
  ) {
    throw new Error(`Unsupported video codec: ${options.videoCodec}`);
  }

  if (
    options.audioCodec !== undefined &&
    !(SUPPORTED_AUDIO_CODECS as readonly string[]).includes(options.audioCodec)
  ) {
    throw new Error(`Unsupported audio codec: ${options.audioCodec}`);
  }

  await validateInputFile(options.inputPath, "video");
  lifecycle.onValidated?.();

  const args: string[] = [];
  const videoCodec = options.videoCodec ?? (outputExtension === ".3gp" ? "mpeg4" : undefined);
  const audioCodec = options.audioCodec ?? (outputExtension === ".3gp" ? "aac" : undefined);

  if (videoCodec) {
    args.push("-c:v", videoCodec);
  }

  if (audioCodec) {
    args.push("-c:a", audioCodec);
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
    mediaType: "video",
  });
}
