import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { after, before, test } from "node:test";

import { convertAudio } from "../src/converters/audio-converter.js";
import { convertImage } from "../src/converters/image-converter.js";
import { convertVideo } from "../src/converters/video-converter.js";
import { MEDIA_CONFIG } from "../src/config.js";
import { inspectMedia } from "../src/media-inspector.js";
import { createMetadataSummary } from "../src/metadata-summary.js";
import {
  DEFAULT_BATCH_CONCURRENCY,
  MAX_BATCH_CONCURRENCY,
  processBatch,
  type BatchItem,
  type ImageConversionSettings,
} from "../src/batch/index.js";

const execute = promisify(execFile);
const directory = await mkdtemp(path.join(os.tmpdir(), "converse-media-worker-"));
const imageInput = path.join(directory, "fixture.png");
const animatedGifInput = path.join(directory, "animated.gif");
const audioInput = path.join(directory, "fixture.wav");
const videoInput = path.join(directory, "fixture.mp4");

async function ffmpeg(args: string[]): Promise<void> {
  await execute(MEDIA_CONFIG.ffmpegPath, ["-hide_banner", "-loglevel", "error", ...args]);
}

before(async () => {
  await ffmpeg([
    "-f", "lavfi", "-i", "color=c=red:s=32x32:d=0.2",
    "-frames:v", "1", imageInput,
  ]);
  await ffmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=32x32:rate=5:duration=0.8",
    "-loop", "0", animatedGifInput,
  ]);
  await ffmpeg([
    "-f", "lavfi", "-i", "sine=frequency=440:duration=0.3",
    "-c:a", "pcm_s16le", audioInput,
  ]);
  await ffmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=32x32:rate=25:duration=0.4",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=0.4",
    "-t", "0.4", "-c:v", "libx264", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-shortest", videoInput,
  ]);
});

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

test("FFprobe summarizes available media fields without assuming both stream types", async () => {
  const image = await inspectMedia(imageInput);
  const imageSummary = createMetadataSummary(image);
  assert.equal(imageSummary.filename, path.basename(imageInput));
  assert.equal(imageSummary.audio, null);
  assert.equal(imageSummary.video?.resolution, "32x32");
  assert.ok(imageSummary.fileSizeBytes && imageSummary.fileSizeBytes > 0);

  const audio = createMetadataSummary(await inspectMedia(audioInput));
  assert.equal(audio.video, null);
  assert.equal(audio.audio?.sampleRate, 44100);
});

test("rejects missing, non-file, unsupported, and content-mismatched inputs", async () => {
  await assert.rejects(
    convertAudio({ inputPath: path.join(directory, "missing.wav"), outputPath: path.join(directory, "out.mp3") }),
    /Input audio does not exist/,
  );

  const directoryInput = path.join(directory, "folder.wav");
  await mkdir(directoryInput);
  await assert.rejects(
    convertAudio({ inputPath: directoryInput, outputPath: path.join(directory, "folder.mp3") }),
    /Input path is not a file/,
  );

  await assert.rejects(
    convertImage({ inputPath: imageInput, outputPath: path.join(directory, "out.heic") }),
    /conversion is not implemented for \.heic/,
  );

  const mislabeledAudio = path.join(directory, "mislabeled.mp3");
  await writeFile(mislabeledAudio, await readFile(imageInput));
  await assert.rejects(
    convertAudio({ inputPath: mislabeledAudio, outputPath: path.join(directory, "out.wav") }),
    /content does not match/,
  );

  const malformedImage = path.join(directory, "malformed.png");
  await writeFile(malformedImage, "not an image");
  await assert.rejects(
    convertImage({ inputPath: malformedImage, outputPath: path.join(directory, "bad.jpg") }),
    /content does not match|Unable to inspect media file/,
  );

  const mislabeledVideo = path.join(directory, "mislabeled.mp4");
  await writeFile(mislabeledVideo, await readFile(audioInput));
  await assert.rejects(
    convertVideo({ inputPath: mislabeledVideo, outputPath: path.join(directory, "out.mkv") }),
    /content does not match/,
  );
});

test("rejects invalid conversion settings and input/output conflicts", async () => {
  await assert.rejects(
    convertImage({ inputPath: imageInput, outputPath: path.join(directory, "quality.jpg"), quality: 101 }),
    /Image quality must be a number between 1 and 100/,
  );
  await assert.rejects(
    convertAudio({ inputPath: audioInput, outputPath: path.join(directory, "bitrate.mp3"), bitrate: "900k" }),
    /Audio bitrate must be between 8k and 512k/,
  );
  await assert.rejects(
    convertVideo({ inputPath: videoInput, outputPath: path.join(directory, "crf.mp4"), crf: 60 }),
    /Video CRF must be a number between 0 and 51/,
  );
  await assert.rejects(
    convertVideo({ inputPath: videoInput, outputPath: path.join(directory, "codec.mp4"), videoCodec: "unknown" }),
    /Unsupported video codec/,
  );
  await assert.rejects(
    convertImage({ inputPath: imageInput, outputPath: imageInput }),
    /Input and output paths must be different/,
  );
  await assert.rejects(
    convertImage({ inputPath: imageInput, outputPath: imageInput.toUpperCase() }),
    /Input and output paths must be different/,
  );
  await assert.rejects(
    convertAudio({
      inputPath: audioInput,
      outputPath: path.join(directory, "codec-container-mismatch.mp3"),
      audioCodec: "libvorbis",
    }),
    /Media conversion failed/,
  );
});

test("converts and reopens every implemented image format", async () => {
  const formats = ["jpg", "jpeg", "png", "webp", "gif", "avif", "tif", "tiff", "bmp"];

  for (const format of formats) {
    const output = path.join(directory, `image-output.${format}`);
    const roundTrip = path.join(directory, `image-roundtrip-${format}.png`);
    await convertImage({
      inputPath: imageInput,
      outputPath: output,
      quality: ["jpg", "jpeg", "webp"].includes(format) ? 80 : undefined,
    });
    const inspection = await inspectMedia(output);
    assert.ok(inspection.streams.some((stream) => stream.codec_type === "video"));
    await convertImage({ inputPath: output, outputPath: roundTrip });
    assert.ok((await inspectMedia(roundTrip)).streams.some((stream) => stream.codec_type === "video"));
  }
});

test("preserves animated GIF frames when converting to GIF", async () => {
  const output = path.join(directory, "animated-output.gif");
  await convertImage({ inputPath: animatedGifInput, outputPath: output });
  const inspection = await inspectMedia(output);
  assert.ok(inspection.streams.some((stream) => stream.codec_type === "video"));
  assert.ok(Number(inspection.streams[0]?.duration) >= 0.6);
});

test("converts and reopens every implemented audio format with compression settings", async () => {
  const formats = ["mp3", "wav", "aac", "flac", "ogg", "opus", "m4a"];

  for (const format of formats) {
    const output = path.join(directory, `audio-output.${format}`);
    const roundTrip = path.join(directory, `audio-roundtrip-${format}.wav`);
    await convertAudio({
      inputPath: audioInput,
      outputPath: output,
      bitrate: format === "mp3" ? "96k" : undefined,
      sampleRate: format === "opus" ? undefined : 22050,
    });
    assert.ok((await inspectMedia(output)).streams.some((stream) => stream.codec_type === "audio"));
    await convertAudio({ inputPath: output, outputPath: roundTrip });
    assert.ok((await inspectMedia(roundTrip)).streams.some((stream) => stream.codec_type === "audio"));
  }
});

test("converts and reopens every implemented video format while preserving audio", async () => {
  const formats = ["mp4", "webm", "mov", "mkv", "avi", "mpeg", "3gp"];

  for (const format of formats) {
    const output = path.join(directory, `video-output.${format}`);
    const roundTrip = path.join(directory, `video-roundtrip-${format}.mp4`);
    await convertVideo({
      inputPath: videoInput,
      outputPath: output,
      videoCodec:
        format === "webm" ? "libvpx-vp9" : undefined,
      audioCodec: format === "webm" ? "libopus" : undefined,
      preset: format === "webm" || format === "3gp" ? undefined : "ultrafast",
      crf: format === "webm" || format === "3gp" ? undefined : 30,
    });
    const inspection = await inspectMedia(output);
    assert.ok(inspection.streams.some((stream) => stream.codec_type === "video"));
    assert.ok(inspection.streams.some((stream) => stream.codec_type === "audio"));
    await convertVideo({ inputPath: output, outputPath: roundTrip });
    assert.ok((await inspectMedia(roundTrip)).streams.some((stream) => stream.codec_type === "video"));
  }
});

test("refuses existing outputs unless overwrite is explicit, then validates the result", async () => {
  const output = path.join(directory, "existing.jpg");
  const sentinel = Buffer.from("keep this file");
  await writeFile(output, sentinel);

  await assert.rejects(
    convertImage({ inputPath: imageInput, outputPath: output }),
    /Output file already exists/,
  );
  assert.deepEqual(await readFile(output), sentinel);

  await convertImage({ inputPath: imageInput, outputPath: output, overwrite: true });
  assert.ok((await inspectMedia(output)).streams.some((stream) => stream.codec_type === "video"));
});

function imageBatchItem(
  id: string,
  outputName: string,
  settings: ImageConversionSettings = {},
): BatchItem {
  return {
    id,
    inputPath: imageInput,
    outputPath: path.join(directory, outputName),
    mediaType: "image",
    settings,
  };
}

test("rejects empty batches, invalid concurrency, duplicate IDs, and path conflicts", async () => {
  await assert.rejects(processBatch({ items: [] }), /at least one item/);
  await assert.rejects(
    processBatch({ items: [imageBatchItem("one", "limit.jpg")], concurrency: MAX_BATCH_CONCURRENCY + 1 }),
    /concurrency must be an integer/,
  );
  await assert.rejects(
    processBatch({
      items: [imageBatchItem("same", "first.jpg"), imageBatchItem("same", "second.jpg")],
    }),
    /Duplicate batch item ID/,
  );
  await assert.rejects(
    processBatch({
      items: [imageBatchItem("first", "shared.jpg"), imageBatchItem("second", "shared.jpg")],
    }),
    /Duplicate batch output path/,
  );

  const conflictInput = path.join(directory, "input-conflict.png");
  await writeFile(conflictInput, await readFile(imageInput));
  await assert.rejects(
    processBatch({
      items: [
        imageBatchItem("first", "input-conflict.png"),
        {
          id: "second",
          inputPath: conflictInput,
          outputPath: path.join(directory, "safe-output.jpg"),
          mediaType: "image",
        },
      ],
    }),
    /conflicts with an input path/,
  );
});

test("processes a single-file batch and returns a complete summary", async () => {
  const summary = await processBatch({
    batchId: "single-file",
    items: [imageBatchItem("one", "batch-single.jpg", { quality: 80 })],
  });

  assert.equal(summary.batchId, "single-file");
  assert.equal(summary.totalFiles, 1);
  assert.equal(summary.completedCount, 1);
  assert.equal(summary.failedCount, 0);
  assert.equal(summary.pendingCount, 0);
  assert.equal(summary.processingCount, 0);
  assert.equal(summary.overallStatus, "completed");
  assert.equal(summary.items[0]?.status, "completed");
  assert.ok(summary.items[0]?.startedAt);
  assert.ok(summary.items[0]?.completedAt);
  assert.equal(DEFAULT_BATCH_CONCURRENCY, 2);
});

test("processes multiple successful tasks with bounded, configurable concurrency", async () => {
  const events: Array<{ id: string; status: string }> = [];
  let active = 0;
  let maximumActive = 0;
  const summary = await processBatch(
    {
      items: [
        imageBatchItem("one", "batch-many-1.jpg"),
        {
          id: "two",
          inputPath: audioInput,
          outputPath: path.join(directory, "batch-many-2.mp3"),
          mediaType: "audio",
          settings: { bitrate: "96k" },
        },
        {
          id: "three",
          inputPath: videoInput,
          outputPath: path.join(directory, "batch-many-3.mp4"),
          mediaType: "video",
          settings: { videoCodec: "libx264", audioCodec: "aac", preset: "ultrafast" },
        },
        imageBatchItem("four", "batch-many-4.webp"),
      ],
      concurrency: 2,
    },
    {
      onItemStatusChange: (item) => {
        events.push({ id: item.id, status: item.status });
        if (item.status === "validating") {
          active += 1;
          maximumActive = Math.max(maximumActive, active);
        } else if (item.status === "completed" || item.status === "failed") {
          active -= 1;
        }
      },
    },
  );

  assert.equal(summary.completedCount, 4);
  assert.equal(summary.failedCount, 0);
  assert.equal(summary.overallStatus, "completed");
  assert.ok(maximumActive <= 2);
  assert.equal(active, 0);
  assert.ok(events.some((event) => event.status === "processing"));
});

test("isolates per-item failures and reports accurate mixed and failed summaries", async () => {
  const mixed = await processBatch({
    items: [
      imageBatchItem("success", "batch-mixed.jpg"),
      {
        id: "missing",
        inputPath: path.join(directory, "does-not-exist.png"),
        outputPath: path.join(directory, "batch-missing.jpg"),
        mediaType: "image",
      },
      {
        id: "unsupported",
        inputPath: path.join(directory, "camera.nef"),
        outputPath: path.join(directory, "batch-raw.png"),
        mediaType: "image",
      },
    ],
    concurrency: 2,
  });

  assert.equal(mixed.totalFiles, 3);
  assert.equal(mixed.completedCount, 1);
  assert.equal(mixed.failedCount, 2);
  assert.equal(mixed.pendingCount, 0);
  assert.equal(mixed.processingCount, 0);
  assert.equal(mixed.overallStatus, "partial_failure");
  assert.equal(mixed.items[0]?.status, "completed");
  assert.match(mixed.items[1]?.errorMessage ?? "", /does not exist/);
  assert.match(
    mixed.items[2]?.errorMessage ?? "",
    /Unsupported image input format|conversion is not implemented/,
  );

  const invalidSettings = await processBatch({
    items: [imageBatchItem("bad-settings", "batch-invalid.jpg", { quality: 120 })],
  });
  assert.equal(invalidSettings.failedCount, 1);
  assert.equal(invalidSettings.overallStatus, "failed");
  assert.match(invalidSettings.items[0]?.errorMessage ?? "", /quality must be/);
});

test("runs one worker when concurrency is set to one", async () => {
  const events: Array<{ id: string; status: string }> = [];
  const summary = await processBatch(
    {
      items: [
        imageBatchItem("serial-one", "batch-serial-1.jpg"),
        imageBatchItem("serial-two", "batch-serial-2.jpg"),
      ],
      concurrency: 1,
    },
    { onItemStatusChange: (item) => events.push({ id: item.id, status: item.status }) },
  );

  const firstCompleted = events.findIndex(
    (event) => event.id === "serial-one" && event.status === "completed",
  );
  const secondStarted = events.findIndex(
    (event) => event.id === "serial-two" && event.status === "validating",
  );
  assert.ok(firstCompleted >= 0 && firstCompleted < secondStarted);
  assert.equal(summary.completedCount, 2);
});
