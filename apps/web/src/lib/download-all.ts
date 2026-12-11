import { Zip, ZipPassThrough } from 'fflate'

export interface ArchiveOutput {
  jobId: string
  fileName: string
}

export interface DownloadedOutputStream {
  fileName?: string
  stream: ReadableStream<Uint8Array>
}

export interface ArchiveProgress {
  completed: number
  total: number
  currentFileName: string
}

const ARCHIVE_MIME_TYPE = 'application/zip'

function uniqueName(originalName: string, used: Set<string>): string {
  const safeName = Array.from(originalName.replace(/[\\/]/g, '_'), (character) => {
    const code = character.codePointAt(0) ?? 0
    return code < 32 || code === 127 ? '_' : character
  }).join('')
    .replace(/^\.+$/, 'output')
    .trim() || 'output'
  const extensionIndex = safeName.lastIndexOf('.')
  const base = extensionIndex > 0 ? safeName.slice(0, extensionIndex) : safeName
  const extension = extensionIndex > 0 ? safeName.slice(extensionIndex) : ''
  let candidate = safeName
  let suffix = 2

  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} (${suffix})${extension}`
    suffix += 1
  }

  used.add(candidate.toLowerCase())
  return candidate
}

export async function createBatchArchive(
  outputs: readonly ArchiveOutput[],
  download: (jobId: string) => Promise<DownloadedOutputStream>,
  writer?: WritableStreamDefaultWriter<Uint8Array>,
  onProgress?: (progress: ArchiveProgress) => void,
): Promise<Blob | undefined> {
  const chunks: Array<Uint8Array<ArrayBuffer>> = []
  let writeQueue = Promise.resolve()
  let archiveError: Error | undefined
  const zip = new Zip((error, chunk) => {
    if (error) {
      archiveError = error
      return
    }
    if (writer) {
      writeQueue = writeQueue.then(() => writer.write(chunk)).catch((error: unknown) => {
        archiveError = error instanceof Error ? error : new Error('Could not write the ZIP archive.')
      })
    } else {
      chunks.push(chunk)
    }
  })

  const waitForWrites = async () => {
    await writeQueue
    if (archiveError) throw archiveError
  }

  try {
    const usedNames = new Set<string>()
    for (let index = 0; index < outputs.length; index += 1) {
      const output = outputs[index]
      if (!output) continue
      onProgress?.({ completed: index, total: outputs.length, currentFileName: output.fileName })

      let result: DownloadedOutputStream
      try {
        result = await download(output.jobId)
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'The output download failed.'
        throw new Error(`Could not download “${output.fileName}”: ${reason}`, { cause: error })
      }

      const entry = new ZipPassThrough(uniqueName(result.fileName || output.fileName, usedNames))
      zip.add(entry)
      const reader = result.stream.getReader()
      try {
        while (true) {
          const next = await reader.read()
          if (next.done) break
          entry.push(next.value, false)
          await waitForWrites()
        }
        entry.push(new Uint8Array(), true)
        await waitForWrites()
      } catch (error) {
        await reader.cancel(error).catch(() => undefined)
        throw error
      } finally {
        reader.releaseLock()
      }
    }

    zip.end()
    await waitForWrites()
    if (writer) {
      await writer.close()
      return undefined
    }
    return new Blob(chunks, { type: ARCHIVE_MIME_TYPE })
  } catch (error) {
    zip.terminate()
    if (writer) await writer.abort(error).catch(() => undefined)
    throw error
  }
}

export function saveArchive(blob: Blob, fileName = 'converse-results.zip'): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
