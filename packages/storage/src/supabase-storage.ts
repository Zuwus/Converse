
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import {
  createReadStream,
  type ReadStream,
} from "node:fs";

import {
  open,
  stat,
  unlink,
} from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import type {
  StorageObject,
  StorageProvider,
  UploadOptions,
  SignedUrlOptions,
} from "./storage-provider.js";

import { isValidStorageKey } from "./storage-key.js";

export interface SupabaseStorageProviderOptions {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

export class SupabaseStorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucketName: string;

  constructor(
    options: SupabaseStorageProviderOptions,
    client?: S3Client,
  ) {
    if (
      !options.endpoint ||
      !options.region ||
      !options.accessKeyId ||
      !options.secretAccessKey ||
      !options.bucketName
    ) {
      throw new Error("Missing Supabase Storage S3 configuration.");
    }

    let endpoint: URL;
    try {
      endpoint = new URL(options.endpoint);
    } catch {
      throw new Error("Supabase Storage S3 endpoint must be an absolute HTTP(S) URL.");
    }
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new Error("Supabase Storage S3 endpoint must be an absolute HTTP(S) URL without credentials, query, or fragment.");
    }

    this.bucketName = options.bucketName;

    this.client =
      client ??
      new S3Client({
        region: options.region,
        endpoint: options.endpoint.replace(/\/+$/, ""),
        forcePathStyle: true,
        credentials: {
          accessKeyId: options.accessKeyId,
          secretAccessKey: options.secretAccessKey,
        },
      });
  }

  private validateKey(key: string): void {
    if (!isValidStorageKey(key)) {
      throw new Error("Invalid storage key.");
    }
  }

  private getExpiration(options?: SignedUrlOptions): number {
    const expiresInSeconds = options?.expiresInSeconds ?? 900;

    if (
      !Number.isInteger(expiresInSeconds) ||
      expiresInSeconds < 1 ||
      expiresInSeconds > 3600
    ) {
      throw new Error(
        "Signed URL expiration must be between 1 and 3600 seconds.",
      );
    }

    return expiresInSeconds;
  }

  async upload(
    key: string,
    sourcePath: string,
    options: UploadOptions = {},
  ): Promise<StorageObject> {
    this.validateKey(key);

    const sourceStats = await stat(sourcePath);

    if (!sourceStats.isFile()) {
      throw new Error("Upload source must be a regular file.");
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: createReadStream(sourcePath) as ReadStream,
        ContentLength: sourceStats.size,
        ContentType: options.contentType,
        IfNoneMatch: "*",
      }),
    );

    return {
      key,
      size: sourceStats.size,
      contentType: options.contentType,
    };
  }

  async download(
    key: string,
    destinationPath: string,
  ): Promise<void> {
    this.validateKey(key);

    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      }),
    );

    if (!response.Body) {
      throw new Error("Supabase Storage returned an empty object body.");
    }

    await mkdir(path.dirname(destinationPath), { recursive: true });
    const destination = await open(destinationPath, "wx");

    try {
      await pipeline(
        response.Body as Readable,
        destination.createWriteStream(),
      );
    } catch (error) {
      await destination.close().catch(() => undefined);
      await unlink(destinationPath).catch(() => undefined);
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    this.validateKey(key);

    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      }),
    );
  }

  async exists(key: string): Promise<boolean> {
    this.validateKey(key);

    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucketName,
          Key: key,
        }),
      );

      return true;
    } catch (error) {
      const responseError = error as {
        name?: string;
        $metadata?: {
          httpStatusCode?: number;
        };
      };

      if (
        responseError.name === "NotFound" ||
        responseError.name === "NoSuchKey" ||
        responseError.$metadata?.httpStatusCode === 404
      ) {
        return false;
      }

      throw error;
    }
  }

  async getObjectInfo(key: string): Promise<StorageObject | null> {
    this.validateKey(key);
    try {
      const result = await this.client.send(new HeadObjectCommand({ Bucket: this.bucketName, Key: key }));
      if (result.ContentLength === undefined) throw new Error("Supabase Storage object metadata did not include its size.");
      return { key, size: result.ContentLength, contentType: result.ContentType };
    } catch (error) {
      const responseError = error as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (responseError.name === "NotFound" || responseError.name === "NoSuchKey" || responseError.$metadata?.httpStatusCode === 404) return null;
      throw error;
    }
  }

  async getSignedUploadUrl(
    key: string,
    options: SignedUrlOptions = {},
  ): Promise<string> {
    this.validateKey(key);

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: options.contentType,
      IfNoneMatch: "*",
    });

    return getSignedUrl(this.client, command, {
      expiresIn: this.getExpiration(options),
    });
  }

  async getSignedDownloadUrl(
    key: string,
    options: SignedUrlOptions = {},
  ): Promise<string> {
    this.validateKey(key);

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ResponseContentDisposition: options.responseContentDisposition,
    });

    return getSignedUrl(this.client, command, {
      expiresIn: this.getExpiration(options),
    });
  }

  close(): void {
    this.client.destroy();
  }
}
