import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildApiServer, type JobQueue } from "../src/jobs/app.js";
import type { JobRepository } from "../src/jobs/repository.js";
import { LocalStorageProvider, type StorageProvider } from "@converse/storage";

const sourceId = "b6c83b1f-c44a-412a-9aa1-16a1e2847943";
const batchId = "8158a989-e8f7-44f2-84cd-c8612ea92bc0";
const jobId = "f181a240-a59a-4481-9a96-5bfe9896a364";
const token = "batch-capability";
const servers: Array<Awaited<ReturnType<typeof buildApiServer>>> = [];

function setup(overrides: Partial<{ queue: JobQueue; repository: Partial<JobRepository>; storageRoot: string; storage: StorageProvider; storageKind: "local" | "supabase" }> = {}) {
  const job = { id: jobId, batchId, status: "queued" };
  const repository = {
    findMedia: async (id: string) => id === sourceId ? { id, originalName: "photo.png", storageKey: `uploads/${sourceId}.png`, mimeType: "image/png", mediaType: "image" as const, size: 8 } : null,
    registerMedia: async (media: { id: string }) => ({ id: media.id }),
    createPendingUpload: async () => undefined,
    getUploadForCompletion: async () => null,
    completePendingUpload: async () => true,
    failPendingUpload: async () => undefined,
    createBatch: async (items: { sourceFileId: string }[]) => ({ batchId, token, jobIds: items.map((_item, index) => index === 0 ? jobId : "a62b71e1-6e46-4f50-bfb1-0de49d91583b") }),
    failQueuedJobs: async () => undefined,
    getAuthorizedJob: async (id: string, supplied: string) => id === jobId && supplied === token ? job : null,
    getAuthorizedOutput: async () => null,
    listAuthorizedJobs: async (_id: string, supplied: string) => supplied === token ? [job] : null,
    cancelQueued: async () => "cancelled" as const,
    ...overrides.repository,
  } as unknown as Pick<JobRepository, "findMedia" | "registerMedia" | "createPendingUpload" | "getUploadForCompletion" | "completePendingUpload" | "failPendingUpload" | "createBatch" | "failQueuedJobs" | "getAuthorizedJob" | "getAuthorizedOutput" | "listAuthorizedJobs" | "cancelQueued">;
  const queued = new Map<string, string>();
  const queue: JobQueue = overrides.queue ?? {
    add: async (_name, data) => { queued.set(data.jobId, "waiting"); },
    getJob: async (id) => queued.has(id) ? { getState: async () => queued.get(id)!, remove: async () => { queued.delete(id); } } : null,
  };
  const storage = overrides.storage ?? new LocalStorageProvider(overrides.storageRoot ?? path.join(os.tmpdir(), `converse-api-${Math.random().toString(36).slice(2)}`));
  const app = buildApiServer({ repository, queue, storage, storageKind: overrides.storageKind ?? "local", logger: false });
  servers.push(app);
  return { app, queued };
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

test("rejects invalid submissions before creating or queueing jobs", async () => {
  const { app } = setup();
  const response = await app.inject({ method: "POST", url: "/api/jobs", payload: { sourceFileId: sourceId, outputFormat: "exe" } });
  assert.equal(response.statusCode, 400);
  const withClientPath = await app.inject({ method: "POST", url: "/api/jobs", payload: { sourceFileId: sourceId, outputFormat: "jpg", inputPath: "../../private" } });
  assert.equal(withClientPath.statusCode, 400);
  const invalidCodec = await app.inject({ method: "POST", url: "/api/jobs", payload: { sourceFileId: sourceId, outputFormat: "mp3", settings: { audioCodec: "arbitrary" } } });
  assert.equal(invalidCodec.statusCode, 400);
});

test("creates single and batch jobs and scopes retrieval to the batch token", async () => {
  const { app, queued } = setup();
  const submitted = await app.inject({ method: "POST", url: "/api/jobs", payload: { items: [
    { sourceFileId: sourceId, outputFormat: "jpg" }, { sourceFileId: sourceId, outputFormat: "webp", settings: { quality: 80 } },
  ] } });
  assert.equal(submitted.statusCode, 202);
  assert.equal(queued.size, 2);
  const listing = await app.inject({ method: "GET", url: `/api/jobs?batchId=${batchId}`, headers: { "x-batch-token": token } });
  assert.equal(listing.statusCode, 200);
  const hidden = await app.inject({ method: "GET", url: `/api/jobs/${jobId}`, headers: { "x-batch-token": "wrong" } });
  assert.equal(hidden.statusCode, 404);
});

test("returns missing jobs as 404 and cancels queued jobs idempotently", async () => {
  const { app, queued } = setup();
  const missing = await app.inject({ method: "GET", url: "/api/jobs/f181a240-a59a-4481-9a96-5bfe9896a361", headers: { "x-batch-token": token } });
  assert.equal(missing.statusCode, 404);
  const cancelled = await app.inject({ method: "DELETE", url: `/api/jobs/${jobId}`, headers: { "x-batch-token": token } });
  assert.equal(cancelled.statusCode, 200);
  assert.equal(cancelled.json().status, "cancelled");
  assert.equal(queued.has(jobId), false);
});

test("does not cancel active jobs", async () => {
  const { app } = setup({ queue: { add: async () => undefined, getJob: async () => ({ getState: async () => "active", remove: async () => undefined }) } });
  const response = await app.inject({ method: "DELETE", url: `/api/jobs/${jobId}`, headers: { "x-batch-token": token } });
  assert.equal(response.statusCode, 409);
});

test("marks persisted jobs failed when queue submission fails", async () => {
  let failureRecorded = false;
  const { app } = setup({
    queue: { add: async () => { throw new Error("Redis unavailable"); }, getJob: async () => null },
    repository: { failQueuedJobs: async () => { failureRecorded = true; } },
  });
  const response = await app.inject({ method: "POST", url: "/api/jobs", payload: { sourceFileId: sourceId, outputFormat: "jpeg" } });
  assert.equal(response.statusCode, 503);
  assert.equal(failureRecorded, true);
});

test("returns a server error when the source-file database lookup fails", async () => {
  const { app, queued } = setup({ repository: { findMedia: async () => { throw new Error("database unavailable"); } } });
  const response = await app.inject({ method: "POST", url: "/api/jobs", payload: { sourceFileId: sourceId, outputFormat: "jpeg" } });
  assert.equal(response.statusCode, 500);
  assert.equal(queued.size, 0);
});

test("development upload stores files under generated keys", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "converse-api-"));
  const { app } = setup({ storageRoot: root });
  try {
    const response = await app.inject({ method: "POST", url: "/api/uploads", headers: { "content-type": "application/octet-stream", "x-file-name": "sample.png" }, payload: Buffer.from("fake image") });
    assert.equal(response.statusCode, 201);
    assert.ok(response.json().id);
    const [fileName] = await readdir(path.join(root, "uploads"));
    assert.match(fileName!, /^[0-9a-f-]+\.png$/);
    assert.equal(await readFile(path.join(root, "uploads", fileName!), "utf8"), "fake image");
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("accepts configured RAW input extensions and registers them as images", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "converse-raw-upload-"));
  let registeredType: string | undefined;
  const { app } = setup({
    storageRoot: root,
    repository: {
      registerMedia: async (media) => {
        registeredType = media.mediaType;
        return {
          id: media.id,
          originalName: media.originalName,
          mimeType: media.mimeType,
          mediaType: media.mediaType,
          size: media.size,
        };
      },
    },
  });
  try {
    const response = await app.inject({
      method: "POST",
      url: "/api/uploads",
      headers: { "content-type": "application/octet-stream", "x-file-name": "camera.CR3" },
      payload: Buffer.from("RAW bytes are decoded by the worker"),
    });
    assert.equal(response.statusCode, 201);
    assert.equal(registeredType, "image");
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("Supabase signed upload URLs use server-generated keys and require verified completion", async () => {
  const uploadState: { pending: { id: string; storageKey: string; mimeType: string; size: number; uploadStatus: "pending" | "ready" } | null } = { pending: null };
  let savedToken = "";
  const storage = {
    getSignedUploadUrl: async (key: string, options?: { contentType?: string }) => `https://project-ref.storage.supabase.co/storage/v1/s3/${key}?contentType=${options?.contentType}`,
    getObjectInfo: async (key: string) => uploadState.pending?.storageKey === key ? { key, size: uploadState.pending.size, contentType: uploadState.pending.mimeType } : null,
    delete: async () => undefined,
  } as unknown as StorageProvider;
  const { app } = setup({
    storage,
    storageKind: "supabase",
    repository: {
      findMedia: async (id) => uploadState.pending?.id === id && uploadState.pending.uploadStatus === "ready"
        ? { id, originalName: "sample.png", storageKey: uploadState.pending.storageKey, mimeType: "image/png", mediaType: "image", size: 8 }
        : null,
      createPendingUpload: async (media, tokenValue) => { uploadState.pending = { id: media.id, storageKey: media.storageKey, mimeType: media.mimeType, size: media.size, uploadStatus: "pending" }; savedToken = tokenValue; },
      getUploadForCompletion: async (id, tokenValue) => uploadState.pending?.id === id && tokenValue === savedToken ? uploadState.pending as never : null,
      completePendingUpload: async () => { if (uploadState.pending) uploadState.pending.uploadStatus = "ready"; return true; },
    },
  });
  const created = await app.inject({ method: "POST", url: "/api/uploads", payload: { fileName: "sample.png", contentType: "image/png", size: 8, storageKey: "uploads/arbitrary.png" } });
  assert.equal(created.statusCode, 400);
  const signed = await app.inject({ method: "POST", url: "/api/uploads", payload: { fileName: "sample.png", contentType: "image/png", size: 8 } });
  assert.equal(signed.statusCode, 201);
  assert.equal(signed.json().expiresInSeconds, 600);
  assert.deepEqual(signed.json().headers, { "Content-Type": "image/png", "If-None-Match": "*" });
  const savedUpload = uploadState.pending;
  assert.ok(savedUpload);
  assert.match(savedUpload.storageKey, /^uploads\/[0-9a-f-]+\.png$/);
  assert.equal(savedUpload.uploadStatus, "pending");
  const beforeComplete = await app.inject({ method: "POST", url: "/api/jobs", payload: { sourceFileId: savedUpload.id, outputFormat: "jpg" } });
  assert.equal(beforeComplete.statusCode, 400);
  const completed = await app.inject({ method: "POST", url: `/api/uploads/${savedUpload.id}/complete`, headers: { "x-upload-token": savedToken } });
  assert.equal(completed.statusCode, 200);
  assert.equal(uploadState.pending?.uploadStatus, "ready");
  const afterComplete = await app.inject({ method: "POST", url: "/api/jobs", payload: { sourceFileId: savedUpload.id, outputFormat: "jpg" } });
  assert.equal(afterComplete.statusCode, 202);
});

test("job download URLs require the batch token and are short-lived", async () => {
  let downloadDisposition = "";
  const storage = { getSignedDownloadUrl: async (key: string, options?: { expiresInSeconds?: number; responseContentDisposition?: string }) => {
    downloadDisposition = options?.responseContentDisposition ?? "";
    return `https://project-ref.storage.supabase.co/storage/v1/s3/${key}?expires=${options?.expiresInSeconds}`;
  } } as unknown as StorageProvider;
  const { app } = setup({
    storage,
    storageKind: "supabase",
    repository: {
      getAuthorizedJob: async (id, supplied) => id === jobId && supplied === token ? { id, status: "completed" } : null,
      getAuthorizedOutput: async (id, supplied) => id === jobId && supplied === token ? { storageKey: "outputs/123e4567-e89b-42d3-a456-426614174000.jpg", fileName: "result.jpg", mimeType: "image/jpeg" } : null,
    },
  });
  const denied = await app.inject({ method: "GET", url: `/api/jobs/${jobId}/download`, headers: { "x-batch-token": "wrong" } });
  assert.equal(denied.statusCode, 404);
  const allowed = await app.inject({ method: "GET", url: `/api/jobs/${jobId}/download`, headers: { "x-batch-token": token } });
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.json().expiresInSeconds, 300);
  assert.equal(downloadDisposition, "attachment; filename*=UTF-8''result.jpg");
});

test("rejects and removes a Supabase upload whose stored size differs from its authorization", async () => {
  let uploadedId = "";
  let uploadToken = "";
  let markedFailed = false;
  let deletedObject = false;
  const storage = {
    getSignedUploadUrl: async () => "https://project-ref.storage.supabase.co/storage/v1/s3/upload",
    getObjectInfo: async (key: string) => ({ key, size: 9, contentType: "image/png" }),
    delete: async () => { deletedObject = true; },
  } as unknown as StorageProvider;
  const { app } = setup({
    storage,
    storageKind: "supabase",
    repository: {
      createPendingUpload: async (media, tokenValue) => { uploadedId = media.id; uploadToken = tokenValue; },
      getUploadForCompletion: async () => ({ id: uploadedId, originalName: "bad.png", storageKey: `uploads/${uploadedId}.png`, mimeType: "image/png", mediaType: "image", size: 8, uploadStatus: "pending" }),
      failPendingUpload: async () => { markedFailed = true; },
    },
  });
  await app.inject({ method: "POST", url: "/api/uploads", payload: { fileName: "bad.png", contentType: "image/png", size: 8 } });
  const response = await app.inject({ method: "POST", url: `/api/uploads/${uploadedId}/complete`, headers: { "x-upload-token": uploadToken } });
  assert.equal(response.statusCode, 422);
  assert.equal(markedFailed, true);
  assert.equal(deletedObject, true);
});
