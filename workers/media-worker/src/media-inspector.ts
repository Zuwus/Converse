import path from "node:path";
import { stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { MEDIA_CONFIG } from "./config.js";

const execute = promisify(execFile);

export type MediaTags = Record<string, string>;

export interface MediaStream {
  index: number;
  codec_name?: string;
  codec_long_name?: string;
  codec_type?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  sample_rate?: string;
  channels?: number;
  channel_layout?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  duration?: string;
  bit_rate?: string;
  display_aspect_ratio?: string;
  tags?: MediaTags;
  disposition?: Record<string, number>;
}

export interface MediaInspection {
  format: {
    filename: string;
    format_name?: string;
    duration?: string;
    size?: string;
    bit_rate?: string;
    tags?: MediaTags;
  };
  streams: MediaStream[];
}

interface FFprobeOutput {
  format?: Partial<MediaInspection["format"]>;
  streams?: MediaStream[];
}

export async function inspectMedia(
  filePath: string,
): Promise<MediaInspection> {
  try {
    const { stdout } = await execute(
      MEDIA_CONFIG.ffprobePath,
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      { maxBuffer: 10 * 1024 * 1024 },
    );
    const result = JSON.parse(stdout) as FFprobeOutput;

    if (!result.format || !Array.isArray(result.streams)) {
      throw new Error("FFprobe returned incomplete media information.");
    }

    const fileStats = await stat(filePath);

    return {
      format: {
        ...result.format,
        filename: path.basename(result.format.filename ?? filePath),
        size: result.format.size ?? String(fileStats.size),
      },
      streams: result.streams,
    };
  } catch (error: unknown) {
    const details =
      error instanceof Error && "stderr" in error
        ? String(error.stderr).trim()
        : error instanceof Error
          ? error.message
          : "Unknown FFprobe error.";
    throw new Error(
      `Unable to inspect media file "${path.basename(filePath)}": ${details}`,
    );
  }
}
