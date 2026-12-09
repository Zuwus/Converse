import { convertImage } from "../converters/image-converter.js";

async function main() {
  const inputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail.png";

  const outputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail-converted.gif";

  console.log("[CONVERSE] Starting GIF conversion...");

  await convertImage({
    inputPath,
    outputPath,
  });

  console.log("[CONVERSE] GIF conversion successful!");
  console.log("[CONVERSE] Output:", outputPath);
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] GIF conversion failed:", error);
  process.exitCode = 1;
});