import {
  CATEGORY_LABELS,
  CONVERSION_FORMATS,
  MEDIA_CATEGORIES,
  formatLabel,
  type MediaCategory,
} from '../lib/formats'
import { formatBytes } from '../lib/files'
import type { TrackedFile } from '../lib/jobs'
import { CategoryIcon } from './Icons'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { NativeSelect, NativeSelectOption } from './ui/native-select'

interface SummaryProps {
  items: TrackedFile[]
  onBulkFormat: (category: MediaCategory, format: string) => void
  onSubmit: () => void
  canSubmit: boolean
  busy: boolean
  runState: 'idle' | 'uploading' | 'submitting' | 'watching' | 'succeeded' | 'partial' | 'failed' | 'uncertain'
  hasBatch: boolean
  submissionBlocked: boolean
  onClear: () => void
  completedOutputCount: number
  archiveBusy: boolean
  archiveProgress: string
  archiveError: string
  onDownloadAll: () => void
}

export function Summary({
  items,
  onBulkFormat,
  onSubmit,
  canSubmit,
  busy,
  runState,
  hasBatch,
  submissionBlocked,
  onClear,
  completedOutputCount,
  archiveBusy,
  archiveProgress,
  archiveError,
  onDownloadAll,
}: SummaryProps) {
  const convertible = items.filter((item) => item.category !== null)
  const blocked = items.length - convertible.length
  const chosen = convertible.filter((item) => item.outputFormat !== null).length
  const totalBytes = convertible.reduce((sum, item) => sum + item.size, 0)
  const present = MEDIA_CATEGORIES.map((category) => ({
    category,
    count: convertible.filter((item) => item.category === category).length,
  })).filter((entry) => entry.count > 0)

  let actionLabel = chosen > 0 ? `Convert ${chosen} ${chosen === 1 ? 'file' : 'files'}` : 'Choose an output format'
  if (busy && runState === 'uploading') actionLabel = 'Uploading files…'
  else if (busy && runState === 'submitting') actionLabel = 'Starting conversion…'
  else if (runState === 'watching') actionLabel = 'Conversion in progress'
  else if (submissionBlocked) actionLabel = 'Submission needs review'

  const resultMessages: Partial<Record<SummaryProps['runState'], string>> = {
    watching: 'Your files are converting. Completed results will appear here.',
    succeeded: 'All conversions are complete. Your files are ready to download.',
    partial: 'Some files converted successfully. Review the status beside each file.',
    failed: 'No files converted. Review the errors beside each file.',
    uncertain: 'We could not confirm whether the batch started. It will not be resubmitted automatically.',
  }
  const resultMessage = resultMessages[runState]

  return (
    <Card asChild className="summary gap-0 py-0">
      <aside aria-labelledby="summary-heading">
      <div className="summary-heading">
        <h2 id="summary-heading" className="panel-title">{hasBatch ? 'Conversion results' : 'Ready to convert?'}</h2>
        {!hasBatch && <p className="summary-intro">Choose an output format for each supported file. Files upload when you start conversion.</p>}
      </div>

      <dl className="stats">
        <div>
          <dt>Files</dt>
          <dd>{convertible.length}</dd>
        </div>
        <div>
          <dt>Formats selected</dt>
          <dd>{chosen} of {convertible.length}</dd>
        </div>
        <div>
          <dt>Total size</dt>
          <dd>{formatBytes(totalBytes)}</dd>
        </div>
        {blocked > 0 && (
          <div>
            <dt>Need attention</dt>
            <dd>{blocked}</dd>
          </div>
        )}
      </dl>

      {present.length > 0 && (
        <div className="bulk">
          <h3 className="bulk-title">Choose one format for each type</h3>
          {present.map(({ category, count }) => (
            <label key={category} className="bulk-row">
              <span className="bulk-label">
                <CategoryIcon category={category} width={20} height={20} />
                <span>{CATEGORY_LABELS[category].plural} ({count})</span>
              </span>
              <NativeSelect
                className="select"
                value=""
                aria-label={`Set output format for all ${CATEGORY_LABELS[category].plural.toLowerCase()}`}
                disabled={hasBatch || busy}
                onChange={(event) => event.target.value && onBulkFormat(category, event.target.value)}
              >
                <NativeSelectOption value="">Choose format</NativeSelectOption>
                {CONVERSION_FORMATS[category].map((format) => (
                  <NativeSelectOption key={format} value={format}>{formatLabel(format)}</NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          ))}
        </div>
      )}

      <div className="action">
        <Button
          type="button"
          className="button-block"
          disabled={!canSubmit || busy || submissionBlocked || hasBatch}
          onClick={onSubmit}
        >
          {actionLabel}
        </Button>
        {!hasBatch && !busy && !submissionBlocked && (
          <p className="action-note">
            {chosen === 0
              ? convertible.length > 0 ? 'Choose an output format above to enable conversion.' : 'No supported files are ready to convert. Check the file messages for details.'
              : `Ready to upload and convert ${chosen} ${chosen === 1 ? 'file' : 'files'}.`}
          </p>
        )}
        {busy && <p className="action-note" role="status">Preparing your files for conversion.</p>}

        {hasBatch && (
          <div className="archive-action">
            <Button
              type="button"
              variant="outline"
              className="button-block download-all-button"
              disabled={completedOutputCount === 0 || archiveBusy || items.some((item) => item.downloading)}
              onClick={onDownloadAll}
              aria-label={`Download all completed outputs (${completedOutputCount}) as a ZIP file`}
            >
              {archiveBusy ? 'Preparing ZIP…' : 'Download All'}
              {!archiveBusy && <span>{completedOutputCount} ready</span>}
            </Button>
            {archiveProgress && <p className="action-note" role="status" aria-live="polite">{archiveProgress}</p>}
            {archiveError && <p className="archive-error" role="alert">{archiveError}</p>}
          </div>
        )}

        {resultMessage && <p className="action-result" role="status">{resultMessage}</p>}
        {(runState === 'succeeded' || runState === 'partial' || runState === 'failed') && (
          <Button type="button" variant="ghost" className="new-batch-button" onClick={onClear}>Start a new batch</Button>
        )}
      </div>
      </aside>
    </Card>
  )
}
