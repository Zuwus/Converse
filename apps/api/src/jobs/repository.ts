import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { JobSubmissionItem, ProcessingStatus } from "@converse/shared";

export interface StoredMediaFile {
  id: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  mediaType: "image" | "audio" | "video";
  size: number;
}

export interface PendingUpload extends StoredMediaFile {
  uploadStatus: "pending" | "ready";
}

export interface StoredJob extends Record<string, unknown> {
  id: string;
  batchId: string;
  sourceFileId: string;
  mediaType: "image" | "audio" | "video";
  sourceStorageKey: string;
  originalName: string;
  outputFormat: string;
  settings: Record<string, unknown>;
  status: ProcessingStatus;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function inTransaction<T>(pool: Pool, callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = await callback(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export class JobRepository {
  constructor(private readonly pool: Pool) {}

  async registerMedia(media: StoredMediaFile): Promise<Omit<StoredMediaFile, "storageKey">> {
    await this.pool.query(
      `INSERT INTO media_files (id, original_name, storage_key, mime_type, media_type, file_size)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [media.id, media.originalName, media.storageKey, media.mimeType, media.mediaType, media.size],
    );
    return { id: media.id, originalName: media.originalName, mimeType: media.mimeType,
      mediaType: media.mediaType, size: media.size };
  }

  async createPendingUpload(media: StoredMediaFile, token: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO media_files (id, original_name, storage_key, mime_type, media_type, file_size,
         upload_status, upload_token_hash, upload_token_expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,NOW() + INTERVAL '10 minutes')`,
      [media.id, media.originalName, media.storageKey, media.mimeType, media.mediaType, media.size, hashToken(token)],
    );
  }

  async getUploadForCompletion(id: string, token: string): Promise<PendingUpload | null> {
    const result = await this.pool.query(
      `SELECT id, original_name, storage_key, mime_type, media_type, file_size, upload_status
       FROM media_files WHERE id=$1 AND upload_token_hash=$2
         AND (upload_status='ready' OR (upload_status='pending' AND upload_token_expires_at > NOW()))`,
      [id, hashToken(token)],
    );
    const row = result.rows[0];
    if (!row) return null;
    return { id: row.id, originalName: row.original_name, storageKey: row.storage_key,
      mimeType: row.mime_type, mediaType: row.media_type, size: Number(row.file_size), uploadStatus: row.upload_status };
  }

  async completePendingUpload(id: string, token: string): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE media_files SET upload_status='ready', upload_token_expires_at=NULL
       WHERE id=$1 AND upload_token_hash=$2 AND upload_status='pending' AND upload_token_expires_at > NOW()`,
      [id, hashToken(token)],
    );
    return Boolean(result.rowCount);
  }

  async failPendingUpload(id: string, token: string): Promise<void> {
    await this.pool.query(
      `UPDATE media_files SET upload_status='failed', upload_token_expires_at=NULL
       WHERE id=$1 AND upload_token_hash=$2 AND upload_status='pending'`,
      [id, hashToken(token)],
    );
  }

  async findMedia(id: string): Promise<StoredMediaFile | null> {
    const result = await this.pool.query(
      `SELECT id, original_name, storage_key, mime_type, media_type, file_size
       FROM media_files WHERE id = $1 AND upload_status='ready'`, [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return { id: row.id, originalName: row.original_name, storageKey: row.storage_key,
      mimeType: row.mime_type, mediaType: row.media_type, size: Number(row.file_size) };
  }

  async createBatch(items: JobSubmissionItem[]): Promise<{ batchId: string; token: string; jobIds: string[] }> {
    const batchId = randomUUID();
    const token = randomUUID() + randomUUID();
    const tokenHash = hashToken(token);
    const jobIds = items.map(() => randomUUID());
    await inTransaction(this.pool, async (client) => {
      await client.query(
        `INSERT INTO processing_batches (id, status, total_files, access_token_hash)
         VALUES ($1, 'queued', $2, $3)`, [batchId, items.length, tokenHash],
      );
      for (const [index, item] of items.entries()) {
        const media = await client.query("SELECT media_type FROM media_files WHERE id = $1", [item.sourceFileId]);
        if (!media.rows[0]) throw new Error(`Source file ${item.sourceFileId} was not found.`);
        const mediaType = media.rows[0].media_type as string;
        await client.query(
          `INSERT INTO processing_jobs (id, batch_id, source_file_id, operation, output_format, settings, status)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'queued')`,
          [jobIds[index], batchId, item.sourceFileId, `${mediaType}.convert`, item.outputFormat, JSON.stringify(item.settings ?? {})],
        );
      }
    });
    return { batchId, token, jobIds };
  }

  async failQueuedJobs(ids: string[], message: string): Promise<void> {
    if (!ids.length) return;
    await inTransaction(this.pool, async (client) => {
      const rows = await client.query(
        `UPDATE processing_jobs SET status='failed', error_message=$2, updated_at=NOW(), completed_at=NOW()
         WHERE id = ANY($1::uuid[]) AND status='queued' RETURNING batch_id`, [ids, message],
      );
      for (const batchId of new Set(rows.rows.map((row) => row.batch_id))) await this.refreshBatch(client, batchId);
    });
  }

  async getAuthorizedJob(id: string, token: string): Promise<Record<string, unknown> | null> {
    const result = await this.pool.query(
      `SELECT j.id, j.batch_id AS "batchId", j.source_file_id AS "sourceFileId", j.operation,
              j.output_format AS "outputFormat", j.settings, j.status, j.progress,
              j.error_message AS error, j.created_at AS "createdAt", j.updated_at AS "updatedAt",
              j.completed_at AS "completedAt", f.original_name AS "originalName",
              f.media_type AS "mediaType", f.file_size AS "sourceSize",
              COALESCE(json_agg(json_build_object('fileName', o.file_name, 'size', o.file_size, 'mimeType', o.mime_type))
                FILTER (WHERE o.id IS NOT NULL), '[]'::json) AS outputs
       FROM processing_jobs j JOIN processing_batches b ON b.id=j.batch_id
       JOIN media_files f ON f.id=j.source_file_id LEFT JOIN job_outputs o ON o.job_id=j.id
       WHERE j.id=$1 AND b.access_token_hash=$2 GROUP BY j.id, f.id`, [id, hashToken(token)],
    );
    return result.rows[0] ?? null;
  }

  async getAuthorizedOutput(jobId: string, token: string): Promise<{ storageKey: string; fileName: string; mimeType: string } | null> {
    const result = await this.pool.query(
      `SELECT o.storage_key AS "storageKey", o.file_name AS "fileName", o.mime_type AS "mimeType"
       FROM job_outputs o JOIN processing_jobs j ON j.id=o.job_id
       JOIN processing_batches b ON b.id=j.batch_id
       WHERE j.id=$1 AND b.access_token_hash=$2 ORDER BY o.created_at DESC LIMIT 1`,
      [jobId, hashToken(token)],
    );
    return result.rows[0] ?? null;
  }

  async listAuthorizedJobs(batchId: string, token: string): Promise<Record<string, unknown>[] | null> {
    const access = await this.pool.query("SELECT 1 FROM processing_batches WHERE id=$1 AND access_token_hash=$2", [batchId, hashToken(token)]);
    if (!access.rowCount) return null;
    const result = await this.pool.query(
      `SELECT j.id, j.batch_id AS "batchId", j.source_file_id AS "sourceFileId", j.operation,
              j.output_format AS "outputFormat", j.settings, j.status, j.progress,
              j.error_message AS error, j.created_at AS "createdAt", j.completed_at AS "completedAt"
       FROM processing_jobs j WHERE j.batch_id=$1 ORDER BY j.created_at, j.id`, [batchId],
    );
    return result.rows;
  }

  async getJobForWorker(id: string): Promise<StoredJob | null> {
    const result = await this.pool.query(
      `SELECT j.id, j.batch_id AS "batchId", j.source_file_id AS "sourceFileId", j.output_format AS "outputFormat",
              j.settings, j.status, f.media_type AS "mediaType", f.storage_key AS "sourceStorageKey", f.original_name AS "originalName"
       FROM processing_jobs j JOIN media_files f ON f.id=j.source_file_id WHERE j.id=$1`, [id],
    );
    return result.rows[0] ?? null;
  }

  async claimJob(id: string): Promise<StoredJob | null> {
    return inTransaction(this.pool, async (client) => {
      const result = await client.query(
        `UPDATE processing_jobs SET status='inspecting', updated_at=NOW()
         WHERE id=$1 AND status IN ('queued','inspecting','processing') RETURNING batch_id AS "batchId", source_file_id AS "sourceFileId",
           output_format AS "outputFormat", settings`, [id],
      );
      if (!result.rows[0]) return null;
      const source = await client.query(
        `SELECT f.media_type AS "mediaType", f.storage_key AS "sourceStorageKey", f.original_name AS "originalName"
         FROM media_files f WHERE f.id=$1`, [result.rows[0].sourceFileId],
      );
      if (!source.rows[0]) throw new Error("Job source file is missing.");
      await this.refreshBatch(client, result.rows[0].batchId);
      return { id, status: "inspecting", ...result.rows[0], ...source.rows[0] } as StoredJob;
    });
  }

  async setStatus(id: string, status: ProcessingStatus, progress: number, error?: string): Promise<boolean> {
    return inTransaction(this.pool, async (client) => {
      const result = await client.query(
        `UPDATE processing_jobs SET status=$2, progress=$3, error_message=$4, updated_at=NOW(),
          completed_at=CASE WHEN $5 THEN NOW() ELSE NULL END
         WHERE id=$1 AND status NOT IN ('completed','failed','cancelled') RETURNING batch_id`,
        [id, status, progress, error ?? null, ["completed", "failed", "cancelled"].includes(status)],
      );
      if (!result.rowCount) return false;
      await this.refreshBatch(client, result.rows[0]!.batch_id);
      return true;
    });
  }

  async addOutput(jobId: string, output: { storageKey: string; fileName: string; mimeType: string; size: number }): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await client.query("DELETE FROM job_outputs WHERE job_id=$1", [jobId]);
      await client.query(
        `INSERT INTO job_outputs (job_id, storage_key, file_name, mime_type, file_size)
         VALUES ($1,$2,$3,$4,$5)`,
        [jobId, output.storageKey, output.fileName, output.mimeType, output.size],
      );
    });
  }

  async cancelQueued(id: string, token: string): Promise<"cancelled" | "terminal" | "active" | "missing"> {
    return inTransaction(this.pool, async (client) => {
      const result = await client.query(
        `UPDATE processing_jobs j SET status='cancelled', progress=0, updated_at=NOW(), completed_at=NOW()
         FROM processing_batches b WHERE j.id=$1 AND j.batch_id=b.id AND b.access_token_hash=$2 AND j.status='queued'
         RETURNING j.batch_id`, [id, hashToken(token)],
      );
      if (result.rowCount) {
        await this.refreshBatch(client, result.rows[0]!.batch_id);
        return "cancelled";
      }
      const existing = await client.query(
        `SELECT j.status FROM processing_jobs j JOIN processing_batches b ON b.id=j.batch_id
         WHERE j.id=$1 AND b.access_token_hash=$2`, [id, hashToken(token)],
      );
      if (!existing.rows[0]) return "missing";
      if (["completed", "failed", "cancelled"].includes(existing.rows[0].status)) return "terminal";
      return "active";
    });
  }

  private async refreshBatch(client: PoolClient, batchId: string): Promise<void> {
    await client.query(
      `WITH counts AS (
         SELECT count(*)::int total, count(*) FILTER (WHERE status='completed')::int completed,
           count(*) FILTER (WHERE status='failed')::int failed,
           count(*) FILTER (WHERE status='cancelled')::int cancelled,
           count(*) FILTER (WHERE status IN ('inspecting','processing'))::int active,
           count(*) FILTER (WHERE status='queued')::int queued
         FROM processing_jobs WHERE batch_id=$1
       ) UPDATE processing_batches b SET total_files=c.total, completed_count=c.completed, failed_count=c.failed,
         status=CASE WHEN c.queued+c.active>0 THEN CASE WHEN c.active>0 THEN 'processing' ELSE 'queued' END
           WHEN c.completed=c.total THEN 'completed' WHEN c.failed=c.total THEN 'failed'
           WHEN c.cancelled=c.total THEN 'cancelled' ELSE 'partial_failure' END,
         updated_at=NOW(), completed_at=CASE WHEN c.queued+c.active=0 THEN NOW() ELSE NULL END
       FROM counts c WHERE b.id=$1`, [batchId],
    );
  }
}
