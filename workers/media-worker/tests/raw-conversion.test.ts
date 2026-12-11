import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { convertImage } from "../src/converters/image-converter.js";
import { MEDIA_CONFIG } from "../src/config.js";
import { inspectMedia } from "../src/media-inspector.js";
import { processBatch } from "../src/batch/index.js";
import { RAW_INPUT_FORMATS } from "../src/converters/raw-converter.js";
import { processQueuedJob } from "../src/queue-worker.js";
import type { JobRepository, WorkerJob } from "../src/job-repository.js";
import { LocalStorageProvider } from "@converse/storage";

const fixtureDirectory = process.env.RAW_TEST_FIXTURES_DIR ?? path.join(import.meta.dirname, "fixtures", "raw");
const fixtureNames: Record<string, string> = {
  cr2: "Canon-5D-Mark-IV.CR2",
  cr3: "Canon-EOS-R.CR3",
  nef: "Nikon-Z6.NEF",
  arw: "Sony-a7III.ARW",
  dng: "Ricoh-GR-III.DNG",
  raf: "Fujifilm-X-T4.RAF",
  orf: "OM-System-OM-1.ORF",
  rw2: "Panasonic-G9.RW2",
};
const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "converse-raw-tests-"));
const storageRoot = await mkdtemp(path.join(os.tmpdir(), "converse-raw-storage-"));
const workerTemporaryRoot = await mkdtemp(path.join(os.tmpdir(), "converse-raw-worker-"));
const decoderAvailable = spawnSync(MEDIA_CONFIG.rawDecoderPath, ["-h"], { windowsHide: true }).error === undefined;

after(async () => Promise.all([
  rm(temporaryDirectory, { recursive: true, force: true }),
  rm(storageRoot, { recursive: true, force: true }),
  rm(workerTemporaryRoot, { recursive: true, force: true }),
]));

for (const extension of RAW_INPUT_FORMATS) {
  const fixturePath = path.join(fixtureDirectory, fixtureNames[extension]!);
  test(`LibRaw converts ${extension.toUpperCase()} fixture to JPEG and PNG`, {
    skip: !existsSync(fixturePath) && `RAW fixture not present: ${fixturePath}`,
  }, async () => {
    const original = await readFile(fixturePath);
    const outputExtensions = extension === "cr2" ? ["jpg", "png", "webp"] : ["jpg", "png"];
    for (const outputExtension of outputExtensions) {
      const outputPath = path.join(temporaryDirectory, `${extension}-converted.${outputExtension}`);
      await convertImage({ inputPath: fixturePath, outputPath });
      const inspected = await inspectMedia(outputPath);
      assert.ok(inspected.streams.some((stream) =>
        stream.codec_type === "video" && Number(stream.width) > 0 && Number(stream.height) > 0,
      ));
      assert.ok((await stat(outputPath)).size > 0);
      assert.deepEqual(await readFile(fixturePath), original);
    }
  });
}

test("reports malformed RAW bytes as a failed worker item without creating output", {
  skip: !decoderAvailable && "LibRaw executable is not installed in this test environment.",
}, async () => {
  const inputPath = path.join(temporaryDirectory, "corrupt.NEF");
  const outputPath = path.join(temporaryDirectory, "corrupt.png");
  await writeFile(inputPath, Buffer.from("not a camera RAW file"));

  const result = await processBatch({
    items: [{ id: "corrupt-raw", inputPath, outputPath, mediaType: "image" }],
    concurrency: 1,
  });

  assert.equal(result.failedCount, 1);
  assert.match(result.items[0]?.errorMessage ?? "", /LibRaw could not decode this \.NEF file/);
  assert.equal(existsSync(outputPath), false);
});

const queueFixture = path.join(fixtureDirectory, fixtureNames.cr3!);
test("converts a RAW upload through the queued worker and persists a valid output", {
  skip: (!decoderAvailable || !existsSync(queueFixture)) && "LibRaw executable and CR3 fixture are required.",
}, async () => {
  const sourceFileId = "b6c83b1f-c44a-412a-9aa1-16a1e2847943";
  const queuedJob: WorkerJob = {
    id: "f181a240-a59a-4481-9a96-5bfe9896a364",
    batchId: "8158a989-e8f7-44f2-84cd-c8612ea92bc0",
    sourceFileId,
    outputFormat: "jpg",
    settings: {},
    status: "queued",
    mediaType: "image",
    sourceStorageKey: `uploads/${sourceFileId}.cr3`,
    originalName: "Canon-EOS-R.CR3",
  };
  const statuses: string[] = [];
  let output: { storageKey: string; fileName: string; mimeType: string; size: number } | undefined;
  const repository = {
    claimJob: async () => queuedJob,
    setStatus: async (_id: string, status: string) => { statuses.push(status); },
    addOutput: async (_id: string, value: typeof output) => { output = value; },
  } as unknown as JobRepository;
  const storage = new LocalStorageProvider(storageRoot);
  const original = await readFile(queueFixture);
  await storage.upload(queuedJob.sourceStorageKey, queueFixture, { contentType: "application/octet-stream" });

  await processQueuedJob(queuedJob.id, repository, storage, workerTemporaryRoot);

  assert.ok(statuses.includes("processing"));
  assert.ok(statuses.includes("completed"));
  assert.ok(output);
  assert.equal(output.fileName, "Canon-EOS-R.jpg");
  assert.ok((await inspectMedia(path.join(storageRoot, output.storageKey))).streams.some((stream) => stream.codec_type === "video"));
  assert.deepEqual(await readFile(queueFixture), original);
  assert.equal(await storage.exists(queuedJob.sourceStorageKey), true);
});
