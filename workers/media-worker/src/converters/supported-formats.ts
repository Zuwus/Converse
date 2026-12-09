export const CONVERSION_FORMATS = {
  image: ["jpg", "jpeg", "png", "webp", "gif", "avif", "tiff", "tif", "bmp"],
  audio: ["mp3", "wav", "aac", "flac", "ogg", "opus", "m4a"],
  video: ["mp4", "webm", "mov", "mkv", "avi", "mpeg", "3gp"],
} as const;

export const SUPPORTED_AUDIO_CODECS = [
  "aac",
  "alac",
  "flac",
  "libmp3lame",
  "libopus",
  "libvorbis",
  "pcm_s16le",
] as const;

export const SUPPORTED_VIDEO_CODECS = [
  "h263",
  "libx264",
  "libx265",
  "libvpx",
  "libvpx-vp9",
  "mpeg1video",
  "mpeg2video",
  "mpeg4",
] as const;

export type ConversionMediaType = keyof typeof CONVERSION_FORMATS;

export interface ConversionLifecycleHooks {
  onValidated?: () => void;
}
