import type { MediaInspection } from "./media-inspector.js";

function numericValue(value?: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function frameRate(value?: string): string | undefined {
  if (!value || value === "0/0") {
    return undefined;
  }

  const [numerator, denominator] = value.split("/").map(Number);
  if (denominator === undefined) {
    return value;
  }
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return undefined;
  }

  return String(Number((numerator / denominator).toFixed(3)));
}

function metadata(tags?: Record<string, string>): Record<string, string> | undefined {
  return tags && Object.keys(tags).length > 0 ? tags : undefined;
}

export function createMetadataSummary(data: MediaInspection) {
  const video = data.streams.find(
    (stream) => stream.codec_type === "video" && !stream.disposition?.attached_pic,
  );
  const audio = data.streams.find(
    (stream) => stream.codec_type === "audio",
  );

  return {
    filename: data.format.filename,
    format: data.format.format_name,
    fileSizeBytes: numericValue(data.format.size),
    durationSeconds: numericValue(data.format.duration),
    bitRate: numericValue(data.format.bit_rate),
    metadata: metadata(data.format.tags),
    video: video
      ? {
          codec: video.codec_name,
          resolution:
            video.width && video.height
              ? `${video.width}x${video.height}`
              : undefined,
          frameRate: frameRate(video.avg_frame_rate ?? video.r_frame_rate),
          pixelFormat: video.pix_fmt,
          metadata: metadata(video.tags),
        }
      : null,
    audio: audio
      ? {
          codec: audio.codec_name,
          sampleRate: numericValue(audio.sample_rate),
          channels: audio.channels,
          channelLayout: audio.channel_layout,
          bitRate: numericValue(audio.bit_rate),
          metadata: metadata(audio.tags),
        }
      : null,
  };
}
