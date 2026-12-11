import { detectFormat, type MediaCategory } from './formats'

/** Limits enforced by the API (POST /api/uploads and POST /api/jobs). */
export const MAX_FILES = 25
export const MAX_FILE_BYTES = 100 * 1024 * 1024

export type FileIssue = 'unsupported' | 'heif' | 'raw' | 'empty' | 'too-large'

export interface SelectedFile {
  id: string
  file: File
  name: string
  extension: string
  size: number
  mimeType: string
  /** Set only when the file can be converted. */
  category: MediaCategory | null
  /** Set when the file cannot be converted; explains why. */
  issue: FileIssue | null
  /** The user's chosen output extension, or null until they pick one. */
  outputFormat: string | null
}

export const ISSUE_MESSAGES: Record<FileIssue, string> = {
  unsupported: 'This file type is not supported.',
  heif: 'HEIC and HEIF are recognised, but conversion is not implemented yet.',
  raw: 'This RAW format is recognized, but conversion and browser preview are not available.',
  empty: 'This file is empty.',
  'too-large': 'This file exceeds the 100 MB upload limit.',
}

let sequence = 0

export function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 && dot < fileName.length - 1 ? fileName.slice(dot + 1).toLowerCase() : ''
}

export function fileKey(file: File): string {
  return `${file.name}|${file.size}|${file.lastModified}`
}

export function createSelectedFile(file: File): SelectedFile {
  const extension = getExtension(file.name)
  const detection = detectFormat(extension)

  let issue: FileIssue | null = null
  let category: MediaCategory | null = null

  if (detection.kind === 'unsupported') issue = 'unsupported'
  else if (detection.kind === 'recognised-only') issue = detection.family
  else if (file.size === 0) issue = 'empty'
  else if (file.size > MAX_FILE_BYTES) issue = 'too-large'
  else category = detection.category

  sequence += 1
  return {
    id: `file-${sequence}`,
    file,
    name: file.name,
    extension,
    size: file.size,
    mimeType: file.type || 'Unknown type',
    category,
    issue,
    outputFormat: null,
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`
}
