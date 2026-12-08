import { runFFmpeg } from "./ffmpeg-runner.js";

export interface VideoConversionOptions {
  inputPath: string;
  outputPath: string;
  videoCodec?: string;
  audioCodec?: string;
  preset?: string;
  crf?: number;
}

export async function convertVideo(
  options: VideoConversionOptions,
): Promise<void> {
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
  });
}