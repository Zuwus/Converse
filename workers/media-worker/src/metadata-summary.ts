import type { MediaInspection } from "./media-inspector.js";

export function createMetadataSummary(data: MediaInspection) {
  const video = data.streams.find(
    (stream) => stream.codec_type === "video",
  );

  const audio = data.streams.find(
    (stream) => stream.codec_type === "audio",
  );

  return {
    filename: data.format.filename,
    format: data.format.format_name,
    size: data.format.size,
    duration: data.format.duration,

    video: video
      ? {
          codec: video.codec_name,
          resolution:
            video.width && video.height
              ? `${video.width}x${video.height}`
              : undefined,
          frameRate: video.avg_frame_rate,
          pixelFormat: video.pix_fmt,
        }
      : null,

    audio: audio
      ? {
          codec: audio.codec_name,
          sampleRate: audio.sample_rate,
          channels: audio.channels,
          channelLayout: audio.channel_layout,
        }
      : null,
  };
}