import "dotenv/config";

import path from "node:path";

export const MEDIA_CONFIG = {
  ffmpegPath: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobePath: process.env.FFPROBE_PATH || "ffprobe",
  rawDecoderPath: process.env.LIBRAW_PATH || "dcraw_emu",
  tempDirectory: path.resolve("tmp"),
};
