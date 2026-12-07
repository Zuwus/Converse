import { getFormatCategory, isSupportedFormat, } from "./formats.js";
export function inspectFile(fileName) {
    const lastDot = fileName.lastIndexOf(".");
    const extension = lastDot > 0
        ? fileName.slice(lastDot + 1).toLowerCase()
        : "";
    const supported = isSupportedFormat(extension);
    return {
        fileName,
        extension,
        format: supported ? extension : null,
        category: getFormatCategory(extension),
        supported,
    };
}
