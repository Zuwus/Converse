import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { after, before, test } from "node:test";
import type { JobRepository, WorkerJob } from "../src/job-repository.js";
import { processQueuedJob } from "../src/queue-worker.js";
import { LocalStorageProvider } from "@converse/storage";

const exec = promisify(execFile);
const storageRoot = await mkdtemp(path.join(os.tmpdir(), "converse-worker-storage-"));
const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "converse-worker-temp-"));
const storage = new LocalStorageProvider(storageRoot);
const jobId = "f181a240-a59a-4481-9a96-5bfe9896a364";
const sourceId = "b6c83b1f-c44a-412a-9aa1-16a1e2847943";
const job: WorkerJob = {
  id: jobId, batchId: "8158a989-e8f7-44f2-84cd-c8612ea92bc0", sourceFileId: sourceId,
  outputFormat: "jpg", settings: {}, status: "queued", mediaType: "image",
  sourceStorageKey: `uploads/${sourceId}.png`, originalName: "fixture.png",
};
const statuses: string[] = [];
let outputCount = 0;
let failOneStatusWrite = false;
let failOneOutputWrite = false;
const uploadedOutputKeys: string[] = [];

const repository = {
  claimJob: async () => ({ ...job }),
  setStatus: async (_id: string, status: string) => {
    if (failOneStatusWrite) { failOneStatusWrite = false; throw new Error("temporary database failure"); }
    statuses.push(status);
  },
  addOutput: async (_id: string, output: { storageKey: string }) => {
    uploadedOutputKeys.push(output.storageKey);
    if (failOneOutputWrite) { failOneOutputWrite = false; throw new Error("temporary output metadata failure"); }
    outputCount += 1;
  },
} as unknown as JobRepository;

before(async () => {
  const input = path.join(storageRoot, "fixture.png");
  await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=blue:s=32x32:d=0.1", "-frames:v", "1", input]);
  await storage.upload(job.sourceStorageKey, input, { contentType: "image/png" });
});

after(async () => {
  await Promise.all([
    rm(storageRoot, { recursive: true, force: true }),
    rm(temporaryRoot, { recursive: true, force: true }),
  ]);
});

test("processes a queued job using the existing converter and persists the output", async () => {
  await processQueuedJob(jobId, repository, storage, temporaryRoot);
  assert.ok(statuses.includes("inspecting"));
  assert.ok(statuses.includes("processing"));
  assert.ok(statuses.includes("completed"));
  assert.equal(outputCount, 1);
  assert.equal(uploadedOutputKeys.length, 1);
  assert.ok((await readFile(path.join(storageRoot, uploadedOutputKeys[0]!))).length > 0);
});

test("retries after a database failure without deleting an earlier uploaded output", async () => {
  const previousOutputCount = outputCount;
  failOneStatusWrite = true;
  await assert.rejects(processQueuedJob(jobId, repository, storage, temporaryRoot), /temporary database failure/);
  await processQueuedJob(jobId, repository, storage, temporaryRoot);
  const oldOutputKey = uploadedOutputKeys.at(-1)!;
  failOneOutputWrite = true;
  await assert.rejects(processQueuedJob(jobId, repository, storage, temporaryRoot), /temporary output metadata failure/);
  const orphanedKey = uploadedOutputKeys.at(-1)!;
  await processQueuedJob(jobId, repository, storage, temporaryRoot);
  assert.notEqual(orphanedKey, uploadedOutputKeys.at(-1));
  assert.equal(await storage.exists(orphanedKey), true);
  assert.equal(await storage.exists(oldOutputKey), true);
  assert.equal(outputCount, previousOutputCount + 2);
  assert.ok(statuses.includes("completed"));
});

test("records invalid source data as a failed conversion without terminating the worker", async () => {
  const failingJob = { ...job, id: "f881a240-a59a-4481-9a96-5bfe9896a364", sourceStorageKey: "uploads/00000000-0000-4000-8000-000000000001.png" };
  const failingRepository = {
    claimJob: async () => failingJob,
    setStatus: async (_id: string, status: string) => { statuses.push(status); },
    addOutput: async () => assert.fail("failed conversions must not create outputs"),
  } as unknown as JobRepository;
  const invalidFile = path.join(storageRoot, "invalid-image.txt");
  await writeFile(invalidFile, "not an image");
  await storage.upload(failingJob.sourceStorageKey, invalidFile);
  await processQueuedJob(failingJob.id, failingRepository, storage, temporaryRoot);
  assert.ok(statuses.includes("failed"));
});
