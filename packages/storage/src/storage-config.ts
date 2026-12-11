import path from "node:path";
import { fileURLToPath } from "node:url";
import { LocalStorageProvider } from "./local-storage.js";
import { SupabaseStorageProvider } from "./supabase-storage.js";
import type { StorageProvider } from "./storage-provider.js";

export type StorageProviderKind = "local" | "supabase";

export interface StorageEnvironment {
  STORAGE_PROVIDER?: string;
  MEDIA_STORAGE_ROOT?: string;
  SUPABASE_S3_ENDPOINT?: string;
  SUPABASE_S3_REGION?: string;
  SUPABASE_S3_ACCESS_KEY_ID?: string;
  SUPABASE_S3_SECRET_ACCESS_KEY?: string;
  SUPABASE_S3_BUCKET_NAME?: string;
}

export interface ConfiguredStorageProvider {
  kind: StorageProviderKind;
  provider: StorageProvider;
}

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const defaultStorageRoot = path.resolve(repositoryRoot, "storage");

export function createStorageProvider(env: StorageEnvironment = process.env): ConfiguredStorageProvider {
  const selected = env.STORAGE_PROVIDER?.trim().toLowerCase() || "local";
  if (selected === "local") {
    const configuredRoot = env.MEDIA_STORAGE_ROOT?.trim();
    return {
      kind: "local",
      provider: new LocalStorageProvider(configuredRoot
        ? path.isAbsolute(configuredRoot) ? configuredRoot : path.resolve(repositoryRoot, configuredRoot)
        : defaultStorageRoot),
    };
  }
  if (selected === "supabase") {
    const required: Array<keyof StorageEnvironment> = [
      "SUPABASE_S3_ENDPOINT", "SUPABASE_S3_REGION", "SUPABASE_S3_ACCESS_KEY_ID",
      "SUPABASE_S3_SECRET_ACCESS_KEY", "SUPABASE_S3_BUCKET_NAME",
    ];
    const missing = required.filter((key) => !env[key]?.trim());
    if (missing.length) throw new Error(`STORAGE_PROVIDER=supabase requires ${missing.join(", ")}.`);
    return {
      kind: "supabase",
      provider: new SupabaseStorageProvider({
        endpoint: env.SUPABASE_S3_ENDPOINT!.trim(),
        region: env.SUPABASE_S3_REGION!.trim(),
        accessKeyId: env.SUPABASE_S3_ACCESS_KEY_ID!.trim(),
        secretAccessKey: env.SUPABASE_S3_SECRET_ACCESS_KEY!.trim(),
        bucketName: env.SUPABASE_S3_BUCKET_NAME!.trim(),
      }),
    };
  }
  throw new Error(`Unsupported STORAGE_PROVIDER "${selected}"; expected "local" or "supabase".`);
}

export async function closeStorageProvider(provider: StorageProvider): Promise<void> {
  await provider.close?.();
}
