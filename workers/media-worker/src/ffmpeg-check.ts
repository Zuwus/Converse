import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { MEDIA_CONFIG } from "./config.js";

const execute = promisify(execFile);

export async function checkMediaTools() {
  const tools = [
    {
      name: "FFmpeg",
      path: MEDIA_CONFIG.ffmpegPath,
    },
    {
      name: "FFprobe",
      path: MEDIA_CONFIG.ffprobePath,
    },
  ];

  for (const tool of tools) {
    try {
      const { stdout } = await execute(tool.path, ["-version"]);

      const version = stdout.split("\n")[0];

      console.log(`[CONVERSE] ${tool.name}: ${version}`);
    } catch (error) {
      console.error(`[CONVERSE] ${tool.name} is unavailable.`, error);
      throw error;
    }
  }
}
