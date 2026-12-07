export type MediaType = "video" | "audio" | "image";

export type ProcessingStatus =
  | "queued"
  | "inspecting"
  | "processing"
  | "completed"
  | "failed";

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