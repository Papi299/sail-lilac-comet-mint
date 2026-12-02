import { formatBytes } from "@/lib/utils";
import type { VideoMetadata } from "@/types/media";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001: the size an analysis
 * reported for a download option, as the format selector may show it.
 *
 * Display only, and only what the analysis sent: nothing here estimates,
 * requests or derives a size. A size is shown when it is a whole number of
 * bytes above zero; anything else — null, missing, zero, negative, fractional,
 * not a number, beyond exact integers — is "not reported", never "0 B". The
 * Worker leaves a size out on purpose where it cannot know it in advance (an
 * MP3 conversion, audio taken from a video, most streams), and the selector
 * says so instead of guessing. A reported size is an estimate from the source:
 * the downloaded file can differ.
 */

/** Shown after "Estimated size:" when the selected option has no reported size. */
export const ESTIMATED_SIZE_UNAVAILABLE = "unavailable";

/** A reported size in bytes, or null when there is none that can be shown. */
export function displayableFileSize(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** " · 12 MB" for an option label, or "" when the option has no reported size. */
export function fileSizeSuffix(value: unknown): string {
  const size = displayableFileSize(value);
  return size === null ? "" : ` · ${formatBytes(size)}`;
}

/** The reported size of the selected preset or format, or null. */
export function selectedFileSize(
  video: Pick<VideoMetadata, "presets" | "formats">,
  selectedId: string,
): number | null {
  const preset = video.presets.find((p) => p.id === selectedId);
  if (preset) return displayableFileSize(preset.fileSize);
  const format = video.formats.find((f) => f.id === selectedId);
  return format ? displayableFileSize(format.fileSize) : null;
}

/** The value after "Estimated size:" — a size, or "unavailable". */
export function estimatedSizeText(size: number | null): string {
  return size === null ? ESTIMATED_SIZE_UNAVAILABLE : formatBytes(size);
}
