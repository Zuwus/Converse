import { checkMediaTools } from "./ffmpeg-check.js";
import { startQueueWorker } from "./queue-worker.js";

async function startWorker() {
  console.log("[CONVERSE Worker] Starting...");

  await checkMediaTools();

  console.log("[CONVERSE Worker] Media tools verified.");
  const runtime = await startQueueWorker();
  console.log("[CONVERSE Worker] Listening for media jobs.");

  const stop = () => {
    void runtime.close().then(() => { process.exitCode = 0; });
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

startWorker().catch((error: unknown) => {
  console.error("[CONVERSE Worker] Startup failed.", error);
  process.exitCode = 1;
});
