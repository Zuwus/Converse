import {
  validateInputFile,
  validateDifferentPaths,
  validateOutputFormat,
} from "../validation/input-validator.js";

import { runFFmpeg } from "./ffmpeg-runner.js";
import { SUPPORTED_AUDIO_CODECS } from "./supported-formats.js";
import type { ConversionLifecycleHooks } from "./supported-formats.js";

export interface AudioConversionOptions {
  inputPath: string;
  outputPath: string;
  audioCodec?: string;
  bitrate?: string;
  sampleRate?: number;
  channels?: number;
  overwrite?: boolean;
}

export async function convertAudio(
  options: AudioConversionOptions,
  lifecycle: ConversionLifecycleHooks = {},
): Promise<void> {
  validateDifferentPaths(options.inputPath, options.outputPath);
  validateOutputFormat(options.outputPath, "audio");

  if (options.bitrate !== undefined) {
    const match = /^(\d+(?:\.\d+)?)k$/i.exec(options.bitrate);
    const bitrateKbps = match ? Number(match[1]) : Number.NaN;
    if (!Number.isFinite(bitrateKbps) || bitrateKbps < 8 || bitrateKbps > 512) {
      throw new Error(
        "Audio bitrate must be between 8k and 512k, such as 128k or 320k.",
      );
    }
  }

  if (
    options.sampleRate !== undefined &&
    (!Number.isInteger(options.sampleRate) ||
      options.sampleRate < 8000 ||
      options.sampleRate > 192000)
  ) {
    throw new Error(
      "Audio sample rate must be an integer between 8000 and 192000 Hz.",
    );
  }

  if (
    options.channels !== undefined &&
    (!Number.isInteger(options.channels) ||
      options.channels < 1 ||
      options.channels > 8)
  ) {
    throw new Error("Audio channels must be an integer between 1 and 8.");
  }

  if (
    options.audioCodec !== undefined &&
    !(SUPPORTED_AUDIO_CODECS as readonly string[]).includes(options.audioCodec)
  ) {
    throw new Error(`Unsupported audio codec: ${options.audioCodec}`);
  }

  await validateInputFile(options.inputPath, "audio");
  lifecycle.onValidated?.();

  const args: string[] = [];

  if (options.audioCodec) {
    args.push("-c:a", options.audioCodec);
  }

  if (options.bitrate) {
    args.push("-b:a", options.bitrate);
  }

  if (options.sampleRate) {
    args.push("-ar", String(options.sampleRate));
  }

  if (options.channels) {
    args.push("-ac", String(options.channels));
  }

  await runFFmpeg({
    inputPath: options.inputPath,
    outputPath: options.outputPath,
    arguments: args,
    overwrite: options.overwrite,
    mediaType: "audio",
  });
}
