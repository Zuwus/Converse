# Media worker format support

`@converse/media-core` recognizes the repository's registered format list. Worker conversion is a smaller, explicit set; registry recognition does not imply conversion support.

| Media type | Registered formats | Implemented conversion formats |
| --- | --- | --- |
| Image | JPG, JPEG, PNG, WebP, GIF, AVIF, TIFF, BMP, HEIC, HEIF | JPG, JPEG, PNG, WebP, GIF, AVIF, TIFF (`.tif` and `.tiff`), BMP |
| Audio | MP3, WAV, AAC, FLAC, OGG, OPUS, M4A | MP3, WAV, AAC, FLAC, OGG, OPUS, M4A |
| Video | MP4, WebM, MOV, MKV, AVI, MPEG, 3GP | MP4, WebM, MOV, MKV, AVI, MPEG, 3GP |
| RAW | NEF, CR2, CR3, ARW, RAF, DNG, ORF, RW2, PEF, SRW | Inspection/recognition only; conversion is not implemented |

HEIC/HEIF conversion is not implemented. Conversion depends on the installed FFmpeg build having the encoders and muxers required for the selected output. The automated conversion suite exercises every implemented extension in the local FFmpeg environment and verifies that each generated file can be inspected and converted again.
