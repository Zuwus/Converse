import path from "node:path";
import { access, stat } from "node:fs/promises";

import { runFFmpeg } from "./ffmpeg-runner.js";
import { inspectMedia } from "../media-inspector.js";

export interface ImageConversionOptions {
  inputPath: string;
  outputPath: string;
  quality?: number;
  overwrite?: boolean;
}

const SUPPORTED_IMAGE_FORMATS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".bmp",
  ".gif",
  ".tif",
  ".tiff",
  ".avif",
];

const SUPPORTED_INPUT_FORMATS = SUPPORTED_IMAGE_FORMATS;

export async function convertImage(
  options: ImageConversionOptions,
): Promise<void> {
  const inputExtension = path.extname(options.inputPath).toLowerCase();
  const outputExtension = path.extname(options.outputPath).toLowerCase();

  if (!SUPPORTED_INPUT_FORMATS.includes(inputExtension)) {
    throw new Error(
      `Unsupported image input format: ${inputExtension || "unknown"}`,
    );
  }

  if (!SUPPORTED_IMAGE_FORMATS.includes(outputExtension)) {
    throw new Error(
      `Unsupported image output format: ${outputExtension || "unknown"}`,
    );
  }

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

    throw new Error(`Input image does not exist: ${options.inputPath}`);
  }

  if (
    path.resolve(options.inputPath) === path.resolve(options.outputPath)
  ) {
    throw new Error("Input and output paths must be different.");
  }

  const inspection = await inspectMedia(options.inputPath);

  const hasImageStream = inspection.streams.some(
    (stream) =>
      stream.codec_type === "video" &&
      Number.isFinite(stream.width) &&
      Number.isFinite(stream.height) &&
      stream.width! > 0 &&
      stream.height! > 0,
  );

  if (!hasImageStream) {
    throw new Error("Input file does not contain a valid image stream.");
  }

  const args: string[] = [];

  if (options.quality !== undefined) {
    if (
      !Number.isFinite(options.quality) ||
      options.quality < 1 ||
      options.quality > 100
    ) {
      throw new Error(
        "Image quality must be a number between 1 and 100.",
      );
    }

    if (outputExtension === ".webp") {
      args.push("-quality", String(options.quality));
    } else if (
      outputExtension === ".jpg" ||
      outputExtension === ".jpeg"
    ) {
      const jpegQuality = Math.max(
        2,
        Math.round(((100 - options.quality) * 29) / 99 + 2),
      );

      args.push("-q:v", String(jpegQuality));
    } else {
      throw new Error(
        `Quality adjustment is not yet supported for ${outputExtension}.`,
      );
    }
  }

  if (outputExtension === ".png") {
    args.push("-compression_level", "9");
  }

  await runFFmpeg({
    inputPath: options.inputPath,
    outputPath: options.outputPath,
    arguments: args,
    overwrite: options.overwrite,
  });
}