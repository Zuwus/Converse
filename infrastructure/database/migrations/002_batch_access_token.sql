-- Guest job access is scoped to an unguessable per-batch capability token.
-- Keep this nullable so batches created before the migration remain readable
-- through authenticated application code if user authentication is added later.
ALTER TABLE processing_batches
    ADD COLUMN IF NOT EXISTS access_token_hash CHAR(64);
