import { convertImage } from "../src/converters/image-converter.js";
async function testValidation(
  name: string,
  operation: () => Promise<void>,
) {
  try {
    await operation();
    console.error(`[FAIL] ${name} — Expected an error.`);
  } catch (error) {
    console.log(
      `[PASS] ${name} — ${
        error instanceof Error ? error.message : "Error detected"
      }`,
    );
  }
}

async function main() {
  const validImage =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail.png";

  console.log("[CONVERSE] Starting image validation tests...\n");

  await testValidation("Unsupported input format", () =>
    convertImage({
      inputPath: "test-image.txt",
      outputPath: "output.jpg",
    }),
  );

  await testValidation("Unsupported output format", () =>
    convertImage({
      inputPath: validImage,
      outputPath: "output.xyz",
    }),
  );

  await testValidation("Missing input file", () =>
    convertImage({
      inputPath: "missing-image.png",
      outputPath: "output.jpg",
    }),
  );

  await testValidation("Invalid quality value", () =>
    convertImage({
      inputPath: validImage,
      outputPath: "output.jpg",
      quality: 150,
    }),
  );

  console.log("\n[CONVERSE] Image validation tests completed.");
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] Validation test failed:", error);
  process.exitCode = 1;
});