import { convertVideo } from "../converters/video-converter.js";

async function main() {
  const inputPath = "test-video.mp4";
  const outputPath = "test-video-converted.mp4";

  console.log("[CONVERSE] Starting video conversion...");

  await convertVideo({
    inputPath,
    outputPath,
    videoCodec: "libx264",
    audioCodec: "aac",
    preset: "medium",
    crf: 23,
    overwrite: true,
  });

  console.log("[CONVERSE] Video conversion successful!");
  console.log("[CONVERSE] Output:", outputPath);
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] Video conversion failed:", error);
  process.exitCode = 1;
});