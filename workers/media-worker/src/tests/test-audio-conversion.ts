import { convertAudio } from "../converters/audio-converter.js";
async function main() {
  const inputPath = "test-audio.wav";
  const outputPath = "test-audio.mp3";

  console.log("[CONVERSE] Starting audio conversion...");

  await convertAudio({
    inputPath,
    outputPath,
    bitrate: "192k",
    overwrite: true,
  });

  console.log("[CONVERSE] Audio conversion successful!");
  console.log("[CONVERSE] Output:", outputPath);
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] Audio conversion failed:", error);
  process.exitCode = 1;
});