
import path from "node:path";
import { access } from "node:fs/promises";

import { runFFmpeg } from "./ffmpeg-runner.js";

export interface ImageConversionOptions {
  inputPath: string;
  outputPath: string;
  quality?: number;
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

export async function convertImage(
  options: ImageConversionOptions,
): Promise<void> {
  const extension = path.extname(options.outputPath).toLowerCase();

  // Validate output format
  if (!SUPPORTED_IMAGE_FORMATS.includes(extension)) {
    throw new Error(
      `Unsupported image output format: ${extension || "unknown"}`,
    );
  }

  // Validate input file
  try {
    await access(options.inputPath);
  } catch {
    throw new Error(
      `Input image does not exist: ${options.inputPath}`,
    );
  }

  const args: string[] = [];

  // Validate and apply quality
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

    if (extension === ".webp") {
      args.push("-quality", String(options.quality));
    } else if (extension === ".jpg" || extension === ".jpeg") {
      const jpegQuality = Math.max(
        2,
        Math.round(((100 - options.quality) * 29) / 99 + 2),
      );

      args.push("-q:v", String(jpegQuality));
    }
  }

  // PNG lossless compression
  if (extension === ".png") {
    args.push("-compression_level", "9");
  }

  await runFFmpeg({
    inputPath: options.inputPath,
    outputPath: options.outputPath,
    arguments: args,
  });
}
