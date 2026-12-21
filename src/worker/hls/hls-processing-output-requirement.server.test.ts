import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import type { ChildProcess, SpawnOptions } from "node:child_process";
import { EventEmitter } from "node:events";
import { readdirSync } from "node:fs";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { AppError } from "@/lib/errors";
import { resolveFfprobePath, type LocalMediaProbe } from "@/services/processing/ffprobe.server.ts";
import { setProcessRunnerTestHooks, type SpawnImpl } from "@/services/processing/process-runner.server.ts";
import { AGGREGATE_FILE_NAME, FMP4_AGGREGATE_FILE_NAME } from "./hls-fragment-acquisition.server.ts";
import {
  processAcquiredClearHlsMedia,
  type ClearHlsAcquiredMedia,
  type ClearHlsProcessingPrimitives,
} from "./hls-execution.server.ts";
import {
  HLS_OUTPUT_FILE_NAME,
  HLS_OUTPUT_PARTIAL_FILE_NAME,
  assertClearHlsOutputRequirement,
  processClearHlsFmp4ToMp4,
  processClearHlsTsToMp4,
  type ClearHlsProcessingOutputRequirement,
} from "./hls-processing.server.ts";
import {
  clearHlsHeightMeetsRequirement,
  snapshotClearHlsOutputRequirement,
  type ClearHlsOutputRequirement,
} from "./hls-source-selection.ts";

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * FINAL-OUTPUT integrity of a proof-admitted clear-HLS rendition (§6.1).
 *
 * The analysis-time proof inspected a bounded part of the first media resource
 * only. HLS-4 re-establishes, from the produced MP4 itself, that its height is
 * on the selected rung and that its duration is established and within the
 * EXISTING maximum — and refuses delivery otherwise. A declared-audio rendition
 * (no requirement) keeps its argv, parse and failure modes exactly.
 *
 * Every subprocess here is scripted: nothing real is spawned.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const TESTDATA = join(ROOT, "src/services/processing/testdata");
const FFPROBE = resolveFfprobePath();
const ISO = "mov,mp4,m4a,3gp,3g2,mj2";
const SHAPE_ENTRIES = "format=format_name:stream=codec_type";
const OUTPUT_ENTRIES = "format=format_name,duration:stream=codec_type,height";

function pinned(name: string): Promise<string> {
  return readFile(join(TESTDATA, `pinned-ffprobe-${name}.json`), "utf8");
}

/** An output-facts probe document of the merged MP4. */
function outputDoc(opts: {
  readonly height?: unknown;
  readonly duration?: unknown;
  readonly kinds?: readonly string[];
} = {}): string {
  const kinds = opts.kinds ?? ["video", "audio"];
  const format: Record<string, unknown> = { format_name: ISO };
  if (!("duration" in opts) || opts.duration !== undefined) format.duration = "duration" in opts ? opts.duration : "12.480000";
  return JSON.stringify({
    programs: [],
    streams: kinds.map((codec_type) =>
      codec_type === "video" && !("height" in opts && opts.height === undefined)
        ? { codec_type, height: "height" in opts ? opts.height : 1080 }
        : { codec_type },
    ),
    format,
  });
}

function requirement(
  minHeight: number,
  maxHeightExclusive: number | null,
  maxDurationSeconds = 7200,
): ClearHlsProcessingOutputRequirement {
  return Object.freeze({ minHeight, maxHeightExclusive, maxDurationSeconds });
}

const RUNG_1080 = requirement(1080, 1440);

// ── Workspace and scripted subprocesses ─────────────────────────────────────

let workDir = "";
let workDirReal = "";
let controller = new AbortController();

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "hls4-req-"));
  workDirReal = await realpath(workDir);
  controller = new AbortController();
});

afterEach(async () => {
  setProcessRunnerTestHooks(null);
  await rm(workDir, { recursive: true, force: true });
});

type Step = { kind: "probe"; stdout: string } | { kind: "ffmpeg" };

function harness(steps: readonly Step[]) {
  const calls: { command: string; args: string[]; options: SpawnOptions }[] = [];
  const children: (EventEmitter & { pid?: number })[] = [];
  const spawnImpl: SpawnImpl = (command, args, options) => {
    const index = calls.length;
    calls.push({ command, args: [...args], options });
    const child = new EventEmitter() as EventEmitter & {
      pid?: number;
      stdout: PassThrough;
      stderr: PassThrough;
      kill: () => boolean;
    };
    child.pid = 79_000 + index;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    children.push(child);
    const step = steps[index];
    queueMicrotask(() => {
      if (step === undefined) {
        setImmediate(() => child.emit("close", 97));
        return;
      }
      if (step.kind === "probe") {
        child.stdout.write(step.stdout);
        setImmediate(() => child.emit("close", 0));
        return;
      }
      void (async () => {
        await writeFile(args[args.length - 1] as string, Buffer.alloc(2048, 0x11));
        setImmediate(() => child.emit("close", 0));
      })();
    });
    return child as unknown as ChildProcess;
  };
  setProcessRunnerTestHooks({
    platform: "linux",
    spawn: spawnImpl,
    processKill: (pid) => {
      const owner = children.find((child) => child.pid === -pid);
      if (owner) queueMicrotask(() => owner.emit("close", null));
      return true;
    },
  });
  return { calls };
}

async function tsSource() {
  const filePath = join(workDir, AGGREGATE_FILE_NAME);
  await writeFile(filePath, Buffer.alloc(4096, 0x47));
  return Object.freeze({ filePath, segmentType: "mpegts" as const, fileSize: 4096 });
}

async function fmp4Source() {
  const filePath = join(workDir, FMP4_AGGREGATE_FILE_NAME);
  await writeFile(filePath, Buffer.alloc(4096, 0x22));
  return Object.freeze({ filePath, segmentType: "fmp4" as const, fileSize: 4096 });
}

async function processTs(outputRequirement?: unknown) {
  return processClearHlsTsToMp4({
    source: await tsSource(),
    workDir,
    timeoutMs: 5_000,
    maxOutputBytes: 1_000_000,
    signal: controller.signal,
    ...(outputRequirement === undefined ? {} : { outputRequirement: outputRequirement as ClearHlsProcessingOutputRequirement }),
  });
}

/** A run's outcome as data, so a SUCCESS is asserted rather than assumed. */
async function settle(run: Promise<{ readonly container: string }>): Promise<unknown> {
  return run.then(
    (r) => ({ ok: true, container: r.container }),
    (err: unknown) => ({ ok: false, code: err instanceof AppError ? err.code : String(err) }),
  );
}

async function rejectsWith(code: string, fn: () => Promise<unknown>, label?: string): Promise<void> {
  await assert.rejects(fn, (err: unknown) => {
    assert.ok(err instanceof AppError, `expected AppError, got ${String(err)}`);
    assert.equal(err.code, code, label);
    return true;
  });
}

const entriesOf = (call: { args: string[] }) => call.args[call.args.indexOf("-show_entries") + 1];
const outputs = () => readdirSync(workDirReal).filter((n) => n === HLS_OUTPUT_FILE_NAME || n === HLS_OUTPUT_PARTIAL_FILE_NAME);

// ── The declared-audio path is untouched ─────────────────────────────────────

describe("HLS-4 output requirement: absent means unchanged", () => {
  it("keeps the shape-only argv and parse for a declared-audio rendition", async () => {
    const { calls } = harness([
      { kind: "probe", stdout: await pinned("mpegts-muxed") },
      { kind: "ffmpeg" },
      // The pinned capture carries neither height nor duration: no requirement,
      // so neither is needed.
      { kind: "probe", stdout: await pinned("iso-bmff-merged") },
      { kind: "probe", stdout: await pinned("iso-bmff-merged") },
    ]);
    const result = await processTs();
    assert.equal(result.container, "mp4");
    assert.equal(calls.length, 4);
    for (const at of [0, 2, 3]) {
      assert.equal(calls[at]!.command, FFPROBE);
      assert.equal(entriesOf(calls[at]!), SHAPE_ENTRIES, `probe ${at} keeps the shape argv`);
    }
  });
});

// ── The requirement, enforced from the produced output ───────────────────────

describe("HLS-4 output requirement: resolution and duration from the measured output", () => {
  async function scripted(produced: string, final = produced) {
    return harness([
      { kind: "probe", stdout: await pinned("mpegts-muxed") },
      { kind: "ffmpeg" },
      { kind: "probe", stdout: produced },
      { kind: "probe", stdout: final },
    ]);
  }

  it("delivers an output on the selected rung within the existing duration limit", async () => {
    const { calls } = await scripted(outputDoc({ height: 1080, duration: "12.480000" }));
    const result = await processTs(RUNG_1080);
    assert.equal(result.container, "mp4");
    assert.equal(entriesOf(calls[0]!), SHAPE_ENTRIES, "the SOURCE probe is unchanged");
    assert.equal(entriesOf(calls[2]!), OUTPUT_ENTRIES, "the produced output carries its facts");
    assert.equal(entriesOf(calls[3]!), OUTPUT_ENTRIES, "the finalized output too");
    assert.deepEqual(outputs(), [HLS_OUTPUT_FILE_NAME]);
  });

  it("refuses an output below or above the selected rung — never a wrong resolution label", async () => {
    for (const height of [720, 1079, 1440, 2160]) {
      const { calls } = await scripted(outputDoc({ height }));
      await rejectsWith("PROCESSING_FAILED", () => processTs(RUNG_1080), String(height));
      assert.equal(calls.length, 3, "refused at the produced output, before finalization");
      assert.deepEqual(outputs(), [], "no successful-looking output remains");
      setProcessRunnerTestHooks(null);
    }
  });

  it("accepts every height on the rung, and anything above the tallest rung's floor", async () => {
    for (const [req, height] of [
      [RUNG_1080, 1080],
      [RUNG_1080, 1439],
      [requirement(2160, null), 2160],
      [requirement(2160, null), 4320],
    ] as const) {
      await scripted(outputDoc({ height }));
      assert.deepEqual(await settle(processTs(req)), { ok: true, container: "mp4" }, `${height} on ${JSON.stringify(req)}`);
      await rm(join(workDirReal, HLS_OUTPUT_FILE_NAME), { force: true });
      setProcessRunnerTestHooks(null);
    }
  });

  it("refuses an output whose height is not established", async () => {
    for (const height of [undefined, 0, -1, 1080.5, "1080", 16_385]) {
      await scripted(outputDoc({ height }));
      await rejectsWith("PROCESSING_FAILED", () => processTs(RUNG_1080), String(height));
      assert.deepEqual(outputs(), []);
      setProcessRunnerTestHooks(null);
    }
  });

  it("refuses MISSING or malformed duration evidence — missing is not a pass", async () => {
    for (const duration of [undefined, "N/A", "", "12.48", "-1.000000", "1e3", 12.48]) {
      await scripted(outputDoc({ duration }));
      await rejectsWith("PROCESSING_FAILED", () => processTs(RUNG_1080), String(duration));
      assert.deepEqual(outputs(), []);
      setProcessRunnerTestHooks(null);
    }
  });

  it("applies the EXISTING maximum by the analysis gate's own comparison: strictly greater is TOO_LONG", async () => {
    await scripted(outputDoc({ duration: "7200.000000" }));
    assert.deepEqual(await settle(processTs(RUNG_1080)), { ok: true, container: "mp4" }, "exactly the limit is NOT too long");
    await rm(join(workDirReal, HLS_OUTPUT_FILE_NAME), { force: true });
    setProcessRunnerTestHooks(null);

    for (const duration of ["7200.000001", "86400.000000"]) {
      await scripted(outputDoc({ duration }));
      await rejectsWith("TOO_LONG", () => processTs(RUNG_1080), duration);
      assert.deepEqual(outputs(), [], "a too-long output is never left behind");
      setProcessRunnerTestHooks(null);
    }
  });

  it("re-checks the FINALIZED output: a contradiction after the rename is refused", async () => {
    const { calls } = await scripted(outputDoc({ height: 1080 }), outputDoc({ height: 720 }));
    await rejectsWith("PROCESSING_FAILED", () => processTs(RUNG_1080));
    assert.equal(calls.length, 4);
    assert.deepEqual(outputs(), [], "the finalized output is removed again");
  });

  it("keeps the stream-composition rule beside the requirement", async () => {
    for (const kinds of [["video"], ["video", "audio", "audio"], ["audio"]]) {
      await scripted(outputDoc({ kinds }));
      await rejectsWith("PROCESSING_FAILED", () => processTs(RUNG_1080), kinds.join("+"));
      setProcessRunnerTestHooks(null);
    }
  });

  it("enforces the same requirement on the fMP4 path", async () => {
    harness([
      { kind: "probe", stdout: await pinned("iso-bmff-merged") },
      { kind: "ffmpeg" },
      { kind: "probe", stdout: outputDoc({ height: 480 }) },
      { kind: "probe", stdout: outputDoc({ height: 480 }) },
    ]);
    await rejectsWith("PROCESSING_FAILED", async () =>
      processClearHlsFmp4ToMp4({
        source: await fmp4Source(),
        workDir,
        timeoutMs: 5_000,
        maxOutputBytes: 1_000_000,
        signal: controller.signal,
        outputRequirement: RUNG_1080,
      }),
    );
    assert.deepEqual(outputs(), []);
  });
});

// ── The requirement itself ───────────────────────────────────────────────────

/** Inputs both parsers must judge identically. */
function requirementSamples(): [string, unknown][] {
  const accessor = {};
  Object.defineProperty(accessor, "minHeight", { get: () => 1080, enumerable: true });
  Object.defineProperty(accessor, "maxHeightExclusive", { value: 1440, enumerable: true });
  Object.defineProperty(accessor, "maxDurationSeconds", { value: 7200, enumerable: true });
  Object.freeze(accessor);
  const nonEnumerable = { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 };
  Object.defineProperty(nonEnumerable, "hidden", { value: 1, enumerable: false });
  Object.freeze(nonEnumerable);
  const symbolKeyed = { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200, [Symbol("x")]: 1 };
  Object.freeze(symbolKeyed);
  const nullProto = Object.freeze(Object.assign(Object.create(null) as object, { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 }));
  return [
    ["valid rung", requirement(1080, 1440)],
    ["valid tallest rung", requirement(2160, null)],
    ["valid fractional duration", requirement(144, 240, 0.5)],
    ["valid at the height ceiling", Object.freeze({ minHeight: 16_383, maxHeightExclusive: 16_384, maxDurationSeconds: 1 })],
    ["not frozen", { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 }],
    ["accessor", accessor],
    ["non-enumerable extra", nonEnumerable],
    ["symbol extra", symbolKeyed],
    ["null prototype", nullProto],
    ["missing field", Object.freeze({ minHeight: 1080, maxHeightExclusive: 1440 })],
    ["extra field", Object.freeze({ minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200, x: 1 })],
    ["min zero", requirement(0, 1440)],
    ["min fractional", requirement(1080.5, 1440)],
    ["min above the ceiling", requirement(16_385, null)],
    ["max equal to min", requirement(1080, 1080)],
    ["max below min", requirement(1080, 720)],
    ["max above the ceiling", requirement(1080, 16_385)],
    ["duration zero", requirement(1080, 1440, 0)],
    ["duration negative", requirement(1080, 1440, -1)],
    ["duration NaN", requirement(1080, 1440, Number.NaN)],
    ["duration infinite", requirement(1080, 1440, Number.POSITIVE_INFINITY)],
    ["duration string", Object.freeze({ minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: "7200" })],
    ["array", Object.freeze([1080, 1440, 7200])],
    ["null", null],
    ["string", "1080"],
  ];
}

describe("HLS-4 output requirement: one parsing discipline on both sides of the plan", () => {
  it("refuses a supplied but invalid requirement before any subprocess", async () => {
    for (const [label, value] of requirementSamples()) {
      if (snapshotClearHlsOutputRequirement(value) !== null) continue;
      const { calls } = harness([]);
      await rejectsWith("PROCESSING_FAILED", () => processTs(value), label);
      assert.equal(calls.length, 0, `${label}: no probe, no FFmpeg`);
      setProcessRunnerTestHooks(null);
    }
  });

  it("judges every sample exactly as the selection vocabulary does (differential)", async () => {
    for (const [label, value] of requirementSamples()) {
      const vocabulary = snapshotClearHlsOutputRequirement(value) !== null;
      const { calls } = harness([
        { kind: "probe", stdout: await pinned("mpegts-muxed") },
        { kind: "ffmpeg" },
        { kind: "probe", stdout: outputDoc({ height: 16_383, duration: "0.400000" }) },
        { kind: "probe", stdout: outputDoc({ height: 16_383, duration: "0.400000" }) },
      ]);
      let processingAccepted = true;
      try {
        await processTs(value);
      } catch {
        processingAccepted = calls.length > 0;
      }
      assert.equal(processingAccepted, vocabulary, label);
      await rm(join(workDirReal, HLS_OUTPUT_FILE_NAME), { force: true });
      setProcessRunnerTestHooks(null);
    }
  });

  it("states one requirement type on both sides (mutual assignability)", () => {
    const vocabulary: ClearHlsOutputRequirement = requirement(720, 1080);
    const processing: ClearHlsProcessingOutputRequirement = vocabulary;
    const back: ClearHlsOutputRequirement = processing;
    assert.equal(clearHlsHeightMeetsRequirement(720, back), true);
    assert.equal(clearHlsHeightMeetsRequirement(1080, back), false);
  });

  it("refuses a probe that carries no output facts at all", () => {
    const shapeOnly: LocalMediaProbe = { family: "iso-bmff", streams: ["video", "audio"] };
    assert.throws(
      () => assertClearHlsOutputRequirement(shapeOnly, RUNG_1080),
      (err: unknown) => err instanceof AppError && err.code === "PROCESSING_FAILED",
    );
    const forged = { family: "iso-bmff", streams: ["video", "audio"], durationUs: 1 } as LocalMediaProbe;
    Object.defineProperty(forged, "videoHeight", { get: () => 1080 });
    assert.throws(
      () => assertClearHlsOutputRequirement(forged, RUNG_1080),
      (err: unknown) => err instanceof AppError && err.code === "PROCESSING_FAILED",
    );
  });
});

describe("HLS-6 hands HLS-4 the order's requirement unchanged", () => {
  it("forwards it to the segment family's primitive, and omits it when absent", async () => {
    const requirementOf = (req: unknown) =>
      Object.hasOwn(req as object, "outputRequirement") ? (req as { outputRequirement: unknown }).outputRequirement : "ABSENT";
    const seen: { family: string; requirement: unknown }[] = [];
    const processed = Object.freeze({ filePath: "/x/output.mp4", container: "mp4" as const, fileSize: 1 });
    const primitives: ClearHlsProcessingPrimitives = {
      mpegts: async (req) => {
        seen.push({ family: "mpegts", requirement: requirementOf(req) });
        return processed;
      },
      fmp4: async (req) => {
        seen.push({ family: "fmp4", requirement: requirementOf(req) });
        return processed;
      },
    };
    const base = { workDir: "/x", timeoutMs: 1000, maxOutputBytes: 1024, signal: new AbortController().signal };
    const ts = { filePath: "/x/a.ts", segmentType: "mpegts", fileSize: 1 } as unknown as ClearHlsAcquiredMedia;
    const fmp4 = { filePath: "/x/a.mp4", segmentType: "fmp4", fileSize: 1 } as unknown as ClearHlsAcquiredMedia;
    const r = requirement(1080, 1440);
    await processAcquiredClearHlsMedia({ ...base, source: ts, outputRequirement: r }, primitives);
    await processAcquiredClearHlsMedia({ ...base, source: fmp4, outputRequirement: r }, primitives);
    await processAcquiredClearHlsMedia({ ...base, source: ts }, primitives);
    await processAcquiredClearHlsMedia({ ...base, source: fmp4 }, primitives);
    assert.deepEqual(seen, [
      { family: "mpegts", requirement: r },
      { family: "fmp4", requirement: r },
      { family: "mpegts", requirement: "ABSENT" },
      { family: "fmp4", requirement: "ABSENT" },
    ]);
    assert.equal(seen[0]!.requirement, r, "the same frozen object the plan carried");
  });

  it("passes HLS-4's own refusal codes through rather than collapsing them", async () => {
    for (const code of ["TOO_LONG", "PROCESSING_FAILED"] as const) {
      const primitives: ClearHlsProcessingPrimitives = {
        mpegts: async () => {
          throw new AppError(code);
        },
        fmp4: async () => {
          throw new AppError(code);
        },
      };
      await assert.rejects(
        processAcquiredClearHlsMedia(
          {
            workDir: "/x",
            timeoutMs: 1000,
            maxOutputBytes: 1024,
            signal: new AbortController().signal,
            source: { filePath: "/x/a.ts", segmentType: "mpegts", fileSize: 1 } as unknown as ClearHlsAcquiredMedia,
            outputRequirement: requirement(1080, 1440),
          },
          primitives,
        ),
        (err: unknown) => err instanceof AppError && err.code === code,
      );
    }
  });
});
