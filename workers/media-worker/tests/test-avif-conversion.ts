import { convertImage } from "../src/converters/image-converter.js";
async function main() {
  const inputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail.png";

  const outputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail-converted.avif";

  console.log("[CONVERSE] Starting AVIF conversion...");

  await convertImage({
    inputPath,
    outputPath,
  });

  console.log("[CONVERSE] AVIF conversion successful!");
  console.log("[CONVERSE] Output:", outputPath);
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] AVIF conversion failed:", error);
  process.exitCode = 1;
});