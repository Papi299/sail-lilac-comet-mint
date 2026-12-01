import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import type { HistoryItem } from "@/lib/client-api";
import {
  CLEAR_HISTORY_DESCRIPTION,
  CLEAR_HISTORY_TITLE,
  HISTORY_EMPTY,
  HISTORY_HEADING,
  HISTORY_RESIDUE_ACTION,
  HISTORY_RESIDUE_NOTICE,
} from "@/lib/download-history-ui";
import { direct } from "@/lib/source-quality-ui.fixtures";
import type { NormalizedFormat, QualityPreset, VideoMetadata } from "@/types/media";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 — what the history
 * section, the format selector's size line and the URL field render. Behaviour
 * that needs a real browser (focus, the dialog, keyboard, layout at 390 px) is
 * checked in the browser review kit; the history's lifecycle through the real
 * page is in history-route-lifecycle.test.ts.
 */

// Node strips types from .ts but cannot load .tsx; see source-quality-render.test.ts.
registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith("file:") || !url.endsWith(".tsx")) return nextLoad(url, context);
    const fileName = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
      fileName,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

const { DownloadHistory } = await import("./history.tsx");
const { FormatSelector } = await import("./format-selector.tsx");
const { UrlInput, CLEAR_RECENT_LINKS_LABEL } = await import("./url-input.tsx");

const noop = () => true;
const done = async () => "done" as const;
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const attributes = (markup: string, name: string) => [...markup.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((m) => m[1]);

const item = (n: number, overrides: Partial<HistoryItem> = {}): HistoryItem => ({
  jobId: n.toString(16).padStart(32, "0"),
  title: `Clip ${n}`,
  thumbnail: null,
  status: "ready",
  format: "mp4",
  quality: "720p",
  completedAt: n,
  ...overrides,
});

function history(items: HistoryItem[], residue = false): string {
  return renderToStaticMarkup(
    createElement(DownloadHistory, { items, residue, onRemove: done, onClear: done, onDeleteResidue: done }),
  );
}

describe("the history section", () => {
  it("is not shown when the page loads with no history (as before)", () => {
    assert.equal(history([]), "");
  });

  it("shows each entry with its details and outcome, a Remove control per entry, and a secondary Clear history", () => {
    const markup = history([item(1), item(2, { status: "failed", quality: null, format: "webm" }), item(3, { status: "cancelled" })]);
    assert.match(text(markup), new RegExp(HISTORY_HEADING));
    assert.match(markup, /<section aria-labelledby="([^"]+)"[^>]*>.*<h2 id="\1"/s);
    assert.match(markup, /<ul role="list"/);
    assert.match(text(markup), /Clip 1 720p · MP4/);
    assert.match(text(markup), /Clip 2 WEBM/);
    assert.deepEqual(attributes(markup, "aria-label"), [
      "Remove “Clip 1” (720p · MP4, ready) from history",
      "Remove “Clip 2” (WEBM, failed) from history",
      "Remove “Clip 3” (720p · MP4, cancelled) from history",
    ]);
    const clear = markup.match(/<button[^>]*aria-haspopup="dialog"[^>]*>([^<]*)<\/button>/);
    assert.ok(clear, "Clear history opens a dialog");
    assert.equal(clear[1], "Clear history");
    assert.match(clear[0], /text-muted-foreground/, "secondary, like the heading");
  });

  it("names every Remove control distinctly, even for the same video twice", () => {
    const labels = attributes(history([item(1, { title: "video" }), item(2, { title: "video" })]), "aria-label");
    assert.equal(new Set(labels).size, 2);
  });

  it("Remove controls are 44 px icon buttons with a hidden icon; the outcome badge moves under the title on phones", () => {
    const markup = history([item(1)]);
    const remove = markup.match(/<button[^>]*aria-label="Remove[^"]*"[^>]*>/)?.[0] ?? "";
    assert.match(remove, /size-11/);
    assert.match(remove, /type="button"/);
    assert.match(markup, /<svg[^>]*aria-hidden="true"/);
    assert.match(markup, /class="[^"]*sm:hidden[^"]*">ready</);
    assert.match(markup, /class="[^"]*hidden[^"]*sm:inline-flex[^"]*">ready</);
    assert.doesNotMatch(markup, / title="/, "no hover-only tooltip");
  });

  it("puts no job id in the page and escapes titles", () => {
    const markup = history([item(1, { title: "<img src=x onerror=alert(1)>" })]);
    assert.ok(!markup.includes(item(1).jobId));
    assert.ok(!markup.includes("<img src=x"));
    assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
  });

  it("offers to delete details an older version left behind — even with no entries, it shows the section to say so", () => {
    assert.equal(history([]), "", "nothing to show, nothing left over: no section");
    const leftover = history([], true);
    assert.match(text(leftover), new RegExp(HISTORY_HEADING));
    assert.ok(text(leftover).includes(HISTORY_RESIDUE_NOTICE));
    const action = leftover.match(/<button[^>]*>([^<]*)<\/button>/);
    assert.equal(action?.[1], HISTORY_RESIDUE_ACTION, "a named control that deletes them");
    assert.ok(text(leftover).includes(HISTORY_EMPTY), "and says the list itself is empty");
    assert.ok(text(history([item(1)], true)).includes(HISTORY_RESIDUE_NOTICE));
    assert.ok(!text(history([item(1)])).includes(HISTORY_RESIDUE_NOTICE));
  });

  it("keeps the confirmation closed (its copy renders only when opened) and has a polite status region", () => {
    const markup = history([item(1)]);
    assert.ok(!markup.includes(CLEAR_HISTORY_TITLE));
    assert.ok(!markup.includes(CLEAR_HISTORY_DESCRIPTION));
    assert.match(markup, /<p role="status" aria-live="polite" class="sr-only"><\/p>/);
  });
});

const preset = (id: string, label: string, fileSize: number | null, extra: Partial<QualityPreset> = {}): QualityPreset => ({
  id,
  label,
  resolution: null,
  container: "mp4",
  fileSize,
  hasVideo: true,
  hasAudio: true,
  formatId: id,
  videoCodec: "avc1",
  audioCodec: "mp4a",
  fps: null,
  ...extra,
});
const format = (id: string, resolution: string, fileSize: number | null): NormalizedFormat => ({
  id,
  resolution,
  width: null,
  height: null,
  fps: null,
  container: "mp4",
  videoCodec: "avc1",
  audioCodec: "mp4a",
  bitrate: null,
  fileSize,
  hasVideo: true,
  hasAudio: true,
});
const video: VideoMetadata = {
  ...direct(),
  presets: [
    preset("preset:best", "Best available", 48_234_496),
    preset("preset:480", "480p", null),
    preset("preset:zero", "Zero", 0),
    preset("preset:audio", "Audio only", 3_145_728, { hasVideo: false, container: "m4a", videoCodec: null }),
    preset("preset:mp3", "Audio only (MP3)", null, { hasVideo: false, container: "mp3", videoCodec: null, audioCodec: "mp3" }),
  ],
  formats: [format("f22", "720p", 26_214_400), format("f18", "360p", null)],
};

function estimate(selectedId: string, simpleMode = true): { line: string; markup: string } {
  const markup = renderToStaticMarkup(
    createElement(FormatSelector, {
      video,
      simpleMode,
      onSimpleMode: noop,
      selectedId,
      onSelect: noop,
      onDownload: noop,
    }),
  );
  const match = markup.match(/<div class="text-sm text-muted-foreground">Estimated size:.*?<\/div>/);
  assert.ok(match, "the estimate line renders");
  return { line: text(match[0]), markup: match[0] };
}

describe("the estimated size line", () => {
  it("shows a reported size, in the foreground", () => {
    const { line, markup } = estimate("preset:best");
    assert.equal(line, "Estimated size: 46 MB");
    assert.match(markup, /<span class="text-foreground">46 MB<\/span>/);
  });

  it("says 'unavailable' (muted) when the selected option has no reported size — never a dash, never 0 B", () => {
    for (const id of ["preset:480", "preset:zero", "preset:mp3", "f18", "", "preset:gone"]) {
      const { line, markup } = estimate(id);
      assert.equal(line, "Estimated size: unavailable", id);
      assert.doesNotMatch(markup, /text-foreground|—|0 B/, id);
    }
  });

  it("follows the selection, in Simple and Advanced mode, for video and audio-only options", () => {
    assert.equal(estimate("preset:audio").line, "Estimated size: 3.0 MB");
    assert.equal(estimate("f22", false).line, "Estimated size: 25 MB");
    assert.equal(estimate("f18", false).line, "Estimated size: unavailable");
    assert.equal(estimate("preset:best", false).line, "Estimated size: 46 MB");
    assert.equal(estimate("preset:mp3", false).line, "Estimated size: unavailable");
  });
});

function selector(selectedId: string, simpleMode = true): string {
  return renderToStaticMarkup(
    createElement(FormatSelector, { video, simpleMode, onSimpleMode: noop, selectedId, onSelect: noop, onDownload: noop }),
  );
}

describe("the format selector when nothing on its list is selected", () => {
  it("claims no container and keeps Download disabled; a listed choice names its container and enables it", () => {
    const none = selector("");
    assert.ok(text(none).includes("Choose a quality"));
    assert.doesNotMatch(text(none), /Format MP4/);
    assert.match(none, /<button[^>]*disabled=""[^>]*>Download<\/button>/);
    const chosen = selector("preset:audio");
    assert.ok(!text(chosen).includes("Choose a quality"));
    assert.match(text(chosen), /Format M4A \/ mp4a/);
    assert.doesNotMatch(chosen, /<button[^>]*disabled=""[^>]*>Download<\/button>/);
  });
});

describe("the URL field", () => {
  it("offers 'Clear recent links' only once it has read recent links (never during server rendering)", () => {
    const markup = renderToStaticMarkup(
      createElement(UrlInput, { value: "https://www.example.com/watch?v=1", onChange: noop, onSubmit: noop }),
    );
    assert.ok(!markup.includes(CLEAR_RECENT_LINKS_LABEL));
    assert.match(markup, /value="https:\/\/www.example.com\/watch\?v=1"/, "the typed link is shown");
    assert.match(markup, /<p role="status" aria-live="polite" class="sr-only"><\/p>/);
  });
});
