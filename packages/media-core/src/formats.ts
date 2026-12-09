export const SUPPORTED_FORMATS = {
  video: [
    "mp4", "webm", "mov", "mkv", "avi",
    "mpeg", "3gp",
  ],

  audio: [
    "mp3", "wav", "aac", "flac",
    "ogg", "opus", "m4a",
  ],

  image: [
    "jpg", "jpeg", "png", "webp", "gif",
    "avif", "tiff", "bmp", "heic", "heif",
  ],

  raw: [
    "nef", "cr2", "cr3", "arw", "raf",
    "dng", "orf", "rw2", "pef", "srw",
  ],
} as const;

export type SupportedFormat =
  (typeof SUPPORTED_FORMATS)[keyof typeof SUPPORTED_FORMATS][number];

export type FormatCategory = keyof typeof SUPPORTED_FORMATS;

export function isSupportedFormat(extension: string): boolean {
  const normalized = extension.toLowerCase().replace(/^\./, "");

  return Object.values(SUPPORTED_FORMATS).some((formats) =>
    (formats as readonly string[]).includes(normalized),
  );
}

export function getFormatCategory(
  extension: string,
): FormatCategory | null {
  const normalized = extension.toLowerCase().replace(/^\./, "");

  for (const [category, formats] of Object.entries(SUPPORTED_FORMATS)) {
    if ((formats as readonly string[]).includes(normalized)) {
      return category as FormatCategory;
    }
  }

  return null;
}
