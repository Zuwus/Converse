import { convertAudio } from "../src/converters/audio-converter.js";
async function testValidation(
  name: string,
  operation: () => Promise<void>,
  expectedMessage: string,
) {
  try {
    await operation();
    console.error(`[FAIL] ${name} — Expected an error.`);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown error";

    if (message.includes(expectedMessage)) {
      console.log(`[PASS] ${name} — ${message}`);
    } else {
      console.error(`[FAIL] ${name} — Unexpected error: ${message}`);
    }
  }
}

async function main() {
  console.log("[CONVERSE] Starting audio validation tests...\n");

  await testValidation(
    "Missing input file",
    () =>
      convertAudio({
        inputPath: "missing-audio.wav",
        outputPath: "output.mp3",
      }),
    "Input audio does not exist",
  );

  await testValidation(
    "Invalid bitrate",
    () =>
      convertAudio({
        inputPath: "test-audio.wav",
        outputPath: "output.mp3",
        bitrate: "invalid",
      }),
    "Audio bitrate must use a format",
  );

  await testValidation(
    "Invalid sample rate",
    () =>
      convertAudio({
        inputPath: "test-audio.wav",
        outputPath: "output.mp3",
        sampleRate: 5000,
      }),
    "Audio sample rate must be an integer",
  );

  await testValidation(
    "Invalid channel count",
    () =>
      convertAudio({
        inputPath: "test-audio.wav",
        outputPath: "output.mp3",
        channels: 0,
      }),
    "Audio channels must be an integer",
  );

  console.log("\n[CONVERSE] Audio validation tests completed.");
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] Validation test failed:", error);
  process.exitCode = 1;
});