import { convertImage } from "../converters/image-converter.js";

async function main() {
  const inputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail.png";

  const outputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail-converted.tiff";

  console.log("[CONVERSE] Starting TIFF conversion...");

  await convertImage({
    inputPath,
    outputPath,
  });

  console.log("[CONVERSE] TIFF conversion successful!");
  console.log("[CONVERSE] Output:", outputPath);
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] TIFF conversion failed:", error);
  process.exitCode = 1;
});