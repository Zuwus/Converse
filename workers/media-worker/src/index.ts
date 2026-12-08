import { checkMediaTools } from "./ffmpeg-check.js";

async function startWorker() {
  console.log("[CONVERSE Worker] Starting...");

  await checkMediaTools();

  console.log("[CONVERSE Worker] Media tools verified.");
  console.log("[CONVERSE Worker] Ready for configuration.");
}

startWorker().catch((error: unknown) => {
  console.error("[CONVERSE Worker] Startup failed.", error);
  process.exitCode = 1;
});