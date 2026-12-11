import path from "node:path";

import { runFFmpeg } from "./ffmpeg-runner.js";
import {
  validateInputFile,
  validateDifferentPaths,
  validateOutputFormat,
} from "../validation/input-validator.js";
import { convertRawImage, isRawInputFormat } from "./raw-converter.js";
import type { ConversionLifecycleHooks } from "./supported-formats.js";

export interface ImageConversionOptions {
  inputPath: string;
  outputPath: string;
  quality?: number;
  overwrite?: boolean;
}

export async function convertImage(
  options: ImageConversionOptions,
  lifecycle: ConversionLifecycleHooks = {},
): Promise<void> {
  validateDifferentPaths(options.inputPath, options.outputPath);
  const outputExtension = validateOutputFormat(options.outputPath, "image");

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

  if ([".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff"].includes(outputExtension)) {
    args.push("-frames:v", "1");
  }

  if (isRawInputFormat(path.extname(options.inputPath).slice(1))) {
    await convertRawImage({
      inputPath: options.inputPath,
      outputPath: options.outputPath,
      outputExtension,
      quality: options.quality,
      overwrite: options.overwrite,
    }, lifecycle.onValidated);
    return;
  }

  await validateInputFile(options.inputPath, "image");
  lifecycle.onValidated?.();

  await runFFmpeg({
    inputPath: options.inputPath,
    outputPath: options.outputPath,
    arguments: args,
    overwrite: options.overwrite,
    mediaType: "image",
  });
}
