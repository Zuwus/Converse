import { inspectFile } from "./index.js";
const testFiles = [
    "photo.nef",
    "photo.dng",
    "photo.jpg",
    "video.mp4",
    "audio.flac",
    "document.pdf",
];
for (const file of testFiles) {
    console.log(inspectFile(file));
}
