import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { MEDIA_CONFIG } from "./config.js";

const execute = promisify(execFile);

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
}

export interface MediaInspection {
  format: {
    filename: string;
    format_name: string;
    duration?: string;
    size?: string;
    bit_rate?: string;
  };
  streams: MediaStream[];
}

export async function inspectMedia(
  filePath: string,
): Promise<MediaInspection> {
  const { stdout } = await execute(MEDIA_CONFIG.ffprobePath, [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);

  return JSON.parse(stdout) as MediaInspection;
}