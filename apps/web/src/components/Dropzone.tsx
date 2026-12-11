import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { acceptedExtensions } from '../lib/formats'
import { MAX_FILES } from '../lib/files'
import { UploadIcon } from './Icons'
import { Button } from './ui/button'

const ACCEPT = acceptedExtensions()
  .map((extension) => `.${extension}`)
  .join(',')

interface DropzoneProps {
  onFiles: (files: File[]) => void
  compact: boolean
  disabled?: boolean
}

export function Dropzone({ onFiles, compact, disabled = false }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (disabled || !hasFiles(event)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (disabled || !hasFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (disabled || !hasFiles(event)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (disabled || !hasFiles(event)) return
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    const files = Array.from(event.dataTransfer.files)
    if (files.length > 0) onFiles(files)
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    // Reset so choosing the same file again still triggers a change event.
    event.target.value = ''
    if (files.length > 0) onFiles(files)
  }

  const className = ['dropzone', compact ? 'dropzone-compact' : '', dragging ? 'is-dragging' : '', disabled ? 'is-disabled' : '']
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={className}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept={ACCEPT}
        onChange={handleChange}
        disabled={disabled}
        tabIndex={-1}
        aria-label="Choose image, audio, or video files"
      />
      <span className="dropzone-icon" aria-hidden="true">
        <UploadIcon width={compact ? 20 : 26} height={compact ? 20 : 26} />
      </span>
      <div className="dropzone-copy">
        <h3 className="dropzone-title">{disabled ? 'Your batch is in progress' : dragging ? 'Drop files to add them' : compact ? 'Add more files' : 'Add files to convert'}</h3>
        <p className="dropzone-hint">Images, audio, and video · Up to {MAX_FILES} files · 100 MB per file</p>
      </div>
      <div className="dropzone-action">
        <Button type="button" size="lg" onClick={() => inputRef.current?.click()} disabled={disabled}>
          Choose files
        </Button>
      </div>
    </div>
  )
}
