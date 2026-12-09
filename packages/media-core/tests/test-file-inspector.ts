import { inspectFile } from "../src/file-inspector.js";

const testCases = [
  { file: "video.mp4", category: "video" },
  { file: "song.mp3", category: "audio" },
  { file: "photo.png", category: "image" },
  { file: "camera.nef", category: "raw" },
  { file: "document.pdf", category: null },
];

console.log("[CONVERSE] Testing file inspection...");

let passed = 0;
let failed = 0;

for (const test of testCases) {
  const result = inspectFile(test.file);
  const success = result.category === test.category;

  if (success) {
    passed++;
  } else {
    failed++;
  }

  console.log(
    `[${success ? "PASS" : "FAIL"}] ${test.file} — Expected: ${
      test.category
    }, Received: ${result.category}`,
  );
}

console.log(`\n[CONVERSE] Results: ${passed} passed, ${failed} failed.`);

if (failed > 0) {
  process.exitCode = 1;
}
