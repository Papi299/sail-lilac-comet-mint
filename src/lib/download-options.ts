import { shownOptions } from "@/lib/source-quality-ui";
import type { VideoMetadata } from "@/types/media";

type DownloadChoices = Pick<VideoMetadata, "presets" | "formats">;

/**
 * Whether an analyzed video offers anything to download.
 *
 * A successful analysis can carry no presets AND no formats when none of the
 * source's streams match a supported download. That is not an error, but there
 * is nothing to select. Empty presets alone is NOT that case: a concrete format
 * still downloads.
 */
export function hasDownloadOptions(video: DownloadChoices): boolean {
  return video.presets.length > 0 || video.formats.length > 0;
}

/** The first preset, else the first concrete format, else nothing. */
export function initialSelectionId(video: DownloadChoices): string {
  return video.presets[0]?.id || video.formats[0]?.id || "";
}

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001B: the selection the page
 * shows, estimates and sends. Simple and Advanced list different options but
 * share one choice; a choice the list on screen does not offer (Simple's
 * "Audio only" after switching to Advanced, an Advanced format after switching
 * back) is "" there — the list's placeholder, no size, Download disabled —
 * never a hidden download and never a substitute. The person's choice itself
 * is kept, so switching back shows it again. A list with no options at all (an
 * analysis with formats but no presets, in Simple) keeps the choice as before.
 */
export function shownSelectionId(
  video: Pick<VideoMetadata, "presets" | "formats" | "sourceQuality">,
  simpleMode: boolean,
  selectedId: string,
): string {
  const shown = shownOptions(video, simpleMode);
  return shown.length === 0 || shown.some((option) => option.value === selectedId) ? selectedId : "";
}
