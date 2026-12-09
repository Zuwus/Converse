import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildApiServer, type JobQueue } from "../src/jobs/app.js";
import type { JobRepository } from "../src/jobs/repository.js";

const sourceId = "b6c83b1f-c44a-412a-9aa1-16a1e2847943";
const batchId = "8158a989-e8f7-44f2-84cd-c8612ea92bc0";
const jobId = "f181a240-a59a-4481-9a96-5bfe9896a364";
const token = "batch-capability";
const servers: Array<Awaited<ReturnType<typeof buildApiServer>>> = [];

function setup(overrides: Partial<{ queue: JobQueue; repository: Partial<JobRepository>; storageRoot: string }> = {}) {
  const job = { id: jobId, batchId, status: "queued" };
  const calls: string[] = [];
  const repository = {
    findMedia: async (id: string) => id === sourceId ? { id, originalName: "photo.png", storageKey: `uploads/${sourceId}.png`, mimeType: "image/png", mediaType: "image" as const, size: 8 } : null,
    registerMedia: async (media: { id: string }) => ({ id: media.id }),
    createBatch: async (items: { sourceFileId: string }[]) => ({ batchId, token, jobIds: items.map((_item, index) => index === 0 ? jobId : "a62b71e1-6e46-4f50-bfb1-0de49d91583b") }),
    failQueuedJobs: async () => { calls.push("failed"); },
    getAuthorizedJob: async (id: string, supplied: string) => id === jobId && supplied === token ? job : null,
    listAuthorizedJobs: async (_id: string, supplied: string) => supplied === token ? [job] : null,
    cancelQueued: async () => "cancelled" as const,
    ...overrides.repository,
  } as unknown as Pick<JobRepository, "findMedia" | "registerMedia" | "createBatch" | "failQueuedJobs" | "getAuthorizedJob" | "listAuthorizedJobs" | "cancelQueued">;
  const queued = new Map<string, string>();
  const queue: JobQueue = overrides.queue ?? {
    add: async (_name, data) => { queued.set(data.jobId, "waiting"); },
    getJob: async (id) => queued.has(id) ? { getState: async () => queued.get(id)!, remove: async () => { queued.delete(id); } } : null,
  };
  const app = buildApiServer({ repository, queue, logger: false, storageRoot: overrides.storageRoot, allowLocalStorage: true });
  servers.push(app);
  return { app, calls, queued };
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
