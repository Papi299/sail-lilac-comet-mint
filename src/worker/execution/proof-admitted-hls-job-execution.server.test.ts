import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { AppError } from "@/lib/errors";
import { applyMigrations } from "@/worker/state/migrations.server.ts";
import { SQLiteJobStore } from "@/worker/state/sqlite-job-store.server.ts";
import { setTempDirectoryForTests } from "@/services/temp/files.server";
import type { WorkerRequestedFormatId } from "@/shared/worker/contracts";
import type { DurableWorkerJob, WorkerJobStore } from "@/worker/state/job-store";
import type { ObjectStorePutInput, ObjectStoreWriter } from "@/worker/storage/writer.ts";
import { analyzeForExecution } from "../analysis/media-analyzer.server.ts";
import { analyzeGenericMediaInternal } from "../analysis/ytdlp-analysis.server.ts";
import type { ClearHlsAcquiredTs, ClearHlsProcessingOrder } from "../hls/hls-execution.server.ts";
import { AGGREGATE_FILE_NAME } from "../hls/hls-fragment-acquisition.server.ts";
import type {
  MuxedAudioProofOutcome,
  MuxedAudioProofResult,
  proveMuxedHlsAudio,
} from "../hls/hls-muxed-audio-proof.server.ts";
import { HLS_OUTPUT_FILE_NAME } from "../hls/hls-processing.server.ts";
import { JobExecutor, type JobExecutorDeps } from "./job-executor.server.ts";

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: a
 * proof-admitted clear-HLS job, end to end through the PRODUCTION composition —
 * the real execution router, the real generic analyzer over a canned `-J`
 * document, and the ORDINARY planner (no injected derivation). Only yt-dlp, the
 * proof, the HLS-2/3 acquisition and the HLS-4 remux are fakes.
 *
 * What is pinned here:
 *
 *   - the job re-establishes the proof in its OWN execution analysis (the
 *     browser's earlier analysis is not consulted) and the plan it derives
 *     carries the output requirement into HLS-4's order;
 *   - a transient, deadline or local proof failure refuses the job BEFORE any
 *     playlist request, with the existing code, for the rung and for Best;
 *   - a non-transient non-proof refuses the explicit rung as unavailable (no
 *     substitution) and lets Best proceed on the lower rung;
 *   - HLS-4's refusal of the produced output fails the job with no upload;
 *   - a declared-audio job's HLS-4 order is exactly what it was.
 */

const TOKEN = "VERY_PRIVATE_PROOF_TOKEN";
const PAGE_URL = "https://example.invalid/watch/abc";
const PLAYLIST_1080 = `https://media.example.invalid/hls/1080/index.m3u8?sig=${TOKEN}`;
const MP4_BYTES = "REMUXED-MP4-BYTES";
const LIMITS = Object.freeze({ analysisTimeoutSeconds: 45, maxVideoDurationSeconds: 7200, maxFileSizeBytes: 4 * 1024 ** 3 });
const NO_COST = Object.freeze({
  logicalRequests: 2,
  receivedBytes: 1024,
  retainedBytes: 1024,
  scratchCreated: true,
  scratchRemoved: true,
});

/** A muxed clear-HLS row as the pinned yt-dlp reports a variant WITHOUT `CODECS`. */
const unknownAudio1080 = {
  format_id: "hls-1080",
  protocol: "m3u8_native",
  ext: "mp4",
  vcodec: null,
  acodec: null,
  video_ext: "mp4",
  audio_ext: "none",
  width: 1920,
  height: 1080,
  url: PLAYLIST_1080,
};

const declaredAudio1080 = { ...unknownAudio1080, format_id: "hls-declared-1080", vcodec: "avc1.640028", acodec: "mp4a.40.2" };

const progressive720 = {
  format_id: "prog-720",
  protocol: "https",
  ext: "mp4",
  vcodec: "avc1.64001f",
  acodec: "mp4a.40.2",
  video_ext: "mp4",
  audio_ext: "none",
  width: 1280,
  height: 720,
  filesize: 4096,
  url: "https://media.example.invalid/p/720.mp4",
};

const documentOf = (formats: unknown[], duration: number | null = 6) =>
  JSON.stringify({ _type: "video", title: "Proof clip", duration, live_status: "not_live", formats });

const provenOutcome: MuxedAudioProofOutcome = Object.freeze({
  status: "proven",
  evidence: Object.freeze({
    segmentType: "mpegts",
    wholeResource: false,
    videoStreams: 1,
    audioStreams: 1,
    videoPackets: 48,
    audioPackets: 94,
    codedHeight: 1080,
  }),
}) as MuxedAudioProofOutcome;

const inconclusive = (reason: string, failureClass: string): MuxedAudioProofOutcome =>
  Object.freeze({ status: "inconclusive", reason, failureClass }) as MuxedAudioProofOutcome;

/** A recording prover answering every offered candidate with `outcome`. */
function prover(outcome: MuxedAudioProofOutcome) {
  const calls: Parameters<typeof proveMuxedHlsAudio>[0][] = [];
  const prove: typeof proveMuxedHlsAudio = async (request) => {
    calls.push(request);
    return Object.freeze(
      request.candidates.map(
        (candidate): MuxedAudioProofResult => Object.freeze({ candidate, outcome, accounting: NO_COST }),
      ),
    );
  };
  return { prove, calls };
}

/**
 * The executor's analysis seam composed EXACTLY as Production composes it: the
 * real execution router (direct declines with the one code that permits the
 * generic branch) over the real generic analyzer; only yt-dlp and the proof
 * are scripted.
 */
function productionAnalysis(
  formats: unknown[],
  prove: typeof proveMuxedHlsAudio,
  duration: number | null = 6,
): NonNullable<JobExecutorDeps["analyzeForExecution"]> {
  return (url, signal) =>
    analyzeForExecution(url, {
      limits: LIMITS,
      ffmpegAvailable: true,
      ytdlpEnabled: true,
      ...(signal ? { signal } : {}),
      analyzeDirect: async () => {
        throw new AppError("EXTRACTOR_UNAVAILABLE");
      },
      analyzeGeneric: (target, opts) =>
        analyzeGenericMediaInternal(target, {
          limits: opts.limits,
          ffmpegAvailable: opts.ffmpegAvailable,
          ...(opts.signal ? { signal: opts.signal } : {}),
          runner: async () => ({ code: 0, stdout: documentOf(formats, duration), stderr: "" }),
          probeRuntime: async () => ({ available: true, version: "2026.08.19", reason: "ok" as const }),
          validateUrl: async (raw: string) => ({ url: raw, hostname: new URL(raw).hostname }),
          proveMuxedHlsAudio: prove,
        }),
    } as Parameters<typeof analyzeForExecution>[1]);
}

// ── Harness: a real SQLite store, a real temp filesystem, a fake object store ─

type Harness = {
  tempDir: string;
  raw: SQLiteJobStore;
  store: WorkerJobStore;
  puts: ObjectStorePutInput[];
  writer: ObjectStoreWriter;
  cleanup: () => void;
};

function makeHarness(): Harness {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hls-proof-exec-"));
  setTempDirectoryForTests(tempDir);
  const db = new DatabaseSync(path.join(tempDir, "test.sqlite"));
  applyMigrations(db);
  const raw = new SQLiteJobStore({ db });
  const puts: ObjectStorePutInput[] = [];
  return {
    tempDir,
    raw,
    store: raw,
    puts,
    writer: {
      async put(input) {
        puts.push(input);
        for await (const chunk of input.body) void chunk;
      },
      async head(key) {
        const last = puts.find((p) => p.objectKey === key);
        return last
          ? {
              objectKey: last.objectKey,
              contentLength: last.contentLength,
              contentType: last.contentType,
              contentDisposition: last.contentDisposition,
              lastModifiedAtMs: Math.floor(Date.now() / 1000) * 1000,
            }
          : null;
      },
      async delete() {},
    },
    cleanup: () => {
      db.close();
      setTempDirectoryForTests(null);
      fs.rmSync(tempDir, { recursive: true, force: true });
    },
  };
}

function claimJob(store: WorkerJobStore, formatId: WorkerRequestedFormatId): DurableWorkerJob {
  store.createJob({ url: PAGE_URL, formatId, principalId: "private-access-user" }, randomUUID());
  const job = store.claimNextQueuedJob();
  assert.ok(job, "a job must be claimable");
  return job;
}

function writeAggregate(workDir: string): ClearHlsAcquiredTs {
  const filePath = path.join(workDir, AGGREGATE_FILE_NAME);
  fs.writeFileSync(filePath, "MPEG-TS-AGGREGATE-BYTES");
  return Object.freeze({ filePath, segmentType: "mpegts" as const, fileSize: fs.statSync(filePath).size });
}

function writeOutput(workDir: string) {
  const filePath = path.join(workDir, HLS_OUTPUT_FILE_NAME);
  fs.writeFileSync(filePath, MP4_BYTES);
  return Object.freeze({ filePath, container: "mp4" as const, fileSize: fs.statSync(filePath).size });
}

let h: Harness;
beforeEach(() => {
  h = makeHarness();
});
afterEach(() => {
  h.cleanup();
});

type Recorder = { acquisitions: unknown[]; orders: ClearHlsProcessingOrder[]; progressive: number };

/** The production planner (no injected derivation), recording every HLS stage. */
function deps(
  analysis: NonNullable<JobExecutorDeps["analyzeForExecution"]>,
  over: Partial<JobExecutorDeps> = {},
): { deps: JobExecutorDeps; seen: Recorder } {
  const seen: Recorder = { acquisitions: [], orders: [], progressive: 0 };
  const composed: JobExecutorDeps = {
    analyzeForExecution: analysis,
    acquireClearHls: async (plan, workDir) => {
      seen.acquisitions.push(plan);
      return writeAggregate(workDir);
    },
    processClearHls: async (order) => {
      seen.orders.push(order);
      return writeOutput(order.workDir);
    },
    downloadOriginal: async () => {
      throw new Error("the DIRECT downloader must never run here");
    },
    downloadGeneric: async (_url, workDir) => {
      seen.progressive += 1;
      const filePath = path.join(workDir, "source.mp4");
      fs.writeFileSync(filePath, "PROGRESSIVE-BYTES");
      return { filePath, container: "mp4", mime: "video/mp4", fileSize: fs.statSync(filePath).size };
    },
    downloadGenericSplit: async () => {
      throw new Error("the split downloader must never run here");
    },
    processLocally: async () => {
      throw new Error("convertMedia must never run here");
    },
    mergeSplit: async () => {
      throw new Error("mergeSplitMedia must never run here");
    },
    ...over,
  };
  assert.equal("derivePlanForExecution" in composed, false, "the Production default planner");
  return { deps: composed, seen };
}

async function run(formatId: WorkerRequestedFormatId, composed: JobExecutorDeps) {
  const job = claimJob(h.store, formatId);
  const executor = new JobExecutor(h.store, h.writer, () => Date.now(), new Map(), composed);
  await executor.execute(job);
  return h.raw.getJob(job.jobId);
}

const EXPECTED_REQUIREMENT = { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 };

describe("proof-admitted clear HLS through the production composition", () => {
  it("re-proves in the job's own analysis and hands HLS-4 the output requirement", async () => {
    const { prove, calls } = prover(provenOutcome);
    const { deps: composed, seen } = deps(productionAnalysis([unknownAudio1080], prove));
    const final = await run("preset:1080", composed);

    assert.equal(final?.status, "ready");
    assert.equal(calls.length, 1, "the execution analysis ran its own proof");
    assert.equal(calls[0]!.candidates.length, 1);
    assert.deepEqual(seen.acquisitions, [
      {
        strategy: "yt-dlp",
        operation: "clear-hls-remux",
        requestedFormatId: "preset:1080",
        source: { playlistUrl: PLAYLIST_1080, height: 1080, outputRequirement: EXPECTED_REQUIREMENT },
        targetContainer: "mp4",
      },
    ]);
    assert.equal(seen.orders.length, 1);
    assert.deepEqual(seen.orders[0]!.outputRequirement, EXPECTED_REQUIREMENT);
    assert.equal(h.puts.length, 1);
    assert.equal(h.puts[0]!.contentType, "video/mp4");
  });

  it("carries the existing duration limit even when the document reports no duration", async () => {
    const { prove } = prover(provenOutcome);
    const { deps: composed, seen } = deps(productionAnalysis([unknownAudio1080], prove, null));
    const final = await run("preset:1080", composed);
    assert.equal(final?.status, "ready");
    assert.equal(seen.orders[0]!.outputRequirement?.maxDurationSeconds, LIMITS.maxVideoDurationSeconds);
  });

  it("serves Best from the proven rendition, with the same requirement", async () => {
    const { prove } = prover(provenOutcome);
    const { deps: composed, seen } = deps(productionAnalysis([progressive720, unknownAudio1080], prove));
    const final = await run("preset:best", composed);
    assert.equal(final?.status, "ready");
    assert.equal(seen.progressive, 0);
    assert.deepEqual(seen.orders[0]!.outputRequirement, EXPECTED_REQUIREMENT);
  });

  it("refuses rung and Best BEFORE any playlist request when the proof fails transiently", async () => {
    for (const [reason, failureClass, code] of [
      ["first_resource_network_error", "transient", "NETWORK_ERROR"],
      ["candidate_deadline", "deadline", "TIMEOUT"],
      ["proof_local_failure", "local", "PROCESSING_FAILED"],
      // VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001: F2, then F1.
      ["probe_local_failure", "local", "PROCESSING_FAILED"],
      ["scratch_cleanup_failure", "local", "PROCESSING_FAILED"],
    ] as const) {
      for (const formatId of ["preset:1080", "preset:best"] as const) {
        const local = makeHarness();
        h.cleanup();
        h = local;
        const { prove } = prover(inconclusive(reason, failureClass));
        const { deps: composed, seen } = deps(productionAnalysis([progressive720, unknownAudio1080], prove));
        const final = await run(formatId, composed);
        assert.equal(final?.status, "failed", `${failureClass}/${formatId}`);
        assert.equal(final?.errorCode, code, `${failureClass}/${formatId}`);
        assert.equal(seen.acquisitions.length, 0, "no playlist request");
        assert.equal(seen.progressive, 0, "the lower Best did not proceed");
        assert.equal(h.puts.length, 0);
      }
    }
  });

  it("refuses the explicit rung as unavailable and lets Best proceed on the lower rung otherwise", async () => {
    for (const [label, outcome] of [
      ["refuted", Object.freeze({ status: "refuted", reason: "stream_shape_mismatch", evidence: null }) as MuxedAudioProofOutcome],
      ["access_denied", inconclusive("first_resource_access_denied", "access_denied")],
      ["budget", inconclusive("candidate_cap", "budget")],
    ] as const) {
      const local = makeHarness();
      h.cleanup();
      h = local;
      const explicit = deps(productionAnalysis([progressive720, unknownAudio1080], prover(outcome).prove));
      const refused = await run("preset:1080", explicit.deps);
      assert.equal(refused?.errorCode, "FORMAT_UNAVAILABLE", label);
      assert.equal(explicit.seen.acquisitions.length + explicit.seen.progressive, 0, `${label}: no substitution`);

      const best = deps(productionAnalysis([progressive720, unknownAudio1080], prover(outcome).prove));
      const served = await run("preset:best", best.deps);
      assert.equal(served?.status, "ready", label);
      assert.equal(best.seen.progressive, 1, `${label}: the documented downgrade to the lower rung`);
      assert.equal(best.seen.acquisitions.length, 0);
    }
  });

  it("fails the job with HLS-4's own code, and uploads nothing, when the produced output is refused", async () => {
    for (const code of ["PROCESSING_FAILED", "TOO_LONG"] as const) {
      const local = makeHarness();
      h.cleanup();
      h = local;
      const { prove } = prover(provenOutcome);
      const { deps: composed, seen } = deps(productionAnalysis([unknownAudio1080], prove), {
        processClearHls: async (order) => {
          seen.orders.push(order);
          throw new AppError(code);
        },
      });
      const final = await run("preset:1080", composed);
      assert.equal(final?.status, "failed", code);
      assert.equal(final?.errorCode, code);
      assert.equal(seen.orders.length, 1);
      assert.equal(h.puts.length, 0);
    }
  });

  it("leaves a declared-audio job's HLS-4 order exactly as it was — no requirement key — and runs no proof", async () => {
    const { prove, calls } = prover(provenOutcome);
    const { deps: composed, seen } = deps(productionAnalysis([declaredAudio1080], prove));
    const final = await run("preset:1080", composed);
    assert.equal(final?.status, "ready");
    assert.equal(calls.length, 0, "declared audio needs no proof");
    assert.equal(Object.hasOwn(seen.orders[0]!, "outputRequirement"), false);
    assert.deepEqual(seen.acquisitions, [
      {
        strategy: "yt-dlp",
        operation: "clear-hls-remux",
        requestedFormatId: "preset:1080",
        source: { playlistUrl: PLAYLIST_1080, height: 1080 },
        targetContainer: "mp4",
      },
    ]);
  });

  it("puts no playlist URL, token or proof detail on the durable job", async () => {
    const { prove } = prover(inconclusive("first_resource_network_error", "transient"));
    const { deps: composed } = deps(productionAnalysis([progressive720, unknownAudio1080], prove));
    const final = await run("preset:best", composed);
    const durable = JSON.stringify(final);
    for (const needle of [TOKEN, "m3u8", "first_resource", "inconclusive", "transient", "outputRequirement", "proof"]) {
      assert.equal(durable.includes(needle), false, needle);
    }
  });
});
