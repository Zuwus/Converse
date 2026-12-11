import {
  createReadStream,
} from "node:fs";

import {
  access,
  mkdir,
  open,
  stat,
  unlink,
} from "node:fs/promises";

import path from "node:path";
import { pipeline } from "node:stream/promises";

import type {
  StorageObject,
  StorageProvider,
  UploadOptions,
} from "./storage-provider.js";

import { isValidStorageKey } from "./storage-key.js";

export class LocalStorageProvider implements StorageProvider {
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  private resolveKey(key: string): string {
    if (!isValidStorageKey(key)) {
      throw new Error("Invalid storage key.");
    }

    const resolved = path.resolve(this.root, key);

    if (!resolved.startsWith(`${this.root}${path.sep}`)) {
      throw new Error("Storage key escaped the configured root.");
    }

    return resolved;
  }

  async upload(
    key: string,
    sourcePath: string,
    options: UploadOptions = {},
  ): Promise<StorageObject> {
    const destination = this.resolveKey(key);
    const sourceStats = await stat(sourcePath);

    if (!sourceStats.isFile()) {
      throw new Error("Upload source must be a regular file.");
    }

    await mkdir(path.dirname(destination), {
      recursive: true,
    });

    // wx ensures we never overwrite an existing object.
    // If this fails, we must not delete the existing destination.
    const destinationHandle = await open(destination, "wx");

    try {
      await pipeline(
        createReadStream(sourcePath),
        destinationHandle.createWriteStream(),
      );
    } catch (error) {
      await destinationHandle.close().catch(() => undefined);
      await unlink(destination).catch(() => undefined);
      throw error;
    }

    const destinationStats = await stat(destination);

    return {
      key,
      size: destinationStats.size,
      contentType: options.contentType,
    };
  }

  async download(
    key: string,
    destinationPath: string,
  ): Promise<void> {
    const source = this.resolveKey(key);
    const destination = path.resolve(destinationPath);

    await mkdir(path.dirname(destination), {
      recursive: true,
    });

    // Avoid overwriting files that already exist.
    const destinationHandle = await open(destination, "wx");

    try {
      await pipeline(
        createReadStream(source),
        destinationHandle.createWriteStream(),
      );
    } catch (error) {
      await destinationHandle.close().catch(() => undefined);
      await unlink(destination).catch(() => undefined);
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.resolveKey(key);

    try {
      await unlink(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  async exists(key: string): Promise<boolean> {
    const target = this.resolveKey(key);

    try {
      await access(target);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }

      throw error;
    }
  }

  async getObjectInfo(key: string): Promise<StorageObject | null> {
    const target = this.resolveKey(key);
    try {
      const details = await stat(target);
      if (!details.isFile()) return null;
      return { key, size: details.size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  openReadStream(key: string) {
    return createReadStream(this.resolveKey(key));
  }
}
