import { mkdtemp, open, rm, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import { config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { disposeHttpBody, safeGet, type SafeHttpResponse } from "@/lib/security/safe-http.server";
import {
  LocalProbeFault,
  probeLocalMediaWithPacketCounts,
  type LocalMediaFamily,
  type LocalMediaPacketProbe,
} from "@/services/processing/ffprobe.server";
import { ensureTempRoot } from "@/services/temp/files.server";
import type { ClearHlsPlaylistRejection } from "./hls-media-playlist.ts";
import {
  ClearHlsPreflightError,
  clearHlsPreflightHttpStatus,
  preflightClearHlsMediaPlaylist,
  type ClearHlsAcquisitionPlan,
} from "./hls-preflight.server.ts";
import type { ClearHlsProofRefusalCode } from "./hls-source-selection.ts";

/**
 * Worker-owned BOUNDED FIRST-RESOURCE PROOF for muxed clear-HLS renditions whose
 * upstream metadata leaves AUDIO UNKNOWN
 * (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001).
 *
 * ─── The question it answers ────────────────────────────────────────────────
 *
 * The muxed clear-HLS family admits a rendition only when its audio is
 * established, because HLS-4's approved local shape is exactly one video plus
 * one audio stream. Metadata states audio for most sources; for some it states
 * nothing (no CODECS attribute, no codec fields), and such a rendition used to
 * be withheld even when it was an ordinary muxed stream. This module gathers
 * EVIDENCE for one such rendition, from its own media, under hard bounds:
 *
 *   1. the media playlist, through the REAL HLS-2 preflight — the closed
 *      clear-VOD grammar, the static URL policy, safe-HTTP, the redirect and
 *      size ceilings — so every structural refusal is the Product's own;
 *   2. ONE first resource through the REAL safe-HTTP client: a bounded PREFIX of
 *      the first MPEG-TS segment, or the WHOLE initialization map plus the WHOLE
 *      first fMP4 fragment;
 *   3. ONE local, network-less ffprobe with `-count_packets` on a private scratch
 *      copy of those bytes;
 *   4. a closed decision: PROVEN only when exactly one video and one audio
 *      stream each READ at least one packet, and the decoded video height falls
 *      on the rung the metadata claimed.
 *
 * Only PROVEN establishes eligibility. Nothing here rewrites upstream metadata,
 * assumes audio presence, names a website or relaxes a policy: a source this
 * cannot prove keeps today's outcome — withheld.
 *
 * ─── What the evidence is, and what it is not ───────────────────────────────
 *
 * A proof is evidence from a BOUNDED INSPECTION of the first resource of one
 * playlist, at one moment. It is not verification of the whole rendition: later
 * segments are never read here, and the media may change before acquisition.
 * That is why the proof is never persisted or reused — every analysis, the job's
 * own execution analysis included, re-establishes it from scratch — and why
 * HLS-4 independently re-checks the ACQUIRED output's stream shape, resolution
 * rung and duration before anything is delivered.
 *
 * ─── Budgets (Product Owner adjudication A2) ────────────────────────────────
 *
 * See `MUXED_AUDIO_PROOF_POLICY`: at most four candidates per analysis, ten
 * seconds per candidate including the wait for the Worker-wide proof slot,
 * fifteen seconds for the whole proof phase and never past the analysis's own
 * deadline, 1 MiB of MPEG-TS prefix or 1 MiB + 8 MiB of fMP4, 24 MiB per
 * analysis, five seconds per local probe, and one proof at a time per Worker.
 *
 * Byte accounting distinguishes what the APPLICATION consumed from what the
 * transport may have moved. `receivedBytes` counts every byte the response
 * stream handed this module, including the part of a final chunk beyond a
 * prefix cap that is discarded; that is what the 24 MiB budget is charged with.
 * `retainedBytes` counts what was written to scratch and inspected. Neither is a
 * wire-transfer measurement: socket buffers, TLS framing, headers and kernel
 * read-ahead may move more bytes than the stream delivered, and no wire limit is
 * claimed.
 *
 * ─── Privacy ────────────────────────────────────────────────────────────────
 *
 * Playlist, map and segment URLs are SENSITIVE (signed, expiring). They exist
 * in memory for the duration of one candidate and are never logged, persisted,
 * returned in an outcome, placed in an error or written to disk. Media bytes go
 * only to the candidate's private scratch file, which is removed before the
 * proof slot is released. This module writes no log line at all.
 *
 * ─── Failure paths (VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001) ─────
 *
 * F1. A proof whose scratch could not be removed is a LOCAL failure
 *     (`scratch_cleanup_failure`), whatever it decided, and no later proof
 *     creates scratch until that residue is gone (`ProofScratchLedger`).
 * F2. Only a probe that RAN and refused the bytes is evidence about the media.
 *     A probe that never reached a verdict — no executable, no start, an
 *     unusable scratch file, a foreign signal, an unexpected fault — is a LOCAL
 *     failure (`probe_local_failure`), never a refutation.
 * Both refuse Best through the local class, as every local failure does (A1).
 */

// ── Policy ───────────────────────────────────────────────────────────────────

export type MuxedAudioProofPolicy = {
  /** Candidates proven per analysis, tallest rung first; the rest are `candidate_cap`. */
  readonly maxCandidatesPerAnalysis: number;
  /** Wall time per candidate, the wait for the Worker-wide slot included. */
  readonly perCandidateTimeoutMs: number;
  /** Wall time for the whole proof phase of one analysis. */
  readonly proofPhaseTimeoutMs: number;
  /** A candidate does not start with less than this left of a governing deadline. */
  readonly minRemainingMs: number;
  /** MPEG-TS: the most of the first segment read (a prefix). */
  readonly tsPrefixBytes: number;
  /** fMP4: the largest initialization map read whole. */
  readonly initMapMaxBytes: number;
  /** fMP4: the largest first fragment read whole. */
  readonly fmp4FragmentMaxBytes: number;
  /** Application-received media bytes per analysis, across all candidates. */
  readonly aggregateBytesPerAnalysis: number;
  /** The local probe's own timeout. */
  readonly probeTimeoutMs: number;
};

export const MUXED_AUDIO_PROOF_POLICY: MuxedAudioProofPolicy = Object.freeze({
  maxCandidatesPerAnalysis: 4,
  perCandidateTimeoutMs: 10_000,
  proofPhaseTimeoutMs: 15_000,
  minRemainingMs: 2_000,
  tsPrefixBytes: 1024 * 1024,
  initMapMaxBytes: 1024 * 1024,
  fmp4FragmentMaxBytes: 8 * 1024 * 1024,
  aggregateBytesPerAnalysis: 24 * 1024 * 1024,
  probeTimeoutMs: 5_000,
});

/** One proof at a time per Worker process. */
export const MUXED_AUDIO_PROOF_WORKER_CONCURRENCY = 1;

/**
 * The most scratch ONE proof holds at once: the fMP4 initialization map plus
 * the first fragment, written to one file (MPEG-TS needs at most its 1 MiB
 * prefix). With one proof per Worker this is also the Worker-wide maximum of
 * proof scratch at any instant — including after a failed removal, because no
 * proof creates scratch while an earlier proof's residue remains
 * (`ProofScratchLedger`). It is not part of any job's workspace footprint
 * (`workspace-capacity.ts`); a test pins it within the Production workspace
 * verifier's operational headroom.
 */
export const MUXED_AUDIO_PROOF_SCRATCH_MAX_BYTES =
  MUXED_AUDIO_PROOF_POLICY.initMapMaxBytes + MUXED_AUDIO_PROOF_POLICY.fmp4FragmentMaxBytes;

/**
 * The first-resource request's redirect ceiling: HLS-3's own per-fragment
 * ceiling (`HLS_V1_MAX_FRAGMENT_REDIRECTS`), restated so this analysis-time
 * module does not import the acquisition transport; a test pins the two equal.
 * Like HLS-3, the effective value is the stricter of this and the application
 * redirect policy.
 */
export const MUXED_AUDIO_PROOF_MAX_REDIRECTS = 5;

/**
 * HLS-3's per-fragment structural ceiling (`HLS_V1_MAX_FRAGMENT_BYTES`), restated
 * for the same reason and pinned equal by a test. A first resource DECLARED
 * larger than this could never be acquired, so it is a structural refusal.
 */
export const MUXED_AUDIO_PROOF_FRAGMENT_CEILING_BYTES = 64 * 1024 * 1024;

/** The private scratch directory prefix, under the media workspace root. */
export const MUXED_AUDIO_PROOF_SCRATCH_PREFIX = "hls-proof-";

function redirectCeiling(): number {
  return Math.min(MUXED_AUDIO_PROOF_MAX_REDIRECTS, Math.floor(config.maxRedirects));
}

// ── Candidates ───────────────────────────────────────────────────────────────

/**
 * One rendition the analysis offers for proof: the upstream row index, the
 * statically accepted media-playlist URL, the declared height and the rung that
 * height claims. Built and frozen by the analysis for ONE document; the
 * analysis admits a PROVEN outcome only for the very candidate object it
 * offered, so a result can never be bound to another row, rung or analysis.
 */
export type MuxedAudioProofCandidate = {
  readonly index: number;
  readonly playlistUrl: string;
  readonly height: number;
  readonly presetId: string;
};

// ── Outcomes ─────────────────────────────────────────────────────────────────

/** Structural incompatibility: the rendition is outside the supported contract. */
export type MuxedAudioProofIneligibleReason =
  | "conflicting_resolution_claims"
  | "preflight_invalid_playlist_url"
  | "preflight_destination_rejected"
  | "preflight_playlist_encoding"
  | "preflight_playlist_too_large"
  | "preflight_playlist_invalid_utf8"
  | "preflight_playlist_rejected"
  | "preflight_fragment_url_invalid"
  | "preflight_initialization_map_url_invalid"
  | "preflight_no_fragments"
  | "first_resource_destination_rejected"
  | "first_resource_encoding"
  | "first_resource_over_fragment_ceiling";

/** Refuted media evidence: the inspected bytes contradict the claim. */
export type MuxedAudioProofRefutedReason =
  | "probe_refused"
  | "stream_shape_mismatch"
  | "declared_stream_without_packets"
  | "coded_height_unestablished"
  | "declared_height_rung_mismatch";

/**
 * Why a proof was inconclusive. Every reason belongs to exactly one class
 * (`MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS`).
 */
export type MuxedAudioProofInconclusiveReason =
  // budget: deterministic exhaustion of a proof budget
  | "candidate_cap"
  | "analysis_byte_budget"
  | "first_resource_over_proof_cap"
  | "packets_not_within_prefix_cap"
  | "probe_refused_on_truncated_prefix"
  | "coded_height_not_within_prefix_cap"
  // access_denied: the source refused access (401, 403, 407)
  | "preflight_access_denied"
  | "first_resource_access_denied"
  // transient: a network failure or another non-success HTTP status
  | "preflight_network_error"
  | "preflight_http_status"
  | "first_resource_network_error"
  | "first_resource_http_status"
  | "first_resource_incomplete"
  // deadline: a time bound expired
  | "candidate_deadline"
  | "proof_phase_deadline"
  | "analysis_deadline"
  | "worker_proof_slot_wait"
  | "preflight_timeout"
  | "first_resource_timeout"
  | "probe_timeout"
  // local: the Worker's own scratch or an internal fault
  | "proof_local_failure"
  | "probe_local_failure"
  | "scratch_cleanup_failure"
  // cancelled: the analysis was cancelled
  | "cancelled";

/**
 * The classes an inconclusive proof falls into.
 *
 *   budget         deterministic: the same bytes give the same answer, so a
 *                  retry cannot change it;
 *   access_denied  the source refused access. Deliberately NOT transient: it is
 *                  an authoritative answer, not a fault, and nothing here retries
 *                  it, changes headers, or tries another location;
 *   transient      a network failure or a non-authorization HTTP status, which
 *                  another attempt may not repeat;
 *   deadline       a time bound expired;
 *   local          the Worker's own scratch or an internal fault:
 *                    proof_local_failure      scratch creation or writing, or
 *                                             an unexpected fault;
 *                    probe_local_failure      the local probe reached no
 *                                             verdict (F2);
 *                    scratch_cleanup_failure  proof scratch that could not be
 *                                             removed, this proof's or an
 *                                             earlier one's (F1);
 *   cancelled      the analysis itself was cancelled.
 */
export type MuxedAudioProofInconclusiveClass =
  | "budget"
  | "access_denied"
  | "transient"
  | "deadline"
  | "local"
  | "cancelled";

export const MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS: Readonly<
  Record<MuxedAudioProofInconclusiveReason, MuxedAudioProofInconclusiveClass>
> = Object.freeze({
  candidate_cap: "budget",
  analysis_byte_budget: "budget",
  first_resource_over_proof_cap: "budget",
  packets_not_within_prefix_cap: "budget",
  probe_refused_on_truncated_prefix: "budget",
  coded_height_not_within_prefix_cap: "budget",
  preflight_access_denied: "access_denied",
  first_resource_access_denied: "access_denied",
  preflight_network_error: "transient",
  preflight_http_status: "transient",
  first_resource_network_error: "transient",
  first_resource_http_status: "transient",
  first_resource_incomplete: "transient",
  candidate_deadline: "deadline",
  proof_phase_deadline: "deadline",
  analysis_deadline: "deadline",
  worker_proof_slot_wait: "deadline",
  preflight_timeout: "deadline",
  first_resource_timeout: "deadline",
  probe_timeout: "deadline",
  proof_local_failure: "local",
  probe_local_failure: "local",
  scratch_cleanup_failure: "local",
  cancelled: "cancelled",
});

/** The bounded media evidence a probe produced. Application-owned numbers only. */
export type MuxedAudioProofEvidence = {
  readonly segmentType: "mpegts" | "fmp4";
  /** True when the probed bytes were the complete first resource(s). */
  readonly wholeResource: boolean;
  readonly videoStreams: number;
  readonly audioStreams: number;
  readonly videoPackets: number;
  readonly audioPackets: number;
  readonly codedHeight: number | null;
};

export type MuxedAudioProofOutcome =
  | { readonly status: "proven"; readonly evidence: MuxedAudioProofEvidence }
  | {
      readonly status: "refuted";
      readonly reason: MuxedAudioProofRefutedReason;
      readonly evidence: MuxedAudioProofEvidence | null;
    }
  | {
      readonly status: "ineligible";
      readonly reason: MuxedAudioProofIneligibleReason;
      /** HLS-1's closed reason, for `preflight_playlist_rejected` only. */
      readonly playlistRejection: ClearHlsPlaylistRejection | null;
    }
  | {
      readonly status: "inconclusive";
      readonly reason: MuxedAudioProofInconclusiveReason;
      readonly failureClass: MuxedAudioProofInconclusiveClass;
    };

/** What one candidate cost. Counts and booleans only. */
export type MuxedAudioProofAccounting = {
  /** Logical GETs started: the playlist preflight and each first resource. */
  readonly logicalRequests: number;
  /** Bytes the response streams delivered to this module (charged to the budget). */
  readonly receivedBytes: number;
  /** Bytes written to scratch and inspected. */
  readonly retainedBytes: number;
  readonly scratchCreated: boolean;
  /** True when no scratch was created, or the one created was removed. */
  readonly scratchRemoved: boolean;
};

export type MuxedAudioProofResult = {
  /** The EXACT candidate object the analysis offered. */
  readonly candidate: MuxedAudioProofCandidate;
  readonly outcome: MuxedAudioProofOutcome;
  readonly accounting: MuxedAudioProofAccounting;
};

function inconclusive(reason: MuxedAudioProofInconclusiveReason): MuxedAudioProofOutcome {
  return Object.freeze({
    status: "inconclusive",
    reason,
    failureClass: MUXED_AUDIO_PROOF_INCONCLUSIVE_CLASS[reason],
  });
}

function ineligible(
  reason: MuxedAudioProofIneligibleReason,
  playlistRejection: ClearHlsPlaylistRejection | null = null,
): MuxedAudioProofOutcome {
  return Object.freeze({ status: "ineligible", reason, playlistRejection });
}

function refuted(
  reason: MuxedAudioProofRefutedReason,
  evidence: MuxedAudioProofEvidence | null,
): MuxedAudioProofOutcome {
  return Object.freeze({ status: "refuted", reason, evidence });
}

/**
 * The INELIGIBLE outcome for a candidate whose accepted playlist URL other rows
 * of the same document claim at a different rung. Built by the analysis, with
 * no request: one URL cannot be evidence for contradictory resolution claims.
 */
export function conflictingResolutionClaimsOutcome(): MuxedAudioProofOutcome {
  return ineligible("conflicting_resolution_claims");
}

/** The INCONCLUSIVE outcome for a candidate beyond the per-analysis cap. */
export function candidateCapOutcome(): MuxedAudioProofOutcome {
  return inconclusive("candidate_cap");
}

/**
 * The LOCAL outcome of a proof whose scratch was not removed (F1). Used by the
 * prover, and by the analysis for a result whose accounting reports scratch
 * left behind, whatever that result claims.
 */
export function scratchCleanupFailureOutcome(): MuxedAudioProofOutcome {
  return inconclusive("scratch_cleanup_failure");
}

/**
 * The transient refusal an outcome implies at execution (adjudication A1), or
 * `null` when the outcome refuses nothing beyond the ordinary ladder. Only the
 * deadline, transient and local classes refuse; an authorization refusal does
 * not, and neither does a deterministic budget, a structural refusal or refuted
 * evidence.
 */
export function muxedAudioProofRefusalCode(outcome: MuxedAudioProofOutcome): ClearHlsProofRefusalCode | null {
  if (outcome.status !== "inconclusive") return null;
  switch (outcome.failureClass) {
    case "deadline":
      return "TIMEOUT";
    case "transient":
      return "NETWORK_ERROR";
    case "local":
      return "PROCESSING_FAILED";
    case "budget":
    case "access_denied":
    case "cancelled":
      return null;
  }
}

// ── The decision ─────────────────────────────────────────────────────────────

/**
 * The closed decision over one packet-counted probe. Pure and exported so the
 * table can be pinned directly.
 *
 *   probe family differs from the expected one   probe refused (see below)
 *   not exactly one video and one audio stream   REFUTED stream_shape_mismatch
 *   a stream that READ no packet                 whole resource: REFUTED
 *                                                  declared_stream_without_packets
 *                                                truncated prefix: INCONCLUSIVE
 *                                                  packets_not_within_prefix_cap
 *   no decoded video height                      whole: REFUTED
 *                                                  coded_height_unestablished;
 *                                                truncated: INCONCLUSIVE
 *                                                  coded_height_not_within_prefix_cap
 *   the decoded height's rung is not the claim   REFUTED declared_height_rung_mismatch
 *   otherwise                                    PROVEN
 *
 * Packets decide, not the stream table: a declared stream with no packets is
 * exactly the case a structural probe cannot tell apart from real media.
 *
 * `truncatedByBudget` only renames an inconclusive outcome to
 * `analysis_byte_budget` when the prefix was cut short by the per-analysis
 * budget rather than by the prefix cap; it never changes a decision.
 */
export function decideMuxedAudioProof(
  probe: LocalMediaPacketProbe,
  ctx: {
    readonly expectedFamily: LocalMediaFamily;
    readonly segmentType: "mpegts" | "fmp4";
    readonly wholeResource: boolean;
    readonly truncatedByBudget: boolean;
    readonly claimedPresetId: string;
    readonly rungFor: (height: number) => string | null;
  },
): MuxedAudioProofOutcome {
  const truncated = (reason: MuxedAudioProofInconclusiveReason) =>
    inconclusive(ctx.truncatedByBudget ? "analysis_byte_budget" : reason);
  if (probe.family !== ctx.expectedFamily) {
    return ctx.wholeResource ? refuted("probe_refused", null) : truncated("probe_refused_on_truncated_prefix");
  }

  const video = probe.streams.filter((s) => s.kind === "video");
  const audio = probe.streams.filter((s) => s.kind === "audio");
  const evidence: MuxedAudioProofEvidence = Object.freeze({
    segmentType: ctx.segmentType,
    wholeResource: ctx.wholeResource,
    videoStreams: video.length,
    audioStreams: audio.length,
    videoPackets: video.reduce((sum, s) => sum + s.packets, 0),
    audioPackets: audio.reduce((sum, s) => sum + s.packets, 0),
    codedHeight: video.length === 1 ? video[0]!.height : null,
  });

  if (video.length !== 1 || audio.length !== 1 || probe.streams.length !== 2) {
    return refuted("stream_shape_mismatch", evidence);
  }
  if (video[0]!.packets === 0 || audio[0]!.packets === 0) {
    return ctx.wholeResource
      ? refuted("declared_stream_without_packets", evidence)
      : truncated("packets_not_within_prefix_cap");
  }
  const height = video[0]!.height;
  if (height === null) {
    return ctx.wholeResource
      ? refuted("coded_height_unestablished", evidence)
      : truncated("coded_height_not_within_prefix_cap");
  }
  if (ctx.rungFor(height) !== ctx.claimedPresetId) {
    return refuted("declared_height_rung_mismatch", evidence);
  }
  return Object.freeze({ status: "proven", evidence });
}

// ── The Worker-wide proof slot ───────────────────────────────────────────────

export type ProofSlotAcquisition = "acquired" | "busy" | "cancelled";

/**
 * A FIFO counting semaphore with a bounded wait.
 *
 *   acquire   resolves "acquired" when a slot is free or handed over,
 *             "busy" when `waitMs` passes first, and "cancelled" when `signal`
 *             aborts first (immediately, without queueing, if it already has).
 *             A waiter that gives up is removed from the queue, so it can never
 *             be handed a slot it will not release.
 *   release   hands the slot DIRECTLY to the oldest waiter, so a newcomer can
 *             never overtake the queue; with no waiter it frees the slot.
 *
 * Every acquisition that resolved "acquired" must be paired with exactly one
 * `release()`; the proof does so in a `finally`.
 */
export type ProofSlotGate = {
  readonly acquire: (opts: { readonly signal: AbortSignal; readonly waitMs: number }) => Promise<ProofSlotAcquisition>;
  readonly release: () => void;
  /** Introspection for tests: held slots and queued waiters. */
  readonly stats: () => { readonly active: number; readonly waiting: number };
};

export function createProofSlotGate(capacity: number): ProofSlotGate {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("invalid proof slot capacity");
  let active = 0;
  type Waiter = { settle: (result: ProofSlotAcquisition) => void };
  const queue: Waiter[] = [];

  const acquire = (opts: { readonly signal: AbortSignal; readonly waitMs: number }) =>
    new Promise<ProofSlotAcquisition>((resolve) => {
      if (opts.signal.aborted) {
        resolve("cancelled");
        return;
      }
      if (active < capacity && queue.length === 0) {
        active += 1;
        resolve("acquired");
        return;
      }
      if (!(opts.waitMs > 0)) {
        resolve("busy");
        return;
      }
      let settled = false;
      const waiter: Waiter = {
        settle: (result) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          opts.signal.removeEventListener("abort", onAbort);
          const at = queue.indexOf(waiter);
          if (at >= 0) queue.splice(at, 1);
          resolve(result);
        },
      };
      const onAbort = () => waiter.settle("cancelled");
      const timer = setTimeout(() => waiter.settle("busy"), opts.waitMs);
      opts.signal.addEventListener("abort", onAbort, { once: true });
      queue.push(waiter);
    });

  const release = () => {
    const next = queue.shift();
    if (next !== undefined) {
      // Hand-off: the slot stays held, now by the oldest waiter.
      next.settle("acquired");
      return;
    }
    if (active > 0) active -= 1;
  };

  return Object.freeze({
    acquire,
    release,
    stats: () => Object.freeze({ active, waiting: queue.length }),
  });
}

/** The ONE gate every proof in this Worker process shares. */
const WORKER_PROOF_SLOT_GATE = createProofSlotGate(MUXED_AUDIO_PROOF_WORKER_CONCURRENCY);

// ── Scratch a proof could not remove (F1) ────────────────────────────────────

/**
 * One scratch removal is at most this many attempts, this many milliseconds
 * apart: it holds the slot at most 50 ms longer than the attempts themselves.
 * A retry is for a passing condition (a busy entry, descriptor exhaustion); a
 * removal that still fails leaves residue for the ledger below.
 */
export const MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_ATTEMPTS = 3;
export const MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_PAUSE_MS = 25;

/**
 * The Worker-wide record of proof scratch this process created and then could
 * not remove (VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001, F1).
 *
 * `MUXED_AUDIO_PROOF_SCRATCH_MAX_BYTES` bounds the proof scratch on disk only
 * while no proof starts beside an earlier proof's leftovers. A removal that
 * fails leaves exactly such residue, so:
 *
 *   - the proof whose removal failed is a LOCAL failure
 *     (`scratch_cleanup_failure`), whatever it decided: never eligible;
 *   - its directory — the exact path its own `mkdtemp` returned, nothing
 *     else — is recorded here;
 *   - every later proof, once it holds the slot and BEFORE any request or
 *     scratch of its own, retries the removal of what is recorded (bounded like
 *     any removal). If residue remains it is a LOCAL failure too, with no
 *     request and no scratch; once the removal succeeds the record is cleared
 *     and proofs proceed as before.
 *
 * So a failed removal never makes anyone wait: the slot is released as always,
 * queued analyses take it in order, each costs one bounded removal attempt,
 * and nothing outside the recorded paths is ever removed. With one proof per
 * Worker at most one directory is ever recorded. Residue that never clears is
 * removed at the next Worker start by the deployment's workspace wipe
 * (`vf-media-workspace-verify --wipe`); nothing here restarts anything.
 */
export type ProofScratchLedger = {
  /** Records a proof scratch directory whose removal failed. */
  readonly record: (dir: string) => void;
  /** Retries the removal of every recorded directory; true when none remains. */
  readonly recover: (remove: (dir: string) => Promise<boolean>) => Promise<boolean>;
  /** Introspection for tests: how many directories are recorded. */
  readonly outstanding: () => number;
};

export function createProofScratchLedger(): ProofScratchLedger {
  const recorded = new Set<string>();
  return Object.freeze({
    record: (dir: string) => {
      recorded.add(dir);
    },
    recover: async (remove: (dir: string) => Promise<boolean>) => {
      for (const dir of [...recorded]) {
        if (await remove(dir)) recorded.delete(dir);
      }
      return recorded.size === 0;
    },
    outstanding: () => recorded.size,
  });
}

/** The ONE ledger every proof in this Worker process shares, beside its gate. */
const WORKER_PROOF_SCRATCH_LEDGER = createProofScratchLedger();

const defaultRemoveScratch = (dir: string): Promise<void> => rm(dir, { recursive: true, force: true });

/**
 * Removes one proof scratch directory: at most
 * `MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_ATTEMPTS` attempts, paused apart. True once
 * it is gone (an already-missing directory counts). Never throws.
 */
async function removeProofScratch(dir: string, remove: (dir: string) => Promise<void>): Promise<boolean> {
  for (let attempt = 1; attempt <= MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_ATTEMPTS; attempt += 1) {
    try {
      await remove(dir);
      return true;
    } catch {
      if (attempt < MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_ATTEMPTS) {
        await new Promise<void>((resolve) => setTimeout(resolve, MUXED_AUDIO_PROOF_SCRATCH_REMOVAL_PAUSE_MS));
      }
    }
  }
  return false;
}

// ── Dependencies ─────────────────────────────────────────────────────────────

/** The first-resource request: the safe-HTTP GET, injectable for tests. */
export type MuxedAudioProofRequestFn = (
  url: string,
  opts: { readonly signal: AbortSignal; readonly timeoutMs: number; readonly maxRedirects: number },
) => Promise<SafeHttpResponse>;

/**
 * Test seams. Production passes none and gets the real HLS-2 preflight, the real
 * safe-HTTP GET, the real packet probe, the real media workspace root and the
 * Worker-wide gate. `policy` may only NARROW a bound: each value is the smaller
 * of the supplied one and the Product policy's.
 */
export type MuxedAudioProofDeps = {
  readonly preflight?: typeof preflightClearHlsMediaPlaylist;
  readonly request?: MuxedAudioProofRequestFn;
  readonly probe?: typeof probeLocalMediaWithPacketCounts;
  readonly scratchRoot?: () => Promise<string>;
  readonly gate?: ProofSlotGate;
  readonly policy?: Partial<MuxedAudioProofPolicy>;
  /** The residue record; Production shares one per Worker, beside the gate. */
  readonly scratchLedger?: ProofScratchLedger;
  /** One removal attempt of one scratch directory (Production: a forced recursive `rm`). */
  readonly removeScratch?: (dir: string) => Promise<void>;
};

function effectivePolicy(override: Partial<MuxedAudioProofPolicy> | undefined): MuxedAudioProofPolicy {
  if (override === undefined) return MUXED_AUDIO_PROOF_POLICY;
  const narrowed: Record<string, number> = {};
  for (const [key, ceiling] of Object.entries(MUXED_AUDIO_PROOF_POLICY)) {
    const value = (override as Record<string, unknown>)[key];
    narrowed[key] =
      typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, ceiling) : ceiling;
  }
  return Object.freeze(narrowed as MuxedAudioProofPolicy);
}

const defaultRequest: MuxedAudioProofRequestFn = (url, opts) =>
  safeGet(url, { signal: opts.signal, timeoutMs: opts.timeoutMs, maxRedirects: opts.maxRedirects });

// ── One candidate ────────────────────────────────────────────────────────────

/** Thrown internally to end a candidate with a decided outcome. Never escapes. */
class ProofStop extends Error {
  readonly outcome: MuxedAudioProofOutcome;
  constructor(outcome: MuxedAudioProofOutcome) {
    super("proof stopped");
    this.outcome = outcome;
  }
}

type ByteBudget = { readonly limit: number; received: number };

type MutableAccounting = {
  logicalRequests: number;
  receivedBytes: number;
  retainedBytes: number;
  scratchCreated: boolean;
  scratchRemoved: boolean;
};

/** 401, 403 and 407 are authorization refusals; every other non-200 status is not. */
function isAccessDeniedStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 407;
}

function isIdentityEncoding(value: unknown): boolean {
  if (value === undefined) return true;
  return typeof value === "string" && value.trim().toLowerCase() === "identity";
}

function declaredLength(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^\d{1,15}$/.test(text)) return null;
  return Number(text);
}

/** Write every byte of `chunk`, looping over short writes. */
async function writeAll(file: FileHandle, chunk: Uint8Array): Promise<void> {
  let offset = 0;
  while (offset < chunk.byteLength) {
    const { bytesWritten } = await file.write(chunk, offset, chunk.byteLength - offset);
    if (bytesWritten <= 0) throw new Error("short write");
    offset += bytesWritten;
  }
}

/**
 * Read ONE first resource into `file`.
 *
 *   prefix  read at most `capBytes`, then stop and dispose the body;
 *   whole   read the complete body, which must fit within `capBytes`.
 *
 * Status 200 only; identity coding only; a declared length over HLS-3's
 * fragment ceiling is structural. Every delivered chunk is charged to the
 * analysis budget BEFORE it is kept, and consumption stops at the first chunk
 * that reaches a cap — so `retainedBytes` never exceeds a cap, and
 * `receivedBytes` exceeds one by less than the one chunk that crossed it. The
 * body is disposed on every exit and the moment `signal` aborts.
 *
 * A failure of the BODY STREAM is a network failure of the source; a failure
 * to WRITE the private scratch file is the Worker's own local failure. The two
 * are told apart here, where they happen, rather than guessed afterwards.
 */
async function readFirstResource(args: {
  readonly url: string;
  readonly file: FileHandle;
  readonly mode: "prefix" | "whole";
  readonly resourceCapBytes: number;
  readonly signal: AbortSignal;
  readonly timeoutMs: number;
  readonly budget: ByteBudget;
  readonly request: MuxedAudioProofRequestFn;
  readonly accounting: MutableAccounting;
}): Promise<{ readonly wholeResource: boolean; readonly truncatedByBudget: boolean }> {
  const { url, file, mode, resourceCapBytes, signal, budget, accounting } = args;
  const remainingBudget = budget.limit - budget.received;
  if (remainingBudget <= 0) throw new ProofStop(inconclusive("analysis_byte_budget"));
  const capBytes = Math.min(resourceCapBytes, remainingBudget);
  const capIsBudget = capBytes < resourceCapBytes;
  const overCap = () =>
    new ProofStop(inconclusive(capIsBudget ? "analysis_byte_budget" : "first_resource_over_proof_cap"));

  accounting.logicalRequests += 1;
  let response: SafeHttpResponse;
  try {
    response = await args.request(url, {
      signal,
      timeoutMs: args.timeoutMs,
      maxRedirects: redirectCeiling(),
    });
  } catch (err) {
    if (err instanceof AppError && err.code === "INVALID_URL") {
      throw new ProofStop(ineligible("first_resource_destination_rejected"));
    }
    if (err instanceof AppError && err.code === "TIMEOUT") {
      throw new ProofStop(inconclusive("first_resource_timeout"));
    }
    throw new ProofStop(inconclusive("first_resource_network_error"));
  }

  const dispose = () => disposeHttpBody(response.body);
  signal.addEventListener("abort", dispose, { once: true });
  try {
    if (signal.aborted) throw new ProofStop(inconclusive("cancelled"));
    if (response.status !== 200) {
      throw new ProofStop(
        inconclusive(isAccessDeniedStatus(response.status) ? "first_resource_access_denied" : "first_resource_http_status"),
      );
    }
    if (!isIdentityEncoding(response.headers["content-encoding"])) {
      throw new ProofStop(ineligible("first_resource_encoding"));
    }
    const declared = declaredLength(response.headers["content-length"]);
    if (declared !== null && declared > MUXED_AUDIO_PROOF_FRAGMENT_CEILING_BYTES) {
      throw new ProofStop(ineligible("first_resource_over_fragment_ceiling"));
    }
    if (mode === "whole" && declared !== null && declared > capBytes) {
      throw new ProofStop(
        inconclusive(declared > resourceCapBytes ? "first_resource_over_proof_cap" : "analysis_byte_budget"),
      );
    }
    if (response.body === null) throw new ProofStop(inconclusive("first_resource_network_error"));

    const keepBytes = async (chunk: Uint8Array): Promise<void> => {
      try {
        await writeAll(file, chunk);
      } catch {
        throw new ProofStop(inconclusive("proof_local_failure"));
      }
      accounting.retainedBytes += chunk.byteLength;
    };

    const chunks = response.body[Symbol.asyncIterator]();
    let retained = 0;
    let ended = true;
    for (;;) {
      let next: IteratorResult<unknown>;
      try {
        next = await chunks.next();
      } catch {
        throw new ProofStop(inconclusive("first_resource_network_error"));
      }
      if (next.done === true) break;
      const chunk = next.value;
      if (!(chunk instanceof Uint8Array)) throw new ProofStop(inconclusive("first_resource_network_error"));
      budget.received += chunk.byteLength;
      accounting.receivedBytes += chunk.byteLength;
      if (mode === "whole") {
        if (retained + chunk.byteLength > capBytes) throw overCap();
        await keepBytes(chunk);
        retained += chunk.byteLength;
        continue;
      }
      const keep = Math.min(chunk.byteLength, capBytes - retained);
      if (keep > 0) {
        await keepBytes(chunk.subarray(0, keep));
        retained += keep;
      }
      if (retained >= capBytes) {
        ended = false;
        break;
      }
    }
    if (signal.aborted) throw new ProofStop(inconclusive("cancelled"));

    if (ended) {
      // The body ended on its own: the whole resource was read.
      if (declared !== null && retained !== declared) throw new ProofStop(inconclusive("first_resource_incomplete"));
      return { wholeResource: true, truncatedByBudget: false };
    }
    // Stopped at the cap. It is the whole resource only if the server declared
    // exactly what was read; otherwise more may follow and the prefix is partial.
    const wholeResource = declared !== null && declared === retained;
    return { wholeResource, truncatedByBudget: !wholeResource && capIsBudget };
  } finally {
    signal.removeEventListener("abort", dispose);
    dispose();
  }
}

/** HLS-2's closed refusals, mapped onto this module's outcome vocabulary. */
function preflightOutcome(err: unknown): MuxedAudioProofOutcome {
  if (!(err instanceof ClearHlsPreflightError)) return inconclusive("proof_local_failure");
  switch (err.reason) {
    case "invalid_playlist_url":
      return ineligible("preflight_invalid_playlist_url");
    case "destination_rejected":
      return ineligible("preflight_destination_rejected");
    case "playlist_encoding":
      return ineligible("preflight_playlist_encoding");
    case "playlist_too_large":
      return ineligible("preflight_playlist_too_large");
    case "playlist_invalid_utf8":
      return ineligible("preflight_playlist_invalid_utf8");
    case "playlist_rejected":
      return ineligible("preflight_playlist_rejected", err.playlistRejection);
    case "fragment_url_invalid":
      return ineligible("preflight_fragment_url_invalid");
    case "initialization_map_url_invalid":
      return ineligible("preflight_initialization_map_url_invalid");
    case "network_error":
      return inconclusive("preflight_network_error");
    case "playlist_http_status": {
      // The status number rides beside the error (HLS-2's side channel); an
      // error without one — not raised by HLS-2 itself — is an ordinary status.
      const status = clearHlsPreflightHttpStatus(err);
      return inconclusive(
        status !== null && isAccessDeniedStatus(status) ? "preflight_access_denied" : "preflight_http_status",
      );
    }
    case "timeout":
      return inconclusive("preflight_timeout");
    case "cancelled":
      return inconclusive("cancelled");
  }
}

type DeadlineCause = "candidate_deadline" | "proof_phase_deadline" | "analysis_deadline";

type CandidateContext = {
  readonly policy: MuxedAudioProofPolicy;
  readonly clock: () => number;
  readonly analysisDeadlineMs: number;
  readonly phaseDeadlineMs: number;
  readonly signal: AbortSignal;
  readonly budget: ByteBudget;
  readonly rungFor: (height: number) => string | null;
  readonly preflight: typeof preflightClearHlsMediaPlaylist;
  readonly request: MuxedAudioProofRequestFn;
  readonly probe: typeof probeLocalMediaWithPacketCounts;
  readonly scratchRoot: () => Promise<string>;
  readonly gate: ProofSlotGate;
  readonly scratchLedger: ProofScratchLedger;
  readonly removeScratch: (dir: string) => Promise<void>;
};

/**
 * Is a failure of the local probe a statement about the MEDIA (F2)? Only when
 * ffprobe ran and refused the bytes or what it printed about them: the plain
 * `PROCESSING_FAILED` the probe throws for a non-zero exit, an output ceiling or
 * a refused document. A `LocalProbeFault` reached no verdict, and anything else
 * — another error class or code — is a fault nobody anticipated. Both are
 * LOCAL. The timeout and cancellation are classified before this is asked.
 */
function isProbeMediaRefusal(err: unknown): boolean {
  return err instanceof AppError && err.code === "PROCESSING_FAILED" && !(err instanceof LocalProbeFault);
}

async function proveCandidate(
  candidate: MuxedAudioProofCandidate,
  ctx: CandidateContext,
): Promise<MuxedAudioProofResult> {
  const accounting: MutableAccounting = {
    logicalRequests: 0,
    receivedBytes: 0,
    retainedBytes: 0,
    scratchCreated: false,
    scratchRemoved: true,
  };
  // The result is built only AFTER `attemptCandidate` has settled — after its
  // scratch cleanup and slot release — so the accounting it reports is final.
  let outcome: MuxedAudioProofOutcome;
  try {
    outcome = await attemptCandidate(candidate, ctx, accounting);
  } catch {
    // Unreachable by construction (every step maps its own failures); kept so
    // that an unexpected fault is a LOCAL failure, never an escaping error.
    outcome = inconclusive("proof_local_failure");
  }
  // F1: scratch left behind makes the attempt a LOCAL failure, whatever it
  // decided — a PROVEN decision included, so it can never establish
  // eligibility. The directory is already recorded in the ledger. Only a
  // cancellation keeps its outcome: the analysis reports it as cancelled.
  if (!accounting.scratchRemoved && !(outcome.status === "inconclusive" && outcome.reason === "cancelled")) {
    outcome = scratchCleanupFailureOutcome();
  }
  return Object.freeze({ candidate, outcome, accounting: Object.freeze({ ...accounting }) });
}

async function attemptCandidate(
  candidate: MuxedAudioProofCandidate,
  ctx: CandidateContext,
  accounting: MutableAccounting,
): Promise<MuxedAudioProofOutcome> {
  const { policy, clock } = ctx;
  if (ctx.signal.aborted) return inconclusive("cancelled");
  const startMs = clock();
  if (ctx.analysisDeadlineMs - startMs < policy.minRemainingMs) return inconclusive("analysis_deadline");
  if (ctx.phaseDeadlineMs - startMs < policy.minRemainingMs) return inconclusive("proof_phase_deadline");
  if (ctx.budget.limit - ctx.budget.received <= 0) return inconclusive("analysis_byte_budget");

  // The ONE deadline of this candidate: its own bound, never past the proof
  // phase's, never past the analysis's. The binding one names the outcome.
  const candidateDeadlineMs = startMs + policy.perCandidateTimeoutMs;
  const deadlineMs = Math.min(candidateDeadlineMs, ctx.phaseDeadlineMs, ctx.analysisDeadlineMs);
  const deadlineCause: DeadlineCause =
    deadlineMs === ctx.analysisDeadlineMs
      ? "analysis_deadline"
      : deadlineMs === ctx.phaseDeadlineMs
        ? "proof_phase_deadline"
        : "candidate_deadline";

  // One operation-owned controller carries whichever stop arrives FIRST — the
  // caller's cancellation or this candidate's deadline — into the slot wait,
  // the preflight, the request, the body read and the probe. The first cause is
  // latched; the caller's own `reason` is never read.
  let stopped: "cancelled" | "deadline" | null = null;
  const controller = new AbortController();
  const stop = (cause: "cancelled" | "deadline") => {
    if (stopped !== null) return;
    stopped = cause;
    controller.abort();
  };
  const onCallerAbort = () => stop("cancelled");
  ctx.signal.addEventListener("abort", onCallerAbort, { once: true });
  const timer = setTimeout(() => stop("deadline"), Math.max(0, deadlineMs - clock()));
  const stopOutcome = (): MuxedAudioProofOutcome =>
    inconclusive(stopped === "deadline" ? deadlineCause : "cancelled");
  const remainingMs = () => Math.max(0, Math.floor(deadlineMs - clock()));

  try {
    let slot: ProofSlotAcquisition;
    try {
      slot = await ctx.gate.acquire({ signal: controller.signal, waitMs: remainingMs() });
    } catch {
      return stopped !== null ? stopOutcome() : inconclusive("proof_local_failure");
    }
    if (slot !== "acquired") {
      if (stopped !== null) return stopOutcome();
      return inconclusive("worker_proof_slot_wait");
    }

    let scratchDir: string | null = null;
    let file: FileHandle | null = null;
    try {
      // ── Earlier residue first (F1) ─────────────────────────────────────────
      // No new scratch beside an earlier proof's leftovers: retry their
      // removal, bounded; if any remains, this proof is a LOCAL failure before
      // any request or scratch of its own.
      const residueCleared = await ctx.scratchLedger.recover((dir) => removeProofScratch(dir, ctx.removeScratch));
      if (stopped !== null) return stopOutcome();
      if (!residueCleared) return scratchCleanupFailureOutcome();

      // ── HLS-2, for real ────────────────────────────────────────────────────
      accounting.logicalRequests += 1;
      let plan: ClearHlsAcquisitionPlan;
      try {
        plan = await ctx.preflight({
          playlistUrl: candidate.playlistUrl,
          signal: controller.signal,
          timeoutMs: Math.max(1, remainingMs()),
        });
      } catch (err) {
        if (stopped !== null) return stopOutcome();
        return preflightOutcome(err);
      }
      if (stopped !== null) return stopOutcome();
      const first = plan.fragments[0];
      if (first === undefined) return ineligible("preflight_no_fragments");

      // ── Private scratch ────────────────────────────────────────────────────
      const family: LocalMediaFamily = plan.segmentType === "mpegts" ? "mpegts" : "iso-bmff";
      let inputPath: string;
      try {
        const root = await ctx.scratchRoot();
        scratchDir = await mkdtemp(join(root, MUXED_AUDIO_PROOF_SCRATCH_PREFIX));
        accounting.scratchCreated = true;
        accounting.scratchRemoved = false;
        inputPath = join(scratchDir, plan.segmentType === "mpegts" ? "first-resource.ts" : "first-resource.mp4");
        file = await open(inputPath, "wx", 0o600);
      } catch {
        if (stopped !== null) return stopOutcome();
        return inconclusive("proof_local_failure");
      }

      // ── The first resource ─────────────────────────────────────────────────
      let read: { readonly wholeResource: boolean; readonly truncatedByBudget: boolean };
      try {
        const common = {
          file,
          signal: controller.signal,
          budget: ctx.budget,
          request: ctx.request,
          accounting,
        };
        if (plan.segmentType === "mpegts") {
          read = await readFirstResource({
            ...common,
            url: first.url,
            mode: "prefix",
            resourceCapBytes: policy.tsPrefixBytes,
            timeoutMs: Math.max(1, remainingMs()),
          });
        } else {
          await readFirstResource({
            ...common,
            url: plan.initializationMap.url,
            mode: "whole",
            resourceCapBytes: policy.initMapMaxBytes,
            timeoutMs: Math.max(1, remainingMs()),
          });
          if (stopped !== null) return stopOutcome();
          read = await readFirstResource({
            ...common,
            url: first.url,
            mode: "whole",
            resourceCapBytes: policy.fmp4FragmentMaxBytes,
            timeoutMs: Math.max(1, remainingMs()),
          });
        }
      } catch (err) {
        if (stopped !== null) return stopOutcome();
        if (err instanceof ProofStop) return err.outcome;
        return inconclusive("proof_local_failure");
      }
      try {
        await file.close();
        file = null;
      } catch {
        if (stopped !== null) return stopOutcome();
        return inconclusive("proof_local_failure");
      }
      if (stopped !== null) return stopOutcome();

      // ── One local probe ────────────────────────────────────────────────────
      const probeTimeoutMs = Math.min(policy.probeTimeoutMs, remainingMs());
      if (probeTimeoutMs <= 0) {
        stop("deadline");
        return stopOutcome();
      }
      let probe: LocalMediaPacketProbe;
      try {
        probe = await ctx.probe({
          inputPath,
          workDir: scratchDir,
          family,
          timeoutMs: probeTimeoutMs,
          signal: controller.signal,
        });
      } catch (err) {
        if (stopped !== null) return stopOutcome();
        if (err instanceof AppError && err.code === "TIMEOUT") return inconclusive("probe_timeout");
        // F2: a probe that reached no verdict says nothing about the media.
        if (!isProbeMediaRefusal(err)) return inconclusive("probe_local_failure");
        return read.wholeResource
          ? refuted("probe_refused", null)
          : inconclusive(read.truncatedByBudget ? "analysis_byte_budget" : "probe_refused_on_truncated_prefix");
      }
      if (stopped !== null) return stopOutcome();

      return decideMuxedAudioProof(probe, {
        expectedFamily: family,
        segmentType: plan.segmentType,
        wholeResource: read.wholeResource,
        truncatedByBudget: read.truncatedByBudget,
        claimedPresetId: candidate.presetId,
        rungFor: ctx.rungFor,
      });
    } finally {
      // Deterministic cleanup, BEFORE the slot is released, on every path.
      if (file !== null) await file.close().catch(() => {});
      if (scratchDir !== null) {
        if (await removeProofScratch(scratchDir, ctx.removeScratch)) {
          accounting.scratchRemoved = true;
        } else {
          // F1: never thrown and never ignored. The directory is recorded, so
          // no later proof creates scratch until it is gone, and
          // `proveCandidate` makes this attempt a LOCAL failure.
          accounting.scratchRemoved = false;
          ctx.scratchLedger.record(scratchDir);
        }
      }
      ctx.gate.release();
    }
  } finally {
    clearTimeout(timer);
    ctx.signal.removeEventListener("abort", onCallerAbort);
    controller.abort();
  }
}

// ── The proof phase ──────────────────────────────────────────────────────────

/**
 * Prove a document's muxed-audio candidates, one at a time, tallest first.
 *
 * `candidates` is the analysis's offer, already ordered tallest rung first and
 * holding at most one candidate per rung. The first
 * `maxCandidatesPerAnalysis` are proven; the rest are INCONCLUSIVE
 * `candidate_cap` with no request. Every result carries the EXACT candidate
 * object it answers, in the offered order.
 *
 * `analysisDeadlineMs` and `clock` are the analysis's own: the proof phase ends
 * at the earlier of fifteen seconds from its start and that deadline, so it can
 * never extend the analysis. A candidate is not started with less than
 * `minRemainingMs` left of either; it is then INCONCLUSIVE with no request.
 *
 * Never throws. A cancelled caller gets `cancelled` outcomes, and the analysis
 * — which checks its own signal after this returns — reports the cancellation.
 */
export async function proveMuxedHlsAudio(request: {
  readonly candidates: readonly MuxedAudioProofCandidate[];
  readonly analysisDeadlineMs: number;
  readonly clock: () => number;
  readonly rungFor: (height: number) => string | null;
  readonly signal?: AbortSignal;
  readonly deps?: MuxedAudioProofDeps;
}): Promise<readonly MuxedAudioProofResult[]> {
  const deps = request.deps ?? {};
  const policy = effectivePolicy(deps.policy);
  const clock = request.clock;
  const signal = request.signal ?? new AbortController().signal;
  const ctx: CandidateContext = {
    policy,
    clock,
    analysisDeadlineMs: request.analysisDeadlineMs,
    phaseDeadlineMs: Math.min(clock() + policy.proofPhaseTimeoutMs, request.analysisDeadlineMs),
    signal,
    budget: { limit: policy.aggregateBytesPerAnalysis, received: 0 },
    rungFor: request.rungFor,
    preflight: deps.preflight ?? preflightClearHlsMediaPlaylist,
    request: deps.request ?? defaultRequest,
    probe: deps.probe ?? probeLocalMediaWithPacketCounts,
    scratchRoot: deps.scratchRoot ?? ensureTempRoot,
    gate: deps.gate ?? WORKER_PROOF_SLOT_GATE,
    scratchLedger: deps.scratchLedger ?? WORKER_PROOF_SCRATCH_LEDGER,
    removeScratch: deps.removeScratch ?? defaultRemoveScratch,
  };

  const noCost: MuxedAudioProofAccounting = Object.freeze({
    logicalRequests: 0,
    receivedBytes: 0,
    retainedBytes: 0,
    scratchCreated: false,
    scratchRemoved: true,
  });
  const results: MuxedAudioProofResult[] = [];
  for (const [position, candidate] of request.candidates.entries()) {
    if (position >= policy.maxCandidatesPerAnalysis) {
      results.push(Object.freeze({ candidate, outcome: candidateCapOutcome(), accounting: noCost }));
      continue;
    }
    results.push(await proveCandidate(candidate, ctx));
  }
  return Object.freeze(results);
}
