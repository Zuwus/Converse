import type { AudioConversionOptions } from "../converters/audio-converter.js";
import type { ImageConversionOptions } from "../converters/image-converter.js";
import type { VideoConversionOptions } from "../converters/video-converter.js";

export type ImageConversionSettings = Omit<
  ImageConversionOptions,
  "inputPath" | "outputPath"
>;
export type AudioConversionSettings = Omit<
  AudioConversionOptions,
  "inputPath" | "outputPath"
>;
export type VideoConversionSettings = Omit<
  VideoConversionOptions,
  "inputPath" | "outputPath"
>;

interface BatchItemBase {
  id: string;
  inputPath: string;
  outputPath: string;
}

export type BatchItem =
  | (BatchItemBase & {
      mediaType: "image";
      settings?: ImageConversionSettings;
    })
  | (BatchItemBase & {
      mediaType: "audio";
      settings?: AudioConversionSettings;
    })
  | (BatchItemBase & {
      mediaType: "video";
      settings?: VideoConversionSettings;
    });

export interface BatchRequest {
  batchId?: string;
  items: BatchItem[];
  concurrency?: number;
}

export type BatchItemStatus =
  | "pending"
  | "validating"
  | "processing"
  | "completed"
  | "failed";

export type BatchItemResult = BatchItem & {
  status: BatchItemStatus;
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
};

export type BatchOverallStatus =
  | "completed"
  | "partial_failure"
  | "failed";

export interface BatchSummary {
  batchId: string;
  totalFiles: number;
  completedCount: number;
  failedCount: number;
  pendingCount: number;
  processingCount: number;
  overallStatus: BatchOverallStatus;
  items: BatchItemResult[];
}

export interface BatchProcessorOptions {
  onItemStatusChange?: (item: BatchItemResult) => void;
}
