import path from "node:path";
import { stat } from "node:fs/promises";

import { getFormatCategory } from "@converse/media-core";

import { inspectMedia, type MediaInspection } from "../media-inspector.js";
import {
  CONVERSION_FORMATS,
  type ConversionMediaType,
} from "../converters/supported-formats.js";

const IMAGE_FORMAT_NAMES: Record<string, readonly string[]> = {
  jpg: ["jpeg_pipe"],
  jpeg: ["jpeg_pipe"],
  png: ["png_pipe"],
  webp: ["webp_pipe"],
  gif: ["gif", "gif_pipe"],
  avif: ["avif"],
  tif: ["tiff_pipe"],
  tiff: ["tiff_pipe"],
  bmp: ["bmp_pipe"],
};

const IMAGE_CODEC_NAMES: Record<string, readonly string[]> = {
  jpg: ["mjpeg"],
  jpeg: ["mjpeg"],
  png: ["png"],
  webp: ["webp"],
  gif: ["gif"],
  avif: ["av1"],
  tif: ["tiff"],
  tiff: ["tiff"],
  bmp: ["bmp"],
};

function getExtension(filePath: string): string {
  return path.extname(filePath).slice(1).toLowerCase();
}

function registryExtension(extension: string): string {
  return extension === "tif" ? "tiff" : extension;
}

function assertSupportedFormat(
  extension: string,
  mediaType: ConversionMediaType,
  direction: "input" | "output",
): void {
  const category = getFormatCategory(registryExtension(extension));
  if (category !== mediaType) {
    throw new Error(
      `Unsupported ${mediaType} ${direction} format: .${extension || "unknown"}.`,
    );
  }

  if (!(CONVERSION_FORMATS[mediaType] as readonly string[]).includes(extension)) {
    throw new Error(
      `${mediaType[0].toUpperCase()}${mediaType.slice(1)} conversion is not implemented for .${extension} files.`,
    );
  }
}

function isImageContent(
  extension: string,
  inspection: MediaInspection,
): boolean {
  const formatNames = inspection.format.format_name
    ?.toLowerCase()
    .split(",")
    .map((name) => name.trim()) ?? [];

  if (IMAGE_FORMAT_NAMES[extension]?.some((name) => formatNames.includes(name))) {
    return true;
  }

  if (
    IMAGE_CODEC_NAMES[extension]?.some((codec) =>
      inspection.streams.some(
        (stream) => stream.codec_type === "video" && stream.codec_name === codec,
      ),
    )
  ) {
    return true;
  }

  if (extension === "avif") {
    const tags = inspection.format.tags ?? {};
    return Object.entries(tags).some(
      ([key, value]) =>
        key.toLowerCase() === "major_brand" && value.toLowerCase() === "avif",
    );
  }

  return false;
}

function contentMatchesType(
  inspection: MediaInspection,
  extension: string,
  mediaType: ConversionMediaType,
): boolean {
  const streams = inspection.streams;
  const hasAudio = streams.some((stream) => stream.codec_type === "audio");
  const hasVideo = streams.some(
    (stream) =>
      stream.codec_type === "video" && !stream.disposition?.attached_pic,
  );

  if (mediaType === "image") {
    const imageStream = streams.some(
      (stream) =>
        stream.codec_type === "video" &&
        Number.isFinite(stream.width) &&
        Number.isFinite(stream.height) &&
        stream.width! > 0 &&
        stream.height! > 0,
    );
    return imageStream && isImageContent(extension, inspection);
  }

  if (mediaType === "audio") {
    return hasAudio && !hasVideo;
  }

  return hasVideo && !isImageContent(extension, inspection);
}

export async function validateInputFile(
  inputPath: string,
  mediaType: ConversionMediaType,
): Promise<MediaInspection> {
  const extension = getExtension(inputPath);
  assertSupportedFormat(extension, mediaType, "input");

  let inputStats;
  try {
    inputStats = await stat(inputPath);
  } catch {
    throw new Error(`Input ${mediaType} does not exist: ${inputPath}`);
  }

  if (!inputStats.isFile()) {
    throw new Error("Input path is not a file.");
  }

  const inspection = await inspectMedia(inputPath);
  if (!contentMatchesType(inspection, extension, mediaType)) {
    const detectedFormat = inspection.format.format_name ?? "unknown format";
    const detectedStreams = inspection.streams
      .map((stream) => stream.codec_type ?? "unknown")
      .join(", ") || "no streams";
    throw new Error(
      `Input file content does not match the .${extension} ${mediaType} format (FFprobe detected ${detectedFormat}; streams: ${detectedStreams}).`,
    );
  }

  return inspection;
}

export function validateOutputFormat(
  outputPath: string,
  mediaType: ConversionMediaType,
): string {
  const extension = getExtension(outputPath);
  assertSupportedFormat(extension, mediaType, "output");
  return `.${extension}`;
}

export function validateDifferentPaths(
  inputPath: string,
  outputPath: string,
): void {
  const resolvedInput = path.resolve(inputPath);
  const resolvedOutput = path.resolve(outputPath);
  const pathsMatch =
    process.platform === "win32"
      ? resolvedInput.toLowerCase() === resolvedOutput.toLowerCase()
      : resolvedInput === resolvedOutput;

  if (pathsMatch) {
    throw new Error("Input and output paths must be different.");
  }
}
