import { useEffect, useRef, useState } from 'react'
import { CATEGORY_LABELS, formatLabel, outputFormatsFor } from '../lib/formats'
import { ISSUE_MESSAGES, formatBytes } from '../lib/files'
import type { TrackedFile } from '../lib/jobs'
import { AlertIcon, CategoryIcon, CloseIcon } from './Icons'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Card } from './ui/card'
import { NativeSelect, NativeSelectOption } from './ui/native-select'

interface FileListProps {
  items: TrackedFile[]
  onRemove: (id: string) => void
  onClear: () => void
  onOutputChange: (id: string, format: string | null) => void
  onDownload: (item: TrackedFile) => void
  editable: boolean
  batchActive: boolean
  clearDisabled: boolean
}

export function FileList({ items, onRemove, onClear, onOutputChange, onDownload, editable, batchActive, clearDisabled }: FileListProps) {
  return (
    <Card asChild className="panel gap-0 py-0">
      <section aria-labelledby="files-heading">
      <div className="panel-header">
        <div>
          <h2 id="files-heading" className="panel-title">Files <span className="count">{items.length}</span></h2>
        </div>
        <Button type="button" variant="outline" onClick={onClear} disabled={clearDisabled}>
          {batchActive ? 'New batch' : 'Clear all'} <span aria-hidden="true">↗</span>
        </Button>
      </div>
      <ul className="file-list">
        {items.map((item) => (
          <FileRow key={item.id} item={item} onRemove={onRemove} onOutputChange={onOutputChange} onDownload={onDownload} editable={editable} />
        ))}
      </ul>
      </section>
    </Card>
  )
}

interface FileRowProps {
  item: TrackedFile
  onRemove: (id: string) => void
  onOutputChange: (id: string, format: string | null) => void
  onDownload: (item: TrackedFile) => void
  editable: boolean
}

function FileRow({ item, onRemove, onOutputChange, onDownload, editable }: FileRowProps) {
  const options = item.category ? outputFormatsFor(item.category, item.extension) : []
  const typeLabel = item.category ? CATEGORY_LABELS[item.category].singular : 'Not convertible'

  return (
    <li className={[
      'file-row',
      item.issue ? 'has-issue' : '',
      item.category === 'image' ? 'has-image-preview' : '',
    ].filter(Boolean).join(' ')}>
      {item.category === 'image' ? <ImagePreview file={item.file} name={item.name} /> : (
        <span className="file-icon" aria-hidden="true">
          <CategoryIcon category={item.category} />
        </span>
      )}

      <div className="file-main">
        <p className="file-name" title={item.name}>
          {item.name}
        </p>
        <p className="file-meta">
          <Badge variant="secondary" className="tag">{typeLabel}</Badge>
          {item.extension && <span>.{item.extension.toUpperCase()}</span>}
          <span>{formatBytes(item.size)}</span>
        </p>
        {item.issue && (
          <p className="file-issue" role="note">
            <AlertIcon width={16} height={16} />
            <span>{ISSUE_MESSAGES[item.issue]}</span>
          </p>
        )}
        <p className={`file-status status-${item.stage}`} aria-live="polite">
          {item.stage === 'selected' && (item.issue ? 'Not eligible for conversion' : item.jobError ? 'Upload needs attention' : 'Ready for upload')}
          {item.stage === 'uploading' && 'Uploading file…'}
          {item.stage === 'uploaded' && 'Uploaded · waiting for batch'}
          {item.stage === 'queued' && 'Queued'}
          {item.stage === 'inspecting' && 'Inspecting file'}
          {item.stage === 'processing' && `Converting${item.jobProgress && item.jobProgress > 0 ? ` · ${item.jobProgress}%` : ''}`}
          {item.stage === 'completed' && 'Conversion complete'}
          {item.stage === 'failed' && 'Conversion failed'}
          {item.stage === 'cancelled' && 'Cancelled'}
          {item.jobError && <span className="status-error"> — {item.jobError}</span>}
          {item.downloadError && <span className="status-error"> — {item.downloadError}</span>}
        </p>
      </div>

      {item.category && (
        <label className="field file-output">
          <span className="field-label">Output format</span>
          <NativeSelect
            className="select"
            value={item.outputFormat ?? ''}
            aria-label={`Output format for ${item.name}`}
            disabled={!editable}
            onChange={(event) => onOutputChange(item.id, event.target.value || null)}
          >
            <NativeSelectOption value="">Choose format</NativeSelectOption>
            {options.map((format) => (
              <NativeSelectOption key={format} value={format}>
                {formatLabel(format)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      )}

      <button
        type="button"
        className="icon-button"
        onClick={() => onRemove(item.id)}
        aria-label={`Remove ${item.name}`}
        disabled={!editable || Boolean(item.uploadedId)}
      >
        <CloseIcon width={18} height={18} />
      </button>
      {item.stage === 'completed' && (
        <Button type="button" variant="outline" className="file-download" disabled={item.downloading} onClick={() => onDownload(item)}>
          {item.downloading ? 'Preparing…' : 'Download'} <span aria-hidden="true">↓</span>
        </Button>
      )}
    </li>
  )
}

const MAX_PREVIEW_FILE_BYTES = 40 * 1024 * 1024
const PREVIEW_EDGE = 320
let previewQueue = Promise.resolve()

function ImagePreview({ file, name }: { file: File; name: string }) {
  const [preview, setPreview] = useState<{ file: File; state: 'ready' | 'unavailable' | 'skipped'; url?: string }>()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [fullPreviewUrl, setFullPreviewUrl] = useState<string | null>(null)
  const [fullPreviewFailed, setFullPreviewFailed] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const fullPreviewUrlRef = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    let createdUrl: string | null = null

    if (file.size > MAX_PREVIEW_FILE_BYTES) {
      void Promise.resolve().then(() => {
        if (active) setPreview({ file, state: 'skipped' })
      })
      return () => { active = false }
    }

    const createThumbnail = async () => {
      if (!active) return
      let bitmap: ImageBitmap | undefined
      try {
        bitmap = await createImageBitmap(file)
        if (!active) return

        const scale = Math.min(1, PREVIEW_EDGE / Math.max(bitmap.width, bitmap.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(bitmap.width * scale))
        canvas.height = Math.max(1, Math.round(bitmap.height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas preview is unavailable.')
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close()
        bitmap = undefined

        let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82))
        if (!blob) blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (!blob) throw new Error('This browser cannot create a thumbnail.')
        if (!active) return
        createdUrl = URL.createObjectURL(blob)
        setPreview({ file, state: 'ready', url: createdUrl })
      } catch {
        if (active) setPreview({ file, state: 'unavailable' })
      } finally {
        bitmap?.close()
      }
    }
    const queuedThumbnail = previewQueue.then(createThumbnail)
    previewQueue = queuedThumbnail.then(() => undefined, () => undefined)
    void queuedThumbnail

    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [file])

  const currentPreview = preview?.file === file ? preview : undefined
  const thumbnailUrl = currentPreview?.state === 'ready' ? currentPreview.url : null

  useEffect(() => () => {
    if (fullPreviewUrlRef.current) URL.revokeObjectURL(fullPreviewUrlRef.current)
  }, [])

  useEffect(() => {
    if (previewOpen) {
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal()
      closeButtonRef.current?.focus()
    } else if (dialogRef.current?.open) {
      dialogRef.current.close()
    }
  }, [previewOpen])

  const openPreview = () => {
    setFullPreviewFailed(false)
    const url = URL.createObjectURL(file)
    fullPreviewUrlRef.current = url
    setFullPreviewUrl(url)
    setPreviewOpen(true)
  }

  const releaseFullPreview = () => {
    if (fullPreviewUrlRef.current) URL.revokeObjectURL(fullPreviewUrlRef.current)
    fullPreviewUrlRef.current = null
    setFullPreviewUrl(null)
  }

  const closePreview = () => {
    setPreviewOpen(false)
    releaseFullPreview()
  }

  return (
    <>
      {thumbnailUrl ? (
        <button type="button" className="image-preview-trigger" onClick={openPreview} aria-label={`Open image preview for ${name}`}>
          <img src={thumbnailUrl} alt="" loading="lazy" />
        </button>
      ) : (
        <div className="image-preview-unavailable" role="img" aria-label={`Preview unavailable for ${name}`}>
          <CategoryIcon category="image" />
          <span>{currentPreview?.state === 'skipped' ? 'Preview skipped for large file' : currentPreview?.state === 'unavailable' ? 'Preview unavailable' : 'Preparing preview'}</span>
        </div>
      )}
      <dialog
        ref={dialogRef}
        className="image-preview-dialog"
        aria-label={`Image preview: ${name}`}
        onClose={() => { setPreviewOpen(false); releaseFullPreview() }}
        onClick={(event) => { if (event.target === event.currentTarget) closePreview() }}
      >
        <div className="image-preview-dialog-header">
          <div>
            <h2>{name}</h2>
            <p>{file.name.split('.').pop()?.toUpperCase() ?? 'IMAGE'} · {formatBytes(file.size)}</p>
          </div>
          <button ref={closeButtonRef} type="button" className="icon-button" onClick={closePreview} aria-label="Close image preview">
            <CloseIcon />
          </button>
        </div>
        {fullPreviewUrl && !fullPreviewFailed ? (
          <img className="image-preview-large" src={fullPreviewUrl} alt={`Full preview of ${name}`} onError={() => setFullPreviewFailed(true)} />
        ) : (
          <p className="preview-message">This image format cannot be previewed in this browser.</p>
        )}
      </dialog>
    </>
  )
}
