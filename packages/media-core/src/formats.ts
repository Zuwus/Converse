export const SUPPORTED_FORMATS = {
  video: [
    "mp4", "m4v", "webm", "mov", "mkv",
    "avi", "mpeg", "mpg", "m2v", "3gp",
    "3g2", "wmv", "flv", "ts", "mts",
    "m2ts", "vob", "ogv", "asf",
  ],

  audio: [
    "mp3", "wav", "aac", "flac", "ogg",
    "opus", "m4a", "aiff", "aif", "alac",
    "wma", "amr", "ac3", "dts", "caf",
    "mid", "midi", "ape", "wv",
  ],

  image: [
    "jpg", "jpeg", "png", "webp", "gif",
    "avif", "tiff", "tif", "bmp", "heic",
    "heif", "ico", "tga", "jp2", "j2k",
    "jxl", "psd", "dds", "exr", "hdr",
    "ppm", "pgm", "pbm", "pnm",
  ],

  raw: [
    "nef", "nrw", "cr2", "cr3", "crw",
    "arw", "srf", "sr2", "raf", "dng",
    "orf", "rw2", "pef", "ptx", "srw",
    "3fr", "ari", "bay", "cap", "dcs",
    "dcr", "drf", "eip", "erf", "fff",
    "gpr", "iiq", "k25", "kdc", "mdc",
    "mef", "mos", "mrw", "obm", "qtk",
    "rwl", "x3f",
  ],
} as const;

export type SupportedFormat =
  (typeof SUPPORTED_FORMATS)[keyof typeof SUPPORTED_FORMATS][number];

export type FormatCategory = keyof typeof SUPPORTED_FORMATS;

export function isSupportedFormat(extension: string): boolean {
  const normalized = extension.toLowerCase().replace(/^\./, "");

  return Object.values(SUPPORTED_FORMATS)
    .some((formats) => (formats as readonly string[]).includes(normalized));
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