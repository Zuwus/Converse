-- CONVERSE: Initial Database Schema
-- PostgreSQL 17

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE,
    password_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Media files
CREATE TABLE media_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    original_name VARCHAR(255) NOT NULL,
    storage_key TEXT NOT NULL UNIQUE,
    mime_type VARCHAR(127) NOT NULL,
    media_type VARCHAR(10) NOT NULL
        CHECK (media_type IN ('image', 'audio', 'video')),
    file_size BIGINT NOT NULL CHECK (file_size >= 0),
    inspection_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);

-- 3. Processing batches
CREATE TABLE processing_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'queued'
        CHECK (status IN (
            'queued', 'processing', 'completed',
            'partial_failure', 'failed', 'cancelled'
        )),
    total_files INTEGER NOT NULL DEFAULT 0 CHECK (total_files >= 0),
    completed_count INTEGER NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
    failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- 4. Processing jobs
CREATE TABLE processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    batch_id UUID REFERENCES processing_batches(id) ON DELETE SET NULL,
    source_file_id UUID NOT NULL
        REFERENCES media_files(id) ON DELETE RESTRICT,
    operation VARCHAR(50) NOT NULL,
    output_format VARCHAR(20) NOT NULL,
    settings JSONB NOT NULL DEFAULT '{}'::JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'queued'
        CHECK (status IN (
            'queued', 'inspecting', 'processing',
            'completed', 'failed', 'cancelled'
        )),
    progress SMALLINT NOT NULL DEFAULT 0
        CHECK (progress BETWEEN 0 AND 100),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- 5. Job outputs
CREATE TABLE job_outputs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL
        REFERENCES processing_jobs(id) ON DELETE CASCADE,
    storage_key TEXT NOT NULL UNIQUE,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(127) NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX idx_media_files_user_id
    ON media_files(user_id);

CREATE INDEX idx_media_files_expires_at
    ON media_files(expires_at)
    WHERE expires_at IS NOT NULL;

CREATE INDEX idx_processing_batches_user_id
    ON processing_batches(user_id);

CREATE INDEX idx_processing_jobs_user_id
    ON processing_jobs(user_id);

CREATE INDEX idx_processing_jobs_batch_id
    ON processing_jobs(batch_id);

CREATE INDEX idx_processing_jobs_source_file_id
    ON processing_jobs(source_file_id);

CREATE INDEX idx_processing_jobs_status_created
    ON processing_jobs(status, created_at);

CREATE INDEX idx_job_outputs_job_id
    ON job_outputs(job_id);

CREATE INDEX idx_job_outputs_expires_at
    ON job_outputs(expires_at)
    WHERE expires_at IS NOT NULL;