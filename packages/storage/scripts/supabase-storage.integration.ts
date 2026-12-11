import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeStorageProvider, createStorageProvider } from "../src/storage-config.js";

type Result = { check: string; status: "PASS" | "FAIL"; detail: string };
type SafeError = {
  code?: unknown;
  name?: unknown;
  $metadata?: { httpStatusCode?: unknown };
  status?: unknown;
};

const results: Result[] = [];
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../../..");
const requiredVariables = [
  "SUPABASE_S3_ENDPOINT",
  "SUPABASE_S3_REGION",
  "SUPABASE_S3_ACCESS_KEY_ID",
  "SUPABASE_S3_SECRET_ACCESS_KEY",
  "SUPABASE_S3_BUCKET_NAME",
] as const;

function pass(check: string, detail: string): void {
  results.push({ check, status: "PASS", detail });
}

function fail(check: string, detail: string): void {
  results.push({ check, status: "FAIL", detail });
}

function sanitizedError(error: unknown): string {
  const value = (error && typeof error === "object" ? error : {}) as SafeError;
  const details: string[] = [];
  if (typeof value.code === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value.code)) details.push(`code ${value.code}`);
  const status = value.$metadata?.httpStatusCode ?? value.status;
  if (typeof status === "number" && Number.isInteger(status)) details.push(`HTTP ${status}`);
  if (details.length === 0 && typeof value.name === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value.name)) details.push(value.name);
  return details.length ? `Request failed (${details.join(", ")}).` : "Request failed; provider details were omitted.";
}

async function main(): Promise<void> {
  currentCheck = "Load root .env.local";
  const apiRequire = createRequire(path.join(repositoryRoot, "apps/api/package.json"));
  const dotenv = apiRequire("dotenv") as { config(options: object): { error?: unknown } };
  const envFile = path.join(repositoryRoot, ".env.local");
  const loaded = dotenv.config({ path: envFile, override: true, quiet: true });
  if (loaded.error) throw new Error("Could not load the repository root .env.local file.");
  pass("Root environment loaded", "Loaded root .env.local; values were not displayed.");

  currentCheck = "Validate Supabase settings";
  const missing = requiredVariables.filter((name) => !process.env[name]?.trim());
  if (missing.length) throw new Error(`Missing required settings: ${missing.join(", ")}.`);
  if (process.env.SUPABASE_S3_BUCKET_NAME !== "converse-media") {
    throw new Error("Configured Supabase bucket does not match the required converse-media bucket.");
  }

  currentCheck = "Create Supabase provider";
  // Select the existing Supabase provider for this one-shot test only. This does
  // not modify .env.local or change API, worker, or deployment configuration.
  const configured = createStorageProvider({ ...process.env, STORAGE_PROVIDER: "supabase" });
  if (configured.kind !== "supabase") throw new Error("Storage factory did not create the Supabase provider.");
  provider = configured.provider;
  pass("Provider configuration", "Existing Supabase provider configured for converse-media.");

  currentCheck = "Create temporary test directory";
  temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "converse-supabase-integration-"));
  const runId = randomUUID();
  objectKey = `uploads/${runId}.txt`;
  currentCheck = "Check UUID object key is unused";
  const existing = await provider.getObjectInfo?.(objectKey);
  if (existing !== null && existing !== undefined) {
    objectKey = undefined;
    throw new Error("Generated test object key unexpectedly already exists; no upload was attempted.");
  }
  if (!provider.getObjectInfo) throw new Error("Storage provider cannot check object metadata.");
  pass("Unique object precheck", "The generated UUID object key was absent before upload.");

  content = Buffer.from(`CONVERSE Supabase Storage integration check ${runId}\n`, "utf8");
  const contentType = "text/plain";
  currentCheck = "Generate signed upload URL";
  const signedUrl = await provider.getSignedUploadUrl?.(objectKey, { expiresInSeconds: 300, contentType });
  if (!signedUrl) throw new Error("Provider did not return a signed upload URL.");
  pass(currentCheck, "Generated a short-lived URL without displaying it.");

  currentCheck = "Signed PUT with If-None-Match";
  uploadAttempted = true;
  const response = await fetch(signedUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType, "If-None-Match": "*" },
    body: content,
  });
  await response.body?.cancel();
  if (!response.ok) {
    const error = new Error("Supabase rejected the signed PUT.") as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  pass(currentCheck, `Supabase accepted the signed PUT (HTTP ${response.status}).`);

  currentCheck = "Object existence, size, and content type";
  const info = await provider.getObjectInfo(objectKey);
  if (!info) throw new Error("Uploaded object was not found by HeadObject.");
  if (info.size !== content.length || info.contentType?.toLowerCase() !== contentType) {
    throw new Error("HeadObject metadata did not match the test payload.");
  }
  pass(currentCheck, "HeadObject reports the expected byte count and content type.");

  currentCheck = "Download and content comparison";
  const destination = path.join(temporaryDirectory, "download.txt");
  await provider.download(objectKey, destination);
  const downloaded = await readFile(destination);
  if (!downloaded.equals(content)) throw new Error("Downloaded bytes did not match the original payload.");
  pass(currentCheck, "Downloaded bytes exactly match the uploaded payload.");
} 

let provider: ReturnType<typeof createStorageProvider>["provider"] | undefined;
let temporaryDirectory: string | undefined;
let objectKey: string | undefined;
let content = Buffer.alloc(0);
let uploadAttempted = false;
let currentCheck = "Initialize integration test";

try {
  await main();
} catch (error) {
  fail(currentCheck, sanitizedError(error));
} finally {
  if (provider && objectKey && uploadAttempted) {
    try {
      const currentObject = await provider.getObjectInfo?.(objectKey);
      if (currentObject) {
        if (!temporaryDirectory) throw new Error("Temporary directory is unavailable for ownership verification.");
        const ownershipCheckPath = path.join(temporaryDirectory, "cleanup-ownership-check.txt");
        await provider.download(objectKey, ownershipCheckPath);
        const storedBytes = await readFile(ownershipCheckPath);
        if (!storedBytes.equals(content)) {
          throw new Error("Object bytes do not match this run; refusing to delete it.");
        }
        await provider.delete(objectKey);
      }
      const remains = await provider.exists(objectKey);
      if (remains) throw new Error("Test object remains after deletion.");
      pass("Delete test object and verify cleanup", "The UUID-scoped test object is absent.");
    } catch (error) {
      fail("Delete test object and verify cleanup", sanitizedError(error));
    }
  } else {
    pass("Delete test object and verify cleanup", "No object upload was attempted; nothing was created to delete.");
  }

  if (provider) await closeStorageProvider(provider).catch((error: unknown) => fail("Close provider", sanitizedError(error)));
  if (temporaryDirectory) {
    try {
      await rm(temporaryDirectory, { recursive: true, force: true });
      pass("Remove temporary local files", "Temporary test files were removed.");
    } catch (error) {
      fail("Remove temporary local files", sanitizedError(error));
    }
  }
}

for (const result of results) console.log(`${result.status} ${result.check}: ${result.detail}`);
console.log(`Credentials exposed: NO`);
if (results.some((result) => result.status === "FAIL")) process.exitCode = 1;
