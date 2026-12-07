import Fastify from "fastify";
import type { MediaType, ProcessingStatus } from "@converse/shared";

const app = Fastify({
  logger: true,
});

app.get("/health", async () => {
  return {
    status: "ok",
    service: "CONVERSE API",
    message: "The server is running!",
  };
});

app.get("/api/info", async () => {
  const supportedMedia: MediaType[] = ["video", "audio", "image"];

  const initialStatus: ProcessingStatus = "queued";

  return {
    name: "CONVERSE",
    version: "0.1.0",
    supportedMedia,
    initialStatus,
  };
});

const start = async () => {
  try {
    await app.listen({
      port: 3000,
      host: "0.0.0.0",
    });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

start();