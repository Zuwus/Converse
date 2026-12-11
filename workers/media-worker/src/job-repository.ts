import type { Pool, PoolClient } from "pg";
import type { ProcessingStatus } from "@converse/shared";

export interface WorkerJob {
  id: string;
  batchId: string;
  sourceFileId: string;
  outputFormat: string;
  settings: Record<string, unknown>;
  status: ProcessingStatus;
  mediaType: "image" | "audio" | "video";
  sourceStorageKey: string;
  originalName: string;
}

export class JobRepository {
  constructor(private readonly pool: Pool) {}

  async claimJob(id: string): Promise<WorkerJob | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `UPDATE processing_jobs SET status='inspecting', updated_at=NOW()
         WHERE id=$1 AND status IN ('queued','inspecting','processing') RETURNING batch_id AS "batchId",
           source_file_id AS "sourceFileId", output_format AS "outputFormat", settings`, [id],
      );
      if (!result.rows[0]) { await client.query("COMMIT"); return null; }
      const source = await client.query(
        `SELECT media_type AS "mediaType", storage_key AS "sourceStorageKey", original_name AS "originalName"
         FROM media_files WHERE id=$1 AND upload_status='ready'`, [result.rows[0].sourceFileId],
      );
      if (!source.rows[0]) throw new Error("Job source file is missing.");
      const row = { id, status: "inspecting", ...result.rows[0], ...source.rows[0] } as WorkerJob;
      await this.refreshBatch(client, row.batchId);
      await client.query("COMMIT");
      return row;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally { client.release(); }
  }

  async setStatus(id: string, status: ProcessingStatus, progress: number, error?: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `UPDATE processing_jobs SET status=$2, progress=$3, error_message=$4, updated_at=NOW(),
           completed_at=CASE WHEN $5 THEN NOW() ELSE NULL END
         WHERE id=$1 AND status NOT IN ('completed','failed','cancelled') RETURNING batch_id`,
        [id, status, progress, error ?? null, ["completed", "failed", "cancelled"].includes(status)],
      );
      if (result.rows[0]) await this.refreshBatch(client, result.rows[0].batch_id);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally { client.release(); }
  }

  async addOutput(jobId: string, output: { storageKey: string; fileName: string; mimeType: string; size: number }): Promise<void> {
    await this.pool.query(
      `INSERT INTO job_outputs (job_id, storage_key, file_name, mime_type, file_size)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (storage_key) DO UPDATE SET file_name=EXCLUDED.file_name,
         mime_type=EXCLUDED.mime_type, file_size=EXCLUDED.file_size`,
      [jobId, output.storageKey, output.fileName, output.mimeType, output.size],
    );
  }

  private async refreshBatch(client: PoolClient, batchId: string): Promise<void> {
    await client.query(
      `WITH c AS (SELECT count(*)::int total, count(*) FILTER (WHERE status='completed')::int completed,
          count(*) FILTER (WHERE status='failed')::int failed, count(*) FILTER (WHERE status='cancelled')::int cancelled,
          count(*) FILTER (WHERE status IN ('inspecting','processing'))::int active,
          count(*) FILTER (WHERE status='queued')::int queued FROM processing_jobs WHERE batch_id=$1)
       UPDATE processing_batches b SET total_files=c.total, completed_count=c.completed, failed_count=c.failed,
         status=CASE WHEN c.queued+c.active>0 THEN CASE WHEN c.active>0 THEN 'processing' ELSE 'queued' END
           WHEN c.completed=c.total THEN 'completed' WHEN c.failed=c.total THEN 'failed'
           WHEN c.cancelled=c.total THEN 'cancelled' ELSE 'partial_failure' END,
         updated_at=NOW(), completed_at=CASE WHEN c.queued+c.active=0 THEN NOW() ELSE NULL END
       FROM c WHERE b.id=$1`, [batchId],
    );
  }
}
