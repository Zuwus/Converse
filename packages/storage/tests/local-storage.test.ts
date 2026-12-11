import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { LocalStorageProvider } from "../src/local-storage.js";

const TEST_KEY =
  "uploads/123e4567-e89b-42d3-a456-426614174000.txt";

const INVALID_KEY = "../outside.txt";

const testDirectories: string[] = [];

async function createTestStorage() {
  const root = await mkdtemp(
    path.join(os.tmpdir(), "converse-storage-test-"),
  );

  testDirectories.push(root);

  return {
    root,
    provider: new LocalStorageProvider(root),
  };
}

afterEach(async () => {
  await Promise.all(
    testDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("LocalStorageProvider", () => {
  it("uploads a file successfully", async () => {
    const { root, provider } = await createTestStorage();

    const source = path.join(root, "source.txt");
    await writeFile(source, "CONVERSE test file");

    const result = await provider.upload(TEST_KEY, source);

    assert.equal(result.key, TEST_KEY);
    assert.equal(result.size, 18);
    assert.equal(await provider.exists(TEST_KEY), true);
  });

  it("downloads a stored file", async () => {
    const { root, provider } = await createTestStorage();

    const source = path.join(root, "source.txt");
    const destination = path.join(root, "download", "result.txt");

    await writeFile(source, "Download verification");

    await provider.upload(TEST_KEY, source);
    await provider.download(TEST_KEY, destination);

    const contents = await readFile(destination, "utf8");

    assert.equal(contents, "Download verification");
  });

  it("rejects invalid storage keys", async () => {
    const { provider } = await createTestStorage();

    await assert.rejects(
      () => provider.exists(INVALID_KEY),
      /Invalid storage key/,
    );
  });

  it("rejects missing upload source files", async () => {
    const { root, provider } = await createTestStorage();

    const missingSource = path.join(root, "missing.txt");

    await assert.rejects(
      () => provider.upload(TEST_KEY, missingSource),
    );
  });

  it("does not overwrite an existing object", async () => {
    const { root, provider } = await createTestStorage();

    const firstSource = path.join(root, "first.txt");
    const secondSource = path.join(root, "second.txt");

    await writeFile(firstSource, "Original content");
    await writeFile(secondSource, "Replacement content");

    await provider.upload(TEST_KEY, firstSource);

    await assert.rejects(
      () => provider.upload(TEST_KEY, secondSource),
    );

    const storedPath = path.join(root, TEST_KEY);
    const contents = await readFile(storedPath, "utf8");

    assert.equal(contents, "Original content");
  });

  it("deletes a stored file", async () => {
    const { root, provider } = await createTestStorage();

    const source = path.join(root, "source.txt");
    await writeFile(source, "Delete me");

    await provider.upload(TEST_KEY, source);
    await provider.delete(TEST_KEY);

    assert.equal(await provider.exists(TEST_KEY), false);
  });

  it("returns false for a missing object", async () => {
    const { provider } = await createTestStorage();

    assert.equal(await provider.exists(TEST_KEY), false);
  });

  it("reports object metadata and exposes a safe read stream", async () => {
    const { root, provider } = await createTestStorage();
    const source = path.join(root, "source.txt");
    await writeFile(source, "metadata");
    await provider.upload(TEST_KEY, source);

    assert.deepEqual(await provider.getObjectInfo(TEST_KEY), { key: TEST_KEY, size: 8 });
    const chunks: Buffer[] = [];
    for await (const chunk of provider.openReadStream!(TEST_KEY)) chunks.push(Buffer.from(chunk));
    assert.equal(Buffer.concat(chunks).toString("utf8"), "metadata");
  });
});
