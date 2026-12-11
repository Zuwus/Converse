-- Direct R2 uploads remain untrusted until the caller completes the upload.
ALTER TABLE media_files
    ADD COLUMN IF NOT EXISTS upload_status VARCHAR(10) NOT NULL DEFAULT 'ready'
        CHECK (upload_status IN ('pending', 'ready', 'failed')),
    ADD COLUMN IF NOT EXISTS upload_token_hash CHAR(64),
    ADD COLUMN IF NOT EXISTS upload_token_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_media_files_pending_upload_expiration
    ON media_files(upload_token_expires_at)
    WHERE upload_status = 'pending';
