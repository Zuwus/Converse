import { convertImage } from "../src/converters/image-converter.js";
async function main() {
  const inputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\gmail.png";
  const outputPath =
    "C:\\Users\\zeusg\\Downloads\\Rezza\\icons\\missing-folder\\test-output.jpg";

  console.log("[CONVERSE] Starting image conversion...");

  await convertImage({
  inputPath,
  outputPath,
  quality: 80,
  overwrite: true,
  });

  console.log("[CONVERSE] Image conversion successful!");
  console.log("[CONVERSE] Output:", outputPath);
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] Image conversion failed:", error);
  process.exitCode = 1;
});
