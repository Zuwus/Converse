import { execFile } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { MEDIA_CONFIG } from "../config.js";
import { inspectMedia } from "../media-inspector.js";
import { runFFmpeg } from "./ffmpeg-runner.js";

const execute = promisify(execFile);

export const RAW_INPUT_FORMATS = [
  "cr2", "cr3", "nef", "arw", "dng", "raf", "orf", "rw2",
] as const;

export type RawInputFormat = (typeof RAW_INPUT_FORMATS)[number];

export function isRawInputFormat(extension: string): extension is RawInputFormat {
  return (RAW_INPUT_FORMATS as readonly string[]).includes(extension.toLowerCase());
}

export interface RawConversionOptions {
  inputPath: string;
  outputPath: string;
  outputExtension: string;
  quality?: number;
  overwrite?: boolean;
}

function decoderError(error: unknown): string {
  if (error instanceof Error && "stderr" in error) {
    const stderr = String(error.stderr).trim();
    if (stderr) return stderr.split("\n").slice(-8).join("\n");
  }
  return error instanceof Error ? error.message : "Unknown LibRaw error.";
}

/**
 * Decode camera RAW pixels with LibRaw first; FFmpeg only sees the resulting
 * sRGB TIFF. The uploaded RAW is read in place and never altered.
 */
export async function convertRawImage(
  options: RawConversionOptions,
  onValidated?: () => void,
): Promise<void> {
  const extension = path.extname(options.inputPath).slice(1).toLowerCase();
  if (!isRawInputFormat(extension)) {
    throw new Error(`RAW conversion is not implemented for .${extension || "unknown"} files.`);
  }

  const inputStats = await stat(options.inputPath).catch(() => null);
  if (!inputStats?.isFile()) {
    throw new Error(`Input image does not exist: ${options.inputPath}`);
  }

  const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "converse-raw-"));
  const decodedPath = path.join(temporaryDirectory, "decoded.tiff");
  try {
    try {
      await execute(
        MEDIA_CONFIG.rawDecoderPath,
        ["-w", "-o", "1", "-T", "-Z", decodedPath, options.inputPath],
        { maxBuffer: 10 * 1024 * 1024, timeout: 120_000, windowsHide: true },
      );
    } catch (error: unknown) {
      throw new Error(`LibRaw could not decode this .${extension.toUpperCase()} file: ${decoderError(error)}`);
    }

    const decodedStats = await stat(decodedPath).catch(() => null);
    if (!decodedStats?.isFile() || decodedStats.size === 0) {
      throw new Error(`LibRaw did not produce decoded image data for this .${extension.toUpperCase()} file.`);
    }

    const inspection = await inspectMedia(decodedPath);
    const imageStream = inspection.streams.some((stream) =>
      stream.codec_type === "video" &&
      Number.isFinite(stream.width) && stream.width! > 0 &&
      Number.isFinite(stream.height) && stream.height! > 0,
    );
    if (!imageStream || !inspection.format.format_name?.toLowerCase().includes("tiff")) {
      throw new Error("LibRaw produced an invalid TIFF image.");
    }

    onValidated?.();
    const arguments_: string[] = [];
    if (options.quality !== undefined) {
      if (!Number.isFinite(options.quality) || options.quality < 1 || options.quality > 100) {
        throw new Error("Image quality must be a number between 1 and 100.");
      }
      if (options.outputExtension === ".webp") {
        arguments_.push("-quality", String(options.quality));
      } else if (options.outputExtension === ".jpg" || options.outputExtension === ".jpeg") {
        const jpegQuality = Math.max(2, Math.round(((100 - options.quality) * 29) / 99 + 2));
        arguments_.push("-q:v", String(jpegQuality));
      } else {
        throw new Error(`Quality adjustment is not yet supported for ${options.outputExtension}.`);
      }
    }
    if (options.outputExtension === ".png") arguments_.push("-compression_level", "9");
    arguments_.push("-frames:v", "1");

    await runFFmpeg({
      inputPath: decodedPath,
      outputPath: options.outputPath,
      arguments: arguments_,
      overwrite: options.overwrite,
      mediaType: "image",
    });
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}
