import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { IncomingHttpHeaders } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { open, rm } from "node:fs/promises";
import { inspect } from "node:util";
import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import {
  setSafeHttpTestHooks,
  type DnsAnswer,
  type SafeHttpResponse,
  type SafeRequestOnce,
} from "@/lib/security/safe-http.server.ts";
import {
  LocalProbeFault,
  MAX_PROBE_STREAM_HEIGHT,
  probeLocalMediaWithPacketCounts,
  type LocalMediaPacketProbe,
  type LocalProbeFaultKind,
  type LocalProbeOptions,
} from "@/services/processing/ffprobe.server";
import {
  ProcessOutputLimitError,
  setProcessRunnerTestHooks,
  type SpawnImpl,
} from "@/services/processing/process-runner.server";
import { DEFAULT_MAX_FILE_SIZE_BYTES } from "@/shared/media-limits";
import { SOURCE_QUALITY_MAX_HEIGHT } from "@/shared/worker/contracts";
import { STARTUP_WORKSPACE_FOOTPRINT, requiredWorkspaceBytes } from "../execution/workspace-capacity.ts";
import { HLS_V1_MAX_FRAGMENT_BYTES, HLS_V1_MAX_FRAGMENT_REDIRECTS } from "./hls-fragment-acquisition.server.ts";
import {
  ClearHlsPreflightError,
  clearHlsPreflightHttpStatus,
  preflightClearHlsMediaPlaylist,
  type ClearHlsAcquisitionPlan,
  type ClearHlsPreflightFailure,
} from "./hls-preflight.server.ts";
import { HLS_OUTPUT_REQUIREMENT_MAX_HEIGHT } from "./hls-processing.server.ts";
import { CLEAR_HLS_OUTPUT_REQUIREMENT_MAX_HEIGHT } from "./hls-source-selection.ts";
import {
  MUXED_AUDIO_PROOF_FRAGMENT_CEILING_BYTES,
  MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS,
  MUXED_AUDIO_PROOF_MAX_REDIRECTS,
  MUXED_AUDIO_PROOF_POLICY,
  MUXED_AUDIO_PROOF_SCRATCH_MAX_BYTES,
  MUXED_AUDIO_PROOF_SCRATCH_PREFIX,
  MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_ATTEMPTS,
  MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_PAUSE_MS,
  MUXED_AUDIO_PROOF_WORKER_CONCURRENCY,
  candidateCapOutcome,
  conflictingResolutionClaimsOutcome,
  createProofScratchLedger,
  createProofSlotGate,
  decideMuxedAudioProof,
  muxedAudioProofRefusalCode,
  proveMuxedHlsAudio,
  scratchCleanupFailureOutcome,
  type MuxedAudioProofCandidate,
  type MuxedAudioProofDeps,
  type MuxedAudioProofInconclusiveReason,
  type MuxedAudioProofOutcome,
  type MuxedAudioProofPolicy,
  type MuxedAudioProofRequestFn,
  type MuxedAudioProofResult,
  type ProofScratchLedger,
  type ProofSlotGate,
} from "./hls-muxed-audio-proof.server.ts";

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * bounded first-resource proof.
 *
 * No test here touches a real network or a real ffprobe. The proof runs against
 * injected seams (a fake preflight, request and probe) or — in the last block —
 * against the REAL HLS-2 preflight and the REAL safe-HTTP client over synthetic
 * safe-HTTP hooks, with placeholder hosts only. Every scratch file lives under
 * a per-test temporary root that must be empty again when the test ends.
 *
 * Negative controls follow one discipline: each shows that the failing path
 * EXECUTED (the seam saw the call), that the intended failure condition
 * OCCURRED (the served status, size, stall or abort), that the proof REFUSED
 * with the intended closed outcome, and that no prohibited side effect
 * followed (no further request, no scratch left behind, the slot released).
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MIB = 1024 * 1024;

// ── Fixtures ─────────────────────────────────────────────────────────────────

const RUNGS = [
  { minHeight: 2160, id: "preset:2160" },
  { minHeight: 1440, id: "preset:1440" },
  { minHeight: 1080, id: "preset:1080" },
  { minHeight: 720, id: "preset:720" },
  { minHeight: 480, id: "preset:480" },
  { minHeight: 360, id: "preset:360" },
] as const;

function rungFor(height: number): string | null {
  return RUNGS.find((rung) => height >= rung.minHeight)?.id ?? null;
}

function candidate(height: number, index = 7, url?: string): MuxedAudioProofCandidate {
  return Object.freeze({
    index,
    playlistUrl: url ?? `https://media.example/v/${height}/index.m3u8`,
    height,
    presetId: rungFor(height)!,
  });
}

function tsPlan(base = "https://media.example/v/seg"): ClearHlsAcquisitionPlan {
  return Object.freeze({
    segmentType: "mpegts",
    fragments: Object.freeze([Object.freeze({ url: `${base}0.ts` }), Object.freeze({ url: `${base}1.ts` })]),
    fragmentCount: 2,
  });
}

function fmp4Plan(base = "https://media.example/v/"): ClearHlsAcquisitionPlan {
  return Object.freeze({
    segmentType: "fmp4",
    initializationMap: Object.freeze({ url: `${base}init.mp4` }),
    fragments: Object.freeze([Object.freeze({ url: `${base}frag0.m4s` }), Object.freeze({ url: `${base}frag1.m4s` })]),
    fragmentCount: 2,
  });
}

function muxedProbe(height: number | null, family: "mpegts" | "iso-bmff" = "mpegts"): LocalMediaPacketProbe {
  return {
    family,
    streams: [
      { kind: "video", packets: 48, height },
      { kind: "audio", packets: 94, height: null },
    ],
  };
}

type BodyStats = { pulled: number; destroyed: boolean; ended: boolean };
type TrackedBody = { readonly stream: Readable; readonly stats: BodyStats };

/** A response body that records how far it was read and whether it was destroyed. */
function trackedBody(
  chunks: readonly Uint8Array[],
  opts: { readonly stallAfter?: number; readonly failAfter?: number } = {},
): TrackedBody {
  const stats: BodyStats = { pulled: 0, destroyed: false, ended: false };
  let next = 0;
  const stream = new Readable({
    // OBJECT mode delivers every pushed chunk as exactly one item on every Node
    // line. A byte-mode stream may hand its consumer several buffered chunks
    // merged into one (Node 22 and 24 do), which would make the exact byte
    // counts below depend on scheduling. Merged delivery — what a real socket
    // body does — has its own test ("byte-mode body").
    objectMode: true,
    read() {
      if (opts.failAfter !== undefined && next >= opts.failAfter) {
        this.destroy(new Error("synthetic connection reset"));
        return;
      }
      if (opts.stallAfter !== undefined && next >= opts.stallAfter) return;
      const chunk = chunks[next];
      if (chunk === undefined) {
        stats.ended = true;
        this.push(null);
        return;
      }
      next += 1;
      stats.pulled += 1;
      this.push(chunk);
    },
    destroy(err, callback) {
      stats.destroyed = true;
      callback(err);
    },
  });
  return { stream, stats };
}

function chunked(total: number, chunkSize: number, fill = 0x47): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < total; offset += chunkSize) {
    chunks.push(Buffer.alloc(Math.min(chunkSize, total - offset), fill));
  }
  return chunks;
}

type Served = {
  readonly status?: number;
  readonly headers?: IncomingHttpHeaders;
  readonly body?: TrackedBody | null;
};

type World = {
  readonly root: string;
  readonly gate: ProofSlotGate;
  /** This world's own residue record, so no test can leave residue for another. */
  readonly ledger: ProofScratchLedger;
  /** One removal attempt; `null` keeps the Product's own forced recursive `rm`. */
  remove: ((dir: string) => Promise<void>) | null;
  readonly preflightCalls: { readonly playlistUrl: string; readonly timeoutMs: number | undefined }[];
  readonly requests: { readonly url: string; readonly timeoutMs: number; readonly maxRedirects: number }[];
  readonly probes: {
    readonly opts: LocalProbeOptions;
    readonly bytes: Buffer;
    readonly fileMode: number;
    readonly dirMode: number;
  }[];
  plan: ClearHlsAcquisitionPlan | ((playlistUrl: string, signal: AbortSignal) => Promise<ClearHlsAcquisitionPlan>);
  routes: Record<string, Served | ((signal: AbortSignal) => Promise<Served>)>;
  probe: LocalMediaPacketProbe | ((opts: LocalProbeOptions) => Promise<LocalMediaPacketProbe>);
};

let scratchRoots: string[] = [];

beforeEach(() => {
  scratchRoots = [];
});

/** Makes every directory under `dir` writable again, so a locked test entry can be removed. */
function unlockTree(dir: string): void {
  try {
    chmodSync(dir, 0o700);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) unlockTree(join(dir, entry.name));
    }
  } catch {
    // already gone
  }
}

afterEach(() => {
  setSafeHttpTestHooks(null);
  setProcessRunnerTestHooks(null);
  for (const root of scratchRoots) {
    // Deterministic cleanup is asserted inside each test; this only keeps the
    // host clean when an assertion failed first.
    unlockTree(root);
    rmSync(root, { recursive: true, force: true });
  }
});

function newWorld(overrides: Partial<Pick<World, "plan" | "routes" | "probe">> = {}): World {
  const root = mkdtempSync(join(tmpdir(), "vf-muxed-proof-test-"));
  scratchRoots.push(root);
  return {
    root,
    gate: createProofSlotGate(1),
    ledger: createProofScratchLedger(),
    remove: null,
    preflightCalls: [],
    requests: [],
    probes: [],
    plan: overrides.plan ?? tsPlan(),
    routes: overrides.routes ?? {},
    probe: overrides.probe ?? muxedProbe(1080),
  };
}

function depsFor(world: World, policy?: Partial<MuxedAudioProofPolicy>): MuxedAudioProofDeps {
  const request: MuxedAudioProofRequestFn = async (url, opts) => {
    world.requests.push({ url, timeoutMs: opts.timeoutMs, maxRedirects: opts.maxRedirects });
    const route = world.routes[url];
    if (route === undefined) throw new Error("unrouted synthetic request");
    const served = typeof route === "function" ? await route(opts.signal) : route;
    const response: SafeHttpResponse = {
      url,
      status: served.status ?? 200,
      headers: served.headers ?? {},
      body: served.body === undefined || served.body === null ? null : served.body.stream,
    };
    return response;
  };
  return {
    preflight: async (req) => {
      world.preflightCalls.push({ playlistUrl: req.playlistUrl, timeoutMs: req.timeoutMs });
      return typeof world.plan === "function" ? world.plan(req.playlistUrl, req.signal) : world.plan;
    },
    request,
    probe: async (opts) => {
      const bytes = readFileSync(opts.inputPath);
      const fileMode = statSync(opts.inputPath).mode & 0o777;
      const dirMode = statSync(opts.workDir).mode & 0o777;
      world.probes.push({ opts, bytes, fileMode, dirMode });
      return typeof world.probe === "function" ? world.probe(opts) : world.probe;
    },
    scratchRoot: async () => world.root,
    gate: world.gate,
    scratchLedger: world.ledger,
    ...(world.remove === null ? {} : { removeScratch: (dir: string) => world.remove!(dir) }),
    ...(policy === undefined ? {} : { policy }),
  };
}

async function prove(
  world: World,
  candidates: readonly MuxedAudioProofCandidate[],
  opts: {
    readonly policy?: Partial<MuxedAudioProofPolicy>;
    readonly analysisDeadlineMs?: number;
    readonly signal?: AbortSignal;
    readonly clock?: () => number;
  } = {},
): Promise<readonly MuxedAudioProofResult[]> {
  const clock = opts.clock ?? Date.now;
  return proveMuxedHlsAudio({
    candidates,
    analysisDeadlineMs: opts.analysisDeadlineMs ?? clock() + 120_000,
    clock,
    rungFor,
    ...(opts.signal === undefined ? {} : { signal: opts.signal }),
    deps: depsFor(world, opts.policy),
  });
}

function serveBytes(total: number, opts: { readonly chunkSize?: number; readonly declare?: boolean } = {}): Served {
  const body = trackedBody(chunked(total, opts.chunkSize ?? 64 * 1024));
  return {
    status: 200,
    headers: opts.declare === false ? {} : { "content-length": String(total) },
    body,
  };
}

function scratchEntries(world: World): string[] {
  return readdirSync(world.root);
}

function only(results: readonly MuxedAudioProofResult[]): MuxedAudioProofResult {
  assert.equal(results.length, 1);
  return results[0]!;
}

function assertInconclusive(
  result: MuxedAudioProofResult,
  reason: MuxedAudioProofInconclusiveReason,
): void {
  assert.equal(result.outcome.status, "inconclusive", `expected inconclusive ${reason}, saw ${inspect(result.outcome)}`);
  assert.equal((result.outcome as { reason: string }).reason, reason);
  assert.equal(
    (result.outcome as { failureClass: string }).failureClass,
    MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS[reason],
  );
}

/** Nothing of the proof outlives it: no scratch, and the slot is free. */
function assertNoResidue(world: World, result?: MuxedAudioProofResult): void {
  assert.deepEqual(scratchEntries(world), [], "no scratch may outlive the proof");
  assert.deepEqual(world.gate.stats(), { active: 0, waiting: 0 }, "the proof slot is released");
  assert.equal(world.ledger.outstanding(), 0, "nothing is recorded as residue");
  if (result !== undefined) assert.equal(result.accounting.scratchRemoved, true);
}

// ── Policy and pinned constants ──────────────────────────────────────────────

describe("muxed-audio proof: the adjudicated budgets (A2)", () => {
  it("pins every budget to the Product Owner's adjudicated value", () => {
    assert.ok(Object.isFrozen(MUXED_AUDIO_PROOF_POLICY));
    assert.deepEqual(MUXED_AUDIO_PROOF_POLICY, {
      maxCandidatesPerAnalysis: 4,
      perCandidateTimeoutMs: 10_000,
      proofPhaseTimeoutMs: 15_000,
      minRemainingMs: 2_000,
      tsPrefixBytes: 1 * MIB,
      initMapMaxBytes: 1 * MIB,
      fmp4FragmentMaxBytes: 8 * MIB,
      aggregateBytesPerAnalysis: 24 * MIB,
      probeTimeoutMs: 5_000,
    });
    assert.equal(MUXED_AUDIO_PROOF_WORKER_CONCURRENCY, 1);
  });

  it("restates HLS-3's per-fragment ceilings exactly", () => {
    assert.equal(MUXED_AUDIO_PROOF_MAX_REDIRECTS, HLS_V1_MAX_FRAGMENT_REDIRECTS);
    assert.equal(MUXED_AUDIO_PROOF_FRAGMENT_CEILING_BYTES, HLS_V1_MAX_FRAGMENT_BYTES);
  });

  it("restates the observed-height contract (16,384) everywhere it is a literal", () => {
    assert.equal(SOURCE_QUALITY_MAX_HEIGHT, 16_384);
    assert.equal(CLEAR_HLS_OUTPUT_REQUIREMENT_MAX_HEIGHT, SOURCE_QUALITY_MAX_HEIGHT);
    assert.equal(HLS_OUTPUT_REQUIREMENT_MAX_HEIGHT, SOURCE_QUALITY_MAX_HEIGHT);
    assert.equal(MAX_PROBE_STREAM_HEIGHT, SOURCE_QUALITY_MAX_HEIGHT);
  });

  /**
   * Workspace capacity. The proof's scratch is not part of any job's footprint:
   * with one proof per Worker, the most it can ever hold at once is one init
   * map plus one fragment. The application's startup gate requires 2 × the
   * ceiling; the Production verifier requires the 8 GiB peak plus 1 GiB of
   * operational headroom. The proof's worst case must fit inside that headroom
   * even while a maximal job holds its whole footprint.
   */
  it("keeps the Worker-wide proof scratch inside the Production workspace headroom", () => {
    assert.equal(MUXED_AUDIO_PROOF_SCRATCH_MAX_BYTES, 9 * MIB);
    assert.equal(
      MUXED_AUDIO_PROOF_SCRATCH_MAX_BYTES,
      MUXED_AUDIO_PROOF_POLICY.initMapMaxBytes + MUXED_AUDIO_PROOF_POLICY.fmp4FragmentMaxBytes,
    );
    assert.ok(MUXED_AUDIO_PROOF_POLICY.tsPrefixBytes <= MUXED_AUDIO_PROOF_SCRATCH_MAX_BYTES);

    const verifier = readFileSync(join(ROOT, "deploy/bin/vf-media-workspace-verify"), "utf8");
    const minWorkspace = Number(/^VF_MIN_WORKSPACE_BYTES=(\d+)$/m.exec(verifier)?.[1]);
    assert.equal(minWorkspace, 9_663_676_416);

    const jobPeak = requiredWorkspaceBytes(DEFAULT_MAX_FILE_SIZE_BYTES, STARTUP_WORKSPACE_FOOTPRINT);
    assert.equal(jobPeak, 8 * 1024 * MIB);
    assert.ok(jobPeak! + MUXED_AUDIO_PROOF_SCRATCH_MAX_BYTES * MUXED_AUDIO_PROOF_WORKER_CONCURRENCY <= minWorkspace);
  });

  it("lets a test policy only NARROW a bound", async () => {
    const world = newWorld({ routes: { "https://media.example/v/seg0.ts": serveBytes(3 * MIB, { declare: false }) } });
    // A wider prefix than the Product's is ignored; the Product's 1 MiB holds.
    const result = only(await prove(world, [candidate(1080)], { policy: { tsPrefixBytes: 8 * MIB } }));
    assert.equal(result.outcome.status, "proven");
    assert.equal(result.accounting.retainedBytes, 1 * MIB);
    assert.equal(world.probes[0]!.bytes.length, 1 * MIB);
    assertNoResidue(world, result);
  });
});

describe("muxed-audio proof: the closed outcome vocabulary", () => {
  it("puts every inconclusive reason in exactly one class", () => {
    const classes = new Set(Object.values(MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS));
    assert.deepEqual([...classes].sort(), ["access_denied", "budget", "cancelled", "deadline", "local", "transient"]);
    assert.ok(Object.isFrozen(MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS));
    assert.equal(Object.keys(MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS).length, 24);
  });

  it("classes both failure-path reasons as LOCAL, which refuses as PROCESSING_FAILED (F1, F2)", () => {
    const local = Object.entries(MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS)
      .filter(([, failureClass]) => failureClass === "local")
      .map(([reason]) => reason)
      .sort();
    assert.deepEqual(local, ["probe_local_failure", "proof_local_failure", "scratch_cleanup_failure"]);
    assert.deepEqual(scratchCleanupFailureOutcome(), {
      status: "inconclusive",
      reason: "scratch_cleanup_failure",
      failureClass: "local",
    });
    assert.ok(Object.isFrozen(scratchCleanupFailureOutcome()));
    assert.equal(muxedAudioProofRefusalCode(scratchCleanupFailureOutcome()), "PROCESSING_FAILED");
  });

  it("refuses execution only for the deadline, transient and local classes (A1)", () => {
    const expected: Record<string, string | null> = {
      budget: null,
      access_denied: null,
      cancelled: null,
      deadline: "TIMEOUT",
      transient: "NETWORK_ERROR",
      local: "PROCESSING_FAILED",
    };
    for (const [reason, failureClass] of Object.entries(MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS)) {
      const outcome = { status: "inconclusive", reason, failureClass } as MuxedAudioProofOutcome;
      assert.equal(muxedAudioProofRefusalCode(outcome), expected[failureClass], reason);
    }
    const evidence = {
      segmentType: "mpegts",
      wholeResource: true,
      videoStreams: 1,
      audioStreams: 1,
      videoPackets: 1,
      audioPackets: 1,
      codedHeight: 1080,
    } as const;
    assert.equal(muxedAudioProofRefusalCode({ status: "proven", evidence }), null);
    assert.equal(muxedAudioProofRefusalCode({ status: "refuted", reason: "probe_refused", evidence: null }), null);
    assert.equal(muxedAudioProofRefusalCode(conflictingResolutionClaimsOutcome()), null);
    assert.equal(muxedAudioProofRefusalCode(candidateCapOutcome()), null);
  });

  it("builds the analysis-side outcomes with no request", () => {
    assert.deepEqual(conflictingResolutionClaimsOutcome(), {
      status: "ineligible",
      reason: "conflicting_resolution_claims",
      playlistRejection: null,
    });
    assert.deepEqual(candidateCapOutcome(), { status: "inconclusive", reason: "candidate_cap", failureClass: "budget" });
    assert.ok(Object.isFrozen(conflictingResolutionClaimsOutcome()));
  });
});

// ── The decision table ───────────────────────────────────────────────────────

describe("muxed-audio proof: the closed decision over packet evidence", () => {
  const ctx = (overrides: Partial<Parameters<typeof decideMuxedAudioProof>[1]> = {}) => ({
    expectedFamily: "mpegts" as const,
    segmentType: "mpegts" as const,
    wholeResource: true,
    truncatedByBudget: false,
    claimedPresetId: "preset:1080",
    rungFor,
    ...overrides,
  });
  const stream = (kind: "video" | "audio", packets: number, height: number | null = null) => ({ kind, packets, height });

  it("PROVES exactly one video and one audio stream with packets, on the claimed rung", () => {
    const outcome = decideMuxedAudioProof(muxedProbe(1080), ctx());
    assert.deepEqual(outcome, {
      status: "proven",
      evidence: {
        segmentType: "mpegts",
        wholeResource: true,
        videoStreams: 1,
        audioStreams: 1,
        videoPackets: 48,
        audioPackets: 94,
        codedHeight: 1080,
      },
    });
    // A rung is a range: 1081 is still the 1080 rung, 1439 too.
    assert.equal(decideMuxedAudioProof(muxedProbe(1439), ctx()).status, "proven");
  });

  it("decides from PACKETS, not stream-table declarations", () => {
    const declaredOnly = { family: "mpegts" as const, streams: [stream("video", 48, 1080), stream("audio", 0)] };
    assert.deepEqual(decideMuxedAudioProof(declaredOnly, ctx()), {
      status: "refuted",
      reason: "declared_stream_without_packets",
      evidence: {
        segmentType: "mpegts",
        wholeResource: true,
        videoStreams: 1,
        audioStreams: 1,
        videoPackets: 48,
        audioPackets: 0,
        codedHeight: 1080,
      },
    });
    // On a TRUNCATED prefix the same absence proves nothing either way.
    const truncated = decideMuxedAudioProof(declaredOnly, ctx({ wholeResource: false }));
    assert.equal(truncated.status, "inconclusive");
    assert.equal((truncated as { reason: string }).reason, "packets_not_within_prefix_cap");
    const byBudget = decideMuxedAudioProof(declaredOnly, ctx({ wholeResource: false, truncatedByBudget: true }));
    assert.equal((byBudget as { reason: string }).reason, "analysis_byte_budget");
    // Video without packets is the same refusal.
    const noVideo = { family: "mpegts" as const, streams: [stream("video", 0, 1080), stream("audio", 9)] };
    assert.equal((decideMuxedAudioProof(noVideo, ctx()) as { reason: string }).reason, "declared_stream_without_packets");
  });

  it("REFUTES every shape other than one video plus one audio", () => {
    for (const streams of [
      [stream("video", 10, 1080)],
      [stream("audio", 10)],
      [],
      [stream("video", 10, 1080), stream("video", 10, 720), stream("audio", 10)],
      [stream("video", 10, 1080), stream("audio", 10), stream("audio", 10)],
    ]) {
      const outcome = decideMuxedAudioProof({ family: "mpegts", streams }, ctx());
      assert.equal(outcome.status, "refuted");
      assert.equal((outcome as { reason: string }).reason, "stream_shape_mismatch");
    }
  });

  it("REFUTES a decoded height off the claimed rung — the rung the label promises", () => {
    for (const height of [720, 1079, 1440, 2160]) {
      const outcome = decideMuxedAudioProof(muxedProbe(height), ctx());
      assert.equal(outcome.status, "refuted", String(height));
      assert.equal((outcome as { reason: string }).reason, "declared_height_rung_mismatch");
    }
  });

  it("needs a decoded height: refuted on a whole resource, inconclusive on a prefix", () => {
    assert.equal((decideMuxedAudioProof(muxedProbe(null), ctx()) as { reason: string }).reason, "coded_height_unestablished");
    const prefix = decideMuxedAudioProof(muxedProbe(null), ctx({ wholeResource: false }));
    assert.equal(prefix.status, "inconclusive");
    assert.equal((prefix as { reason: string }).reason, "coded_height_not_within_prefix_cap");
  });

  it("refuses a probe of the wrong container family", () => {
    const wrong = muxedProbe(1080, "iso-bmff");
    assert.deepEqual(decideMuxedAudioProof(wrong, ctx()), { status: "refuted", reason: "probe_refused", evidence: null });
    assert.equal(
      (decideMuxedAudioProof(wrong, ctx({ wholeResource: false })) as { reason: string }).reason,
      "probe_refused_on_truncated_prefix",
    );
  });
});

// ── The Worker-wide slot ─────────────────────────────────────────────────────

describe("muxed-audio proof: the Worker-wide FIFO slot", () => {
  const live = () => new AbortController().signal;

  it("refuses a capacity that is not a positive whole number", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(() => createProofSlotGate(bad), /invalid proof slot capacity/);
    }
  });

  it("grants a free slot at once, and is busy with no wait budget", async () => {
    const gate = createProofSlotGate(1);
    assert.equal(await gate.acquire({ signal: live(), waitMs: 0 }), "acquired");
    assert.equal(await gate.acquire({ signal: live(), waitMs: 0 }), "busy");
    assert.deepEqual(gate.stats(), { active: 1, waiting: 0 });
    gate.release();
    assert.deepEqual(gate.stats(), { active: 0, waiting: 0 });
    gate.release();
    assert.deepEqual(gate.stats(), { active: 0, waiting: 0 }, "an extra release never goes negative");
  });

  it("hands the slot to waiters in FIFO order; a newcomer cannot overtake", async () => {
    const gate = createProofSlotGate(1);
    assert.equal(await gate.acquire({ signal: live(), waitMs: 0 }), "acquired");
    const order: string[] = [];
    const first = gate.acquire({ signal: live(), waitMs: 5_000 }).then((r) => order.push(`first:${r}`));
    const second = gate.acquire({ signal: live(), waitMs: 5_000 }).then((r) => order.push(`second:${r}`));
    assert.deepEqual(gate.stats(), { active: 1, waiting: 2 });
    gate.release();
    await first;
    assert.equal(await gate.acquire({ signal: live(), waitMs: 0 }), "busy", "the slot went to the queue");
    gate.release();
    await second;
    gate.release();
    assert.deepEqual(order, ["first:acquired", "second:acquired"]);
    assert.deepEqual(gate.stats(), { active: 0, waiting: 0 });
  });

  it("gives up after the bounded wait and leaves the queue", async () => {
    const gate = createProofSlotGate(1);
    await gate.acquire({ signal: live(), waitMs: 0 });
    const started = Date.now();
    assert.equal(await gate.acquire({ signal: live(), waitMs: 40 }), "busy");
    assert.ok(Date.now() - started >= 35);
    assert.deepEqual(gate.stats(), { active: 1, waiting: 0 });
    gate.release();
    assert.deepEqual(gate.stats(), { active: 0, waiting: 0 }, "the expired waiter was never handed the slot");
  });

  it("cancels a waiter on abort, never handing it a slot it would not release", async () => {
    const gate = createProofSlotGate(1);
    await gate.acquire({ signal: live(), waitMs: 0 });
    const controller = new AbortController();
    const waiting = gate.acquire({ signal: controller.signal, waitMs: 5_000 });
    assert.deepEqual(gate.stats(), { active: 1, waiting: 1 });
    controller.abort();
    assert.equal(await waiting, "cancelled");
    assert.deepEqual(gate.stats(), { active: 1, waiting: 0 });
    gate.release();
    assert.deepEqual(gate.stats(), { active: 0, waiting: 0 });
    // Recovery: the slot is usable again.
    assert.equal(await gate.acquire({ signal: live(), waitMs: 0 }), "acquired");
    gate.release();
  });

  it("does not queue an already-cancelled caller", async () => {
    const gate = createProofSlotGate(1);
    const controller = new AbortController();
    controller.abort();
    assert.equal(await gate.acquire({ signal: controller.signal, waitMs: 5_000 }), "cancelled");
    assert.deepEqual(gate.stats(), { active: 0, waiting: 0 });
  });
});

// ── One candidate, end to end through the seams ─────────────────────────────

describe("muxed-audio proof: MPEG-TS first-resource prefix", () => {
  it("PROVES a muxed TS rendition from a bounded prefix of its first segment only", async () => {
    const world = newWorld({ routes: { "https://media.example/v/seg0.ts": serveBytes(600 * 1024) } });
    const offered = candidate(1080);
    const result = only(await prove(world, [offered]));

    assert.equal(result.candidate, offered, "the result answers the very object offered");
    assert.equal(result.outcome.status, "proven");
    assert.deepEqual(world.preflightCalls.map((c) => c.playlistUrl), [offered.playlistUrl]);
    assert.deepEqual(world.requests.map((r) => r.url), ["https://media.example/v/seg0.ts"], "never the second segment");
    assert.equal(world.requests[0]!.maxRedirects, MUXED_AUDIO_PROOF_MAX_REDIRECTS);
    assert.deepEqual(result.accounting, {
      logicalRequests: 2,
      receivedBytes: 600 * 1024,
      retainedBytes: 600 * 1024,
      scratchCreated: true,
      scratchRemoved: true,
    });
    // The probe saw exactly the served bytes, in a private 0600 file inside a
    // private 0700 directory under the scratch root.
    const probe = world.probes[0]!;
    assert.equal(probe.bytes.length, 600 * 1024);
    assert.equal(probe.opts.family, "mpegts");
    assert.equal(probe.fileMode, 0o600);
    assert.equal(probe.dirMode, 0o700);
    assert.equal(dirname(probe.opts.workDir), world.root);
    assert.ok(basename(probe.opts.workDir).startsWith(MUXED_AUDIO_PROOF_SCRATCH_PREFIX));
    assert.equal(dirname(probe.opts.inputPath), probe.opts.workDir);
    assert.ok(probe.opts.timeoutMs <= MUXED_AUDIO_PROOF_POLICY.probeTimeoutMs);
    assert.equal(result.outcome.status === "proven" && result.outcome.evidence.wholeResource, true);
    assertNoResidue(world, result);
  });

  it("reads at most the 1 MiB prefix, disposes the rest, and accounts the over-read chunk separately", async () => {
    const body = trackedBody(chunked(3 * MIB, 100_000));
    const world = newWorld({ routes: { "https://media.example/v/seg0.ts": { status: 200, headers: {}, body } } });
    const result = only(await prove(world, [candidate(1080)]));

    assert.equal(result.outcome.status, "proven");
    assert.equal(result.accounting.retainedBytes, 1 * MIB, "retained never exceeds the cap");
    // Received counts every delivered chunk: the one that crossed the cap is
    // charged whole, so received exceeds the cap by LESS than one chunk.
    assert.equal(result.accounting.receivedBytes, 11 * 100_000);
    assert.ok(result.accounting.receivedBytes - result.accounting.retainedBytes < 100_000);
    assert.equal(body.stats.destroyed, true, "the rest of the body is disposed");
    assert.equal(body.stats.ended, false);
    assert.ok(body.stats.pulled < 31, "the body was not read to its end");
    assert.equal(world.probes[0]!.bytes.length, 1 * MIB);
    assert.equal(result.outcome.status === "proven" && result.outcome.evidence.wholeResource, false);
    assertNoResidue(world, result);
  });

  it("bounds the over-read by ONE DELIVERED chunk on a byte-mode body, however chunks merge", async () => {
    // A real socket body is a BYTE stream: the consumer may receive several
    // network chunks merged into one delivery. The invariant is stated over
    // what was DELIVERED, which this body records.
    for (const pushSize of [100_000, 256 * 1024, 700_000]) {
      const pushed = chunked(3 * MIB, pushSize);
      let next = 0;
      let destroyed = false;
      const stream = new Readable({
        read() {
          const chunk = pushed[next];
          next += 1;
          this.push(chunk ?? null);
        },
        destroy(err, callback) {
          destroyed = true;
          callback(err);
        },
      });
      const delivered: number[] = [];
      const iterate = Readable.prototype[Symbol.asyncIterator];
      Object.defineProperty(stream, Symbol.asyncIterator, {
        value: () => {
          const inner = iterate.call(stream);
          return {
            next: async () => {
              const step = await inner.next();
              if (step.done !== true) delivered.push((step.value as Uint8Array).byteLength);
              return step;
            },
            return: (value?: unknown) => inner.return!(value),
            [Symbol.asyncIterator]() {
              return this;
            },
          };
        },
      });
      const world = newWorld({
        routes: { "https://media.example/v/seg0.ts": { status: 200, headers: {}, body: { stream, stats: { pulled: 0, destroyed: false, ended: false } } } },
      });
      const result = only(await prove(world, [candidate(1080)]));
      const { receivedBytes, retainedBytes } = result.accounting;
      assert.equal(result.outcome.status, "proven", String(pushSize));
      assert.equal(retainedBytes, 1 * MIB, "retained never exceeds the cap");
      assert.equal(receivedBytes, delivered.reduce((a, b) => a + b, 0), "every delivered byte is charged");
      assert.ok(receivedBytes >= 1 * MIB);
      assert.ok(receivedBytes - retainedBytes < delivered.at(-1)!, "the over-read is less than the chunk that crossed the cap");
      assert.equal(destroyed, true, "the rest of the body is disposed");
      assert.equal(world.probes[0]!.bytes.length, 1 * MIB);
      assertNoResidue(world, result);
    }
  });

  it("treats a prefix that IS the whole declared segment as the whole resource", async () => {
    const world = newWorld({
      routes: { "https://media.example/v/seg0.ts": serveBytes(1 * MIB, { chunkSize: 128 * 1024 }) },
      probe: muxedProbe(null),
    });
    const result = only(await prove(world, [candidate(1080)]));
    // With the whole resource read, a missing height is REFUTED, not inconclusive.
    assert.deepEqual(result.outcome, { status: "refuted", reason: "coded_height_unestablished", evidence: result.outcome.status === "refuted" ? result.outcome.evidence : null });
    assertNoResidue(world, result);
  });

  it("is inconclusive (budget) when a truncated prefix shows no audio packet", async () => {
    const world = newWorld({
      routes: { "https://media.example/v/seg0.ts": serveBytes(4 * MIB, { declare: false }) },
      probe: { family: "mpegts", streams: [{ kind: "video", packets: 30, height: 1080 }, { kind: "audio", packets: 0, height: null }] },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assertInconclusive(result, "packets_not_within_prefix_cap");
    assert.equal(muxedAudioProofRefusalCode(result.outcome), null, "a deterministic budget refuses nothing");
    assertNoResidue(world, result);
  });

  it("is inconclusive (budget), not refuted, when the probe rejects a truncated prefix", async () => {
    const world = newWorld({
      routes: { "https://media.example/v/seg0.ts": serveBytes(4 * MIB, { declare: false }) },
      probe: async () => {
        throw new AppError("PROCESSING_FAILED");
      },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(world.probes.length, 1, "the probe ran");
    assertInconclusive(result, "probe_refused_on_truncated_prefix");
    assertNoResidue(world, result);
  });

  it("REFUTES when the probe rejects the whole first resource", async () => {
    const world = newWorld({
      routes: { "https://media.example/v/seg0.ts": serveBytes(200 * 1024) },
      probe: async () => {
        throw new AppError("PROCESSING_FAILED");
      },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.deepEqual(result.outcome, { status: "refuted", reason: "probe_refused", evidence: null });
    assertNoResidue(world, result);
  });

  it("REFUTES a first segment whose decoded height contradicts the claimed rung", async () => {
    const world = newWorld({ routes: { "https://media.example/v/seg0.ts": serveBytes(300 * 1024) }, probe: muxedProbe(720) });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(result.outcome.status, "refuted");
    assert.equal((result.outcome as { reason: string }).reason, "declared_height_rung_mismatch");
    assertNoResidue(world, result);
  });
});

describe("muxed-audio proof: fMP4 initialization map plus first fragment", () => {
  it("reads the WHOLE map and the WHOLE first fragment into one scratch file", async () => {
    const world = newWorld({
      plan: fmp4Plan(),
      routes: {
        "https://media.example/v/init.mp4": serveBytes(2_000),
        "https://media.example/v/frag0.m4s": serveBytes(3 * MIB + 5),
      },
      probe: muxedProbe(1080, "iso-bmff"),
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(result.outcome.status, "proven");
    assert.deepEqual(world.requests.map((r) => r.url), [
      "https://media.example/v/init.mp4",
      "https://media.example/v/frag0.m4s",
    ]);
    assert.equal(world.probes[0]!.bytes.length, 2_000 + 3 * MIB + 5);
    assert.equal(world.probes[0]!.opts.family, "iso-bmff");
    assert.deepEqual(result.accounting, {
      logicalRequests: 3,
      receivedBytes: 2_000 + 3 * MIB + 5,
      retainedBytes: 2_000 + 3 * MIB + 5,
      scratchCreated: true,
      scratchRemoved: true,
    });
    assert.equal(result.outcome.status === "proven" && result.outcome.evidence.wholeResource, true);
    assertNoResidue(world, result);
  });

  it("refuses a declared fragment over the 8 MiB proof cap before reading it (budget)", async () => {
    const fragment = serveBytes(8 * MIB + 1);
    const world = newWorld({
      plan: fmp4Plan(),
      routes: { "https://media.example/v/init.mp4": serveBytes(2_000), "https://media.example/v/frag0.m4s": fragment },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(world.requests.length, 2, "the fragment request executed");
    assertInconclusive(result, "first_resource_over_proof_cap");
    assert.equal(fragment.body!.stats.pulled, 0, "not one byte of it was consumed");
    assert.equal(fragment.body!.stats.destroyed, true);
    assert.equal(world.probes.length, 0, "nothing was probed");
    assertNoResidue(world, result);
  });

  it("stops an UNDECLARED fragment at the first chunk that crosses the cap (budget)", async () => {
    const fragment = trackedBody(chunked(12 * MIB, 512 * 1024));
    const world = newWorld({
      plan: fmp4Plan(),
      routes: {
        "https://media.example/v/init.mp4": serveBytes(2_000),
        "https://media.example/v/frag0.m4s": { status: 200, headers: {}, body: fragment },
      },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assertInconclusive(result, "first_resource_over_proof_cap");
    assert.ok(result.accounting.retainedBytes <= 2_000 + 8 * MIB);
    assert.ok(result.accounting.receivedBytes <= 2_000 + 8 * MIB + 512 * 1024);
    assert.equal(fragment.stats.destroyed, true);
    assert.equal(world.probes.length, 0);
    assertNoResidue(world, result);
  });

  it("refuses an initialization map over its 1 MiB cap (budget), never requesting the fragment", async () => {
    const world = newWorld({
      plan: fmp4Plan(),
      routes: { "https://media.example/v/init.mp4": serveBytes(1 * MIB + 1) },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assertInconclusive(result, "first_resource_over_proof_cap");
    assert.deepEqual(world.requests.map((r) => r.url), ["https://media.example/v/init.mp4"]);
    assertNoResidue(world, result);
  });

  it("refuses a resource DECLARED beyond HLS-3's fragment ceiling as structural", async () => {
    const world = newWorld({
      plan: fmp4Plan(),
      routes: {
        "https://media.example/v/init.mp4": {
          status: 200,
          headers: { "content-length": String(HLS_V1_MAX_FRAGMENT_BYTES + 1) },
          body: trackedBody([]),
        },
      },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.deepEqual(result.outcome, {
      status: "ineligible",
      reason: "first_resource_over_fragment_ceiling",
      playlistRejection: null,
    });
    assertNoResidue(world, result);
  });
});

describe("muxed-audio proof: HTTP outcomes of the first resource", () => {
  const SEG = "https://media.example/v/seg0.ts";

  it("classifies 401, 403 and 407 as ACCESS DENIED — never transient, never retried", async () => {
    for (const status of [401, 403, 407]) {
      const body = trackedBody([Buffer.from("denied")]);
      const world = newWorld({ routes: { [SEG]: { status, headers: {}, body } } });
      const result = only(await prove(world, [candidate(1080)]));
      assert.equal(world.requests.length, 1, `exactly one attempt for ${status}`);
      assertInconclusive(result, "first_resource_access_denied");
      assert.equal(muxedAudioProofRefusalCode(result.outcome), null);
      assert.equal(body.stats.destroyed, true);
      assert.equal(world.probes.length, 0);
      assertNoResidue(world, result);
    }
  });

  it("classifies every other non-200 status as TRANSIENT", async () => {
    for (const status of [204, 206, 404, 410, 429, 500, 502, 503]) {
      const world = newWorld({ routes: { [SEG]: { status, headers: {}, body: trackedBody([]) } } });
      const result = only(await prove(world, [candidate(1080)]));
      assertInconclusive(result, "first_resource_http_status");
      assert.equal(muxedAudioProofRefusalCode(result.outcome), "NETWORK_ERROR", String(status));
      assertNoResidue(world, result);
    }
  });

  it("maps the safe-HTTP refusals: destination rejected is structural, a timeout is a deadline, the rest transient", async () => {
    const cases: [unknown, string, string][] = [
      [new AppError("INVALID_URL"), "ineligible", "first_resource_destination_rejected"],
      [new AppError("TIMEOUT"), "inconclusive", "first_resource_timeout"],
      [new AppError("NETWORK_ERROR"), "inconclusive", "first_resource_network_error"],
      [new Error("socket hang up"), "inconclusive", "first_resource_network_error"],
    ];
    for (const [thrown, status, reason] of cases) {
      const world = newWorld({
        routes: {
          [SEG]: async () => {
            throw thrown;
          },
        },
      });
      const result = only(await prove(world, [candidate(1080)]));
      assert.equal(world.requests.length, 1);
      assert.equal(result.outcome.status, status);
      assert.equal((result.outcome as { reason: string }).reason, reason);
      assertNoResidue(world, result);
    }
  });

  it("refuses a non-identity content coding as structural", async () => {
    const world = newWorld({
      routes: { [SEG]: { status: 200, headers: { "content-encoding": "gzip" }, body: trackedBody([Buffer.alloc(10)]) } },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(result.outcome.status, "ineligible");
    assert.equal((result.outcome as { reason: string }).reason, "first_resource_encoding");
    assertNoResidue(world, result);
  });

  it("is TRANSIENT when the body fails mid-stream (a source fault, not a local one)", async () => {
    const body = trackedBody(chunked(512 * 1024, 64 * 1024), { failAfter: 3 });
    const world = newWorld({ routes: { [SEG]: { status: 200, headers: {}, body } } });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(body.stats.pulled, 3, "the failure happened mid-body");
    assertInconclusive(result, "first_resource_network_error");
    assert.equal(world.probes.length, 0);
    assertNoResidue(world, result);
  });

  it("is TRANSIENT when the body ends short of its declared length", async () => {
    const world = newWorld({
      routes: {
        [SEG]: { status: 200, headers: { "content-length": String(500_000) }, body: trackedBody(chunked(300_000, 100_000)) },
      },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assertInconclusive(result, "first_resource_incomplete");
    assert.equal(muxedAudioProofRefusalCode(result.outcome), "NETWORK_ERROR");
    assert.equal(world.probes.length, 0);
    assertNoResidue(world, result);
  });

  it("is TRANSIENT when a 200 response has no body", async () => {
    const world = newWorld({ routes: { [SEG]: { status: 200, headers: {}, body: null } } });
    const result = only(await prove(world, [candidate(1080)]));
    assertInconclusive(result, "first_resource_network_error");
    assertNoResidue(world, result);
  });
});

describe("muxed-audio proof: preflight outcomes", () => {
  const structural: [ClearHlsPreflightFailure, string][] = [
    ["invalid_playlist_url", "preflight_invalid_playlist_url"],
    ["destination_rejected", "preflight_destination_rejected"],
    ["playlist_encoding", "preflight_playlist_encoding"],
    ["playlist_too_large", "preflight_playlist_too_large"],
    ["playlist_invalid_utf8", "preflight_playlist_invalid_utf8"],
    ["fragment_url_invalid", "preflight_fragment_url_invalid"],
    ["initialization_map_url_invalid", "preflight_initialization_map_url_invalid"],
  ];

  it("maps HLS-2's structural refusals to INELIGIBLE, with no media request", async () => {
    for (const [reason, expected] of structural) {
      const world = newWorld({
        plan: async () => {
          throw new ClearHlsPreflightError(reason);
        },
      });
      const result = only(await prove(world, [candidate(1080)]));
      assert.equal(world.preflightCalls.length, 1);
      assert.deepEqual(result.outcome, { status: "ineligible", reason: expected, playlistRejection: null });
      assert.equal(world.requests.length, 0);
      assert.equal(result.accounting.logicalRequests, 1);
      assertNoResidue(world, result);
    }
  });

  it("keeps HLS-1's closed rejection reason — protected and unsupported playlists stay excluded", async () => {
    for (const rejection of ["encrypted", "live_or_event", "missing_endlist", "byte_range", "discontinuity", "master_playlist"] as const) {
      const world = newWorld({
        plan: async () => {
          throw new ClearHlsPreflightError("playlist_rejected", rejection);
        },
      });
      const result = only(await prove(world, [candidate(1080)]));
      assert.deepEqual(result.outcome, {
        status: "ineligible",
        reason: "preflight_playlist_rejected",
        playlistRejection: rejection,
      });
      assert.equal(world.requests.length, 0, "no segment of a refused playlist is ever requested");
      assertNoResidue(world, result);
    }
  });

  it("maps the network, timeout and cancellation refusals by class", async () => {
    const cases: [ClearHlsPreflightFailure, MuxedAudioProofInconclusiveReason][] = [
      ["network_error", "preflight_network_error"],
      ["timeout", "preflight_timeout"],
      ["cancelled", "cancelled"],
      // Raised without HLS-2's status side channel: an ordinary status.
      ["playlist_http_status", "preflight_http_status"],
    ];
    for (const [reason, expected] of cases) {
      const world = newWorld({
        plan: async () => {
          throw new ClearHlsPreflightError(reason);
        },
      });
      const result = only(await prove(world, [candidate(1080)]));
      assertInconclusive(result, expected);
      assertNoResidue(world, result);
    }
  });

  it("treats a fault that is not a preflight refusal as LOCAL, and never throws", async () => {
    for (const thrown of [new Error("bug"), "a string", undefined]) {
      const world = newWorld({
        plan: async () => {
          throw thrown;
        },
      });
      const result = only(await prove(world, [candidate(1080)]));
      assertInconclusive(result, "proof_local_failure");
      assert.equal(muxedAudioProofRefusalCode(result.outcome), "PROCESSING_FAILED");
      assertNoResidue(world, result);
    }
  });

  it("refuses a plan with no fragment as structural", async () => {
    const world = newWorld({
      plan: Object.freeze({ segmentType: "mpegts", fragments: Object.freeze([]), fragmentCount: 0 }),
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.deepEqual(result.outcome, { status: "ineligible", reason: "preflight_no_fragments", playlistRejection: null });
    assert.equal(world.requests.length, 0);
    assertNoResidue(world, result);
  });
});

// ── Local failures and scratch ───────────────────────────────────────────────

describe("muxed-audio proof: private scratch", () => {
  const SEG = "https://media.example/v/seg0.ts";

  it("is a LOCAL failure when the scratch root is unusable, with no media request", async () => {
    const world = newWorld({ routes: { [SEG]: serveBytes(100) } });
    const deps = depsFor(world);
    const results = await proveMuxedHlsAudio({
      candidates: [candidate(1080)],
      analysisDeadlineMs: Date.now() + 60_000,
      clock: Date.now,
      rungFor,
      deps: { ...deps, scratchRoot: async () => join(world.root, "missing", "deeper") },
    });
    const result = only(results);
    assertInconclusive(result, "proof_local_failure");
    assert.equal(world.requests.length, 0);
    assert.equal(result.accounting.scratchCreated, false);
    assertNoResidue(world, result);
  });

  it("is a LOCAL failure when WRITING the scratch file fails — told apart from a body failure", async () => {
    // The file system call itself fails (as a full or failing disk would),
    // AFTER the chunk was delivered: the failure is the WRITE, not the source.
    // Injected by a scoped patch of the FileHandle prototype the proof's
    // `open()` returns, restored before any assertion.
    const handleDir = mkdtempSync(join(tmpdir(), "vf-proof-handle-"));
    const handle = await open(join(handleDir, "probe-handle"), "w");
    const proto = Object.getPrototypeOf(handle) as { write: (...args: unknown[]) => Promise<unknown> };
    await handle.close();
    rmSync(handleDir, { recursive: true, force: true });
    const realWrite = proto.write;
    let attempts = 0;
    proto.write = async function () {
      attempts += 1;
      throw Object.assign(new Error("EIO: synthetic write failure"), { code: "EIO" });
    };
    let result: MuxedAudioProofResult;
    let body: TrackedBody;
    let world: World;
    try {
      body = trackedBody([Buffer.alloc(1000, 1)]);
      world = newWorld({ routes: { [SEG]: { status: 200, headers: {}, body } } });
      result = only(await prove(world, [candidate(1080)]));
    } finally {
      proto.write = realWrite;
    }
    assert.equal(body.stats.pulled, 1, "the chunk was delivered");
    assert.ok(attempts >= 1, "the write was attempted");
    assertInconclusive(result, "proof_local_failure");
    assert.equal(result.accounting.receivedBytes, 1000, "the delivered chunk is still charged");
    assert.equal(result.accounting.retainedBytes, 0, "nothing was kept");
    assert.equal(world.probes.length, 0);
    assertNoResidue(world, result);
  });

});

// ── Scratch that could not be removed (F1) ───────────────────────────────────

/**
 * VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001, F1. A proof whose scratch
 * could not be removed is a LOCAL failure whatever it decided, and no later
 * proof makes a request or creates scratch while that residue remains. Removal
 * is bounded; once it succeeds, proofs proceed exactly as before.
 *
 * Two fault sources, named in each title:
 *   REAL LOCK  a locked, non-empty directory inside the scratch, which the
 *              Product's own forced recursive `rm` cannot remove (skipped for
 *              root, which directory permissions do not bind);
 *   INJECTED   the `removeScratch` seam, failing on command, for exact attempt
 *              counts, targets and timing.
 */
describe("muxed-audio proof: scratch that could not be removed (F1)", () => {
  const SEG = "https://media.example/v/seg0.ts";
  const ATTEMPTS = MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_ATTEMPTS;
  const PAUSE_MS = MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_PAUSE_MS;

  /** A fresh small segment for every request, so any number of proofs can run. */
  function freshRoutes(): World["routes"] {
    return { [SEG]: async () => serveBytes(100 * 1024) };
  }

  type RemovalCall = { readonly dir: string; readonly entries: number; readonly at: number };

  /** The injected removal seam: fails while `failing`, else the real forced `rm`. Records every attempt. */
  function removalSeam(world: World): { failing: boolean; readonly calls: RemovalCall[] } {
    const seam = { failing: true, calls: [] as RemovalCall[] };
    world.remove = async (dir) => {
      seam.calls.push({ dir, entries: scratchEntries(world).length, at: performance.now() });
      if (seam.failing) throw Object.assign(new Error("EBUSY: synthetic removal failure"), { code: "EBUSY" });
      await rm(dir, { recursive: true, force: true });
    };
    return seam;
  }

  async function until(predicate: () => boolean, label: string): Promise<void> {
    const started = Date.now();
    while (!predicate()) {
      if (Date.now() - started > 5_000) throw new Error(`timed out waiting for ${label}`);
      await sleep(1);
    }
  }

  /** A later proof that met residue: refused before any request or scratch of its own. */
  function assertBlockedByResidue(result: MuxedAudioProofResult): void {
    assertInconclusive(result, "scratch_cleanup_failure");
    assert.equal(muxedAudioProofRefusalCode(result.outcome), "PROCESSING_FAILED");
    assert.deepEqual(result.accounting, {
      logicalRequests: 0,
      receivedBytes: 0,
      retainedBytes: 0,
      scratchCreated: false,
      scratchRemoved: true,
    });
  }

  it("pins the removal bound: three attempts, 25 ms apart", () => {
    assert.equal(ATTEMPTS, 3);
    assert.equal(PAUSE_MS, 25);
  });

  it(
    "REAL LOCK: a PROVEN decision whose scratch cannot be removed is a LOCAL failure; later proofs make no request and no scratch until the residue is gone",
    { skip: process.getuid?.() === 0 ? "directory permissions do not bind root" : false },
    async () => {
      const lock = { path: null as string | null };
      const world = newWorld({
        routes: freshRoutes(),
        probe: async (opts) => {
          if (lock.path === null) {
            lock.path = join(opts.workDir, "locked");
            mkdirSync(lock.path);
            writeFileSync(join(lock.path, "pin"), "x");
            chmodSync(lock.path, 0o000);
          }
          return muxedProbe(1080);
        },
      });
      let residue: string[];
      try {
        // The probe decided PROVEN; the Product's own `rm` then failed.
        const first = only(await prove(world, [candidate(1080)]));
        assert.equal(world.probes.length, 1, "the probe ran and decided");
        assertInconclusive(first, "scratch_cleanup_failure");
        assert.equal(muxedAudioProofRefusalCode(first.outcome), "PROCESSING_FAILED");
        assert.equal(first.accounting.scratchCreated, true);
        assert.equal(first.accounting.scratchRemoved, false, "the failed removal is reported");
        assert.equal(world.ledger.outstanding(), 1, "and recorded");
        residue = scratchEntries(world);
        assert.equal(residue.length, 1);
        assert.ok(residue[0]!.startsWith(MUXED_AUDIO_PROOF_SCRATCH_PREFIX));
        assert.deepEqual(world.gate.stats(), { active: 0, waiting: 0 }, "the slot is released");

        // Repeated later proofs: each retries the removal, fails, and stops
        // before any request, preflight, probe or scratch of its own.
        for (let i = 0; i < 3; i += 1) assertBlockedByResidue(only(await prove(world, [candidate(1080)])));
        assert.equal(world.preflightCalls.length, 1, "only the first proof reached the preflight");
        assert.equal(world.requests.length, 1);
        assert.equal(world.probes.length, 1);
        assert.deepEqual(scratchEntries(world), residue, "the residue is the only proof scratch on disk");
        assert.equal(world.ledger.outstanding(), 1);
        assert.deepEqual(world.gate.stats(), { active: 0, waiting: 0 });
      } finally {
        if (lock.path !== null) chmodSync(lock.path, 0o700);
      }

      // Recovery: the next proof removes the residue, then proceeds as before.
      const recovered = only(await prove(world, [candidate(1080)]));
      assert.equal(recovered.outcome.status, "proven");
      assert.equal(world.requests.length, 2, "proofs proceed again");
      assertNoResidue(world, recovered);
    },
  );

  it("INJECTED: a removal that keeps failing is attempted exactly three times, paused apart, then recorded; each later proof retries it exactly as often", async () => {
    const world = newWorld({ routes: freshRoutes() });
    const seam = removalSeam(world);

    const first = only(await prove(world, [candidate(1080)]));
    assertInconclusive(first, "scratch_cleanup_failure");
    assert.equal(seam.calls.length, ATTEMPTS, "exactly the bounded number of attempts");
    const own = seam.calls[0]!.dir;
    assert.equal(dirname(own), world.root);
    assert.ok(basename(own).startsWith(MUXED_AUDIO_PROOF_SCRATCH_PREFIX));
    assert.ok(seam.calls.every((call) => call.dir === own), "every attempt targets the proof's own directory");
    for (let i = 1; i < seam.calls.length; i += 1) {
      const gap = seam.calls[i]!.at - seam.calls[i - 1]!.at;
      assert.ok(gap >= PAUSE_MS - 5, `attempts are paused apart (${gap.toFixed(1)} ms)`);
      assert.ok(gap < PAUSE_MS + 1_000, `and the pause is bounded (${gap.toFixed(1)} ms)`);
    }
    assert.equal(world.ledger.outstanding(), 1);

    const before = seam.calls.length;
    const startedAt = performance.now();
    const later = only(await prove(world, [candidate(1080)]));
    const tookMs = performance.now() - startedAt;
    assertBlockedByResidue(later);
    assert.equal(seam.calls.length - before, ATTEMPTS, "one bounded recovery: exactly three more attempts");
    assert.ok(seam.calls.slice(before).every((call) => call.dir === own), "only the recorded directory");
    assert.ok(tookMs < (ATTEMPTS - 1) * PAUSE_MS + 1_000, `a blocked proof costs one bounded removal (${tookMs.toFixed(1)} ms)`);
    assert.ok(seam.calls.every((call) => call.entries <= 1), "never more than one proof's scratch on disk");
    assert.equal(world.requests.length, 1);

    seam.failing = false;
    const recovered = only(await prove(world, [candidate(1080)]));
    assert.equal(recovered.outcome.status, "proven", "bounded recovery succeeded");
    assert.equal(world.requests.length, 2);
    assertNoResidue(world, recovered);
  });

  it("INJECTED: a removal that fails and then succeeds within the bound keeps the decision and leaves nothing", async () => {
    const world = newWorld({ routes: freshRoutes() });
    const calls: string[] = [];
    world.remove = async (dir) => {
      calls.push(dir);
      if (calls.length < ATTEMPTS) throw Object.assign(new Error("EBUSY: synthetic removal failure"), { code: "EBUSY" });
      await rm(dir, { recursive: true, force: true });
    };
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(result.outcome.status, "proven");
    assert.equal(calls.length, ATTEMPTS, "it succeeded on the last permitted attempt");
    assert.equal(new Set(calls).size, 1);
    assertNoResidue(world, result);
  });

  it("INJECTED: analyses queued behind a failed removal finish promptly in FIFO order — none stranded, no request, never more than one proof's scratch", async () => {
    let releaseProbe!: () => void;
    const probeHeld = new Promise<void>((resolve) => {
      releaseProbe = resolve;
    });
    const world = newWorld({
      routes: freshRoutes(),
      probe: async () => {
        await probeHeld;
        return muxedProbe(1080);
      },
    });
    const seam = removalSeam(world);

    const a = prove(world, [candidate(1080, 1)]);
    await until(() => world.probes.length === 1, "proof A to reach its probe");
    const order: string[] = [];
    const waiters = (["B", "C", "D"] as const).map((name, i) =>
      prove(world, [candidate(1080, 2 + i)]).then((results) => {
        order.push(name);
        return only(results);
      }),
    );
    await until(() => world.gate.stats().waiting === 3, "three queued proofs");
    assert.deepEqual(world.gate.stats(), { active: 1, waiting: 3 });
    assert.equal(scratchEntries(world).length, 1, "A holds the only scratch");

    const startedAt = performance.now();
    releaseProbe();
    const first = only(await a);
    const queued = await Promise.all(waiters);
    const tookMs = performance.now() - startedAt;

    assertInconclusive(first, "scratch_cleanup_failure");
    assert.equal(first.accounting.scratchRemoved, false);
    for (const result of queued) assertBlockedByResidue(result);
    assert.deepEqual(order, ["B", "C", "D"], "the slot still passes in FIFO order");
    assert.ok(tookMs < 4 * (ATTEMPTS - 1) * PAUSE_MS + 2_000, `nobody is stranded (${tookMs.toFixed(1)} ms)`);
    assert.equal(seam.calls.length, 4 * ATTEMPTS, "A's own removal, then one bounded recovery each");
    assert.equal(new Set(seam.calls.map((call) => call.dir)).size, 1, "all of them A's directory");
    assert.ok(seam.calls.every((call) => call.entries <= 1), "never more than one proof's scratch on disk");
    assert.equal(world.requests.length, 1, "only A requested anything");
    assert.deepEqual(world.gate.stats(), { active: 0, waiting: 0 });
    assert.equal(world.ledger.outstanding(), 1);

    seam.failing = false;
    const recovered = only(await prove(world, [candidate(1080, 9)]));
    assert.equal(recovered.outcome.status, "proven");
    assertNoResidue(world, recovered);
  });

  it("INJECTED: removes only the directory its own proof created — never a look-alike beside it", async () => {
    const world = newWorld({ routes: freshRoutes() });
    const foreign = join(world.root, `${MUXED_AUDIO_PROOF_SCRATCH_PREFIX}foreign`);
    mkdirSync(foreign);
    writeFileSync(join(foreign, "keep"), "x");
    const seam = removalSeam(world);

    assertInconclusive(only(await prove(world, [candidate(1080)])), "scratch_cleanup_failure");
    seam.failing = false;
    const recovered = only(await prove(world, [candidate(1080)]));
    assert.equal(recovered.outcome.status, "proven");

    const targets = new Set(seam.calls.map((call) => call.dir));
    assert.equal(targets.has(foreign), false, "the look-alike was never a removal target");
    assert.equal(targets.size, 2, "the residue and the recovered proof's own scratch");
    assert.deepEqual(scratchEntries(world), [basename(foreign)], "only the look-alike remains");
    assert.equal(readFileSync(join(foreign, "keep"), "utf8"), "x");
    rmSync(foreign, { recursive: true, force: true });
    assertNoResidue(world, recovered);
  });

  it("INJECTED: a cancelled proof stays CANCELLED, but its residue is still recorded and still blocks the next proof", async () => {
    const controller = new AbortController();
    const world = newWorld({
      routes: freshRoutes(),
      probe: async (opts) => {
        controller.abort();
        assert.equal(opts.signal?.aborted, true, "the cancellation reached the probe");
        throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
      },
    });
    const seam = removalSeam(world);

    const cancelled = only(await prove(world, [candidate(1080)], { signal: controller.signal }));
    assertInconclusive(cancelled, "cancelled");
    assert.equal(cancelled.accounting.scratchRemoved, false);
    assert.equal(world.ledger.outstanding(), 1);
    assert.equal(scratchEntries(world).length, 1);

    assertBlockedByResidue(only(await prove(world, [candidate(1080)])));
    assert.equal(world.requests.length, 1);

    seam.failing = false;
    world.probe = muxedProbe(1080);
    const recovered = only(await prove(world, [candidate(1080)]));
    assert.equal(recovered.outcome.status, "proven");
    assertNoResidue(world, recovered);
  });

  it("INJECTED: cancellation during a recovery attempt returns CANCELLED within the removal bound, with no request", async () => {
    const world = newWorld({ routes: freshRoutes() });
    const seam = removalSeam(world);
    assertInconclusive(only(await prove(world, [candidate(1080)])), "scratch_cleanup_failure");

    const controller = new AbortController();
    const failing = world.remove!;
    world.remove = async (dir) => {
      controller.abort();
      await failing(dir);
    };
    const startedAt = performance.now();
    const result = only(await prove(world, [candidate(1080)], { signal: controller.signal }));
    const tookMs = performance.now() - startedAt;
    assertInconclusive(result, "cancelled");
    assert.ok(tookMs < (ATTEMPTS - 1) * PAUSE_MS + 1_000, `prompt (${tookMs.toFixed(1)} ms)`);
    assert.equal(world.requests.length, 1, "no request after the cancellation");
    assert.equal(world.ledger.outstanding(), 1, "the residue stays recorded");
    assert.deepEqual(world.gate.stats(), { active: 0, waiting: 0 });

    seam.failing = false;
    world.remove = null;
    const recovered = only(await prove(world, [candidate(1080)]));
    assert.equal(recovered.outcome.status, "proven", "the Product's own removal clears it");
    assertNoResidue(world, recovered);
  });
});

// ── A probe that reached no verdict (F2) ─────────────────────────────────────

/**
 * VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001, F2. Only a probe that
 * RAN and refused the bytes is evidence about the media. Every other probe
 * failure is LOCAL (`probe_local_failure`), which refuses as PROCESSING_FAILED
 * — never a refutation that would let a lower rung pass for Best.
 *
 * Fault sources, named in each title: INJECTED errors from the probe seam;
 * SCRIPTED processes through the process runner's spawn hook; and a REAL spawn
 * of an ffprobe path that does not exist.
 */
describe("muxed-audio proof: a probe that reached no verdict is LOCAL, never a refutation (F2)", () => {
  const SEG = "https://media.example/v/seg0.ts";
  const KINDS: readonly LocalProbeFaultKind[] = ["executable", "spawn", "filesystem", "terminated", "internal"];
  const READS = [
    { label: "the whole first resource", total: 200 * 1024, declare: true },
    { label: "a truncated prefix", total: 4 * MIB, declare: false },
  ] as const;

  function failingProbe(error: unknown): () => Promise<LocalMediaPacketProbe> {
    return async () => {
      throw error;
    };
  }

  async function proveWithProbeError(error: unknown, read: (typeof READS)[number]): Promise<MuxedAudioProofResult> {
    const world = newWorld({ routes: { [SEG]: serveBytes(read.total, { declare: read.declare }) }, probe: failingProbe(error) });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(world.probes.length, 1, "the probe was called");
    assertNoResidue(world, result);
    return result;
  }

  for (const read of READS) {
    it(`INJECTED: every LocalProbeFault kind on ${read.label} is probe_local_failure (PROCESSING_FAILED)`, async () => {
      for (const kind of KINDS) {
        const result = await proveWithProbeError(new LocalProbeFault(kind), read);
        assertInconclusive(result, "probe_local_failure");
        assert.equal(muxedAudioProofRefusalCode(result.outcome), "PROCESSING_FAILED", kind);
      }
    });

    it(`INJECTED: an error nobody anticipated on ${read.label} is LOCAL too`, async () => {
      const unanticipated: readonly (readonly [string, unknown])[] = [
        ["a raw spawn error", Object.assign(new Error("spawn ENOENT"), { code: "ENOENT", errno: -2, syscall: "spawn" })],
        ["a TypeError", new TypeError("synthetic")],
        ["a thrown non-Error", "synthetic"],
        ["another AppError code", new AppError("NETWORK_ERROR")],
        ["EXTRACTION_FAILED", new AppError("EXTRACTION_FAILED")],
      ];
      for (const [label, error] of unanticipated) {
        const result = await proveWithProbeError(error, read);
        assert.equal((result.outcome as { reason?: string }).reason, "probe_local_failure", label);
        assert.equal(muxedAudioProofRefusalCode(result.outcome), "PROCESSING_FAILED", label);
      }
    });
  }

  it("INJECTED control: ffprobe's own refusal and an output ceiling still REFUTE the whole resource, and stay budget-inconclusive on a prefix", async () => {
    const verdicts: readonly (readonly [string, Error])[] = [
      ["a refused input", new AppError("PROCESSING_FAILED")],
      ["a stdout ceiling", new ProcessOutputLimitError("stdout")],
      ["a stderr ceiling", new ProcessOutputLimitError("stderr")],
    ];
    for (const [label, error] of verdicts) {
      const whole = await proveWithProbeError(error, READS[0]);
      assert.deepEqual(whole.outcome, { status: "refuted", reason: "probe_refused", evidence: null }, label);
      assert.equal(muxedAudioProofRefusalCode(whole.outcome), null, label);
      const prefix = await proveWithProbeError(error, READS[1]);
      assertInconclusive(prefix, "probe_refused_on_truncated_prefix");
      assert.equal(muxedAudioProofRefusalCode(prefix.outcome), null, label);
    }
  });

  describe("through the REAL packet probe", () => {
    const configuredFfmpegPath = config.ffmpegPath;
    afterEach(() => {
      config.ffmpegPath = configuredFfmpegPath;
      setProcessRunnerTestHooks(null);
    });

    function realProbeWorld(): World {
      return newWorld({
        routes: { [SEG]: serveBytes(200 * 1024) },
        probe: (opts) => probeLocalMediaWithPacketCounts(opts),
      });
    }

    /** A scripted ffprobe: emits `error`, or prints `stdout` and closes with `code`. */
    function scriptedSpawn(exit: { readonly code?: number | null; readonly stdout?: string; readonly error?: Error }): {
      readonly spawn: SpawnImpl;
      readonly commands: string[];
    } {
      const commands: string[] = [];
      const spawn: SpawnImpl = (command) => {
        commands.push(command);
        const child = new EventEmitter() as EventEmitter & {
          pid: number;
          stdout: PassThrough;
          stderr: PassThrough;
          kill: () => boolean;
        };
        child.pid = 73_000 + commands.length;
        child.stdout = new PassThrough();
        child.stderr = new PassThrough();
        child.kill = () => true;
        queueMicrotask(() => {
          if (exit.error !== undefined) {
            child.emit("error", exit.error);
            return;
          }
          if (exit.stdout !== undefined) child.stdout.write(exit.stdout);
          child.emit("close", exit.code === undefined ? 0 : exit.code);
        });
        return child as unknown as ChildProcess;
      };
      return { spawn, commands };
    }

    it("REAL spawn: an ffprobe that does not exist is probe_local_failure — never probe_refused", async () => {
      config.ffmpegPath = "/nonexistent/videofetch-test/ffmpeg";
      const world = realProbeWorld();
      const result = only(await prove(world, [candidate(1080)]));
      assert.equal(world.probes.length, 1, "the real probe ran");
      assertInconclusive(result, "probe_local_failure");
      assert.equal(muxedAudioProofRefusalCode(result.outcome), "PROCESSING_FAILED");
      assertNoResidue(world, result);
    });

    it("REAL resolution: an FFmpeg path that is not absolute is probe_local_failure, with no spawn", async () => {
      const scripted = scriptedSpawn({ code: 0, stdout: "{}" });
      setProcessRunnerTestHooks({ spawn: scripted.spawn, platform: "linux", processKill: () => true });
      config.ffmpegPath = "ffmpeg";
      const world = realProbeWorld();
      const result = only(await prove(world, [candidate(1080)]));
      assertInconclusive(result, "probe_local_failure");
      assert.equal(scripted.commands.length, 0, "nothing was spawned");
      assertNoResidue(world, result);
    });

    it("SCRIPTED process: a start failure and a foreign signal are probe_local_failure", async () => {
      const exits = [
        { error: Object.assign(new Error("spawn EACCES"), { code: "EACCES", syscall: "spawn" }) },
        { code: null },
      ] as const;
      for (const exit of exits) {
        const scripted = scriptedSpawn(exit);
        setProcessRunnerTestHooks({ spawn: scripted.spawn, platform: "linux", processKill: () => true });
        const world = realProbeWorld();
        const result = only(await prove(world, [candidate(1080)]));
        assert.equal(scripted.commands.length, 1, "the scripted ffprobe was started");
        assertInconclusive(result, "probe_local_failure");
        assertNoResidue(world, result);
        setProcessRunnerTestHooks(null);
      }
    });

    it("SCRIPTED control: ffprobe that RAN and refused the input (exit 1) still REFUTES", async () => {
      const scripted = scriptedSpawn({ code: 1, stdout: "{}" });
      setProcessRunnerTestHooks({ spawn: scripted.spawn, platform: "linux", processKill: () => true });
      const world = realProbeWorld();
      const result = only(await prove(world, [candidate(1080)]));
      assert.equal(scripted.commands.length, 1);
      assert.deepEqual(result.outcome, { status: "refuted", reason: "probe_refused", evidence: null });
      assertNoResidue(world, result);
    });

    it("SCRIPTED control: ffprobe that printed a muxed stream pair still PROVES", async () => {
      const streams = [
        { codec_type: "video", nb_read_packets: "48", height: 1080 },
        { codec_type: "audio", nb_read_packets: "94" },
      ];
      const document = JSON.stringify({ programs: [{ streams }], streams, format: { format_name: "mpegts" } });
      const scripted = scriptedSpawn({ code: 0, stdout: document });
      setProcessRunnerTestHooks({ spawn: scripted.spawn, platform: "linux", processKill: () => true });
      const world = realProbeWorld();
      const result = only(await prove(world, [candidate(1080)]));
      assert.equal(result.outcome.status, "proven", inspect(result.outcome));
      assertNoResidue(world, result);
    });
  });
});

// ── Budgets across candidates ────────────────────────────────────────────────

describe("muxed-audio proof: per-analysis budgets", () => {
  it("proves at most four candidates; the rest are candidate_cap with no cost, in the offered order", async () => {
    const heights = [2160, 1440, 1080, 720, 480, 360];
    const offered = heights.map((h, i) => candidate(h, i + 10));
    const routes: World["routes"] = {};
    for (const h of heights) routes[`https://media.example/v/${h}/seg0.ts`] = serveBytes(10 * 1024);
    const world = newWorld({
      routes,
      plan: async (playlistUrl) => tsPlan(playlistUrl.replace("index.m3u8", "seg")),
      probe: async (opts) => {
        const h = Number(/\/v\/(\d+)\//.exec(world.requests.at(-1)!.url)?.[1]);
        void opts;
        return muxedProbe(h);
      },
    });
    const results = await prove(world, offered);
    assert.deepEqual(results.map((r) => r.candidate), offered);
    assert.deepEqual(results.map((r) => r.outcome.status), ["proven", "proven", "proven", "proven", "inconclusive", "inconclusive"]);
    for (const r of results.slice(4)) {
      assertInconclusive(r, "candidate_cap");
      assert.deepEqual(r.accounting, {
        logicalRequests: 0,
        receivedBytes: 0,
        retainedBytes: 0,
        scratchCreated: false,
        scratchRemoved: true,
      });
    }
    assert.equal(world.preflightCalls.length, 4);
    assertNoResidue(world);
  });

  it("charges the 24 MiB aggregate across candidates and stops spending when it is gone", async () => {
    // Four fMP4 candidates each worth 1 MiB of map and 8 MiB of fragment.
    const heights = [2160, 1440, 1080, 720];
    const routes: World["routes"] = {};
    for (const h of heights) {
      routes[`https://media.example/v/${h}/init.mp4`] = serveBytes(1 * MIB);
      routes[`https://media.example/v/${h}/frag0.m4s`] = serveBytes(8 * MIB, { chunkSize: 256 * 1024 });
    }
    const world = newWorld({
      routes,
      plan: async (playlistUrl) => fmp4Plan(playlistUrl.replace("index.m3u8", "")),
      probe: async () => muxedProbe(2160, "iso-bmff"),
    });
    const results = await prove(world, heights.map((h, i) => candidate(h, i)));

    const received = results.reduce((sum, r) => sum + r.accounting.receivedBytes, 0);
    assert.ok(received <= 24 * MIB, `received ${received} within the aggregate`);
    assert.equal(results[0]!.accounting.receivedBytes, 9 * MIB);
    assert.equal(results[1]!.accounting.receivedBytes, 9 * MIB);
    // The third has 6 MiB left: its map fits, its declared 8 MiB fragment does not.
    assertInconclusive(results[2]!, "analysis_byte_budget");
    assert.equal(results[2]!.accounting.receivedBytes, 1 * MIB);
    // The fourth has 5 MiB left: the same, and nothing is ever retained past the cap.
    assertInconclusive(results[3]!, "analysis_byte_budget");
    assert.equal(muxedAudioProofRefusalCode(results[3]!.outcome), null, "budget exhaustion is deterministic");
    assertNoResidue(world);
  });

  it("spends nothing on a candidate once the aggregate is exhausted", async () => {
    const heights = [1080, 720, 480];
    const routes: World["routes"] = {};
    for (const h of heights) routes[`https://media.example/v/${h}/seg0.ts`] = serveBytes(4 * MIB, { declare: false, chunkSize: 256 * 1024 });
    const world = newWorld({
      routes,
      plan: async (playlistUrl) => tsPlan(playlistUrl.replace("index.m3u8", "seg")),
      probe: async () => ({ family: "mpegts", streams: [{ kind: "video", packets: 9, height: 1080 }, { kind: "audio", packets: 0, height: null }] }),
    });
    const results = await prove(world, heights.map((h, i) => candidate(h, i)), {
      policy: { aggregateBytesPerAnalysis: 1 * MIB + 512 * 1024 },
    });
    assertInconclusive(results[0]!, "packets_not_within_prefix_cap");
    assert.equal(results[0]!.accounting.receivedBytes, 1 * MIB);
    // The second gets the remaining 512 KiB: its prefix is cut by the BUDGET.
    assertInconclusive(results[1]!, "analysis_byte_budget");
    assert.equal(results[1]!.accounting.retainedBytes, 512 * 1024);
    // The third gets nothing: no preflight, no request, no scratch.
    assertInconclusive(results[2]!, "analysis_byte_budget");
    assert.equal(results[2]!.accounting.logicalRequests, 0);
    assert.equal(world.preflightCalls.length, 2);
    assertNoResidue(world);
  });
});

// ── Deadlines ────────────────────────────────────────────────────────────────

describe("muxed-audio proof: deadlines never extend the analysis", () => {
  const hangUntilAbort = (signal: AbortSignal) =>
    new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => reject(new ClearHlsPreflightError("cancelled")), { once: true });
    });
  const fast: Partial<MuxedAudioProofPolicy> = {
    perCandidateTimeoutMs: 150,
    proofPhaseTimeoutMs: 400,
    minRemainingMs: 40,
  };

  it("bounds each candidate, then the proof phase, then refuses to start with too little left", async () => {
    const world = newWorld({ plan: (_url, signal) => hangUntilAbort(signal) });
    const started = Date.now();
    const results = await prove(world, [candidate(2160, 1), candidate(1440, 2), candidate(1080, 3), candidate(720, 4)], {
      policy: fast,
    });
    const elapsed = Date.now() - started;
    assertInconclusive(results[0]!, "candidate_deadline");
    assertInconclusive(results[1]!, "candidate_deadline");
    // The third starts ~300 ms in: its 150 ms would pass the 400 ms phase.
    assertInconclusive(results[2]!, "proof_phase_deadline");
    // The fourth starts at the phase deadline: no request at all.
    assertInconclusive(results[3]!, "proof_phase_deadline");
    assert.equal(results[3]!.accounting.logicalRequests, 0);
    assert.equal(world.preflightCalls.length, 3);
    assert.ok(elapsed < 400 + 250, `the phase ended near its deadline (${elapsed} ms)`);
    for (const r of results) assert.equal(muxedAudioProofRefusalCode(r.outcome), "TIMEOUT");
    assertNoResidue(world);
  });

  it("never runs past the ANALYSIS deadline, which then names the outcome", async () => {
    const world = newWorld({ plan: (_url, signal) => hangUntilAbort(signal) });
    const started = Date.now();
    const results = await prove(world, [candidate(1080, 1), candidate(720, 2)], {
      policy: fast,
      analysisDeadlineMs: started + 100,
    });
    const elapsed = Date.now() - started;
    assertInconclusive(results[0]!, "analysis_deadline");
    assertInconclusive(results[1]!, "analysis_deadline");
    assert.equal(results[1]!.accounting.logicalRequests, 0);
    assert.ok(elapsed < 100 + 150, `ended at the analysis deadline (${elapsed} ms)`);
    assertNoResidue(world);
  });

  it("does not start at all with less than the minimum remaining", async () => {
    const world = newWorld();
    const results = await prove(world, [candidate(1080)], { analysisDeadlineMs: Date.now() + 1_000 });
    assertInconclusive(only(results), "analysis_deadline");
    assert.equal(world.preflightCalls.length, 0);
    assertNoResidue(world);
  });

  it("is a deadline, not a failure, when the slot wait outlasts the candidate's time", async () => {
    const world = newWorld({ routes: { "https://media.example/v/seg0.ts": serveBytes(1000) } });
    assert.equal(await world.gate.acquire({ signal: new AbortController().signal, waitMs: 0 }), "acquired");
    const result = only(await prove(world, [candidate(1080)], { policy: fast }));
    assert.equal(result.outcome.status, "inconclusive");
    assert.equal((result.outcome as { failureClass: string }).failureClass, "deadline");
    assert.ok(["worker_proof_slot_wait", "candidate_deadline"].includes((result.outcome as { reason: string }).reason));
    assert.equal(world.preflightCalls.length, 0, "no request without the slot");
    assert.deepEqual(world.gate.stats(), { active: 1, waiting: 0 }, "the waiter left the queue");
    // Semaphore recovery: once the holder releases, the next proof runs.
    world.gate.release();
    const next = only(await prove(world, [candidate(1080)], { policy: fast }));
    assert.equal(next.outcome.status, "proven");
    assertNoResidue(world, next);
  });

  it("gives the local probe at most five seconds, and maps its timeout to a deadline", async () => {
    const world = newWorld({
      routes: { "https://media.example/v/seg0.ts": serveBytes(1000) },
      probe: async () => {
        throw new AppError("TIMEOUT");
      },
    });
    const result = only(await prove(world, [candidate(1080)]));
    assert.equal(world.probes.length, 1);
    assert.ok(world.probes[0]!.opts.timeoutMs <= 5_000 && world.probes[0]!.opts.timeoutMs > 0);
    assertInconclusive(result, "probe_timeout");
    assertNoResidue(world, result);
  });
});

// ── Cancellation ─────────────────────────────────────────────────────────────

describe("muxed-audio proof: cancellation reaches every stage", () => {
  const SEG = "https://media.example/v/seg0.ts";

  it("during the slot wait", async () => {
    const world = newWorld({ routes: { [SEG]: serveBytes(1000) } });
    await world.gate.acquire({ signal: new AbortController().signal, waitMs: 0 });
    const controller = new AbortController();
    const pending = prove(world, [candidate(1080)], { signal: controller.signal });
    await sleep(20);
    assert.deepEqual(world.gate.stats(), { active: 1, waiting: 1 }, "the proof is waiting for the slot");
    controller.abort();
    const result = only(await pending);
    assertInconclusive(result, "cancelled");
    assert.equal(world.preflightCalls.length, 0);
    assert.deepEqual(world.gate.stats(), { active: 1, waiting: 0 });
    world.gate.release();
    assertNoResidue(world, result);
  });

  it("during the playlist request", async () => {
    let sawAbort = false;
    const world = newWorld({
      plan: (_url, signal) =>
        new Promise((_, reject) => {
          signal.addEventListener(
            "abort",
            () => {
              sawAbort = true;
              reject(new ClearHlsPreflightError("cancelled"));
            },
            { once: true },
          );
        }),
    });
    const controller = new AbortController();
    const pending = prove(world, [candidate(1080)], { signal: controller.signal });
    await sleep(20);
    controller.abort();
    const result = only(await pending);
    assert.equal(sawAbort, true, "the preflight's own signal aborted");
    assertInconclusive(result, "cancelled");
    assertNoResidue(world, result);
  });

  it("during the first-resource body", async () => {
    const body = trackedBody(chunked(512 * 1024, 64 * 1024), { stallAfter: 2 });
    const world = newWorld({ routes: { [SEG]: { status: 200, headers: {}, body } } });
    const controller = new AbortController();
    const pending = prove(world, [candidate(1080)], { signal: controller.signal });
    await sleep(30);
    assert.equal(body.stats.pulled, 2, "the body is mid-read");
    controller.abort();
    const result = only(await pending);
    assertInconclusive(result, "cancelled");
    assert.equal(body.stats.destroyed, true, "the body is disposed on abort");
    assert.equal(world.probes.length, 0);
    assertNoResidue(world, result);
  });

  it("during the local probe", async () => {
    let probeSignal: AbortSignal | undefined;
    const world = newWorld({
      routes: { [SEG]: serveBytes(1000) },
      probe: (opts) =>
        new Promise((_, reject) => {
          probeSignal = opts.signal;
          opts.signal?.addEventListener("abort", () => reject(new AppError("PROCESSING_FAILED")), { once: true });
        }),
    });
    const controller = new AbortController();
    const pending = prove(world, [candidate(1080)], { signal: controller.signal });
    await sleep(30);
    assert.equal(world.probes.length, 1, "the probe is running");
    controller.abort();
    const result = only(await pending);
    assert.equal(probeSignal?.aborted, true);
    assertInconclusive(result, "cancelled");
    assertNoResidue(world, result);
  });

  it("before anything starts: every candidate is cancelled at no cost", async () => {
    const world = newWorld();
    const controller = new AbortController();
    controller.abort();
    const results = await prove(world, [candidate(1080, 1), candidate(720, 2)], { signal: controller.signal });
    for (const r of results) {
      assertInconclusive(r, "cancelled");
      assert.equal(r.accounting.logicalRequests, 0);
    }
    assert.equal(muxedAudioProofRefusalCode(results[0]!.outcome), null, "a cancellation is not a refusal");
    assertNoResidue(world);
  });
});

// ── Privacy ──────────────────────────────────────────────────────────────────

describe("muxed-audio proof: writes nothing and reveals nothing", () => {
  it("writes no log line, and no outcome or accounting carries a URL or media byte", async () => {
    const SECRET = "sig=0123456789abcdef";
    const seg = `https://media.example/v/seg0.ts?${SECRET}`;
    const world = newWorld({
      plan: Object.freeze({
        segmentType: "mpegts",
        fragments: Object.freeze([Object.freeze({ url: seg })]),
        fragmentCount: 1,
      }),
      routes: { [seg]: { status: 200, headers: {}, body: trackedBody([Buffer.from(`MEDIA-${SECRET}`)]) } },
      probe: async () => {
        throw new Error(`ffprobe stderr echoing ${seg}`);
      },
    });
    // Console capture only: the test runner itself speaks on this child's
    // stdout. That the module has no OTHER way to write — no logger, no
    // stream, no file beyond its scratch — is pinned by its exact import list
    // in `hls-shadow-selection.server.test.ts`.
    const written: string[] = [];
    const saved = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
      debug: console.debug,
    };
    const capture = (...args: unknown[]) => {
      written.push(args.map(String).join(" "));
    };
    console.log = capture;
    console.info = capture;
    console.warn = capture;
    console.error = capture;
    console.debug = capture;
    let results: readonly MuxedAudioProofResult[];
    try {
      results = await prove(world, [candidate(1080, 3, `https://media.example/v/1080/index.m3u8?${SECRET}`)]);
    } finally {
      console.log = saved.log;
      console.info = saved.info;
      console.warn = saved.warn;
      console.error = saved.error;
      console.debug = saved.debug;
    }
    assert.deepEqual(written, [], "the proof writes no log line");
    const result = only(results!);
    // A raw error from the probe reached no verdict about the media: LOCAL,
    // never a refutation (F2 of VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001),
    // and none of its text reaches the outcome.
    assertInconclusive(result, "probe_local_failure");
    for (const rendered of [JSON.stringify(result.outcome), JSON.stringify(result.accounting), inspect(result.outcome, { depth: 5 })]) {
      assert.equal(rendered.includes("http"), false);
      assert.equal(rendered.includes(SECRET), false);
      assert.equal(rendered.includes("MEDIA-"), false);
    }
    assertNoResidue(world, result);
  });
});

// ── The real HLS-2 preflight and the real safe-HTTP client ───────────────────

describe("muxed-audio proof: over the real preflight and safe-HTTP client (synthetic network)", () => {
  const PUBLIC: DnsAnswer = { address: "8.8.8.8", family: 4 };
  const FIXED_PROFILE = { "User-Agent": "VideoFetch/1.0", Accept: "video/*,audio/*,*/*;q=0.8" };
  const PLAYLIST = "https://origin.example/v/1080/index.m3u8";

  type Route = { status: number; headers?: IncomingHttpHeaders; body?: Readable | null };
  function network(routes: Record<string, Route>, dns: Record<string, DnsAnswer[]> = {}) {
    const lookups: string[] = [];
    const requests: { url: string; headers: Record<string, string> }[] = [];
    setSafeHttpTestHooks({
      lookup: async (hostname) => {
        lookups.push(hostname);
        return dns[hostname] ?? [PUBLIC];
      },
      requestOnce: (async (args) => {
        requests.push({ url: args.url.href, headers: { ...args.headers } });
        const route = routes[args.url.href];
        if (route === undefined) throw new Error("unrouted synthetic request");
        return { status: route.status, headers: route.headers ?? {}, body: route.body ?? null };
      }) as SafeRequestOnce,
    });
    return { lookups, requests };
  }
  const tsPlaylist = (refs: string[]) =>
    ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:10", ...refs.flatMap((r) => ["#EXTINF:10.0,", r]), "#EXT-X-ENDLIST", ""].join("\n");
  const body = (bytes: Uint8Array | string) => Readable.from([typeof bytes === "string" ? Buffer.from(bytes) : bytes]);

  /** Real preflight + real request; only the probe, scratch root and gate are injected. */
  async function proveReal(world: World): Promise<MuxedAudioProofResult> {
    const deps = depsFor(world);
    return only(
      await proveMuxedHlsAudio({
        candidates: [candidate(1080, 4, PLAYLIST)],
        analysisDeadlineMs: Date.now() + 60_000,
        clock: Date.now,
        rungFor,
        deps: { probe: deps.probe, scratchRoot: deps.scratchRoot, gate: deps.gate },
      }),
    );
  }

  it("requests the playlist and the FIRST segment only, with the fixed request profile", async () => {
    const net = network({
      [PLAYLIST]: { status: 200, body: body(tsPlaylist(["seg0.ts", "seg1.ts", "seg2.ts"])) },
      "https://origin.example/v/1080/seg0.ts": { status: 200, body: body(Buffer.alloc(4096, 0x47)) },
    });
    const world = newWorld();
    const result = await proveReal(world);
    assert.equal(result.outcome.status, "proven");
    assert.deepEqual(net.requests.map((r) => r.url), [PLAYLIST, "https://origin.example/v/1080/seg0.ts"]);
    for (const r of net.requests) assert.deepEqual(r.headers, FIXED_PROFILE, "no cookie, credential or extra header");
    assert.equal(world.probes[0]!.bytes.length, 4096);
    assertNoResidue(world, result);
  });

  it("carries a playlist 401/403/407 as ACCESS DENIED through HLS-2's status side channel", async () => {
    for (const status of [401, 403, 407]) {
      const net = network({ [PLAYLIST]: { status, body: body("no") } });
      const world = newWorld();
      const result = await proveReal(world);
      assert.equal(net.requests.length, 1, "exactly one attempt");
      assertInconclusive(result, "preflight_access_denied");
      assert.equal(muxedAudioProofRefusalCode(result.outcome), null);
      assertNoResidue(world, result);
    }
  });

  it("carries any other playlist status as TRANSIENT", async () => {
    for (const status of [404, 500, 503]) {
      network({ [PLAYLIST]: { status, body: body("no") } });
      const world = newWorld();
      const result = await proveReal(world);
      assertInconclusive(result, "preflight_http_status");
      assert.equal(muxedAudioProofRefusalCode(result.outcome), "NETWORK_ERROR");
      assertNoResidue(world, result);
    }
  });

  it("refuses an encrypted playlist before any segment request", async () => {
    const net = network({
      [PLAYLIST]: {
        status: 200,
        body: body(
          ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:10", '#EXT-X-KEY:METHOD=AES-128,URI="k.bin"', "#EXTINF:10.0,", "seg0.ts", "#EXT-X-ENDLIST", ""].join("\n"),
        ),
      },
    });
    const world = newWorld();
    const result = await proveReal(world);
    assert.equal(result.outcome.status, "ineligible");
    assert.equal((result.outcome as { reason: string }).reason, "preflight_playlist_rejected");
    assert.equal(net.requests.length, 1, "no segment and no key was requested");
    assertNoResidue(world, result);
  });

  it("keeps the SSRF policy: a first segment on a private address is never requested", async () => {
    const net = network(
      {
        [PLAYLIST]: { status: 200, body: body(tsPlaylist(["https://inner.example/seg0.ts"])) },
      },
      { "inner.example": [{ address: "10.0.0.7", family: 4 }] },
    );
    const world = newWorld();
    const result = await proveReal(world);
    assert.ok(net.lookups.includes("inner.example"), "the destination was checked");
    assert.deepEqual(result.outcome, { status: "ineligible", reason: "first_resource_destination_rejected", playlistRejection: null });
    assert.deepEqual(net.requests.map((r) => r.url), [PLAYLIST], "nothing was sent to the private address");
    assertNoResidue(world, result);
  });

  it("follows at most five redirects for the first segment", async () => {
    const hop = (n: number) => `https://origin.example/v/1080/hop${n}.ts`;
    const chain = (hops: number): Record<string, Route> => {
      const routes: Record<string, Route> = {
        [PLAYLIST]: { status: 200, body: body(tsPlaylist(["hop0.ts"])) },
      };
      for (let n = 0; n < hops; n += 1) routes[hop(n)] = { status: 302, headers: { location: hop(n + 1) } };
      routes[hop(hops)] = { status: 200, body: body(Buffer.alloc(1024, 0x47)) };
      return routes;
    };

    network(chain(5));
    const ok = newWorld();
    assert.equal((await proveReal(ok)).outcome.status, "proven", "five redirects are within the ceiling");

    const net = network(chain(6));
    const world = newWorld();
    const result = await proveReal(world);
    assertInconclusive(result, "first_resource_network_error");
    assert.equal(net.requests.filter((r) => r.url !== PLAYLIST).length, 6, "the sixth redirect was never followed");
    assertNoResidue(world, result);
  });
});

describe("HLS-2 status side channel", () => {
  it("records the status beside the error without changing the error", async () => {
    setSafeHttpTestHooks({
      lookup: async () => [{ address: "8.8.8.8", family: 4 }],
      requestOnce: (async () => ({ status: 403, headers: {}, body: Readable.from([Buffer.from("x")]) })) as SafeRequestOnce,
    });
    let thrown: unknown;
    try {
      await preflightClearHlsMediaPlaylist({
        playlistUrl: "https://origin.example/v/index.m3u8",
        signal: new AbortController().signal,
      });
    } catch (err) {
      thrown = err;
    }
    assert.ok(thrown instanceof ClearHlsPreflightError);
    assert.equal(thrown.reason, "playlist_http_status");
    assert.equal(clearHlsPreflightHttpStatus(thrown), 403);
    assert.deepEqual(Object.keys(thrown).sort(), ["name", "playlistRejection", "reason"]);
    assert.equal(JSON.stringify(thrown).includes("403"), false);
    assert.equal(inspect(thrown, { showHidden: true, depth: 5 }).includes("403"), false);
  });

  it("answers null for anything it did not record", () => {
    assert.equal(clearHlsPreflightHttpStatus(new ClearHlsPreflightError("playlist_http_status")), null);
    assert.equal(clearHlsPreflightHttpStatus(new ClearHlsPreflightError("network_error")), null);
    assert.equal(clearHlsPreflightHttpStatus(new Error("x")), null);
    assert.equal(clearHlsPreflightHttpStatus({ reason: "playlist_http_status", status: 403 }), null);
    assert.equal(clearHlsPreflightHttpStatus(null), null);
    assert.equal(clearHlsPreflightHttpStatus(undefined), null);
  });
});
