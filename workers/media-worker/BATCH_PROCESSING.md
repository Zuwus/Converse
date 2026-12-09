# Media worker batch processing

Batch processing is an in-process coordinator in `src/batch`. It dispatches each item to the existing image, audio, or video converter, which performs the Phase 2 validation, FFmpeg conversion, and output validation. The batch module does not invoke FFmpeg or add a queue or database.

## Request and result

Each item needs a unique `id`, `inputPath`, `outputPath`, `mediaType` (`image`, `audio`, or `video`), and optional converter `settings`. A request can include a `batchId` and `concurrency`:

```ts
import { processBatch } from "./batch/index.js";

const summary = await processBatch({
  batchId: "upload-set-42",
  concurrency: 2,
  items: [
    {
      id: "photo-1",
      inputPath: "uploads/photo.png",
      outputPath: "outputs/photo.webp",
      mediaType: "image",
      settings: { quality: 80 },
    },
    {
      id: "track-1",
      inputPath: "uploads/track.wav",
      outputPath: "outputs/track.mp3",
      mediaType: "audio",
      settings: { bitrate: "192k" },
    },
  ],
});
```

The returned summary contains the batch ID, total and per-status counts, overall status, and ordered item results. Item results include timestamps, their final status, and an error message on failure. Overall status is `completed`, `partial_failure`, or `failed`.

## Status and concurrency

Items move through `pending`, `validating`, and `processing`, then finish as `completed` or `failed`. `onItemStatusChange` can observe snapshots as statuses change; errors from this optional observer do not interrupt conversions.

Concurrency defaults to 2 simultaneous items and can be set from 1 to 4. A fixed number of workers pulls items from the input list, so one failed item does not stop the remaining work. Empty batches, duplicate item IDs, duplicate output paths, and output paths that conflict with batch input paths are rejected before processing.

## Tests

Run the Phase 2 and batch FFmpeg integration tests with:

```sh
npm run test --workspace=@converse/media-worker
npm run test:types --workspace=@converse/media-worker
```

Tests create small media fixtures in a temporary directory and remove them afterward.
