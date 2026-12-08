import { runFFmpeg } from "./ffmpeg-runner.js";

export interface AudioConversionOptions {
  inputPath: string;
  outputPath: string;
  audioCodec?: string;
  bitrate?: string;
  sampleRate?: number;
  channels?: number;
}

export async function convertAudio(
  options: AudioConversionOptions,
): Promise<void> {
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
  });
}