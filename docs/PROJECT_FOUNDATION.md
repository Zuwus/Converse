# CONVERSE
### Every format. One destination.

**Project Foundation — Version 0.2**  
**December 2026**

## 1. Project Overview

CONVERSE is a cloud-based media conversion platform designed to bring video, audio, and image conversion tools together in one accessible web experience.

It aims to provide a unified platform where users can convert, compress, inspect, and batch-process media files directly through a browser without installing desktop software.

From everyday media formats to specialized file types, CONVERSE focuses on making essential media conversion tasks simpler, more accessible, and more convenient.

## 2. Product Vision

Build a reliable, accessible, and straightforward media conversion platform that brings essential conversion tools into one unified experience.

CONVERSE aims to eliminate the need to jump between multiple websites and complicated applications just to perform everyday media conversion tasks.

## 3. Core Principles

- **Accessible anywhere** — Use CONVERSE through a web browser without requiring desktop software.
- **Practical format support** — Prioritize commonly used media formats while progressively expanding compatibility.
- **Quality control** — Provide meaningful control over output formats, compression, and supported conversion settings.
- **Privacy conscious** — Protect uploaded files through private storage, secure access, and automatic cleanup.
- **Transparent** — Report actual processing progress, failures, limitations, and output information.
- **Scalable** — Separate the application from resource-intensive media processing.
- **Sustainable** — Use transparent usage limits to manage infrastructure and processing costs.
- **Simple by design** — Focus on essential media utilities instead of unnecessary editing features.

## 4. Product Direction

CONVERSE follows a conversion-focused product direction.

Its primary capabilities include:

- Video conversion between commonly used formats.
- Audio conversion between commonly used formats.
- Image conversion between popular image formats.
- Media compression with configurable output quality where supported.
- Media inspection for file properties, dimensions, duration, codecs, and metadata.
- Batch conversion and compression for multiple files.
- Basic conversion settings such as output quality, resolution, and image resizing where supported.

### Initial Format Priorities

Format support will be developed progressively, prioritizing commonly used formats.

**Video**
- MP4
- MKV
- MOV
- AVI
- WebM

**Audio**
- MP3
- WAV
- FLAC
- AAC
- OGG

**Images**
- JPEG / JPG
- PNG
- WebP
- AVIF
- GIF

**Additional image formats**
- HEIC / HEIF
- TIFF
- BMP
- SVG
- RAW camera formats

Additional formats will be introduced when their conversion pipelines are properly implemented and tested.

### Product Access

- Guest-first access with optional registered accounts.
- Cloud-based media processing.
- Temporary upload and output storage.
- Consistent experience across desktop and mobile browsers.
- Usage limits designed around available processing resources.

## 5. System Architecture

CONVERSE uses a modular, cloud-first architecture that separates the web application, API, job management, storage, and media processing infrastructure.

The architecture is designed to support independent development and deployment of application services and processing workers.

### Core Services

- **Frontend:** React, TypeScript, and Vite.
- **Application API:** Node.js and Fastify.
- **Database:** PostgreSQL for users, jobs, and media metadata.
- **Job Queue:** Redis and BullMQ for asynchronous processing.
- **Object Storage:** Supabase Storage S3 API for uploaded and processed files.
- **Processing Workers:** Docker-based workers running media conversion and inspection engines.

### Processing Flow

1. User requests a media upload.
2. API validates the upload request and issues a temporary signed URL.
3. Browser uploads directly to object storage.
4. API verifies and inspects the uploaded file.
5. A processing job is created and added to the queue.
6. A worker retrieves and processes the file.
7. Processed output is uploaded to object storage.
8. Job status and processing results are updated.
9. User receives a secure download link.

### Architectural Principles

- Keep API services separate from processing workers.
- Never route large media uploads unnecessarily through the API.
- Process jobs asynchronously.
- Use isolated processing environments.
- Keep storage access private by default.
- Make processing engines replaceable.
- Enforce file size, resource, and execution limits.
- Validate generated outputs before marking jobs as completed.

## 6. Monorepo Architecture

CONVERSE uses an npm workspaces monorepo to organize independently maintainable applications, shared packages, and background services.

### Directory Responsibilities

- `apps/web` — Browser-based user interface.
- `apps/api` — Application API and job orchestration.
- `packages/shared` — Shared TypeScript types and API contracts.
- `packages/media-core` — Media format registry, file inspection, and shared media utilities.
- `workers/media-worker` — Asynchronous media conversion and inspection.
- `infrastructure/docker` — Container definitions and configurations.
- `infrastructure/deployment` — Deployment configurations.
- `docs` — Architecture, technical specifications, and project documentation.

### Dependency Principles

- Applications may consume shared packages.
- Workers may consume shared packages and media-core.
- Shared packages must not depend on application-specific code.
- Media conversion must remain independent of the web interface.
- Infrastructure configuration must remain separate from application logic.

## 7. API Design

CONVERSE uses a REST API to coordinate communication between the frontend and backend services.

### Initial Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | API health check |
| GET | `/api/info` | Platform information |
| POST | `/api/uploads` | Request a secure upload |
| POST | `/api/jobs` | Create a conversion or compression job |
| GET | `/api/jobs/:id` | Retrieve job status |
| GET | `/api/jobs` | Retrieve job history |
| DELETE | `/api/jobs/:id` | Request job cancellation |

### API Principles

- Use JSON for request and response payloads.
- Validate all incoming requests.
- Return consistent error responses.
- Use appropriate HTTP status codes.
- Keep upload authorization separate from media processing.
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

CONVERSE is designed around a distributed cloud deployment model.

### Planned Hosting Responsibilities

- **Frontend:** Vercel.
- **Application API:** Docker-compatible cloud hosting.
- **Database:** Managed PostgreSQL.
- **Job Queue:** Managed Redis.
- **Object Storage:** Supabase Storage S3 API.
- **Media Workers:** Docker-based cloud environments.

### Deployment Principles

- Keep frontend and backend deployments independent.
- Run media workers outside serverless frontend infrastructure.
- Store secrets in environment variables or managed secret stores.
- Keep production storage private by default.
- Use separate development and production environments.
- Monitor processing resources and infrastructure costs.
- Design services to support replacement of hosting providers.

## 10. Development Status

CONVERSE is under active development. Its architecture and capabilities will be implemented progressively.

### Current Foundation

- npm workspaces monorepo established.
- React, TypeScript, and Vite frontend initialized.
- Fastify API initialized.
- Shared packages established.
- Media format registry implemented.
- Media worker initialized.
- FFmpeg and FFprobe integration established.
- Initial media inspection utilities implemented.
- Initial image, video, and audio conversion modules established.
- Basic image conversion and compression tests completed.

### Planned Development

- Expand and validate common format support.
- Improve media inspection and file validation.
- Develop reliable conversion and compression workflows.
- Implement batch processing.
- Integrate persistent storage and job management.
- Implement secure uploads and downloads.
- Develop the complete browser-based user experience.
- Deploy and test cloud processing infrastructure.

---

**CONVERSE — Every format. One destination.**
