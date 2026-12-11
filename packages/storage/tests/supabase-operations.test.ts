import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import {
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";

import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

import { SupabaseStorageProvider } from "../src/supabase-storage.js";

const TEST_KEY =
  "uploads/123e4567-e89b-42d3-a456-426614174000.txt";

const CONFIG = {
  endpoint: "https://project-ref.storage.supabase.co/storage/v1/s3",
  region: "us-east-1",
  accessKeyId: "test-access-key",
  secretAccessKey: "test-secret-key",
  bucketName: "test-bucket",
};

const providers: SupabaseStorageProvider[] = [];
const temporaryDirectories: string[] = [];

type S3Command =
  | DeleteObjectCommand
  | GetObjectCommand
  | HeadObjectCommand
  | PutObjectCommand;

type MockHandler = (
  command: S3Command,
) => Promise<unknown>;

function createMockClient(handler: MockHandler): S3Client {
  return {
    send: handler,
    destroy: () => {},
  } as unknown as S3Client;
}

function createProvider(handler: MockHandler) {
  const provider = new SupabaseStorageProvider(
    CONFIG,
    createMockClient(handler),
  );

  providers.push(provider);

  return provider;
}

async function createTemporaryDirectory() {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "converse-supabase-test-"),
  );

  temporaryDirectories.push(directory);

  return directory;
}

afterEach(async () => {
  for (const provider of providers.splice(0)) {
    provider.close();
  }

  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("SupabaseStorageProvider operations", () => {
  it("uploads a file using PutObjectCommand", async () => {
    const directory = await createTemporaryDirectory();
    const sourcePath = path.join(directory, "source.txt");

    await writeFile(sourcePath, "CONVERSE Supabase upload test");

    let commandReceived = false;

    const provider = createProvider(async (command) => {
      assert.ok(command instanceof PutObjectCommand);

      const input = command.input;

      assert.equal(input.Bucket, CONFIG.bucketName);
      assert.equal(input.Key, TEST_KEY);
      assert.equal(input.ContentType, "text/plain");
      assert.equal(input.ContentLength, Buffer.byteLength("CONVERSE Supabase upload test"));
      assert.equal(input.IfNoneMatch, "*");

      commandReceived = true;

      return {};
    });

    const result = await provider.upload(
      TEST_KEY,
      sourcePath,
      { contentType: "text/plain" },
    );

    assert.equal(commandReceived, true);
    assert.equal(result.key, TEST_KEY);
    assert.equal(result.size, Buffer.byteLength("CONVERSE Supabase upload test"));
    assert.equal(result.contentType, "text/plain");
  });

  it("downloads a file using GetObjectCommand", async () => {
    const directory = await createTemporaryDirectory();
    const destination = path.join(directory, "download.txt");

    const provider = createProvider(async (command) => {
      assert.ok(command instanceof GetObjectCommand);
      assert.equal(command.input.Bucket, CONFIG.bucketName);
      assert.equal(command.input.Key, TEST_KEY);

      return {
        Body: Readable.from([
          Buffer.from("Downloaded from Supabase Storage"),
        ]),
      };
    });

    await provider.download(TEST_KEY, destination);

    const contents = await readFile(destination, "utf8");

    assert.equal(contents, "Downloaded from Supabase Storage");
  });

  it("rejects downloads when Supabase Storage returns an empty body", async () => {
    const directory = await createTemporaryDirectory();
    const destination = path.join(directory, "empty.txt");

    const provider = createProvider(async () => ({
      Body: undefined,
    }));

    await assert.rejects(
      () => provider.download(TEST_KEY, destination),
      /Supabase Storage returned an empty object body/,
    );
  });

  it("deletes an object using DeleteObjectCommand", async () => {
    let commandReceived = false;

    const provider = createProvider(async (command) => {
      assert.ok(command instanceof DeleteObjectCommand);
      assert.equal(command.input.Bucket, CONFIG.bucketName);
      assert.equal(command.input.Key, TEST_KEY);

      commandReceived = true;

      return {};
    });

    await provider.delete(TEST_KEY);

    assert.equal(commandReceived, true);
  });

  it("returns true when an object exists", async () => {
    const provider = createProvider(async (command) => {
      assert.ok(command instanceof HeadObjectCommand);

      return {
        ContentLength: 100,
      };
    });

    const result = await provider.exists(TEST_KEY);

    assert.equal(result, true);
  });

  it("reads the stored size and content type", async () => {
    const provider = createProvider(async (command) => {
      assert.ok(command instanceof HeadObjectCommand);
      return { ContentLength: 42, ContentType: "image/png" };
    });
    assert.deepEqual(await provider.getObjectInfo(TEST_KEY), {
      key: TEST_KEY, size: 42, contentType: "image/png",
    });
  });

  it("returns false when an object does not exist", async () => {
    const provider = createProvider(async () => {
      const error = new Error("Object not found");
      error.name = "NotFound";

      throw error;
    });

    const result = await provider.exists(TEST_KEY);

    assert.equal(result, false);
  });

  it("does not hide unexpected Supabase Storage errors", async () => {
    const provider = createProvider(async () => {
      throw new Error("Supabase Storage unavailable");
    });

    await assert.rejects(
      () => provider.exists(TEST_KEY),
      /Supabase Storage unavailable/,
    );
  });

  it("generates a signed upload URL", async () => {
    const provider = new SupabaseStorageProvider(CONFIG);
    providers.push(provider);

    const url = await provider.getSignedUploadUrl(
      TEST_KEY,
      {
        expiresInSeconds: 600,
        contentType: "text/plain",
      },
    );

    const parsed = new URL(url);

    assert.equal(parsed.protocol, "https:");
    assert.equal(parsed.hostname, "project-ref.storage.supabase.co");
    assert.match(parsed.pathname, /^\/storage\/v1\/s3\/test-bucket\//);
    assert.equal(parsed.searchParams.get("X-Amz-Expires"), "600");
    assert.ok(parsed.searchParams.has("X-Amz-Signature"));
    assert.match(parsed.searchParams.get("X-Amz-SignedHeaders") ?? "", /if-none-match/);
    assert.match(decodeURIComponent(parsed.searchParams.get("X-Amz-Credential") ?? ""), /\/us-east-1\/s3\/aws4_request$/);
  });

  it("generates a signed download URL", async () => {
    const provider = new SupabaseStorageProvider(CONFIG);
    providers.push(provider);

    const url = await provider.getSignedDownloadUrl(
      TEST_KEY,
      {
        expiresInSeconds: 300,
        responseContentDisposition: "attachment; filename*=UTF-8''result.jpg",
      },
    );

    const parsed = new URL(url);

    assert.equal(parsed.protocol, "https:");
    assert.equal(parsed.hostname, "project-ref.storage.supabase.co");
    assert.match(parsed.pathname, /^\/storage\/v1\/s3\/test-bucket\//);
    assert.equal(parsed.searchParams.get("X-Amz-Expires"), "300");
    assert.ok(parsed.searchParams.has("X-Amz-Signature"));
    assert.match(parsed.searchParams.get("response-content-disposition") ?? "", /attachment/);
  });
});
