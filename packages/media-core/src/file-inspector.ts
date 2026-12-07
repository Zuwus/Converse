import {
  getFormatCategory,
  isSupportedFormat,
  type FormatCategory,
  type SupportedFormat,
} from "./formats.js";

export interface FileInspection {
  fileName: string;
  extension: string;
  format: SupportedFormat | null;
  category: FormatCategory | null;
  supported: boolean;
}

export function inspectFile(fileName: string): FileInspection {
  const lastDot = fileName.lastIndexOf(".");

  const extension =
    lastDot > 0
      ? fileName.slice(lastDot + 1).toLowerCase()
      : "";

  const supported = isSupportedFormat(extension);

  return {
    fileName,
    extension,
    format: supported ? extension as SupportedFormat : null,
    category: getFormatCategory(extension),
    supported,
  };
}