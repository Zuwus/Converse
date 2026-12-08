
# CONVERSE
### Every format. One destination.

**Project Foundation — Version 0.1**  
**December 2026**

## 1. Project Overview

CONVERSE is a universal, cloud-based media conversion and processing platform designed to bring video, audio, and image tools together in one place.

It aims to provide a unified workspace where users can convert, compress, inspect, enhance, and process media files through a browser without installing desktop software.

From everyday media formats to professional camera RAW files, CONVERSE aims to simplify media workflows through a comprehensive and accessible platform.

## 2. Product Vision

Build a reliable, powerful, and accessible media platform that makes complex media processing available through one unified interface.

## 3. Core Principles

- **Accessible anywhere** — Use CONVERSE through a web browser.
- **Comprehensive** — Support video, audio, images, and specialized formats.
- **Quality first** — Provide meaningful control over output quality and settings.
- **Privacy conscious** — Protect uploaded files and enforce automatic cleanup.
- **Transparent** — Report real processing progress, failures, and limitations.
- **Scalable** — Separate the application from resource-intensive processing.
- **Sustainable** — Use transparent limits to manage infrastructure costs.

## 4. Product Direction

- Guest-first access with optional accounts.
- Advanced media capabilities developed progressively.
- Cloud-based processing infrastructure.
- Modular architecture with replaceable processing engines.
- A consistent experience across desktop and mobile browsers.

## 5. System Architecture

CONVERSE uses a modular, cloud-first architecture that separates the web application, API, job management, storage, and media processing infrastructure.

### Core Services

- **Frontend:** React, TypeScript, and Vite.
- **Application API:** Node.js and Fastify.
- **Database:** PostgreSQL for users, jobs, and media metadata.
- **Job Queue:** Redis and BullMQ for asynchronous processing.
- **Object Storage:** Cloudflare R2 for uploaded and processed files.
- **Processing Workers:** Docker-based workers running specialized media engines.

### Processing Flow

1. User requests a media upload.
2. API validates the upload request and issues a temporary signed URL.
3. Browser uploads directly to object storage.
4. API verifies and inspects the uploaded file.
5. A processing job is created and added to the queue.
6. A worker retrieves and processes the file.
7. Processed output is uploaded to object storage.
8. Job status is updated.
9. User receives a secure download link.

### Architectural Principles

- Keep API services separate from processing workers.
- Never route large media uploads unnecessarily through the API.
- Process jobs asynchronously.
- Use isolated processing environments.
- Keep storage access private by default.
- Make processing engines replaceable.
- Enforce file size, resource, and execution limits.

## 6. Monorepo Architecture

CONVERSE uses an npm workspaces monorepo to organize independently maintainable applications, shared packages, and background services.

### Directory Responsibilities

- `apps/web` — Browser-based user interface.
- `apps/api` — Application API and job orchestration.
- `packages/shared` — Shared TypeScript types and API contracts.
- `packages/media-core` — Media format registry, inspection, and processing utilities.
- `workers/media-worker` — Asynchronous media processing.
- `infrastructure/docker` — Container definitions and configurations.
- `infrastructure/deployment` — Deployment configurations.
- `docs` — Architecture, technical specifications, and project documentation.

### Dependency Principles

- Applications may consume shared packages.
- Workers may consume shared packages and media-core.
- Shared packages must not depend on application-specific code.
- Media processing must remain independent of the web interface.
- Infrastructure configuration must remain separate from application logic.

## 7. API Design

CONVERSE uses a REST API to coordinate communication between the frontend and backend services.

### Initial Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | /health | API health check |
| GET | /api/info | Platform information |
| POST | /api/uploads | Request a secure upload |
| POST | /api/jobs | Create a processing job |
| GET | /api/jobs/:id | Retrieve job status |
| GET | /api/jobs | Retrieve job history |
| DELETE | /api/jobs/:id | Request job cancellation |

### API Principles

- Use JSON for request and response payloads.
- Validate all incoming requests.
- Return consistent error responses.
- Use appropriate HTTP status codes.
- Keep upload authorization separate from file processing.
- Track processing jobs using unique identifiers.
- Version public API routes when necessary.

### Job Lifecycle

A processing job follows these states:

- `queued`
- `inspecting`
- `processing`
- `completed`
- `failed`
- `cancelled`

Job progress must reflect actual worker-reported progress rather than simulated percentages.

## 8. Database Design

CONVERSE uses PostgreSQL for persistent application data.

### Initial Tables

#### users
Stores registered account information.

- id
- email
- password_hash
- created_at
- updated_at

#### media_files
Stores metadata about uploaded media.

- id
- user_id (nullable for guests)
- original_name
- storage_key
- mime_type
- media_type
- file_size
- inspection_metadata
- created_at
- expires_at

#### processing_jobs
Stores processing requests and their current state.

- id
- user_id (nullable for guests)
- source_file_id
- operation
- output_format
- settings
- status
- progress
- error_message
- created_at
- updated_at
- completed_at

#### job_outputs
Stores information about generated files.

- id
- job_id
- storage_key
- file_name
- mime_type
- file_size
- created_at
- expires_at

### Database Principles

- Use UUIDs for primary identifiers.
- Store files in object storage, not PostgreSQL.
- Keep file metadata separate from processing jobs.
- Use foreign keys and appropriate indexes.
- Apply expiration policies to temporary records.
- Never store plaintext passwords.
- Restrict access to private user data.
- Preserve job status and failure information for reliability.

## 9. Deployment Strategy

CONVERSE uses a distributed cloud deployment model.

### Hosting Responsibilities

- Frontend: Vercel
- Application API: Docker-compatible cloud hosting
- Database: Managed PostgreSQL
- Job Queue: Managed Redis
- Object Storage: Cloudflare R2
- Media Workers: Docker-based cloud environments

### Deployment Principles

- Keep frontend and backend deployments independent.
- Run media workers outside serverless frontend infrastructure.
- Store secrets in environment variables or managed secret stores.
- Keep production storage private by default.
- Use separate development and production environments.
- Monitor processing resources and infrastructure costs.
- Design services to support replacement of hosting providers.
