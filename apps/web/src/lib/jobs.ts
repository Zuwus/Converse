import type { SelectedFile } from './files'
import type { JobStatus } from './api'

export type FileStage = 'selected' | 'uploading' | 'uploaded' | JobStatus

export interface TrackedFile extends SelectedFile {
  stage: FileStage
  uploadedId?: string
  jobId?: string
  jobStatus?: JobStatus
  jobError?: string | null
  jobProgress?: number
  outputName?: string
  downloadError?: string
  downloading?: boolean
}

export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = ['completed', 'failed', 'cancelled']
