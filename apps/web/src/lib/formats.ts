/**
 * Frontend view of CONVERSE's format support.
 *
 * Source of truth (keep in sync):
 * - Output formats that can actually be converted: `implementedFormats` in
 *   apps/api/src/jobs/app.ts and `CONVERSION_FORMATS` in
 *   workers/media-worker/src/converters/supported-formats.ts.
 * - Formats that are only recognised: `SUPPORTED_FORMATS` in
 *   packages/media-core/src/formats.ts (see workers/media-worker/SUPPORTED_FORMATS.md).
 *
 * A format being recognised does not mean it can be converted.
 */

export type MediaCategory = 'image' | 'audio' | 'video'

export const MEDIA_CATEGORIES: readonly MediaCategory[] = ['image', 'audio', 'video']

export const CATEGORY_LABELS: Record<MediaCategory, { singular: string; plural: string }> = {
  image: { singular: 'Image', plural: 'Images' },
  audio: { singular: 'Audio', plural: 'Audio' },
  video: { singular: 'Video', plural: 'Videos' },
}

/** Formats the platform can convert to (and from). */
export const CONVERSION_FORMATS: Record<MediaCategory, readonly string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'tiff', 'bmp'],
  audio: ['mp3', 'wav', 'aac', 'flac', 'ogg', 'opus', 'm4a'],
  video: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'mpeg', '3gp'],
}

/** `.tif` is accepted by the API as an alias of `.tiff`. */
const INPUT_ALIASES: Record<string, string> = { tif: 'tiff' }

/** RAW camera inputs decoded by the worker's LibRaw integration. */
export const RAW_INPUT_FORMATS = ['nef', 'cr2', 'cr3', 'arw', 'raf', 'dng', 'orf', 'rw2'] as const

export const RECOGNISED_ONLY = {
  image: ['heic', 'heif'],
  raw: ['nef', 'cr2', 'cr3', 'arw', 'raf', 'dng', 'orf', 'rw2', 'pef', 'srw'],
} as const

const DISPLAY_NAMES: Record<string, string> = {
  webp: 'WebP',
}

export function formatLabel(extension: string): string {
  return DISPLAY_NAMES[extension] ?? extension.toUpperCase()
}

/** Collapses equivalent extensions so a file is never offered its own format. */
function canonical(extension: string): string {
  const alias = INPUT_ALIASES[extension] ?? extension
  return alias === 'jpeg' ? 'jpg' : alias
}

export type Detection =
  | { kind: 'convertible'; category: MediaCategory }
  | { kind: 'recognised-only'; family: 'heif' | 'raw' }
  | { kind: 'unsupported' }

export function detectFormat(extension: string): Detection {
  const ext = extension.toLowerCase()
  const normalised = INPUT_ALIASES[ext] ?? ext

  for (const category of MEDIA_CATEGORIES) {
    if (CONVERSION_FORMATS[category].includes(normalised)) {
      return { kind: 'convertible', category }
    }
  }
  if ((RAW_INPUT_FORMATS as readonly string[]).includes(ext)) {
    return { kind: 'convertible', category: 'image' }
  }
  if ((RECOGNISED_ONLY.image as readonly string[]).includes(ext)) {
    return { kind: 'recognised-only', family: 'heif' }
  }
  if ((RECOGNISED_ONLY.raw as readonly string[]).includes(ext)) {
    return { kind: 'recognised-only', family: 'raw' }
  }
  return { kind: 'unsupported' }
}

/** Output formats offered for a source file: same category, excluding its own format. */
export function outputFormatsFor(category: MediaCategory, sourceExtension: string): string[] {
  const own = canonical(sourceExtension.toLowerCase())
  return CONVERSION_FORMATS[category].filter((format) => canonical(format) !== own)
}

/** Every recognised extension, used for the file picker's `accept` filter. */
export function acceptedExtensions(): string[] {
  return [
    ...MEDIA_CATEGORIES.flatMap((category) => CONVERSION_FORMATS[category]),
    ...Object.keys(INPUT_ALIASES),
    ...RECOGNISED_ONLY.image,
    ...RECOGNISED_ONLY.raw,
  ]
}
