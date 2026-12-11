import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  SupabaseStorageProvider,
} from "../src/supabase-storage.js";

const TEST_KEY =
  "uploads/123e4567-e89b-42d3-a456-426614174000.txt";

const INVALID_KEY = "../outside.txt";

const providers: SupabaseStorageProvider[] = [];

function createProvider() {
  const provider = new SupabaseStorageProvider({
    endpoint: "https://project-ref.storage.supabase.co/storage/v1/s3",
    region: "us-east-1",
    accessKeyId: "test-access-key",
    secretAccessKey: "test-secret-key",
    bucketName: "test-bucket",
  });

  providers.push(provider);

  return provider;
}

afterEach(() => {
  for (const provider of providers.splice(0)) {
    provider.close();
  }
});

describe("SupabaseStorageProvider", () => {
  it("rejects missing configuration", () => {
    assert.throws(
      () =>
        new SupabaseStorageProvider({
          endpoint: "",
          region: "us-east-1",
          accessKeyId: "test-key",
          secretAccessKey: "test-secret",
          bucketName: "test-bucket",
        }),
      /Missing Supabase Storage S3 configuration/,
    );
  });

  it("rejects a non-HTTP S3 endpoint", () => {
    assert.throws(
      () => new SupabaseStorageProvider({
        endpoint: "ftp://storage.example/s3",
        region: "us-east-1",
        accessKeyId: "test-key",
        secretAccessKey: "test-secret",
        bucketName: "test-bucket",
      }),
      /absolute HTTP\(S\) URL/,
    );
  });

  it("rejects invalid storage keys", async () => {
    const provider = createProvider();

    await assert.rejects(
      () => provider.upload(INVALID_KEY, "missing.txt"),
      /Invalid storage key/,
    );

    await assert.rejects(
      () => provider.download(INVALID_KEY, "output.txt"),
      /Invalid storage key/,
    );

    await assert.rejects(
      () => provider.delete(INVALID_KEY),
      /Invalid storage key/,
    );

    await assert.rejects(
      () => provider.exists(INVALID_KEY),
      /Invalid storage key/,
    );
  });

  it("rejects invalid signed upload URL expiration", async () => {
    const provider = createProvider();

    await assert.rejects(
      () =>
        provider.getSignedUploadUrl(TEST_KEY, {
          expiresInSeconds: 0,
        }),
      /Signed URL expiration must be between 1 and 3600 seconds/,
    );
  });

  it("rejects signed upload URL expiration above one hour", async () => {
    const provider = createProvider();

    await assert.rejects(
      () =>
        provider.getSignedUploadUrl(TEST_KEY, {
          expiresInSeconds: 3601,
        }),
      /Signed URL expiration must be between 1 and 3600 seconds/,
    );
  });

  it("rejects non-integer signed URL expiration", async () => {
    const provider = createProvider();

    await assert.rejects(
      () =>
        provider.getSignedDownloadUrl(TEST_KEY, {
          expiresInSeconds: 10.5,
        }),
      /Signed URL expiration must be between 1 and 3600 seconds/,
    );
  });

  it("accepts the default signed URL expiration setting", async () => {
    const provider = createProvider();

    // This checks expiration validation only.
    // It does not contact Supabase.
    const invalidProvider = provider as unknown as {
      getExpiration(options?: { expiresInSeconds?: number }): number;
    };

    assert.equal(invalidProvider.getExpiration(), 900);
  });
});
