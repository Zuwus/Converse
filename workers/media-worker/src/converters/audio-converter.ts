import path from "node:path";
import { access, stat } from "node:fs/promises";

import { runFFmpeg } from "./ffmpeg-runner.js";
import { inspectMedia } from "../media-inspector.js";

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

    throw new Error(`Input audio does not exist: ${options.inputPath}`);
  }

  if (
    path.resolve(options.inputPath) === path.resolve(options.outputPath)
  ) {
    throw new Error("Input and output paths must be different.");
  }

  if (
    options.bitrate !== undefined &&
    !/^\d+(?:\.\d+)?k$/i.test(options.bitrate)
  ) {
    throw new Error(
      "Audio bitrate must use a format such as 128k, 192k, or 320k.",
    );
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

  const inspection = await inspectMedia(options.inputPath);

  const hasAudioStream = inspection.streams.some(
    (stream) => stream.codec_type === "audio",
  );

  if (!hasAudioStream) {
    throw new Error("Input file does not contain a valid audio stream.");
  }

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
  });
}