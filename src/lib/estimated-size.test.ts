import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ESTIMATED_SIZE_UNAVAILABLE,
  displayableFileSize,
  estimatedSizeText,
  fileSizeSuffix,
  selectedFileSize,
} from "@/lib/estimated-size";
import { advancedOptions, qualityOptions } from "@/lib/source-quality-ui";
import { direct, generic, quality, xCase, xCasePresets } from "@/lib/source-quality-ui.fixtures";
import type { NormalizedFormat, QualityPreset, VideoMetadata } from "@/types/media";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 — pre-download size: a
 * size the analysis reported is shown; anything else is "unavailable", never a
 * dash, never 0 B, never invented.
 */

const preset = (id: string, fileSize: unknown, extra: Partial<QualityPreset> = {}): QualityPreset => ({
  id,
  label: extra.label ?? id,
  resolution: null,
  container: "mp4",
  fileSize: fileSize as number | null,
  hasVideo: true,
  hasAudio: true,
  formatId: id,
  videoCodec: null,
  audioCodec: null,
  fps: null,
  ...extra,
});
const format = (id: string, resolution: string, fileSize: unknown, extra: Partial<NormalizedFormat> = {}): NormalizedFormat => ({
  id,
  resolution,
  width: null,
  height: null,
  fps: null,
  container: "mp4",
  videoCodec: null,
  audioCodec: null,
  bitrate: null,
  fileSize: fileSize as number | null,
  hasVideo: resolution !== "audio",
  hasAudio: true,
  ...extra,
});

const NOT_A_SIZE: Array<[string, unknown]> = [
  ["null", null],
  ["undefined", undefined],
  ["zero", 0],
  ["negative zero", -0],
  ["negative", -1024],
  ["fractional", 1536.5],
  ["NaN", Number.NaN],
  ["Infinity", Number.POSITIVE_INFINITY],
  ["beyond exact integers", 2 ** 53],
  ["a numeric string", "1048576"],
  ["an object", { bytes: 1 }],
  ["a boolean", true],
];

describe("a reported size", () => {
  it("is a whole number of bytes above zero", () => {
    assert.equal(displayableFileSize(1), 1);
    assert.equal(displayableFileSize(48_234_496), 48_234_496);
    assert.equal(displayableFileSize(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
  });

  for (const [label, value] of NOT_A_SIZE) {
    it(`${label} is not a size: "unavailable", no suffix, never 0 B`, () => {
      assert.equal(displayableFileSize(value), null);
      assert.equal(fileSizeSuffix(value), "");
      assert.equal(estimatedSizeText(displayableFileSize(value)), ESTIMATED_SIZE_UNAVAILABLE);
    });
  }

  it("formats a known size exactly as before", () => {
    assert.equal(estimatedSizeText(48_234_496), "46 MB");
    assert.equal(estimatedSizeText(3_145_728), "3.0 MB");
    assert.equal(fileSizeSuffix(775_168), " · 757 KB");
    assert.equal(ESTIMATED_SIZE_UNAVAILABLE, "unavailable");
  });
});

describe("the estimate follows the current selection", () => {
  const video: Pick<VideoMetadata, "presets" | "formats"> = {
    presets: [
      preset("preset:best", 48_234_496),
      preset("preset:480", null),
      preset("preset:audio", 3_145_728, { hasVideo: false, resolution: "audio" }),
      preset("preset:mp3", null, { hasVideo: false, resolution: "audio", container: "mp3" }),
      preset("preset:zero", 0),
    ],
    formats: [format("f22", "720p", 26_214_400), format("f18", "360p", null), format("f-bad", "480p", -5)],
  };

  it("a preset or a format with a reported size", () => {
    assert.equal(selectedFileSize(video, "preset:best"), 48_234_496);
    assert.equal(selectedFileSize(video, "preset:audio"), 3_145_728);
    assert.equal(selectedFileSize(video, "f22"), 26_214_400);
  });

  it("an option without one — video, MP3 conversion, a zero or malformed value — is unavailable", () => {
    for (const id of ["preset:480", "preset:mp3", "preset:zero", "f18", "f-bad"]) {
      assert.equal(selectedFileSize(video, id), null, id);
    }
  });

  it("nothing selected, or an id the analysis does not list, is unavailable", () => {
    assert.equal(selectedFileSize(video, ""), null);
    assert.equal(selectedFileSize(video, "preset:gone"), null);
  });
});

describe("option labels keep sizes where reported, and only there", () => {
  it("Simple mode: unchanged for real analyses", () => {
    assert.deepEqual(qualityOptions(direct()), [{ value: "preset:best", label: "Best available · 2.7 MB" }]);
    assert.deepEqual(
      qualityOptions(xCase()).map((o) => o.label),
      ["Best downloadable — 360p · 757 KB", "360p · 757 KB", "240p"],
    );
    assert.deepEqual(
      qualityOptions(generic(xCasePresets(), quality())).map((o) => o.label),
      ["Best downloadable — 360p · 757 KB", "360p · 757 KB", "240p"],
    );
  });

  it("Advanced for a direct source: the original's size on both Best and the raw row", () => {
    assert.deepEqual(advancedOptions(direct()), [
      { value: "preset:best", label: "Best available · 2.7 MB" },
      { value: "direct-original", label: "unknown · MP4 · 2.7 MB" },
    ]);
  });

  it("Simple mode: a zero, negative or malformed size gets no suffix (never ' · —' or ' · 0 B')", () => {
    const options = qualityOptions({
      presets: [preset("a", 0), preset("b", -1), preset("c", Number.NaN), preset("d", "12"), preset("e", 1024)],
    });
    assert.deepEqual(options.map((o) => o.label), ["a", "b", "c", "d", "e · 1.0 KB"]);
  });

  it("Advanced: the best and MP3 presets, then every raw format by group, each with its reported size", () => {
    const video = {
      presets: [
        preset("preset:best", 48_234_496, { label: "Best available" }),
        preset("preset:720", 26_214_400, { label: "720p" }),
        preset("preset:mp3", null, { label: "Audio only (MP3)", hasVideo: false, container: "mp3" }),
      ],
      formats: [
        format("f140", "audio", 3_145_728, { container: "m4a", audioCodec: "mp4a", hasVideo: false }),
        format("f137", "1080p", 48_234_496, { fps: 29.97, videoCodec: "avc1", hasAudio: false }),
        format("f22", "720p", null, { videoCodec: "avc1", audioCodec: "mp4a" }),
        format("f-odd", "384p", 1_000, {}),
        format("f-neg", "unknown", -3, {}),
      ],
    };
    assert.deepEqual(advancedOptions(video), [
      { value: "preset:best", label: "Best available · 46 MB" },
      { value: "preset:mp3", label: "Audio only (MP3)" },
      { value: "f137", label: "1080p · MP4 30fps · avc1 · video only · 46 MB" },
      { value: "f22", label: "720p · MP4 · avc1 / mp4a" },
      { value: "f140", label: "Audio · M4A / mp4a · 3.0 MB" },
      { value: "f-neg", label: "unknown · MP4" },
    ]);
  });

  it("a generic analysis sends no raw formats, so Advanced would list its presets only", () => {
    assert.deepEqual(advancedOptions(xCase()), [{ value: "preset:best", label: "Best downloadable — 360p · 757 KB" }]);
  });
});
