import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { HistoryItem } from "@/lib/client-api";
import {
  CLEAR_HISTORY_CANCEL,
  CLEAR_HISTORY_CONFIRM,
  CLEAR_HISTORY_DESCRIPTION,
  CLEAR_HISTORY_LABEL,
  CLEAR_HISTORY_TITLE,
  HISTORY_CLEAR_FAILED,
  HISTORY_CLEARED_INCOMPLETE_STATUS,
  HISTORY_CLEARED_STATUS,
  HISTORY_EMPTY,
  HISTORY_REMOVE_FAILED,
  HISTORY_RESIDUE_ACTION,
  HISTORY_RESIDUE_DELETED_STATUS,
  HISTORY_RESIDUE_FAILED,
  HISTORY_RESIDUE_NOTICE,
  historyItemDetails,
  historyRemoveIncompleteStatus,
  historyRemoveLabels,
  historyRemovedStatus,
  nextFocusIndex,
} from "@/lib/download-history-ui";

/** VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 — the history section's copy and naming rules. */

const item = (overrides: Partial<HistoryItem>): HistoryItem => ({
  jobId: "0123456789abcdef0123456789abcdef",
  title: "Clip",
  thumbnail: null,
  status: "ready",
  format: "mp4",
  quality: "720p",
  completedAt: 1,
  ...overrides,
});

describe("history copy", () => {
  it("uses the confirmation copy the product owner specified", () => {
    assert.equal(CLEAR_HISTORY_LABEL, "Clear history");
    assert.equal(CLEAR_HISTORY_TITLE, "Clear download history?");
    assert.equal(
      CLEAR_HISTORY_DESCRIPTION,
      "This will remove all download history stored in this browser. Your downloaded files and active downloads will not be affected.",
    );
    assert.equal(CLEAR_HISTORY_CANCEL, "Cancel");
    assert.equal(CLEAR_HISTORY_CONFIRM, "Clear history");
  });

  it("never suggests that files, downloads or anything on a server are deleted", () => {
    const copy = [HISTORY_EMPTY, HISTORY_CLEARED_STATUS, HISTORY_REMOVE_FAILED, HISTORY_CLEAR_FAILED, historyRemovedStatus("Clip")];
    for (const text of copy) assert.doesNotMatch(text, /file|server|account|delet|cancel/i, text);
    for (const text of [HISTORY_REMOVE_FAILED, HISTORY_CLEAR_FAILED]) assert.match(text, /in this browser\./);
    assert.match(HISTORY_CLEAR_FAILED, /Nothing was changed\.$/, "a failed clear changed nothing, and says so");
  });

  it("says what may still be stored, and where: in this browser — never files, downloads or a server", () => {
    const left = [HISTORY_CLEARED_INCOMPLETE_STATUS, historyRemoveIncompleteStatus("Clip"), HISTORY_RESIDUE_NOTICE, HISTORY_RESIDUE_FAILED];
    for (const text of left) {
      assert.doesNotMatch(text, /file|server|account|cancel/i, text);
      assert.match(text, /in this browser\.$/, text);
    }
    assert.doesNotMatch(historyRemoveIncompleteStatus("Clip"), /^Removed “Clip” from history\./, "never the success wording");
    // "may": also said when a deletion could not be checked afterwards, so it must not claim the details are there.
    for (const text of [HISTORY_CLEARED_INCOMPLETE_STATUS, historyRemoveIncompleteStatus("Clip"), HISTORY_RESIDUE_NOTICE]) {
      assert.match(text, /may still be stored in this browser\.$/, text);
    }
    // Shown also when the deletion could not be read back: it must not say the deletion failed.
    assert.match(HISTORY_RESIDUE_FAILED, /^We couldn't confirm that the leftover download details were deleted/);
    assert.equal(HISTORY_RESIDUE_ACTION, "Delete leftover details");
    assert.equal(HISTORY_RESIDUE_DELETED_STATUS, "Leftover download details deleted.");
  });
});

describe("a row's details", () => {
  it("shows the quality and the format in capitals, like the rest of the page", () => {
    assert.equal(historyItemDetails(item({})), "720p · MP4");
    assert.equal(historyItemDetails(item({ quality: null })), "MP4");
    assert.equal(historyItemDetails(item({ format: null })), "720p");
    assert.equal(historyItemDetails(item({ quality: null, format: null })), "Processed");
  });
});

describe("Remove button names", () => {
  it("carry the title, quality, format and outcome", () => {
    assert.deepEqual(historyRemoveLabels([item({ title: "Mountain timelapse", status: "failed" })]), [
      "Remove “Mountain timelapse” (720p · MP4, failed) from history",
    ]);
  });

  it("are distinct for every row, even for the same video twice at the same quality", () => {
    const items = [
      item({ jobId: "a".repeat(32), title: "video" }),
      item({ jobId: "b".repeat(32), title: "video" }),
      item({ jobId: "c".repeat(32), title: "video", quality: "1080p" }),
      item({ jobId: "d".repeat(32), title: "Video" }),
    ];
    const labels = historyRemoveLabels(items);
    assert.equal(new Set(labels).size, labels.length);
    assert.deepEqual(labels, [
      "Remove “video” (720p · MP4, ready, entry 1) from history",
      "Remove “video” (720p · MP4, ready, entry 2) from history",
      "Remove “video” (1080p · MP4, ready) from history",
      "Remove “Video” (720p · MP4, ready) from history",
    ]);
  });

  it("announce what was removed", () => {
    assert.equal(historyRemovedStatus("Clip"), "Removed “Clip” from history.");
  });
});

describe("focus after a keyboard removal", () => {
  it("goes to the entry that took the removed one's place, else the one before, else the emptied list", () => {
    assert.equal(nextFocusIndex(0, 3), 0);
    assert.equal(nextFocusIndex(2, 3), 2);
    assert.equal(nextFocusIndex(3, 3), 2, "the last entry was removed: the one before it");
    assert.equal(nextFocusIndex(7, 2), 1, "another tab shortened the list: still a real entry");
    assert.equal(nextFocusIndex(0, 0), null);
    assert.equal(nextFocusIndex(-1, 2), 0);
  });
});
