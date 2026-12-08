import { inspectMedia } from "./media-inspector.js";
import { createMetadataSummary } from "./metadata-summary.js";

async function main() {
  const filePath = process.argv[2];

  if (!filePath) {
    throw new Error("Please provide a media file path.");
  }

  console.log("[CONVERSE] Inspecting:", filePath);

  const result = await inspectMedia(filePath);
  const summary = createMetadataSummary(result);

  console.log("\n[CONVERSE] Media metadata:");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error: unknown) => {
  console.error("[CONVERSE] Inspection failed:", error);
  process.exitCode = 1;
});