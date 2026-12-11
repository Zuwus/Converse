import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { getFormatCategory } from "@converse/media-core";
import { type JobSubmissionItem, type MediaType } from "@converse/shared";
import type { MediaProcessingJobPayload } from "@converse/shared";
import { isValidStorageKey, type StorageProvider, type StorageProviderKind } from "@converse/storage";
import { JobRepository } from "./repository.js";

const implementedFormats: Record<MediaType, readonly string[]> = {
  image: ["jpg", "jpeg", "png", "webp", "gif", "avif", "tif", "tiff", "bmp"],
  audio: ["mp3", "wav", "aac", "flac", "ogg", "opus", "m4a"],
  video: ["mp4", "webm", "mov", "mkv", "avi", "mpeg", "3gp"],
};
const rawInputFormats = ["cr2", "cr3", "nef", "arw", "dng", "raf", "orf", "rw2"] as const;
const extensionType: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", tif: "image/tiff", tiff: "image/tiff", bmp: "image/bmp",
  mp3: "audio/mpeg", wav: "audio/wav", aac: "audio/aac", flac: "audio/flac", ogg: "audio/ogg", opus: "audio/opus", m4a: "audio/mp4",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska", avi: "video/x-msvideo", mpeg: "video/mpeg", "3gp": "video/3gpp",
  cr2: "application/octet-stream", cr3: "application/octet-stream", nef: "application/octet-stream", arw: "application/octet-stream", dng: "application/octet-stream", raf: "application/octet-stream", orf: "application/octet-stream", rw2: "application/octet-stream",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const settingsKeys: Record<MediaType, readonly string[]> = {
  image: ["quality"], audio: ["audioCodec", "bitrate", "sampleRate", "channels"], video: ["videoCodec", "audioCodec", "preset", "crf"],
};
const audioCodecs = ["aac", "alac", "flac", "libmp3lame", "libopus", "libvorbis", "pcm_s16le"];
const videoCodecs = ["h263", "libx264", "libx265", "libvpx", "libvpx-vp9", "mpeg1video", "mpeg2video", "mpeg4"];

function uploadMediaType(extension: string): MediaType | null {
  if (rawInputFormats.some((format) => format === extension)) return "image";
  const category = getFormatCategory(extension === "tif" ? "tiff" : extension);
  return category === "image" || category === "audio" || category === "video" ? category : null;
}

function attachmentDisposition(fileName: string): string {
  const encodedName = encodeURIComponent(fileName).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename*=UTF-8''${encodedName}`;
}

export interface JobQueue {
  add(name: string, data: MediaProcessingJobPayload, options: { jobId: string }): Promise<unknown>;
  getJob(id: string): Promise<{ getState(): Promise<string>; remove(): Promise<void> } | null | undefined>;
}

export interface AppDependencies {
  repository: Pick<JobRepository, "findMedia" | "registerMedia" | "createPendingUpload" | "getUploadForCompletion" | "completePendingUpload" | "failPendingUpload" | "createBatch" | "failQueuedJobs" | "getAuthorizedJob" | "getAuthorizedOutput" | "listAuthorizedJobs" | "cancelQueued">;
  queue: JobQueue;
  storage: StorageProvider;
  storageKind: StorageProviderKind;
  logger?: boolean;
}

function validSettings(type: MediaType, settings: unknown): settings is Record<string, unknown> {
  if (settings === undefined) return true;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return false;
  const values = settings as Record<string, unknown>;
  if (Object.keys(values).some((key) => !settingsKeys[type].includes(key))) return false;
  if (values.quality !== undefined && (typeof values.quality !== "number" || values.quality < 1 || values.quality > 100)) return false;
  if (values.bitrate !== undefined) {
    if (typeof values.bitrate !== "string" || !/^\d+(?:\.\d+)?k$/i.test(values.bitrate)) return false;
    const bitrate = Number(values.bitrate.slice(0, -1));
    if (bitrate < 8 || bitrate > 512) return false;
  }
  if (values.sampleRate !== undefined && (!Number.isInteger(values.sampleRate) || Number(values.sampleRate) < 8000 || Number(values.sampleRate) > 192000)) return false;
  if (values.channels !== undefined && (!Number.isInteger(values.channels) || Number(values.channels) < 1 || Number(values.channels) > 8)) return false;
  if (values.crf !== undefined && (typeof values.crf !== "number" || values.crf < 0 || values.crf > 51)) return false;
  if (values.preset !== undefined && !["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"].includes(String(values.preset))) return false;
  if (values.audioCodec !== undefined && !audioCodecs.includes(String(values.audioCodec))) return false;
  if (values.videoCodec !== undefined && !videoCodecs.includes(String(values.videoCodec))) return false;
  return true;
}

export function buildApiServer(deps: AppDependencies): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? true, bodyLimit: 100 * 1024 * 1024 });
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: 100 * 1024 * 1024 }, (_request, body, done) => done(null, body));

  app.get("/health", async () => ({ status: "ok", service: "CONVERSE API", message: "The server is running!" }));
  app.get("/api/info", async () => ({ name: "CONVERSE", version: "0.1.0", supportedMedia: ["video", "audio", "image"], initialStatus: "queued" }));

  app.post<{ Body: unknown; Headers: { "x-file-name"?: string } }>("/api/uploads", async (request, reply) => {
    if (deps.storageKind === "supabase") {
      const body = request.body as { fileName?: unknown; contentType?: unknown; size?: unknown } | null;
      if (!body || typeof body !== "object" || Object.keys(body).some((key) => !["fileName", "contentType", "size"].includes(key))) {
        return reply.code(400).send({ error: "Signed uploads require fileName, contentType, and size." });
      }
      const { fileName, contentType, size } = body;
      if (typeof fileName !== "string" || fileName.length > 255 || /[\\/\0]/.test(fileName) ||
          typeof contentType !== "string" || !Number.isSafeInteger(size) || Number(size) < 1 || Number(size) > 100 * 1024 * 1024) {
        return reply.code(400).send({ error: "Invalid upload metadata or file size (maximum 100 MiB)." });
      }
      const extension = path.extname(fileName).slice(1).toLowerCase();
      const type = uploadMediaType(extension);
      const rawInput = rawInputFormats.some((format) => format === extension);
      if (!type || (!rawInput && !implementedFormats[type].includes(extension))) {
        return reply.code(415).send({ error: "Unsupported media format." });
      }
      if (extensionType[extension] !== contentType || !deps.storage.getSignedUploadUrl) {
        return reply.code(400).send({ error: "Content type does not match the file extension or signed uploads are unavailable." });
      }
      const id = randomUUID();
      const storageKey = `uploads/${id}.${extension}`;
      if (!isValidStorageKey(storageKey)) return reply.code(500).send({ error: "Could not create storage key." });
      const uploadToken = randomUUID() + randomUUID();
      const expiresInSeconds = 600;
      const uploadUrl = await deps.storage.getSignedUploadUrl(storageKey, { expiresInSeconds, contentType });
      await deps.repository.createPendingUpload({ id, originalName: fileName, storageKey,
        mimeType: contentType, mediaType: type, size: Number(size) }, uploadToken);
      return reply.code(201).send({ id, uploadUrl, uploadToken, expiresInSeconds,
        headers: { "Content-Type": contentType, "If-None-Match": "*" } });
    }

    if (process.env.NODE_ENV === "production") return reply.code(503).send({ error: "Local uploads are development-only; configure Supabase Storage for production." });
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) return reply.code(400).send({ error: "Upload body must contain file bytes." });
    const rawName = request.headers["x-file-name"];
    if (!rawName || rawName.length > 255 || /[\\/\0]/.test(rawName)) return reply.code(400).send({ error: "Provide a safe x-file-name header (maximum 255 characters)." });
    const extension = path.extname(rawName).slice(1).toLowerCase();
    const type = uploadMediaType(extension);
    if (!type) return reply.code(415).send({ error: "Unsupported media format." });
    const rawInput = rawInputFormats.some((format) => format === extension);
    if (!rawInput && !implementedFormats[type].includes(extension)) return reply.code(415).send({ error: `Conversion is not implemented for .${extension}.` });
    const id = randomUUID();
    const storageKey = `uploads/${id}.${extension}`;
    if (!isValidStorageKey(storageKey)) return reply.code(500).send({ error: "Could not create storage key." });
    const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "converse-upload-"));
    const temporaryPath = path.join(temporaryDirectory, `upload.${extension}`);
    let stored = false;
    try {
      await writeFile(temporaryPath, request.body, { flag: "wx" });
      await deps.storage.upload(storageKey, temporaryPath, { contentType: extensionType[extension]! });
      stored = true;
      const result = await deps.repository.registerMedia({ id, originalName: rawName, storageKey,
        mimeType: extensionType[extension]!, mediaType: type, size: request.body.length });
      return reply.code(201).send(result);
    } catch (error) {
      if (stored) await deps.storage.delete(storageKey).catch((storageError: unknown) => request.log.error({ err: storageError }, "Upload rollback failed"));
      throw error;
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  });

  app.post<{ Params: { id: string }; Headers: { "x-upload-token"?: string } }>("/api/uploads/:id/complete", async (request, reply) => {
    const token = request.headers["x-upload-token"];
    if (!UUID.test(request.params.id) || !token) return reply.code(400).send({ error: "A valid upload ID and x-upload-token are required." });
    const upload = await deps.repository.getUploadForCompletion(request.params.id, token);
    if (!upload) return reply.code(404).send({ error: "Pending upload not found or expired." });
    if (upload.uploadStatus === "ready") return { id: upload.id, status: "ready", alreadyComplete: true };
    if (!deps.storage.getObjectInfo) return reply.code(501).send({ error: "Storage provider cannot verify uploaded object metadata." });
    const object = await deps.storage.getObjectInfo(upload.storageKey);
    if (!object) return reply.code(409).send({ error: "The uploaded object does not exist yet." });
    if (object.size !== upload.size || object.contentType?.toLowerCase() !== upload.mimeType.toLowerCase()) {
      await deps.repository.failPendingUpload(upload.id, token);
      await deps.storage.delete(upload.storageKey).catch((error: unknown) => request.log.error({ err: error }, "Could not remove an invalid upload object"));
      return reply.code(422).send({ error: "Uploaded object size or content type does not match the authorized upload." });
    }
    const completed = await deps.repository.completePendingUpload(upload.id, token);
    if (!completed) {
      const current = await deps.repository.getUploadForCompletion(upload.id, token);
      if (current?.uploadStatus === "ready") return { id: upload.id, status: "ready", alreadyComplete: true };
      return reply.code(409).send({ error: "Upload authorization expired before completion." });
    }
    return { id: upload.id, status: "ready" };
  });

  app.post<{ Body: unknown }>("/api/jobs", async (request, reply) => {
    const body = request.body as { items?: unknown; sourceFileId?: unknown; outputFormat?: unknown; settings?: unknown } | null;
    if (body && typeof body === "object") {
      const isBatch = Object.hasOwn(body, "items");
      const accepted = isBatch ? ["items"] : ["sourceFileId", "outputFormat", "settings"];
      if (Object.keys(body).some((key) => !accepted.includes(key))) return reply.code(400).send({ error: "Unexpected job request field." });
    }
    const rawItems = body && Array.isArray(body.items) ? body.items : [body];
    if (!body || rawItems.length < 1 || rawItems.length > 25) return reply.code(400).send({ error: "Submit between 1 and 25 jobs." });
    const items: JobSubmissionItem[] = [];
    const mediaTypes: MediaType[] = [];
    for (const raw of rawItems) {
      if (!raw || typeof raw !== "object") return reply.code(400).send({ error: "Invalid job item." });
      const item = raw as Record<string, unknown>;
      if (typeof item.sourceFileId !== "string" || !UUID.test(item.sourceFileId) || typeof item.outputFormat !== "string" || !/^[a-z0-9]{1,10}$/i.test(item.outputFormat)) return reply.code(400).send({ error: "Each job requires a valid sourceFileId and outputFormat." });
      const source = await deps.repository.findMedia(item.sourceFileId);
      if (!source) return reply.code(400).send({ error: `Source file ${item.sourceFileId} was not found.` });
      const outputFormat = item.outputFormat.toLowerCase();
      const category = getFormatCategory(outputFormat === "tif" ? "tiff" : outputFormat);
      if (category !== source.mediaType || !implementedFormats[source.mediaType].includes(outputFormat)) return reply.code(400).send({ error: `Unsupported ${source.mediaType} output format: ${outputFormat}.` });
      if (!validSettings(source.mediaType, item.settings)) return reply.code(400).send({ error: `Invalid settings for ${source.mediaType}.` });
      items.push({ sourceFileId: source.id, outputFormat, settings: item.settings as Record<string, unknown> | undefined });
      mediaTypes.push(source.mediaType);
    }
    const batch = await deps.repository.createBatch(items);
    try {
      for (const id of batch.jobIds) await deps.queue.add("convert", { jobId: id }, { jobId: id });
    } catch (error) {
      await deps.repository.failQueuedJobs(batch.jobIds, "Unable to enqueue processing job.");
      request.log.error({ err: error }, "Failed to enqueue job batch");
      return reply.code(503).send({ error: "Job queue is unavailable." });
    }
    return reply.code(202).send({ batchId: batch.batchId, accessToken: batch.token,
      jobs: batch.jobIds.map((id, index) => ({ id, sourceFileId: items[index]!.sourceFileId, mediaType: mediaTypes[index], status: "queued" })) });
  });

  app.get<{ Querystring: { batchId?: string }; Headers: { "x-batch-token"?: string } }>("/api/jobs", async (request, reply) => {
    const batchId = request.query.batchId;
    const token = request.headers["x-batch-token"];
    if (!batchId || !UUID.test(batchId) || !token) return reply.code(400).send({ error: "batchId and x-batch-token are required." });
    const jobs = await deps.repository.listAuthorizedJobs(batchId, token);
    if (!jobs) return reply.code(404).send({ error: "Batch not found." });
    return { jobs };
  });

  app.get<{ Params: { id: string }; Headers: { "x-batch-token"?: string } }>("/api/jobs/:id/download", async (request, reply) => {
    const token = request.headers["x-batch-token"];
    if (!UUID.test(request.params.id) || !token) return reply.code(400).send({ error: "A valid job ID and x-batch-token are required." });
    const job = await deps.repository.getAuthorizedJob(request.params.id, token);
    if (!job) return reply.code(404).send({ error: "Job not found." });
    if (job.status !== "completed") return reply.code(409).send({ error: "Job output is not ready." });
    const output = await deps.repository.getAuthorizedOutput(request.params.id, token);
    if (!output || !isValidStorageKey(output.storageKey)) return reply.code(404).send({ error: "Job output not found." });
    if (deps.storage.getSignedDownloadUrl) {
      const expiresInSeconds = 300;
      const downloadUrl = await deps.storage.getSignedDownloadUrl(output.storageKey, {
        expiresInSeconds,
        responseContentDisposition: attachmentDisposition(output.fileName),
      });
      return { downloadUrl, expiresInSeconds, fileName: output.fileName };
    }
    if (!deps.storage.openReadStream) return reply.code(501).send({ error: "Storage provider cannot serve local downloads." });
    if (!(await deps.storage.exists(output.storageKey))) return reply.code(404).send({ error: "Job output object is missing." });
    return reply
      .type(output.mimeType)
      .header("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(output.fileName)}`)
      .send(deps.storage.openReadStream(output.storageKey));
  });

  app.get<{ Params: { id: string }; Headers: { "x-batch-token"?: string } }>("/api/jobs/:id", async (request, reply) => {
    const token = request.headers["x-batch-token"];
    if (!UUID.test(request.params.id) || !token) return reply.code(400).send({ error: "A valid job ID and x-batch-token are required." });
    const job = await deps.repository.getAuthorizedJob(request.params.id, token);
    if (!job) return reply.code(404).send({ error: "Job not found." });
    return job;
  });

  app.delete<{ Params: { id: string }; Headers: { "x-batch-token"?: string } }>("/api/jobs/:id", async (request, reply) => {
    const token = request.headers["x-batch-token"];
    if (!UUID.test(request.params.id) || !token) return reply.code(400).send({ error: "A valid job ID and x-batch-token are required." });
    const visible = await deps.repository.getAuthorizedJob(request.params.id, token);
    if (!visible) return reply.code(404).send({ error: "Job not found." });
    const queued = await deps.queue.getJob(request.params.id);
    const state = queued ? await queued.getState() : "missing";
    if (["active", "waiting-children", "delayed"].includes(state)) return reply.code(409).send({ error: "Job is already active and cannot be cancelled." });
    const cancelled = await deps.repository.cancelQueued(request.params.id, token);
    if (cancelled === "missing") return reply.code(404).send({ error: "Job not found." });
    if (cancelled === "active") return reply.code(409).send({ error: "Job became active and cannot be cancelled." });
    if (cancelled === "terminal") return { id: request.params.id, status: visible.status, alreadyTerminal: true };
    if (queued) await queued.remove();
    return { id: request.params.id, status: "cancelled" };
  });

  return app;
}
