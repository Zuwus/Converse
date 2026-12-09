import path from "node:path";
import { access, stat } from "node:fs/promises";

export async function validateInputFile(
  inputPath: string,
  mediaType: "image" | "audio" | "video",
): Promise<void> {
  try {
    await access(inputPath);

    const inputStats = await stat(inputPath);

    if (!inputStats.isFile()) {
      throw new Error("Input path is not a file.");
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Input path is not a file."
    ) {
      throw error;
    }

    throw new Error(
      `Input ${mediaType} does not exist: ${inputPath}`,
    );
  }
}

export function validateDifferentPaths(
  inputPath: string,
  outputPath: string,
): void {
  if (path.resolve(inputPath) === path.resolve(outputPath)) {
    throw new Error("Input and output paths must be different.");
  }
}