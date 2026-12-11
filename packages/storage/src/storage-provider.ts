import type { Readable } from "node:stream";

export interface StorageObject {
  key: string;
  size: number;
  contentType?: string;
}

export interface UploadOptions {
  contentType?: string;
}

export interface SignedUrlOptions {
  expiresInSeconds?: number;
  contentType?: string;
  responseContentDisposition?: string;
}

export interface StorageProvider {
  upload(
    key: string,
    sourcePath: string,
    options?: UploadOptions,
  ): Promise<StorageObject>;

  download(key: string, destinationPath: string): Promise<void>;

  delete(key: string): Promise<void>;

  exists(key: string): Promise<boolean>;

  getObjectInfo?(key: string): Promise<StorageObject | null>;

  openReadStream?(key: string): Readable;

  getSignedUploadUrl?(
    key: string,
    options?: SignedUrlOptions,
  ): Promise<string>;

  getSignedDownloadUrl?(
    key: string,
    options?: SignedUrlOptions,
  ): Promise<string>;

  close?(): void | Promise<void>;
}
