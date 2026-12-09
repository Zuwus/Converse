import { convertImage } from "../converters/image-converter.js";

async function main() {
  const inputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail.png";

  const outputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail-converted.webp";

  console.log("[CONVERSE] Starting WebP conversion...");

  await convertImage({
    inputPath,
    outputPath,
    quality: 80,
  });

  console.log("[CONVERSE] WebP conversion successful!");
  console.log("[CONVERSE] Output:", outputPath);
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] WebP conversion failed:", error);
  process.exitCode = 1;
});