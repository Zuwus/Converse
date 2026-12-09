export type MediaType = "video" | "audio" | "image";

export type ProcessingStatus =
  | "queued"
  | "inspecting"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type ProcessingBatchStatus =
  | "queued"
  | "processing"
  | "completed"
  | "partial_failure"
  | "failed"
  | "cancelled";

export const MEDIA_PROCESSING_QUEUE = "converse-media-processing";

export interface MediaProcessingJobPayload {
  jobId: string;
}

export interface JobSubmissionItem {
  sourceFileId: string;
  outputFormat: string;
  settings?: Record<string, unknown>;
}

export interface MediaFile {
  id: string;
  originalName: string;
  mimeType: string;
  mediaType: MediaType;
  size: number;
  createdAt: string;
}

export interface ConversionJob {
  id: string;
  fileId: string;
  status: ProcessingStatus;
  progress: number;
  createdAt: string;
  completedAt?: string;
  error?: string;
}
