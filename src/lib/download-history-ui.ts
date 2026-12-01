import type { HistoryItem } from "@/lib/client-api";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001: the download-history
 * section's copy and its pure presentation rules. Every message is about THIS
 * browser's list: nothing here suggests that a file, a download in progress,
 * or anything kept by VideoFetch's servers is deleted.
 */

export const HISTORY_HEADING = "Recent in this browser";
export const CLEAR_HISTORY_LABEL = "Clear history";
export const CLEAR_HISTORY_TITLE = "Clear download history?";
export const CLEAR_HISTORY_DESCRIPTION =
  "This will remove all download history stored in this browser. Your downloaded files and active downloads will not be affected.";
export const CLEAR_HISTORY_CANCEL = "Cancel";
export const CLEAR_HISTORY_CONFIRM = "Clear history";
/** Shown when the list was emptied while the page is open; a page that loads with no history shows no section. */
export const HISTORY_EMPTY = "No recent downloads.";
export const HISTORY_CLEARED_STATUS = "Download history cleared.";
/**
 * The list was cleared, but an older version's copy of some details could not
 * be deleted, or could not be read afterwards to check ("may": both cases).
 */
export const HISTORY_CLEARED_INCOMPLETE_STATUS =
  "Download history cleared from the list, but some of its details may still be stored in this browser.";
export const HISTORY_REMOVE_FAILED = "We couldn't remove this download from the history in this browser.";
/** Shown in the confirmation dialog, which stays open so the person can try again or cancel. */
export const HISTORY_CLEAR_FAILED = "We couldn't clear the download history in this browser. Nothing was changed.";
/**
 * Shown while details of entries that left the list are still stored where an
 * older version of VideoFetch keeps its history — or a deletion there could not
 * be checked — with a control that deletes them.
 */
export const HISTORY_RESIDUE_NOTICE = "Details of some downloads removed from this list may still be stored in this browser.";
export const HISTORY_RESIDUE_ACTION = "Delete leftover details";
export const HISTORY_RESIDUE_DELETED_STATUS = "Leftover download details deleted.";
/**
 * "Delete leftover details" did not end in "done": nothing changed, deleting
 * failed, or the deletion could not be read back to check — "confirm" is true
 * in each case.
 */
export const HISTORY_RESIDUE_FAILED = "We couldn't confirm that the leftover download details were deleted in this browser.";

/** The row's second line: quality and format, e.g. "720p · MP4". */
export function historyItemDetails(item: Pick<HistoryItem, "quality" | "format">): string {
  return [item.quality, item.format ? item.format.toUpperCase() : null].filter(Boolean).join(" · ") || "Processed";
}

function removeLabel(item: HistoryItem, position: number | null): string {
  const context = [historyItemDetails(item), item.status, position === null ? null : `entry ${position}`]
    .filter(Boolean)
    .join(", ");
  return `Remove “${item.title}” (${context}) from history`;
}

/**
 * Each row's Remove button name, in order. The name carries the title, the
 * quality and format, and the outcome; rows that would still share a name
 * (the same video twice at the same quality) also carry their position, so
 * every name is distinct — as voice control and screen-reader element lists
 * need, which read names only.
 */
export function historyRemoveLabels(items: readonly HistoryItem[]): string[] {
  const base = items.map((item) => removeLabel(item, null));
  const counts = new Map<string, number>();
  for (const label of base) counts.set(label, (counts.get(label) ?? 0) + 1);
  return items.map((item, index) => ((counts.get(base[index]) ?? 0) > 1 ? removeLabel(item, index + 1) : base[index]));
}

export function historyRemovedStatus(title: string): string {
  return `Removed “${title}” from history.`;
}

/** The entry left the list (not recorded again while its fingerprint is kept), but an older version's copy of its details could not be deleted or checked. */
export function historyRemoveIncompleteStatus(title: string): string {
  return `Removed “${title}” from the list, but some of its details may still be stored in this browser.`;
}

/**
 * Where keyboard focus goes after the entry at `removedIndex` is removed: the
 * entry that took its place, else the one before it, else nowhere (null: the
 * emptied list). Resolved against the list as it is NOW, which another tab
 * may also have changed.
 */
export function nextFocusIndex(removedIndex: number, remaining: number): number | null {
  if (remaining <= 0) return null;
  return Math.min(Math.max(removedIndex, 0), remaining - 1);
}
