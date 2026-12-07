export const SUPPORTED_FORMATS = {
    video: [
        "mp4", "webm", "mov", "mkv", "avi",
        "mpeg", "3gp",
    ],
    audio: [
        "mp3", "wav", "aac", "flac",
        "ogg", "opus", "m4a",
    ],
    image: [
        "jpg", "jpeg", "png", "webp", "gif",
        "avif", "tiff", "bmp", "heic", "heif",
    ],
    raw: [
        "nef", "cr2", "cr3", "arw", "raf",
        "dng", "orf", "rw2", "pef", "srw",
    ],
};
export function isSupportedFormat(extension) {
    const normalized = extension.toLowerCase().replace(/^\./, "");
    return Object.values(SUPPORTED_FORMATS)
        .some((formats) => formats.includes(normalized));
}
export function getFormatCategory(extension) {
    const normalized = extension.toLowerCase().replace(/^\./, "");
    for (const [category, formats] of Object.entries(SUPPORTED_FORMATS)) {
        if (formats.includes(normalized)) {
            return category;
        }
    }
    return null;
}
