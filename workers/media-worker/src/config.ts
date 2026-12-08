import "dotenv/config";

import path from "node:path";

export const MEDIA_CONFIG = {
  ffmpegPath: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobePath: process.env.FFPROBE_PATH || "ffprobe",
  tempDirectory: path.resolve("tmp"),
};