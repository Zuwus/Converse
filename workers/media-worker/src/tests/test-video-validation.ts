import { convertVideo } from "../converters/video-converter.js";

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
  console.log("[CONVERSE] Starting video validation tests...\n");

  await testValidation(
    "Missing input file",
    () =>
      convertVideo({
        inputPath: "missing-video.mp4",
        outputPath: "output.mp4",
      }),
    "Input video does not exist",
  );

  await testValidation(
    "Invalid CRF value",
    () =>
      convertVideo({
        inputPath: "test-video.mp4",
        outputPath: "output.mp4",
        crf: 60,
      }),
    "Video CRF must be a number",
  );

  await testValidation(
    "Unsupported preset",
    () =>
      convertVideo({
        inputPath: "test-video.mp4",
        outputPath: "output.mp4",
        preset: "invalid",
      }),
    "Unsupported video preset",
  );

  console.log("\n[CONVERSE] Video validation tests completed.");
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] Validation test failed:", error);
  process.exitCode = 1;
});