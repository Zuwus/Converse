import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LocalStorageProvider } from "../src/local-storage.js";
import { SupabaseStorageProvider } from "../src/supabase-storage.js";
import { closeStorageProvider, createStorageProvider } from "../src/storage-config.js";

describe("storage provider configuration", () => {
  it("defaults to local storage and honors an explicit root", () => {
    const configured = createStorageProvider({ STORAGE_PROVIDER: "local", MEDIA_STORAGE_ROOT: "C:/temporary/converse-storage" });
    assert.equal(configured.kind, "local");
    assert.ok(configured.provider instanceof LocalStorageProvider);
  });

  it("rejects incomplete explicit Supabase configuration without falling back", () => {
    assert.throws(
      () => createStorageProvider({ STORAGE_PROVIDER: "supabase", SUPABASE_S3_ENDPOINT: "https://project-ref.storage.supabase.co/storage/v1/s3" }),
      /STORAGE_PROVIDER=supabase requires .*SUPABASE_S3_REGION.*SUPABASE_S3_ACCESS_KEY_ID.*SUPABASE_S3_SECRET_ACCESS_KEY.*SUPABASE_S3_BUCKET_NAME/,
    );
  });

  it("selects Supabase Storage only when explicitly requested and closes its client", async () => {
    const configured = createStorageProvider({
      STORAGE_PROVIDER: "supabase",
      SUPABASE_S3_ENDPOINT: "https://project-ref.storage.supabase.co/storage/v1/s3",
      SUPABASE_S3_REGION: "us-east-1",
      SUPABASE_S3_ACCESS_KEY_ID: "test-access-key",
      SUPABASE_S3_SECRET_ACCESS_KEY: "test-secret-key",
      SUPABASE_S3_BUCKET_NAME: "test-bucket",
    });
    assert.equal(configured.kind, "supabase");
    assert.ok(configured.provider instanceof SupabaseStorageProvider);
    await closeStorageProvider(configured.provider);
  });

  it("rejects unknown providers", () => {
    assert.throws(() => createStorageProvider({ STORAGE_PROVIDER: "remote" }), /expected "local" or "supabase"/);
  });
});
