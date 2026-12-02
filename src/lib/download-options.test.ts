import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NormalizedFormat, QualityPreset, VideoMetadata } from "@/types/media";
import { hasDownloadOptions, initialSelectionId, shownSelectionId } from "./download-options.ts";
import { advancedOptions, qualityOptions } from "./source-quality-ui.ts";

function preset(id: string): QualityPreset {
  return {
    id,
    label: id,
    resolution: null,
    container: "mp4",
    fileSize: null,
    hasVideo: true,
    hasAudio: true,
    formatId: id,
    videoCodec: null,
    audioCodec: null,
    fps: null,
  };
}

function format(id: string, container = "mp4"): NormalizedFormat {
  return {
    id,
    resolution: "720p",
    width: 1280,
    height: 720,
    fps: null,
    container,
    videoCodec: null,
    audioCodec: null,
    bitrate: null,
    fileSize: null,
    hasVideo: true,
    hasAudio: true,
  };
}

function analyzed(
  presets: QualityPreset[],
  formats: NormalizedFormat[],
  extractor = "yt-dlp",
): VideoMetadata {
  return {
    title: "Example",
    thumbnail: null,
    duration: null,
    source: "example.com",
    extractor,
    webpageUrl: "https://example.com/watch",
    formats,
    presets,
    capabilities: { mp3: false, merge: false },
  };
}

describe("no compatible download = zero presets AND zero formats", () => {
  it("presets > 0, formats > 0 → selectable", () => {
    assert.equal(hasDownloadOptions(analyzed([preset("preset:best")], [format("22")])), true);
  });

  it("presets > 0, formats = 0 → selectable", () => {
    assert.equal(hasDownloadOptions(analyzed([preset("preset:best")], [])), true);
  });

  it("presets = 0, formats > 0 → selectable", () => {
    assert.equal(hasDownloadOptions(analyzed([], [format("22")])), true);
  });

  it("presets = 0, formats = 0 → no compatible download", () => {
    assert.equal(hasDownloadOptions(analyzed([], [])), false);
  });

  it("decides from the public shape, not the extractor", () => {
    for (const extractor of ["yt-dlp", "direct"]) {
      assert.equal(hasDownloadOptions(analyzed([], [], extractor)), false);
      assert.equal(hasDownloadOptions(analyzed([], [format("original")], extractor)), true);
    }
  });
});

describe("initial selection", () => {
  it("prefers the first preset", () => {
    const video = analyzed([preset("preset:best"), preset("preset:720p")], [format("22")]);
    assert.equal(initialSelectionId(video), "preset:best");
  });

  it("keeps a concrete-format-only result selectable, with the first format selected", () => {
    const video = analyzed([], [format("43", "webm"), format("18")]);
    assert.equal(hasDownloadOptions(video), true);
    assert.equal(initialSelectionId(video), "43");
  });

  it("selects nothing when there is no compatible download", () => {
    assert.equal(initialSelectionId(analyzed([], [])), "");
  });

  it("has a selection exactly when the result has download options", () => {
    const shapes = [
      analyzed([preset("preset:best")], [format("22")]),
      analyzed([preset("preset:best")], []),
      analyzed([], [format("22")]),
      analyzed([], []),
    ];
    for (const video of shapes) {
      assert.equal(initialSelectionId(video) !== "", hasDownloadOptions(video));
    }
  });
});

describe("P1 sourceQuality is informational only", () => {
  const observed2160: VideoMetadata["sourceQuality"] = {
    observedMaxHeight: 2160,
    deliverableMaxHeight: 720,
    withheld: [{ reason: "unsupported_protocol", count: 2, maxObservedHeight: 2160 }],
    protectedUnenumerated: false,
    maybeProtectedObserved: false,
  };

  it("never changes option detection or the initial selection", () => {
    const shapes = [
      analyzed([preset("preset:best"), preset("preset:720")], []),
      analyzed([], [format("22")]),
      analyzed([], []),
    ];
    for (const video of shapes) {
      const withQuality: VideoMetadata = { ...video, sourceQuality: observed2160 };
      assert.equal(hasDownloadOptions(withQuality), hasDownloadOptions(video));
      assert.equal(initialSelectionId(withQuality), initialSelectionId(video));
    }
  });

  it("does not make an observed-only quality downloadable", () => {
    const video = { ...analyzed([], []), sourceQuality: observed2160 };
    assert.equal(hasDownloadOptions(video), false);
    assert.equal(initialSelectionId(video), "");
  });
});

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001B: what is shown is what
 * is estimated and sent. A direct-media analysis lists Best, Audio only and MP3
 * in Simple mode, and Best, MP3 and the original file in Advanced mode.
 */
describe("the selection shown (and sent) in Simple and Advanced mode", () => {
  const audio = { ...preset("preset:audio"), hasVideo: false, container: "m4a" };
  const mp3 = { ...preset("preset:mp3"), hasVideo: false, container: "mp3" };
  const original = { ...format("direct-original"), resolution: "unknown" };
  const clip = analyzed([preset("preset:best"), audio, mp3], [original], "direct");

  it("a choice the list on screen offers is kept as it is, in either mode", () => {
    assert.equal(shownSelectionId(clip, true, "preset:audio"), "preset:audio");
    assert.equal(shownSelectionId(clip, false, "direct-original"), "direct-original");
    for (const simple of [true, false]) {
      assert.equal(shownSelectionId(clip, simple, "preset:best"), "preset:best", "Best is on both lists");
      assert.equal(shownSelectionId(clip, simple, "preset:mp3"), "preset:mp3", "MP3 is on both lists");
    }
  });

  it("Simple's 'Audio only' after switching to Advanced: nothing selected, never a hidden download", () => {
    assert.equal(shownSelectionId(clip, false, "preset:audio"), "");
  });

  it("an Advanced format after switching back to Simple: nothing selected there either", () => {
    assert.equal(shownSelectionId(clip, true, "direct-original"), "");
  });

  it("whatever is shown is on the list on screen, or nothing — never a substitute", () => {
    const ids = ["", "preset:best", "preset:audio", "preset:mp3", "direct-original", "preset:gone"];
    for (const simple of [true, false]) {
      const listed = (simple ? qualityOptions(clip) : advancedOptions(clip)).map((o) => o.value);
      for (const id of ids) {
        const shown = shownSelectionId(clip, simple, id);
        assert.ok(shown === "" || (shown === id && listed.includes(id)), `${simple ? "Simple" : "Advanced"} ${id} -> ${shown}`);
      }
    }
  });

  it("without raw formats Advanced is not offered, so Simple's choice stands even with the switch on", () => {
    const generic = analyzed([preset("preset:best"), audio], []);
    assert.equal(shownSelectionId(generic, false, "preset:audio"), "preset:audio");
  });

  it("a list with no options at all keeps the choice as before (formats but no presets)", () => {
    const formatsOnly = analyzed([], [original], "direct");
    assert.equal(shownSelectionId(formatsOnly, true, "direct-original"), "direct-original");
  });
});
