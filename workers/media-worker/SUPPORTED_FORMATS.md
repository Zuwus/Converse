# Media worker format support

`@converse/media-core` recognizes the repository's registered format list. Worker conversion is a smaller, explicit set; registry recognition does not imply conversion support.

| Media type | Registered formats | Implemented conversion formats |
| --- | --- | --- |
| Image | JPG, JPEG, PNG, WebP, GIF, AVIF, TIFF, BMP, HEIC, HEIF | JPG, JPEG, PNG, WebP, GIF, AVIF, TIFF (`.tif` and `.tiff`), BMP |
| Audio | MP3, WAV, AAC, FLAC, OGG, OPUS, M4A | MP3, WAV, AAC, FLAC, OGG, OPUS, M4A |
| Video | MP4, WebM, MOV, MKV, AVI, MPEG, 3GP | MP4, WebM, MOV, MKV, AVI, MPEG, 3GP |
| RAW inputs | NEF, CR2, CR3, ARW, RAF, DNG, ORF, RW2 | Decoded to sRGB TIFF by LibRaw, then converted by FFmpeg to supported image outputs |

HEIC/HEIF conversion is not implemented. Conversion depends on the installed FFmpeg build having the encoders and muxers required for the selected output. The automated conversion suite exercises every implemented extension in the local FFmpeg environment and verifies that each generated file can be inspected and converted again.

Camera RAW conversion uses the LibRaw `dcraw_emu` command line program (`LIBRAW_PATH`, default `dcraw_emu`). It performs demosaicing, applies camera white balance, applies orientation, and converts to sRGB before producing an intermediate TIFF. FFmpeg then encodes and validates the requested image output. The original upload remains untouched. Metadata is not currently copied to final outputs; color output is sRGB. The uploaded extension is only a dispatch hint: LibRaw must parse and decode the actual file bytes, and unsupported camera variants, malformed files, and corrupt inputs fail the job.

The enabled input extensions are CR2, CR3, NEF, ARW, DNG, RAF, ORF, and RW2. This is format-family support, not a guarantee for every model, compression option, or RAW variant. PEF and SRW remain recognized only; PEF is not enabled until an intact sample can be verified through the worker. HEIC/HEIF conversion is not implemented. Conversion requires a compatible FFmpeg build and LibRaw runtime installed on every worker. Set `LIBRAW_PATH` to the full executable path when `dcraw_emu` is not on `PATH`; configure the API to accept the same eight RAW inputs and the worker to provide LibRaw. LibRaw's official site publishes a 64-bit Windows binary archive built with MSVC 2022; Windows workers also need the runtime DLLs shipped with that archive and any required Microsoft Visual C++ runtime.

The API upload limit remains 100 MiB per file. The worker runs LibRaw with a 120-second process timeout. LibRaw documents a default raw-buffer allocation limit of 2048 MiB; this is not a whole-process memory limit, so deployments must also cap memory for the worker process/container. The current queue worker does not apply a per-job operating-system memory limit.

The repository does not bundle LibRaw or RAW fixtures. Integration tests read samples from `RAW_TEST_FIXTURES_DIR` (default `tests/fixtures/raw`); they cover the eight enabled formats when their files are present. The CR2, CR3, NEF, ARW, RAF, ORF, RW2, and camera-native DNG fixtures used for verification were CC0 samples from https://github.com/tellodaniel/revelraw-sample-raw-files. With the official LibRaw 0.22.3 Windows build, each sample converted to JPEG and PNG and the source bytes remained unchanged; a CR3 also passed through the queued storage worker end to end. The suite exercises malformed input through the worker when LibRaw is installed. These results cover one camera sample per family, not every camera model. PEF remains disabled because its downloaded test sample was incomplete and failed its published checksum; the decode failure was therefore not treated as evidence about LibRaw's PEF support.
