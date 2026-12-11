import { useEffect, useRef, useState } from 'react'
import './App.css'
import { Dropzone } from './components/Dropzone'
import { FileList } from './components/FileList'
import { FormatsSection } from './components/FormatsSection'
import { Brand } from './components/Brand'
import { Summary } from './components/Summary'
import { ThemeToggle } from './components/ThemeToggle'
import { MAX_FILES, createSelectedFile, fileKey } from './lib/files'
import { outputFormatsFor, type MediaCategory } from './lib/formats'
import { createBatch, downloadOutput, getBatchJobs, getJob, openOutputStream, uploadFile, type BatchAccess } from './lib/api'
import { createBatchArchive, saveArchive } from './lib/download-all'
import { TERMINAL_JOB_STATUSES, type TrackedFile } from './lib/jobs'

type RunState = 'idle' | 'uploading' | 'submitting' | 'watching' | 'succeeded' | 'partial' | 'failed' | 'uncertain'
type Theme = 'light' | 'dark'

function initialTheme(): Theme {
  const applied = document.documentElement.dataset.theme
  if (applied === 'light' || applied === 'dark') return applied
  try {
    const saved = localStorage.getItem('converse-theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Storage can be unavailable in private or restricted browsing contexts.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName: string
    types: Array<{ description: string; accept: Record<string, string[]> }>
  }) => Promise<FileSystemFileHandle>
}

function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [items, setItems] = useState<TrackedFile[]>([])
  const [notices, setNotices] = useState<string[]>([])
  const [batch, setBatch] = useState<BatchAccess | null>(null)
  const [runState, setRunState] = useState<RunState>('idle')
  const [runError, setRunError] = useState('')
  const [pollError, setPollError] = useState('')
  const [busy, setBusy] = useState(false)
  const [submissionBlocked, setSubmissionBlocked] = useState(false)
  const [archiveBusy, setArchiveBusy] = useState(false)
  const [archiveProgress, setArchiveProgress] = useState('')
  const [archiveError, setArchiveError] = useState('')
  const busyRef = useRef(false)
  const archiveBusyRef = useRef(false)
  const downloading = useRef(new Set<string>())

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171719' : '#f7f5f0')
    try {
      localStorage.setItem('converse-theme', theme)
    } catch {
      // Keep the current theme even when the browser blocks persistence.
    }
  }, [theme])

  const updateItem = (id: string, changes: Partial<TrackedFile>) => {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item))
  }

  const addFiles = (files: File[]) => {
    if (busyRef.current || batch || submissionBlocked) return
    const known = new Set(items.map((item) => fileKey(item.file)))
    const added: TrackedFile[] = []
    let duplicates = 0
    let overflow = 0

    for (const file of files) {
      const key = fileKey(file)
      if (known.has(key)) {
        duplicates += 1
      } else if (items.length + added.length >= MAX_FILES) {
        overflow += 1
      } else {
        known.add(key)
        added.push({ ...createSelectedFile(file), stage: 'selected' })
      }
    }

    const messages: string[] = []
    if (duplicates > 0) {
      messages.push(`${duplicates} ${duplicates === 1 ? 'file was' : 'files were'} already added and skipped.`)
    }
    if (overflow > 0) {
      messages.push(
        `A batch can hold up to ${MAX_FILES} files. ${overflow} ${overflow === 1 ? 'file was' : 'files were'} not added.`,
      )
    }
    setNotices(messages)
    if (added.length > 0) setItems((current) => [...current, ...added])
  }

  const removeItem = (id: string) => {
    if (busy || batch || items.some((item) => item.uploadedId)) return
    setItems((current) => current.filter((item) => item.id !== id))
    setNotices([])
  }

  const clearItems = () => {
    if (busy || archiveBusyRef.current || (items.some((item) => item.uploadedId) && !batch) || runState === 'watching') return
    setItems([])
    setNotices([])
    setBatch(null)
    setRunState('idle')
    setRunError('')
    setPollError('')
    setSubmissionBlocked(false)
  }

  const setOutputFormat = (id: string, format: string | null) => {
    if (batch || busy) return
    updateItem(id, { outputFormat: format })
  }

  const setCategoryFormat = (category: MediaCategory, format: string) => {
    if (batch || busy) return
    setItems((current) =>
      current.map((item) =>
        item.category === category && outputFormatsFor(category, item.extension).includes(format)
          ? { ...item, outputFormat: format }
          : item,
      ),
    )
  }

  const submitBatch = async () => {
    if (busyRef.current || batch || submissionBlocked) return
    const candidates = items.filter((item) => item.category && !item.issue && item.outputFormat)
    if (!candidates.length) {
      setRunError('Choose an output format for at least one supported file.')
      return
    }

    busyRef.current = true
    setBusy(true)
    setRunError('')
    setPollError('')
    setRunState('uploading')

    try {
      const uploaded = [] as Array<{ item: TrackedFile; sourceFileId: string }>
      for (const item of candidates) {
        let sourceFileId = item.uploadedId
        if (!sourceFileId) {
          updateItem(item.id, { stage: 'uploading', jobError: null })
          try {
            sourceFileId = await uploadFile(item.file, item.extension)
            updateItem(item.id, { stage: 'uploaded', uploadedId: sourceFileId, jobError: null })
          } catch (error) {
            const message = error instanceof Error ? error.message : 'The upload failed. Try again.'
            updateItem(item.id, { stage: 'selected', jobError: message })
            setRunError(`${item.name}: ${message}`)
            setRunState('failed')
            return
          }
        }
        uploaded.push({ item, sourceFileId })
      }

      setRunState('submitting')
      let created
      try {
        created = await createBatch(uploaded.map(({ item, sourceFileId }) => ({
          sourceFileId,
          outputFormat: item.outputFormat!,
        })))
      } catch (error) {
        const message = error instanceof Error ? error.message : 'The API could not create the batch.'
        const isDefinitiveClientRejection = error instanceof Error && 'status' in error && error.status === 400
        if (!isDefinitiveClientRejection) {
          setSubmissionBlocked(true)
          setRunState('uncertain')
          setRunError(`${message} The request may have reached the API; it will not be resubmitted automatically.`)
        } else {
          setRunState('failed')
          setRunError(message)
        }
        return
      }

      const jobsBySource = new Map(created.jobs.map((job) => [job.sourceFileId, job]))
      setItems((current) => current.map((item) => {
        const job = uploaded.find((entry) => entry.item.id === item.id)
        const createdJob = job ? jobsBySource.get(job.sourceFileId) : undefined
        return createdJob ? {
          ...item,
          stage: createdJob.status,
          jobId: createdJob.id,
          jobStatus: createdJob.status,
          jobError: null,
        } : item
      }))
      setBatch({ batchId: created.batchId, accessToken: created.accessToken })
      setRunState('watching')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!batch) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0

    const poll = async () => {
      try {
        const jobs = await getBatchJobs(batch)
        if (!active) return
        failures = 0
        setPollError('')
        setItems((current) => current.map((item) => {
          const job = jobs.find((candidate) => candidate.id === item.jobId)
          return job ? {
            ...item,
            stage: job.status,
            jobStatus: job.status,
            jobProgress: job.progress,
            jobError: job.error,
          } : item
        }))

        if (jobs.length > 0 && jobs.every((job) => TERMINAL_JOB_STATUSES.includes(job.status))) {
          const completed = jobs.filter((job) => job.status === 'completed')
          const details = await Promise.allSettled(completed.map((job) => getJob(batch, job.id)))
          if (!active) return
          setItems((current) => current.map((item) => {
            const index = completed.findIndex((job) => job.id === item.jobId)
            const detail = index >= 0 ? details[index] : undefined
            const outputName = detail?.status === 'fulfilled' ? detail.value.outputs?.[0]?.fileName : undefined
            return outputName ? { ...item, outputName } : item
          }))
          const succeeded = completed.length
          setRunState(succeeded === jobs.length ? 'succeeded' : succeeded > 0 ? 'partial' : 'failed')
          return
        }
        timer = setTimeout(() => { void poll() }, 2000)
      } catch (error) {
        if (!active) return
        failures += 1
        const message = error instanceof Error ? error.message : 'The job status could not be refreshed.'
        setPollError(`${message} Retrying status check (${failures}).`)
        timer = setTimeout(() => { void poll() }, Math.min(2000 * 2 ** Math.min(failures - 1, 3), 15000))
      }
    }

    void poll()
    return () => {
      active = false
      if (timer) clearTimeout(timer)
    }
  }, [batch])

  const handleDownload = async (item: TrackedFile) => {
    if (!batch || archiveBusyRef.current || !item.jobId || downloading.current.has(item.jobId)) return
    downloading.current.add(item.jobId)
    updateItem(item.id, { downloadError: undefined, downloading: true })
    try {
      const outputName = item.outputName ?? `${item.name.replace(/\.[^.]*$/, '')}.${item.outputFormat}`
      await downloadOutput(batch, item.jobId, outputName)
    } catch (error) {
      updateItem(item.id, { downloadError: error instanceof Error ? error.message : 'Download failed. Try again.' })
    } finally {
      downloading.current.delete(item.jobId)
      updateItem(item.id, { downloading: false })
    }
  }

  const handleDownloadAll = async () => {
    if (!batch || archiveBusyRef.current || downloading.current.size > 0) return
    const completed = items.filter((item) => item.stage === 'completed' && item.jobId)
    if (completed.length === 0) return

    archiveBusyRef.current = true
    setArchiveBusy(true)
    setArchiveError('')
    setArchiveProgress('Preparing the ZIP archive…')
    setItems((current) => current.map((item) => item.stage === 'completed'
      ? { ...item, downloading: true, downloadError: undefined }
      : item))

    let writer: WritableStreamDefaultWriter<Uint8Array> | undefined
    try {
      const picker = (window as SavePickerWindow).showSaveFilePicker
      if (picker) {
        const handle = await picker.call(window, {
          suggestedName: 'converse-results.zip',
          types: [{ description: 'ZIP archive', accept: { 'application/zip': ['.zip'] } }],
        })
        const writable = await handle.createWritable()
        writer = writable.getWriter() as WritableStreamDefaultWriter<Uint8Array>
      }

      const archive = await createBatchArchive(
        completed.map((item) => ({
          jobId: item.jobId!,
          fileName: item.outputName ?? `${item.name.replace(/\.[^.]*$/, '')}.${item.outputFormat}`,
        })),
        (jobId) => {
          const item = completed.find((candidate) => candidate.jobId === jobId)
          if (!item) throw new Error('The completed output is no longer available.')
          return openOutputStream(batch, jobId, item.outputName ?? `${item.name.replace(/\.[^.]*$/, '')}.${item.outputFormat}`)
        },
        writer,
        ({ completed: count, total, currentFileName }) => {
          setArchiveProgress(`Downloading output ${count + 1} of ${total}: ${currentFileName}`)
        },
      )
      if (archive) saveArchive(archive)
      setArchiveProgress('ZIP archive ready.')
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      setArchiveError(error instanceof Error ? error.message : 'The ZIP archive could not be prepared. Try again.')
    } finally {
      archiveBusyRef.current = false
      setArchiveBusy(false)
      setArchiveProgress('')
      setItems((current) => current.map((item) => item.downloading ? { ...item, downloading: false } : item))
    }
  }

  const hasFiles = items.length > 0
  const editable = !busy && !batch && !submissionBlocked
  const clearDisabled = busy || archiveBusy || (items.some((item) => item.uploadedId) && !batch) || runState === 'watching'
  const convertableCount = items.filter((item) => item.category && !item.issue && item.outputFormat).length
  const completedOutputCount = items.filter((item) => item.stage === 'completed' && item.jobId).length

  return (
    <div id="top" className="app">
      <main>
        <section className="hero">
          <div className="container">
            <div className="hero-topline">
              <Brand />
              <ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} />
            </div>
            <div className="hero-inner">
              <div>
                <h1>Convert media in one place.</h1>
                <p className="hero-lead">Images, audio, and video—converted into the formats you need. Add files, choose an output, and download your results.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="convert" className="converter" aria-labelledby="workspace-heading">
          <div className="container">
            <div className="workspace-heading">
              <div>
                <h2 id="workspace-heading">{hasFiles ? 'Files to convert' : 'Add files to get started'}</h2>
                <p className="workspace-intro">{hasFiles ? 'Choose an output format for each supported file.' : 'Select files from your device or drop them in the upload area.'}</p>
              </div>
              <p className="workspace-limit">Up to {MAX_FILES} files · 100 MB per file</p>
            </div>
            <ol className="workflow-steps" aria-label="Conversion steps">
              <li><span>1</span> Add files</li>
              <li><span>2</span> Choose formats</li>
              <li><span>3</span> Convert</li>
              <li><span>4</span> Download</li>
            </ol>
            <Dropzone onFiles={addFiles} compact={hasFiles} disabled={!editable} />

            <div className="notices" aria-live="polite" aria-atomic="true">
              {runError && <p className="notice notice-error" role="alert">{runError}</p>}
              {pollError && <p className="notice notice-error" role="status">{pollError}</p>}
              {notices.map((message) => (
                <p key={message} className="notice">
                  {message}
                </p>
              ))}
            </div>

            {hasFiles && (
              <div className="workspace">
                <FileList
                  items={items}
                  onRemove={removeItem}
                  onClear={clearItems}
                  onOutputChange={setOutputFormat}
                  onDownload={handleDownload}
                  editable={editable}
                  batchActive={Boolean(batch)}
                  clearDisabled={clearDisabled}
                />
                <Summary
                  items={items}
                  onBulkFormat={setCategoryFormat}
                  onSubmit={submitBatch}
                  canSubmit={convertableCount > 0 && !busy && !batch && !submissionBlocked}
                  busy={busy}
                  runState={runState}
                  hasBatch={Boolean(batch)}
                  submissionBlocked={submissionBlocked}
                  onClear={clearItems}
                  completedOutputCount={completedOutputCount}
                  archiveBusy={archiveBusy}
                  archiveProgress={archiveProgress}
                  archiveError={archiveError}
                  onDownloadAll={handleDownloadAll}
                />
              </div>
            )}
          </div>
        </section>

        <FormatsSection />
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <a href="#top" className="footer-brand">CONVERSE<span>®</span></a>
          <p>Every format. One destination.</p>
        </div>
      </footer>
    </div>
  )
}

export default App
