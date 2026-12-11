import type { MediaCategory } from './formats'
import type { DownloadedOutputStream } from './download-all'

const API_ROOT = (import.meta.env?.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
const LOCAL_UPLOAD_BYTES_REQUIRED = 'Upload body must contain file bytes.'

export type JobStatus = 'queued' | 'inspecting' | 'processing' | 'completed' | 'failed' | 'cancelled'

export interface BatchJob {
  id: string
  sourceFileId: string
  mediaType: MediaCategory
  status: JobStatus
}

export interface CreatedBatch {
  batchId: string
  accessToken: string
  jobs: BatchJob[]
}

export interface JobSnapshot {
  id: string
  sourceFileId: string
  outputFormat: string
  status: JobStatus
  progress: number
  error: string | null
  outputs?: Array<{ fileName: string; size: number; mimeType: string }>
}

export interface JobDetails extends JobSnapshot {
  outputs: Array<{ fileName: string; size: number; mimeType: string }>
}

export interface BatchAccess {
  batchId: string
  accessToken: string
}

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function endpoint(path: string): string {
  return `${API_ROOT}${path}`
}

async function responseMessage(response: Response): Promise<string> {
  const payload: unknown = await response.json().catch(() => null)
  if (payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string') {
    return payload.error
  }
  return `The API returned an unexpected response (${response.status}).`
}

async function requireJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new ApiError(await responseMessage(response), response.status)
  try {
    return await response.json() as T
  } catch {
    throw new ApiError('The API returned an invalid response.', response.status)
  }
}

function safeHeaderFileName(name: string): string {
  const ascii = name.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/]/g, '_')
    .replace(/[^\x20-\x7e]/g, '_')
    .trim()
  const safe = ascii.replace(/^\.+/, '').slice(0, 255)
  return safe || 'upload.bin'
}

function contentTypeFor(extension: string): string {
  const types: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
    avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp',
    mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg',
    opus: 'audio/opus', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
    mkv: 'video/x-matroska', avi: 'video/x-msvideo', mpeg: 'video/mpeg', '3gp': 'video/3gpp',
    nef: 'application/octet-stream', cr2: 'application/octet-stream', cr3: 'application/octet-stream',
    arw: 'application/octet-stream', raf: 'application/octet-stream', dng: 'application/octet-stream',
    orf: 'application/octet-stream', rw2: 'application/octet-stream',
  }
  const type = types[extension.toLowerCase()]
  if (!type) throw new ApiError(`The .${extension || 'unknown'} format is not supported for upload.`)
  return type
}

interface R2UploadAuthorization {
  id: string
  uploadUrl: string
  uploadToken: string
  headers: Record<string, string>
}

export async function uploadFile(file: File, extension: string): Promise<string> {
  const fileName = safeHeaderFileName(file.name)
  const authorizationResponse = await fetch(endpoint('/api/uploads'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, contentType: contentTypeFor(extension), size: file.size }),
  })

  if (authorizationResponse.ok) {
    const authorization = await requireJson<R2UploadAuthorization>(authorizationResponse)
    if (!authorization.id || !authorization.uploadUrl || !authorization.uploadToken || !authorization.headers) {
      throw new ApiError('The API returned incomplete signed-upload details.')
    }

    let putResponse: Response
    try {
      putResponse = await fetch(authorization.uploadUrl, { method: 'PUT', headers: authorization.headers, body: file })
    } catch {
      throw new ApiError('The file could not be sent to cloud storage. Check the bucket CORS settings and retry.')
    }
    if (!putResponse.ok) {
      throw new ApiError(`Cloud storage rejected the upload (${putResponse.status}).`)
    }

    const completionResponse = await fetch(endpoint(`/api/uploads/${encodeURIComponent(authorization.id)}/complete`), {
      method: 'POST',
      headers: { 'x-upload-token': authorization.uploadToken },
    })
    await requireJson<{ id: string; status: string }>(completionResponse)
    return authorization.id
  }

  const message = await responseMessage(authorizationResponse)
  if (message !== LOCAL_UPLOAD_BYTES_REQUIRED) throw new ApiError(message, authorizationResponse.status)

  const localResponse = await fetch(endpoint('/api/uploads'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'x-file-name': fileName },
    body: file,
  })
  const result = await requireJson<{ id: string }>(localResponse)
  if (typeof result.id !== 'string') throw new ApiError('The API did not return an uploaded file ID.')
  return result.id
}

export async function createBatch(items: Array<{ sourceFileId: string; outputFormat: string }>): Promise<CreatedBatch> {
  const response = await fetch(endpoint('/api/jobs'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  })
  const batch = await requireJson<CreatedBatch>(response)
  if (!batch.batchId || !batch.accessToken || !Array.isArray(batch.jobs) || batch.jobs.length !== items.length) {
    throw new ApiError('The API returned incomplete batch details.')
  }
  return batch
}

export async function getBatchJobs(batch: BatchAccess): Promise<JobSnapshot[]> {
  const query = new URLSearchParams({ batchId: batch.batchId })
  const response = await fetch(endpoint(`/api/jobs?${query}`), {
    headers: { 'x-batch-token': batch.accessToken },
  })
  const result = await requireJson<{ jobs: JobSnapshot[] }>(response)
  if (!Array.isArray(result.jobs)) throw new ApiError('The API returned an invalid job list.')
  return result.jobs
}

export async function getJob(batch: BatchAccess, jobId: string): Promise<JobDetails> {
  const response = await fetch(endpoint(`/api/jobs/${encodeURIComponent(jobId)}`), {
    headers: { 'x-batch-token': batch.accessToken },
  })
  return requireJson<JobDetails>(response)
}

export async function checkApiHealth(): Promise<boolean> {
  try {
    const response = await fetch(endpoint('/health'), { signal: AbortSignal.timeout(4000) })
    if (!response.ok) return false
    const result: unknown = await response.json()
    return Boolean(result && typeof result === 'object' && 'status' in result && result.status === 'ok')
  } catch {
    return false
  }
}

export async function downloadOutput(batch: BatchAccess, jobId: string, fileName: string): Promise<void> {
  const response = await fetch(endpoint(`/api/jobs/${encodeURIComponent(jobId)}/download`), {
    headers: { 'x-batch-token': batch.accessToken },
  })
  if (!response.ok) throw new ApiError(await responseMessage(response), response.status)

  if (response.headers.get('content-type')?.includes('application/json')) {
    const result = await requireJson<{ downloadUrl: string }>(response)
    if (!result.downloadUrl) throw new ApiError('The API did not return a download URL.')
    const link = document.createElement('a')
    link.href = result.downloadUrl
    link.download = fileName
    link.click()
    return
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

export async function openOutputStream(
  batch: BatchAccess,
  jobId: string,
  fallbackFileName: string,
): Promise<DownloadedOutputStream> {
  const response = await fetch(endpoint(`/api/jobs/${encodeURIComponent(jobId)}/download`), {
    headers: { 'x-batch-token': batch.accessToken },
  })
  if (!response.ok) throw new ApiError(await responseMessage(response), response.status)

  let outputResponse = response
  let fileName = fallbackFileName
  if (response.headers.get('content-type')?.includes('application/json')) {
    const result = await requireJson<{ downloadUrl: string; fileName?: string }>(response)
    if (!result.downloadUrl) throw new ApiError('The API did not return a download URL.')
    fileName = result.fileName || fallbackFileName
    try {
      outputResponse = await fetch(result.downloadUrl)
    } catch {
      throw new ApiError('Cloud storage could not provide this output for the ZIP. Check the bucket CORS settings and retry.')
    }
    if (!outputResponse.ok) throw new ApiError(`Cloud storage rejected the download (${outputResponse.status}).`)
  } else {
    const disposition = outputResponse.headers.get('content-disposition')
    const encodedName = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
    if (encodedName) {
      try {
        fileName = decodeURIComponent(encodedName)
      } catch {
        fileName = fallbackFileName
      }
    }
  }

  if (!outputResponse.body) throw new ApiError('The output response did not contain a readable file stream.')
  return { fileName, stream: outputResponse.body }
}
