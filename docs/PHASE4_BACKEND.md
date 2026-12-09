# Phase 4 backend and job management

## Local setup

The API uses `DATABASE_URL` and `REDIS_URL` from `apps/api/.env`. The worker loads that same ignored file during local development; deployed processes should receive those values from their environment. Apply `infrastructure/database/migrations/002_batch_access_token.sql` once after migration 001. Both services use `MEDIA_STORAGE_ROOT` when set. Otherwise, local runs use the repository's `storage/` directory. Keep API and worker on the same shared storage directory.

Local disk storage is for development only. The upload route returns a service-unavailable response in production because no R2 adapter or credentials are configured. No client filesystem path is accepted. Upload bytes with `Content-Type: application/octet-stream` and an `x-file-name` header; the server generates the storage key. The route accepts files up to 100 MiB.

## Start services

```sh
npm run build --workspace=@converse/shared
npm run build --workspace=@converse/media-core
npm run dev:api
npm run dev --workspace=@converse/media-worker
```

The API verifies PostgreSQL and Redis before listening. The worker verifies FFmpeg/FFprobe and then consumes `converse-media-processing` with concurrency 2. Set `MEDIA_PROCESSING_QUEUE_NAME` on both services only when selecting a separate queue. BullMQ retries queue processing up to three times with exponential backoff and keeps failed queue records for inspection.

## Endpoints

- `POST /api/uploads` — development-only raw-byte upload; returns a media file ID and generated storage key.
- `POST /api/jobs` — accepts `{ "sourceFileId": "…", "outputFormat": "webp", "settings": { "quality": 80 } }` or `{ "items": [ … ] }` with 1–25 items. It returns a batch ID, one-time access token, and job IDs.
- `GET /api/jobs?batchId=…` — list jobs in that batch; requires `x-batch-token`.
- `GET /api/jobs/:id` — retrieve a job and output metadata; requires `x-batch-token`.
- `DELETE /api/jobs/:id` — cancel a queued job; requires `x-batch-token`. Active jobs return 409, and terminal jobs remain terminal.

The access token is stored as a SHA-256 hash and must be retained by the caller. Job and output status is persisted in PostgreSQL. Workers use existing conversion modules and batch processing; client settings are restricted by media type, and source/output paths are derived only from validated server-owned storage keys.

## Current storage limitation

Cloudflare R2 is not configured. The development upload adapter stores files locally and production upload is disabled until an object-storage adapter is added. Existing media records must refer to keys inside the same configured storage root for worker processing.
