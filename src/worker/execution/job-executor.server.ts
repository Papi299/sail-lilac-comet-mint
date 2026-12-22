import { createReadStream, type ReadStream } from "node:fs";
import { statfs } from "node:fs/promises";
import { z } from "zod";
import { buildDownloadFilename } from "@/lib/filenames";
import { config } from "@/lib/config";
import { AppError, ERROR_MESSAGES } from "@/lib/errors";
import { createJobDir, removeJobDir } from "@/services/temp/files.server";
import { analyzeDirectMedia } from "./direct-media.server.ts";
import { downloadDirectOriginalWorker } from "@/services/extractors/direct.server";
import type { AcquisitionActivitySink } from "@/services/downloads/acquisition-activity";
import {
  createAcquisitionInactivityWatchdog,
  resolveAcquisitionInactivityPolicy,
  type AcquisitionInactivityPolicy,
  type AcquisitionInactivityWatchdog,
  type ResolvedAcquisitionInactivityPolicy,
} from "@/services/downloads/acquisition-inactivity-watchdog";
import { mimeForContainer } from "@/services/extractors/normalize";
import type { WorkerJobActivity } from "@/shared/worker/job-activity";
import { projectAcquisitionActivity } from "./acquisition-activity-status.ts";
import {
  SPLIT_MERGE_TARGETS,
  convertMedia,
  mergeSplitMedia,
  type SplitMergeTarget,
} from "@/services/processing/ffmpeg.server";
import { validateLocalOutput } from "./local-output.server.ts";
import { requiredWorkspaceBytes, workspaceFootprintForPlan } from "./workspace-capacity.ts";
import {
  deriveExecutionPlan,
  executionPlanRequestedFormatId,
  executionPlanTargetContainer,
  type ClearHlsExecutionPlan,
  type ClearHlsSeparateAudioExecutionPlan,
  type DirectExecutionPlan,
  type ExecutionPlan,
  type GenericSingleSourceExecutionPlan,
  type GenericSplitExecutionPlan,
} from "./format-plan.ts";
import {
  acquireSelectedClearHlsMedia,
  processAcquiredClearHlsMedia,
  type ClearHlsAcquiredMedia,
  type ClearHlsAcquisitionProgress,
  type ClearHlsProcessedMp4,
} from "../hls/hls-execution.server.ts";
import {
  acquireSelectedSeparateHlsMedia,
  processAcquiredSeparateHlsMedia,
  type ClearHlsSeparateAudioAcquired,
} from "../hls/hls-separate-audio-execution.server.ts";
import {
  downloadGenericOriginal,
  downloadGenericSplitSources,
  type GenericDownloadLimits,
  type GenericSplitSourcesDownload,
} from "./ytdlp-download.server.ts";
import type { ExecutionAnalysis } from "../analysis/media-analyzer.server.ts";
import type { CancelJobResult, DurableWorkerJob, WorkerJobStore } from "@/worker/state/job-store";
import type { ObjectStoreWriter } from "@/worker/storage/writer";
import type { WorkerVideoMetadata } from "@/shared/worker/contracts";
import { WorkerErrorCodeSchema } from "@/shared/worker/errors";
import type { AcquisitionStopCause } from "@/shared/worker/job-failure";
import {
  acquisitionFailureCauseOf,
  type AcquisitionFailureCause,
} from "@/services/downloads/acquisition-failure-cause";
import {
  acquisitionFailureFamilyOf,
  formatAcquisitionFailureEvent,
  type AcquisitionFailureFamily,
  type AcquisitionFailureStage,
} from "./acquisition-failure-event.ts";
import { finalizeJobUpload, type FinalizeUploadResult } from "@/worker/storage/upload-lifecycle.server";
import {
  DEFAULT_WORKER_TIME_LIMITS,
  WorkerTimeLimitsError,
  assertWorkerStageTimeLimits,
  deriveUploadStageDeadlineMs,
  type WorkerStageTimeLimits,
} from "../runtime/time-limits.ts";

/** Minimum wall-clock gap between two durable progress writes (§21). */
export const PROGRESS_THROTTLE_MS = 250;

/**
 * The longest delay the platform timer accepts. A larger one would fire after
 * 1 ms with a warning, so the backstop clamps to it (see
 * `armExecutionLifetimeBackstop`).
 */
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

/** A backstop timer handle: `unref` where the platform has one. */
export type ExecutionBackstopTimerHandle = { unref?: () => unknown };

/**
 * VIDEOFETCH-LD2A-JOB-LIFETIME-AND-RETENTION-001: the execution-lifetime
 * backstop's timer hooks, injectable so tests drive it in virtual time.
 * Production: the platform `setTimeout` / `clearTimeout`. Since LD-2b the same
 * hooks also drive the upload stage's deadline and its cleanup allowance.
 */
export type ExecutionBackstopTimers = {
  setTimeoutFn: (handler: () => void, ms: number) => ExecutionBackstopTimerHandle;
  clearTimeoutFn: (handle: ExecutionBackstopTimerHandle) => void;
};

/**
 * VIDEOFETCH-LD3B-INACTIVITY-WATCHDOG-CORE-001: what acquisition-inactivity
 * enforcement needs. See `JobExecutorDeps.acquisitionInactivity`.
 */
export type AcquisitionInactivityEnforcement = {
  /** The window and its tick. Validated when the executor is built. */
  readonly policy: AcquisitionInactivityPolicy;
  /** A MONOTONIC clock. Default: `performance.now`. */
  readonly clock?: () => number;
  /** The watchdog's timer hooks. Default: this executor's backstop timers. */
  readonly timers?: ExecutionBackstopTimers;
  /**
   * VIDEOFETCH-LD3C-YTDLP-OBSERVATION-HARDENING-001: ALSO watch the plans whose
   * evidence is the yt-dlp child's files — single source and split pair,
   * segmented halves included (`isFilesystemObservedPlan`). Honoured only when
   * exactly `true`, so enforcement supplied without it keeps LD-3b's
   * transport-only scope. Production sets it
   * (VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001, `runtime.server.ts`).
   */
  readonly watchFilesystemObservedPlans?: boolean;
};

/**
 * VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001: the enforcement an executor
 * applies, as read-only facts: the resolved window, tick, suspension gap and
 * observation allowance in milliseconds, and whether the filesystem-observed
 * plans are watched. Numbers and one flag; no clock, timer or callback.
 */
export type AcquisitionInactivityEnforcementFacts = Readonly<{
  windowMs: number;
  tickMs: number;
  suspensionGapMs: number;
  maxUnobservedMs: number;
  watchFilesystemObservedPlans: boolean;
}>;

/** Analysis is dependency-injected so tests can drive it without live network. */
export type AnalyzeDirectMediaFn = (
  url: string,
  signal?: AbortSignal,
) => Promise<WorkerVideoMetadata>;

/**
 * §17/§35: the STRATEGY-AWARE execution analysis.
 *
 * A durable job re-analyzes its own stored URL at execution time and decides
 * direct-vs-generic itself. It never trusts the browser's earlier analysis and
 * never reads strategy back from durable state.
 */
export type AnalyzeForExecutionFn = (
  url: string,
  signal?: AbortSignal,
) => Promise<ExecutionAnalysis>;

export type OriginalDownloadResult = {
  filePath: string;
  container: string;
  mime: string;
  fileSize: number;
};

/**
 * §5: downloads the ORIGINAL direct artifact only. It must never convert, and
 * it never receives a formatId or a preferred container.
 *
 * `downloadTimeLimitMs` is the job's ONE absolute acquisition deadline
 * (`WorkerTimeLimits.downloadTimeLimitMs`), supplied by the executor on every
 * call: the direct downloader has no default of its own.
 */
export type DownloadOriginalFn = (
  url: string,
  ctx: {
    workDir: string;
    signal?: AbortSignal;
    downloadTimeLimitMs: number;
    onProgress?: (update: {
      progress: number | null;
      downloadedBytes?: number | null;
      totalBytes?: number | null;
      speed?: number | null;
      eta?: number | null;
      stage?: string;
    }) => void;
    activity?: AcquisitionActivitySink;
  },
) => Promise<OriginalDownloadResult>;

/**
 * What either generic acquisition seam receives besides the URL, workDir and
 * plan. `limits` carries the product byte ceiling and the job's ONE absolute
 * acquisition deadline (`downloadTimeLimitMs`), both from the executor.
 */
export type GenericAcquisitionContext = {
  limits: GenericDownloadLimits;
  signal?: AbortSignal;
  onProgress?: (update: {
    progress: number | null;
    downloadedBytes?: number | null;
    totalBytes?: number | null;
    speed?: number | null;
    eta?: number | null;
    stage?: string;
  }) => void;
  activity?: AcquisitionActivitySink;
  /**
   * LD-3c: the watchdog's two stops for a watched yt-dlp plan, each its own
   * cause in the seam (never a cancellation). Absent unless the enforcement
   * opts in to the filesystem-observed plans — which Production's does, so in
   * Production every yt-dlp acquisition receives both
   * (VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001).
   */
  stopForInactivity?: AbortSignal;
  stopForObservationLoss?: AbortSignal;
};

/**
 * §20: acquires the ONE original described by a generic execution plan. Like
 * the direct downloader it must never convert — but unlike the direct one it
 * DOES receive a plan, because the plan names the single upstream source the
 * Worker approved. It receives no browser value of any kind.
 *
 * SPLIT-04: typed on the SINGLE-SOURCE plan variants only. A `merge-split` plan
 * names two sources and has its own seam below, so handing one to this seam is
 * a compile error rather than a runtime refusal someone could later remove.
 */
export type DownloadGenericOriginalFn = (
  url: string,
  workDir: string,
  plan: GenericSingleSourceExecutionPlan,
  ctx: GenericAcquisitionContext,
) => Promise<OriginalDownloadResult>;

/**
 * SPLIT-04: acquires BOTH halves of one approved split pair — the exact
 * complement of `DownloadGenericOriginalFn`. It takes only a `merge-split`
 * plan, so neither seam can be asked to do the other's job. Like every
 * acquisition seam it performs no local media work: the merge is a separate
 * seam, reachable only after `beginProcessing()` commits.
 */
export type DownloadGenericSplitFn = (
  url: string,
  workDir: string,
  plan: GenericSplitExecutionPlan,
  ctx: GenericAcquisitionContext,
) => Promise<GenericSplitSourcesDownload>;

/**
 * HLS-6: acquires the ONE clear-HLS rendition a `clear-hls-remux` plan names —
 * HLS-2's bounded playlist preflight, then HLS-3's sequential fragment
 * transport into one local aggregate: MPEG-TS, or (HLS v2) an fMP4
 * initialization map followed by its fragments. The family is whatever the
 * fresh playlist declared; the plan does not carry it.
 *
 * Typed on the HLS plan partition, the exact complement of the two yt-dlp
 * seams above, so none of the three can be asked to do another's job.
 *
 * It takes NO `url`. The two yt-dlp seams receive the job's stored page URL
 * because yt-dlp re-extracts from it; clear-HLS acquisition does not, and must
 * not: the only location it may contact is the media playlist inside the plan,
 * chosen by THIS execution's fresh analysis. Passing the page URL here would be
 * an input with no use and a second thing to keep honest.
 *
 * Like every acquisition seam it performs no local media work at all: no
 * ffprobe, no FFmpeg, no container inspection. Remuxing is a separate seam,
 * reachable only after `beginProcessing()` commits.
 *
 * `downloadTimeLimitMs` is the job's ONE absolute acquisition deadline, from the
 * executor; the HLS transport has no ceiling of its own.
 */
export type AcquireClearHlsFn = (
  plan: ClearHlsExecutionPlan,
  workDir: string,
  ctx: {
    signal: AbortSignal;
    downloadTimeLimitMs: number;
    onProgress?: (progress: ClearHlsAcquisitionProgress) => void;
    activity?: AcquisitionActivitySink;
  },
) => Promise<ClearHlsAcquiredMedia>;

/**
 * HLS-6: the clear-HLS → MP4 stream-copy remux (MPEG-TS, or fMP4 since HLS v2),
 * dependency-injected for
 * the same reason as `LocalProcessingFn` — so an acceptance test can observe the
 * durable job status at the exact moment HLS-4 would be invoked.
 *
 * Deliberately a SEPARATE seam from `processLocally`. `convertMedia` takes a
 * target from a four-member union and would happily be handed an MPEG-TS; this
 * one takes the HLS-3 artifact by its own type and always produces MP4. Reusing
 * the generic seam would have made "HLS never reaches convertMedia" a
 * convention rather than a type.
 *
 * Like every processing seam below, `timeoutMs` is the processing stage's ONE
 * budget (`WorkerTimeLimits.processingMs`, `PROCESSING_TIMEOUT`), shared by
 * every subprocess the stage runs — never the acquisition limit.
 */
export type ProcessClearHlsFn = (opts: {
  source: ClearHlsAcquiredMedia;
  workDir: string;
  timeoutMs: number;
  maxOutputBytes: number;
  signal: AbortSignal;
}) => Promise<ClearHlsProcessedMp4>;

/**
 * HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001: acquires BOTH halves a
 * `clear-hls-separate-audio-remux` plan names — two HLS-2 preflights, then the
 * video and audio fMP4 acquisitions under one byte budget and one deadline.
 *
 * Typed on its OWN plan partition, the exact complement of the other three
 * acquisition seams, and like the muxed HLS seam it takes no page URL: the only
 * locations it may contact are the two media playlists the fresh analysis
 * proved. No local media work of any kind.
 *
 * `downloadTimeLimitMs` is the job's ONE absolute acquisition deadline, shared
 * by both halves; never a fresh budget per half.
 */
export type AcquireSeparateHlsFn = (
  plan: ClearHlsSeparateAudioExecutionPlan,
  workDir: string,
  ctx: {
    signal: AbortSignal;
    downloadTimeLimitMs: number;
    onProgress?: (progress: ClearHlsAcquisitionProgress) => void;
    activity?: AcquisitionActivitySink;
  },
) => Promise<ClearHlsSeparateAudioAcquired>;

/**
 * HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001: the timestamp-aware
 * stream-copy merge of the two acquired halves into MP4, injectable so a
 * lifecycle test can observe the durable status at the moment it is reached.
 */
export type ProcessSeparateHlsFn = (opts: {
  source: ClearHlsSeparateAudioAcquired;
  workDir: string;
  timeoutMs: number;
  maxOutputBytes: number;
  signal: AbortSignal;
}) => Promise<ClearHlsProcessedMp4>;

/**
 * HLS-6 §24: the execution plan derivation, as an INTERNAL seam.
 *
 * Production is always `deriveExecutionPlan`, and `runtime.server.ts` never
 * supplies an alternative — a structural test pins that. Since HLS-7 the
 * ordinary planner itself produces a `clear-hls-remux` plan for a preset the
 * fresh analysis gives to clear HLS, so HLS execution no longer depends on this
 * seam at all. It remains only so focused lifecycle tests can drive the HLS
 * branch in isolation — failure, cancellation and shutdown — from a hand-built
 * plan.
 *
 * It is NOT a feature flag. It cannot be set by a user, a request, the
 * environment or configuration; it changes no default behaviour; and injecting
 * one activates nothing the ordinary planner does not already reach.
 */
export type DerivePlanForExecutionFn = typeof deriveExecutionPlan;

/**
 * §12: local processing is dependency-injected so acceptance tests can observe
 * the durable job status at the exact moment FFmpeg would be invoked.
 * `timeoutMs` is the processing stage's budget (`processingMs`).
 */
export type LocalProcessingFn = (opts: {
  inputPath: string;
  workDir: string;
  target: "mp4" | "webm" | "mp3" | "m4a";
  timeoutMs: number;
  signal?: AbortSignal;
}) => Promise<string>;

/**
 * SPLIT-04: the TWO-input local merge, dependency-injected for the same reason
 * as `LocalProcessingFn`. Deliberately a separate seam: a merge has no single
 * "input", and fabricating one to reuse the one-input seam would hide which
 * half is which. `timeoutMs` is the processing stage's ONE budget
 * (`processingMs`): both input probes, the merge and the output probe share it.
 */
export type MergeSplitMediaFn = (opts: {
  videoPath: string;
  audioPath: string;
  workDir: string;
  target: SplitMergeTarget;
  timeoutMs: number;
  maxOutputBytes: number;
  signal?: AbortSignal;
}) => Promise<string>;

/** SPLIT-04: bytes available on the filesystem holding a job's workDir. */
export type AvailableWorkDirBytesFn = (workDir: string) => Promise<number>;

/**
 * SPLIT-04: the plans whose acquisition yields exactly ONE local original —
 * every direct plan, and every generic plan except `merge-split`.
 */
type SingleSourceExecutionPlan =
  | { readonly strategy: "direct"; readonly direct: DirectExecutionPlan }
  | { readonly strategy: "yt-dlp"; readonly generic: GenericSingleSourceExecutionPlan };

/**
 * SPLIT-04: what the downloading phase hands to the processing phase.
 *
 * Each variant carries the plan it was acquired FOR, so processing dispatches
 * on one discriminant and receives a plan and a result that belong together.
 * "single plan + split result" and "split plan + single result" are not
 * pairings any code path can form. A split acquisition is never flattened
 * into a fake `OriginalDownloadResult`: a two-input merge has no one original.
 */
type AcquiredExecutionMedia =
  | {
      readonly kind: "single";
      readonly plan: SingleSourceExecutionPlan;
      readonly original: OriginalDownloadResult;
    }
  | {
      readonly kind: "split";
      readonly plan: GenericSplitExecutionPlan;
      readonly sources: GenericSplitSourcesDownload;
    }
  /**
   * HLS-6: one acquired clear-HLS aggregate — MPEG-TS, or since HLS v2 an fMP4
   * initialization map + fragments — bound to the plan it was acquired for,
   * and deliberately its OWN member rather than an `OriginalDownloadResult`.
   *
   * `OriginalDownloadResult` represents a DELIVERABLE source: a container and a
   * MIME the upload lifecycle may act on. An acquired aggregate is neither. It is
   * an intermediate that only becomes deliverable media once HLS-4 has remuxed
   * it, so flattening it into that type — which would mean giving it
   * `container: "mp4"` and `mime: "video/mp4"` before a single frame had been
   * rewritten — would be a statement that is simply false at the moment it is
   * made, and false in the one direction that could reach a user: it is exactly
   * the value the filename, the Content-Type and the object metadata come from.
   */
  | {
      readonly kind: "clear-hls";
      readonly plan: ClearHlsExecutionPlan;
      readonly source: ClearHlsAcquiredMedia;
    }
  /**
   * HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001: the two acquired fMP4 halves
   * of a proven separate-audio pair, bound to their plan. Its own member for the
   * reason the clear-HLS one is: neither half is a deliverable source.
   */
  | {
      readonly kind: "clear-hls-separate-audio";
      readonly plan: ClearHlsSeparateAudioExecutionPlan;
      readonly source: ClearHlsSeparateAudioAcquired;
    };

export type JobExecutorDeps = {
  /**
   * The authoritative, strategy-aware analysis. Production composition supplies
   * this, built from the SAME routing policy `WorkerService.analyze()` uses, so
   * the HTTP endpoint and durable jobs cannot drift apart (§43).
   */
  analyzeForExecution?: AnalyzeForExecutionFn;
  /**
   * A DIRECT-ONLY convenience seam. Supplying it states "direct analysis
   * returns this", and the executor adapts the result into a direct
   * `ExecutionAnalysis`. It cannot express a generic outcome, and production
   * never uses it.
   */
  analyze?: AnalyzeDirectMediaFn;
  downloadOriginal?: DownloadOriginalFn;
  downloadGeneric?: DownloadGenericOriginalFn;
  /** SPLIT-04: dual-source acquisition. Production: SPLIT-03's primitive. */
  downloadGenericSplit?: DownloadGenericSplitFn;
  processLocally?: LocalProcessingFn;
  /** SPLIT-04: the two-input merge. Production: SPLIT-02's `mergeSplitMedia`. */
  mergeSplit?: MergeSplitMediaFn;
  /**
   * HLS-6: clear-HLS acquisition. Production: HLS-2 preflight + HLS-3 transport
   * through the `worker/hls` orchestration seam.
   */
  acquireClearHls?: AcquireClearHlsFn;
  /** HLS-6: the clear-HLS remux. Production: HLS-4 through the same seam. */
  processClearHls?: ProcessClearHlsFn;
  /**
   * Separate-audio clear-HLS acquisition. Production: two HLS-2 preflights and
   * two HLS-3 fMP4 acquisitions through the `worker/hls` separate-audio seam.
   */
  acquireSeparateHls?: AcquireSeparateHlsFn;
  /** Separate-audio clear-HLS merge. Production: the shared timestamp-aware merge, same seam. */
  processSeparateHls?: ProcessSeparateHlsFn;
  /**
   * HLS-6 §24: plan derivation. Production: `deriveExecutionPlan` — the default,
   * which `runtime.server.ts` never overrides.
   */
  derivePlanForExecution?: DerivePlanForExecutionFn;
  /**
   * The plan-aware media-workspace preflight's reader (SPLIT-04, generalized by
   * MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001). Production: `statfs` on the workDir.
   */
  availableWorkDirBytes?: AvailableWorkDirBytesFn;
  /**
   * The product byte ceiling every acquisition and processing seam is held to.
   * Defaults to the process config's `MAX_FILE_SIZE`. It carries NO time limit:
   * a `genericLimits` that names one is refused, because `timeLimits` is the
   * executor's only time source.
   */
  genericLimits?: GenericByteLimits;
  /**
   * The Worker's stage time limits (VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001,
   * VIDEOFETCH-LD2B-BOUNDED-CANCELLABLE-UPLOAD-001) — the ONE source of every
   * acquisition deadline, processing budget and upload deadline this executor
   * hands out. Production: the runtime's model, built once from the strict
   * loader. Absent, the strict loader's own defaults apply
   * (`DEFAULT_WORKER_TIME_LIMITS`), never the legacy module configuration. A
   * malformed model is refused at construction.
   *
   * Only the three stage limits are kept, whatever else the model carries: the
   * execution deadline is the claimed job's own `expiresAt`, never a lifetime
   * from here.
   */
  timeLimits?: WorkerStageTimeLimits;
  /**
   * LD-2a: the execution-lifetime backstop's timer hooks; since LD-2b also the
   * upload stage's. Production: the platform timer.
   */
  backstopTimers?: ExecutionBackstopTimers;
  /**
   * LD-3a: one activity sink per acquisition. Observation only — nothing in this
   * executor reads what a sink records, and no outcome depends on it. Production
   * supplies none (`runtime.server.ts`; pinned by a structural test), so no
   * acquisition in this release reports anywhere. LD-3b adds the consumer.
   */
  createAcquisitionActivitySink?: () => AcquisitionActivitySink | undefined;
  /**
   * LD-3b: acquisition-inactivity ENFORCEMENT. When supplied, every acquisition
   * whose evidence is in-process transport bytes — direct, clear HLS (MPEG-TS
   * and fMP4) and separate-audio HLS — gets one watchdog, which stops a live
   * phase that made no meaningful progress for the window, through this
   * execution's own controller. The absolute acquisition deadline stays each
   * seam's own; the watchdog never extends or replaces it. LD-3c: with
   * `watchFilesystemObservedPlans`, so does every plan acquired by the generic
   * subprocess (single source, split pair, segmented halves).
   *
   * VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001: CONNECTED. Production
   * composition (`runtime.server.ts`) always supplies it, built from the strict
   * loader's `DOWNLOAD_INACTIVITY_TIMEOUT` with the filesystem-observed plans
   * opted in, and its test seams cannot replace it. Absent — only an executor a
   * test builds directly — no acquisition is watched.
   */
  acquisitionInactivity?: AcquisitionInactivityEnforcement;
  /**
   * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001: where
   * the ONE private diagnostic line of each terminal acquisition failure goes
   * (`acquisition-failure-event.ts`). Production composition
   * (`runtime.server.ts`) supplies the Worker's own journal; absent — only an
   * executor a test builds directly — no line is written anywhere.
   *
   * Observation only: it receives a validated, closed-vocabulary line after the
   * failure is already durable, and nothing it does — throwing included — can
   * change the job's outcome, its stage or its cleanup.
   */
  reportAcquisitionFailure?: (line: string) => void;
};

/** The byte half of `GenericDownloadLimits`: the executor's time comes from `timeLimits`. */
export type GenericByteLimits = Pick<GenericDownloadLimits, "maxFileSizeBytes">;

/**
 * Wraps a direct-only analyzer as a direct `ExecutionAnalysis`.
 *
 * Both private maps are empty literals. Direct media is one already-known file
 * location, so it has no rendition ladder and no HLS shadow channel.
 *
 * The executor itself still never reads `hlsSelections`. It hands the whole
 * fresh analysis to plan derivation, which — since HLS-7 — reads which private
 * map owns the requested preset. Every family decision stays upstream of the
 * executor; it only routes the plan it is given.
 */
function asDirectExecutionAnalysis(fn: AnalyzeDirectMediaFn): AnalyzeForExecutionFn {
  return async (url, signal) => ({
    strategy: "direct",
    video: await fn(url, signal),
    selections: {},
    hlsSelections: {},
    separateHlsSelections: {},
  });
}

/**
 * Strips every ASCII control character (U+0000–U+001F and U+007F) and clamps
 * length before anything reaches durable state. The store schemas reject the
 * same characters independently — this is defence in depth, not the sole
 * trust boundary (§16).
 */
function sanitizeForDurableState(value: string, maxLength: number): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, maxLength);
}

/**
 * §22/§23 + PHASE-10D-WORKER-RESTART-RECOVERY-DETERMINISM-001: the provenance
 * of an operator-shutdown abort.
 *
 * Membership is decided by OBJECT IDENTITY of the very `AbortSignal` this
 * process aborted for a shutdown. It is deliberately NOT derived from:
 *
 *   - the human-readable message of any error;
 *   - the `PROCESSING_FAILED` code, which ordinary failures also carry;
 *   - `signal.aborted` alone, which a user cancellation and a halted progress
 *     reporter also set;
 *   - anything thrown by yt-dlp, the direct downloader or FFmpeg.
 *
 * The set is module-private and holds no strong reference, so nothing outside
 * this module — and no upstream payload — can add to it, read it, or forge it.
 * It is per-signal (therefore per-execution) rather than one global flag, so a
 * job that was never actually active and aborted can never be misclassified.
 */
const SHUTDOWN_ABORTED_SIGNALS = new WeakSet<AbortSignal>();

/**
 * VIDEOFETCH-LD2A-JOB-LIFETIME-AND-RETENTION-001: the provenance of an
 * execution-lifetime abort — the backstop firing at the claimed job's durable
 * deadline.
 *
 * The same rules as `SHUTDOWN_ABORTED_SIGNALS`: membership is the OBJECT
 * IDENTITY of the very signal the backstop aborted, never a message, a code or
 * anything an acquisition tool or FFmpeg rejected with; the set is
 * module-private and holds no strong reference; and it is per execution, so a
 * later job can never inherit it.
 */
const LIFETIME_ABORTED_SIGNALS = new WeakSet<AbortSignal>();

/**
 * VIDEOFETCH-LD3B-INACTIVITY-WATCHDOG-CORE-001: the provenance of an inactivity
 * stop — an acquisition watchdog of THIS execution deciding that its live phase
 * made no meaningful progress for the window. The same rules as the two sets
 * above: object identity of the very signal aborted, module-private, per
 * execution, and added only to a signal nothing had aborted yet.
 */
const INACTIVITY_STOPPED_SIGNALS = new WeakSet<AbortSignal>();

/**
 * VIDEOFETCH-LD3C-YTDLP-OBSERVATION-HARDENING-001: the provenance of an
 * observation loss — an acquisition watchdog of THIS execution deciding that its
 * live phase could not be observed for the whole allowance. Never an inactivity
 * stop: it says nothing about the source. The same rules as the sets above.
 */
const OBSERVATION_LOST_SIGNALS = new WeakSet<AbortSignal>();

/**
 * VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001: the provenance of an
 * absolute-deadline ending — an acquisition seam of THIS execution reporting,
 * as the first cause its own one-way latch recorded, that its absolute deadline
 * ended it: the LD-3a `settled` event with outcome `deadline-exceeded`, read
 * from the acquisition's one activity record. Never from an error code or a
 * message: a `TIMEOUT` a seam derived from anything else — a per-request
 * timeout, a subprocess's own text — is not this. A deadline does not abort the
 * execution's controller (it is each seam's own), so the set is keyed by the
 * execution's signal only as its identity. The same rules as the sets above.
 */
const ACQUISITION_DEADLINE_SIGNALS = new WeakSet<AbortSignal>();

/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001: the
 * provenance of an acquisition failure — `acquire()` of THIS execution saw its
 * seam (or its own post-seam stop check) reject — with the family it
 * dispatched to and the closed cause the rejection carried. The same rules as
 * the sets above: keyed by the very execution signal, module-private, no
 * strong reference, and set only by `acquire()`'s own catch, so a failure in
 * analysis, processing or upload — or the capacity preflight before any seam
 * — can never be reported as one. `execute()` reads it once, after the
 * failure is durable, and it is deleted when the execution ends.
 */
const ACQUISITION_FAILURES = new WeakMap<
  AbortSignal,
  Readonly<{ family: AcquisitionFailureFamily; cause: AcquisitionFailureCause }>
>();

/**
 * LD-3b: the plans whose acquisition evidence is in-process transport bytes, by
 * an explicit list: a plan kind not named here is never watched.
 */
function isInactivityWatchedPlan(plan: ExecutionPlan): boolean {
  if (plan.strategy === "direct") return true;
  const operation = plan.generic.operation;
  return operation === "clear-hls-remux" || operation === "clear-hls-separate-audio-remux";
}

/**
 * LD-3c: the plans whose acquisition evidence is the yt-dlp child's files, by
 * an explicit list. Watched only when injected enforcement sets
 * `watchFilesystemObservedPlans`; a plan kind named in neither list is never
 * watched.
 */
function isFilesystemObservedPlan(plan: ExecutionPlan): boolean {
  if (plan.strategy !== "yt-dlp") return false;
  const operation = plan.generic.operation;
  return (
    operation === "keep-original" ||
    operation === "extract-m4a" ||
    operation === "extract-mp3" ||
    operation === "merge-split"
  );
}

/** One acquisition's watchdog, and the stops its seam receives (LD-3c). */
type AcquisitionWatch = {
  readonly watchdog: AcquisitionInactivityWatchdog;
  /** Empty unless the plan is filesystem-observed: the seam's context then gains nothing. */
  readonly stops: { stopForInactivity: AbortSignal; stopForObservationLoss: AbortSignal } | Record<string, never>;
};

export class JobExecutor {
  private readonly store: WorkerJobStore;
  private readonly writer: ObjectStoreWriter;
  private readonly getClock: () => number;
  private readonly activeControllers: Map<string, AbortController>;
  private readonly analyzeForExecution: AnalyzeForExecutionFn;
  private readonly downloadOriginal: DownloadOriginalFn;
  private readonly downloadGeneric: DownloadGenericOriginalFn;
  private readonly downloadGenericSplit: DownloadGenericSplitFn;
  private readonly processLocally: LocalProcessingFn;
  private readonly mergeSplit: MergeSplitMediaFn;
  private readonly acquireClearHls: AcquireClearHlsFn;
  private readonly processClearHls: ProcessClearHlsFn;
  private readonly acquireSeparateHls: AcquireSeparateHlsFn;
  private readonly processSeparateHls: ProcessSeparateHlsFn;
  private readonly derivePlanForExecution: DerivePlanForExecutionFn;
  private readonly availableWorkDirBytes: AvailableWorkDirBytesFn;
  private readonly genericLimits: GenericByteLimits;
  private readonly stageTimeLimits: WorkerStageTimeLimits;
  /** What both yt-dlp seams receive: the byte ceiling and the acquisition limit. */
  private readonly genericDownloadLimits: GenericDownloadLimits;
  private readonly backstopTimers: ExecutionBackstopTimers;
  private readonly createAcquisitionActivitySink: JobExecutorDeps["createAcquisitionActivitySink"];
  private readonly reportAcquisitionFailure: JobExecutorDeps["reportAcquisitionFailure"];
  private readonly acquisitionInactivity:
    | (Required<Omit<AcquisitionInactivityEnforcement, "policy">> & {
        readonly policy: ResolvedAcquisitionInactivityPolicy;
      })
    | undefined;
  /**
   * VIDEOFETCH-LD4B-ACTIVITY-CONTRACT-PROGRESS-AND-REATTACHMENT-001: the
   * watchdog of each acquisition in flight, by job id — read-only, for the
   * public status (`acquisitionActivity`). An entry exists only between the
   * watchdog's creation and its disposal in `acquire()`, so it holds at most
   * one entry per executing job and never survives an acquisition, a job or
   * the process.
   */
  private readonly liveAcquisitionWatchdogs = new Map<string, AcquisitionInactivityWatchdog>();

  constructor(
    store: WorkerJobStore,
    writer: ObjectStoreWriter,
    getClock: () => number = () => Date.now(),
    activeControllers: Map<string, AbortController> = new Map(),
    deps: JobExecutorDeps = {},
  ) {
    this.store = store;
    this.writer = writer;
    this.getClock = getClock;
    this.activeControllers = activeControllers;
    // Fail-closed default: with no strategy-aware analyzer injected, execution
    // is DIRECT-ONLY. A deployment that forgets to compose the router therefore
    // behaves exactly as it did before Phase 10C3 rather than silently gaining
    // a generic path.
    this.analyzeForExecution =
      deps.analyzeForExecution ??
      asDirectExecutionAnalysis(deps.analyze ?? analyzeDirectMedia);
    this.downloadOriginal = deps.downloadOriginal ?? downloadDirectOriginalWorker;
    this.downloadGeneric =
      deps.downloadGeneric ??
      ((url, workDir, plan, ctx) =>
        downloadGenericOriginal(url, workDir, plan, {
          limits: ctx.limits,
          ...(ctx.signal ? { signal: ctx.signal } : {}),
          ...(ctx.onProgress ? { onProgress: ctx.onProgress } : {}),
          ...(ctx.activity ? { activity: ctx.activity } : {}),
          ...(ctx.stopForInactivity ? { stopForInactivity: ctx.stopForInactivity } : {}),
          ...(ctx.stopForObservationLoss ? { stopForObservationLoss: ctx.stopForObservationLoss } : {}),
        }).then((res) => ({
          filePath: res.filePath,
          container: res.container,
          mime: mimeForContainer(res.container),
          fileSize: res.fileSize,
        })));
    this.downloadGenericSplit =
      deps.downloadGenericSplit ??
      ((url, workDir, plan, ctx) =>
        downloadGenericSplitSources(url, workDir, plan, {
          limits: ctx.limits,
          ...(ctx.signal ? { signal: ctx.signal } : {}),
          ...(ctx.onProgress ? { onProgress: ctx.onProgress } : {}),
          ...(ctx.activity ? { activity: ctx.activity } : {}),
          ...(ctx.stopForInactivity ? { stopForInactivity: ctx.stopForInactivity } : {}),
          ...(ctx.stopForObservationLoss ? { stopForObservationLoss: ctx.stopForObservationLoss } : {}),
        }));
    this.processLocally = deps.processLocally ?? convertMedia;
    this.mergeSplit = deps.mergeSplit ?? mergeSplitMedia;
    // HLS-6: the two clear-HLS seams default to the `worker/hls` orchestration
    // module, which owns the HLS-2/HLS-3/HLS-4 composition and maps their
    // private failure vocabularies onto the existing public error codes.
    this.acquireClearHls =
      deps.acquireClearHls ??
      ((plan, workDir, ctx) =>
        acquireSelectedClearHlsMedia({
          plan,
          workDir,
          signal: ctx.signal,
          downloadTimeLimitMs: ctx.downloadTimeLimitMs,
          ...(ctx.onProgress ? { onProgress: ctx.onProgress } : {}),
          ...(ctx.activity ? { activity: ctx.activity } : {}),
        }));
    this.processClearHls = deps.processClearHls ?? ((opts) => processAcquiredClearHlsMedia(opts));
    // HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001: the separate-audio seams
    // default to their own `worker/hls` orchestration module, which reuses the
    // muxed module's failure tables and the shared timestamp-aware merge.
    this.acquireSeparateHls =
      deps.acquireSeparateHls ??
      ((plan, workDir, ctx) =>
        acquireSelectedSeparateHlsMedia({
          plan,
          workDir,
          signal: ctx.signal,
          downloadTimeLimitMs: ctx.downloadTimeLimitMs,
          ...(ctx.onProgress ? { onProgress: ctx.onProgress } : {}),
          ...(ctx.activity ? { activity: ctx.activity } : {}),
        }));
    this.processSeparateHls = deps.processSeparateHls ?? ((opts) => processAcquiredSeparateHlsMedia(opts));
    // HLS-6 §24: the ordinary Product planner, and nothing else, by default.
    this.derivePlanForExecution = deps.derivePlanForExecution ?? deriveExecutionPlan;
    this.availableWorkDirBytes = deps.availableWorkDirBytes ?? availableBytesOnWorkDirFilesystem;
    // VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001: ONE owner for every stage time
    // limit. A time limit arriving through the byte-ceiling channel would be a
    // second, silently ignored source, so it is refused rather than dropped.
    if (deps.genericLimits !== undefined && carriesTimeLimit(deps.genericLimits)) {
      throw new WorkerTimeLimitsError("genericLimits");
    }
    this.genericLimits = deps.genericLimits ?? { maxFileSizeBytes: config.maxFileSize };
    // Exactly the three stage limits, copied and validated, from the injected
    // model or else the strict loader's defaults.
    this.stageTimeLimits = assertWorkerStageTimeLimits(deps.timeLimits ?? DEFAULT_WORKER_TIME_LIMITS);
    this.genericDownloadLimits = Object.freeze({
      maxFileSizeBytes: this.genericLimits.maxFileSizeBytes,
      downloadTimeLimitMs: this.stageTimeLimits.downloadTimeLimitMs,
    });
    this.backstopTimers = deps.backstopTimers ?? {
      setTimeoutFn: (handler, ms) => setTimeout(handler, ms),
      clearTimeoutFn: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    };
    this.createAcquisitionActivitySink = deps.createAcquisitionActivitySink;
    this.reportAcquisitionFailure = deps.reportAcquisitionFailure;
    // LD-3b: a window that cannot be measured is refused here, never discovered
    // mid-download.
    const enforcement = deps.acquisitionInactivity;
    this.acquisitionInactivity =
      enforcement === undefined
        ? undefined
        : Object.freeze({
            policy: resolveAcquisitionInactivityPolicy(enforcement.policy),
            clock: enforcement.clock ?? (() => performance.now()),
            timers: enforcement.timers ?? this.backstopTimers,
            watchFilesystemObservedPlans: enforcement.watchFilesystemObservedPlans === true,
          });
  }

  /** Number of executions currently holding an AbortController (§11 diagnostics). */
  public get activeJobCount(): number {
    return this.activeControllers.size;
  }

  /** The stage time limits this executor hands out (frozen). */
  public get timeLimits(): WorkerStageTimeLimits {
    return this.stageTimeLimits;
  }

  /**
   * VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001: the acquisition-inactivity
   * enforcement this executor applies, as frozen facts, or null when none was
   * supplied. In-process only: nothing serves it over HTTP.
   */
  public get inactivityEnforcement(): AcquisitionInactivityEnforcementFacts | null {
    const enforcement = this.acquisitionInactivity;
    if (enforcement === undefined) return null;
    return Object.freeze({
      windowMs: enforcement.policy.windowMs,
      tickMs: enforcement.policy.tickMs,
      suspensionGapMs: enforcement.policy.suspensionGapMs,
      maxUnobservedMs: enforcement.policy.maxUnobservedMs,
      watchFilesystemObservedPlans: enforcement.watchFilesystemObservedPlans,
    });
  }

  /**
   * VIDEOFETCH-LD4B-ACTIVITY-CONTRACT-PROGRESS-AND-REATTACHMENT-001: the public
   * activity of `jobId`'s acquisition IN FLIGHT, or null — no acquisition of
   * that job is being watched by this executor (it is not acquiring, or not
   * yet, or no longer), its watchdog has already decided or ended, or its
   * execution has been aborted.
   *
   * A pure read: one snapshot of that acquisition's own watchdog, at one
   * reading of the watchdog's own clock, projected by
   * `projectAcquisitionActivity`. It records nothing, arms nothing and moves
   * nothing, so reading it — at any rate — cannot change when or whether the
   * watchdog stops the acquisition, nor its absolute deadline.
   */
  public acquisitionActivity(jobId: string): WorkerJobActivity | null {
    const watchdog = this.liveAcquisitionWatchdogs.get(jobId);
    const enforcement = this.acquisitionInactivity;
    if (watchdog === undefined || enforcement === undefined) return null;
    const { state } = watchdog.report();
    if (state !== "idle" && state !== "watching") return null;
    const controller = this.activeControllers.get(jobId);
    if (controller === undefined || controller.signal.aborted) return null;
    let nowMs: number;
    try {
      nowMs = enforcement.clock();
    } catch {
      return null;
    }
    return projectAcquisitionActivity(watchdog.snapshot(), { nowMs, windowMs: enforcement.policy.windowMs });
  }

  /**
   * §22/§23: aborts every in-flight execution for an operator shutdown.
   *
   * INVARIANT (PHASE-10D-WORKER-RESTART-RECOVERY-DETERMINISM-001):
   * operator shutdown aborts execution for PROCESS HYGIENE ONLY. It
   * deliberately does not commit an ordinary terminal failure, and it
   * deliberately does not call `store.cancelJob()` — a restart is neither an
   * execution failure nor a user cancellation. An execution interrupted here
   * unwinds, cleans up its work directory, and leaves its durable row in the
   * ACTIVE state it had reached. That interrupted row is owned by the NEXT
   * process: `store.recover()` runs before anything can listen or execute and
   * classifies it deterministically as
   * `failed` / `PROCESSING_FAILED` / "Worker restarted before the job
   * completed." / stage `Worker restarted`.
   *
   * Letting the dying process classify the abort itself is what made the
   * durable outcome nondeterministic: whichever of the two writers happened to
   * win produced a different safe message for the same operator restart.
   *
   * Aborting is also what prevents descendant leakage: the hardened process
   * runner spawns media children detached into their own POSIX process group
   * and SIGKILLs the whole group on abort, so no FFmpeg descendant can outlive
   * the shutting-down Worker. That behaviour is unchanged.
   *
   * @returns the number of executions signalled.
   */
  public abortActiveForShutdown(): number {
    const controllers = [...this.activeControllers.values()];
    for (const controller of controllers) {
      // Provenance is recorded BEFORE the abort, so an abort listener that
      // runs synchronously already sees a marked signal.
      SHUTDOWN_ABORTED_SIGNALS.add(controller.signal);
      controller.abort(new AppError("PROCESSING_FAILED", "Worker shutting down"));
    }
    return controllers.length;
  }

  public cancel(jobId: string): CancelJobResult {
    const res = this.store.cancelJob(jobId);
    if (res.type === "cancelled") {
      this.activeControllers.get(jobId)?.abort(new AppError("PROCESSING_FAILED", "Job cancelled"));
    }
    return res;
  }

  public async execute(job: DurableWorkerJob): Promise<void> {
    const jobId = job.jobId;

    // §18: the AbortController is registered BEFORE any filesystem or media
    // setup, so a cancellation landing between the claim and the work is
    // observed deterministically instead of racing createJobDir().
    const controller = new AbortController();
    this.activeControllers.set(jobId, controller);
    const signal = controller.signal;

    // LD-2a: ONE backstop for the whole execution, at the claimed job's durable
    // deadline (`claimed + L`). It can only fire asynchronously, so never before
    // the checks below; it is disposed first in `finally`.
    const backstop = this.armExecutionLifetimeBackstop(job.expiresAt, controller);

    let workDir = "";
    try {
      const currentView = this.store.getJob(jobId);
      if (
        !currentView ||
        currentView.status === "cancelled" ||
        currentView.status === "failed" ||
        currentView.status === "ready"
      ) {
        return;
      }
      if (signal.aborted) {
        return;
      }

      try {
        workDir = await createJobDir(jobId);
      } catch {
        this.store.failJob(jobId, "PROCESSING_FAILED", ERROR_MESSAGES.PROCESSING_FAILED);
        return;
      }

      await this.runWorkflow(job, workDir, signal);
    } catch (err: unknown) {
      if (signal.aborted) {
        // 1. Cancellation is checked FIRST and wins outright: if cancel won the
        //    durable CAS — even in the window between a shutdown abort and this
        //    catch — the terminal state it wrote must be preserved verbatim.
        const view = this.store.getJob(jobId);
        if (view && view.status === "cancelled") {
          return;
        }

        // 2. Operator shutdown is not an execution failure. THIS execution's
        //    own signal was marked before it was aborted, so the decision does
        //    not depend on the error object that yt-dlp, the direct downloader
        //    or FFmpeg happened to reject with. Return without failJob(): the
        //    durable row stays in its interrupted ACTIVE state and the next
        //    process's `store.recover()` owns the restart transition.
        if (SHUTDOWN_ABORTED_SIGNALS.has(signal)) {
          return;
        }
      }

      // 3. LD-2a: the execution outlived its lifetime and the backstop aborted
      //    it. That is a TIMEOUT whatever the interrupted stage rejected with;
      //    `failJob()` derives the stage from the status it leaves. It ranks
      //    below cancellation and shutdown, which return above.
      // 4. LD-3b: an acquisition watchdog of this execution stopped a phase that
      //    made no meaningful progress (only where enforcement is supplied).
      //    The same rank and the same TIMEOUT: whichever of the two aborted
      //    first marked the signal, and the other then left it alone. It is
      //    always the download stage: the stop can only land while the job is
      //    `downloading`, and `acquire()` refuses to return after one.
      // 5. LD-3c: an acquisition watchdog of this execution could not observe
      //    its live phase for the whole allowance. The same rank, but never a
      //    TIMEOUT: an observer that cannot see is no evidence about the source.
      //    It is a Worker-side workspace fault, PROCESSING_FAILED — the code
      //    every other local workspace failure already uses.
      //
      // VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001: the two acquisition
      // stops now carry their own stage, through the store's closed vocabulary.
      //  - The acquisition seam's own latch recorded its ABSOLUTE DEADLINE as
      //    the first cause: TIMEOUT, "time limit reached" — whatever aborted the
      //    execution afterwards, a watchdog stop that came too late to be the
      //    cause included (a stop past the deadline is a nearby timer, not the
      //    cause, and is never relabelled as one).
      //  - Otherwise a watchdog stop: TIMEOUT, "stalled".
      // Every other outcome keeps the stage of the status it leaves, exactly as
      // before; an observation loss is never a stall, and so has no stop.
      const deadlineFirst = ACQUISITION_DEADLINE_SIGNALS.has(signal);
      const code =
        deadlineFirst || LIFETIME_ABORTED_SIGNALS.has(signal) || INACTIVITY_STOPPED_SIGNALS.has(signal)
          ? "TIMEOUT"
          : OBSERVATION_LOST_SIGNALS.has(signal)
            ? "PROCESSING_FAILED"
            : this.classifyErrorCode(err);
      const acquisitionStop: AcquisitionStopCause | null = deadlineFirst
        ? "time-limit"
        : INACTIVITY_STOPPED_SIGNALS.has(signal)
          ? "inactivity"
          : null;
      const safeMsg = ERROR_MESSAGES[code];
      // §27: the raw error is deliberately never logged and never persisted.
      const failed =
        acquisitionStop === null
          ? this.store.failJob(jobId, code, safeMsg)
          : this.store.failJob(jobId, code, safeMsg, acquisitionStop);
      // VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001:
      // exactly one private diagnostic line, and only for a failure THIS call
      // made terminal — never for a row that was missing or already terminal,
      // and never for the cancellation or shutdown that returned above.
      if (failed === true) this.reportTerminalAcquisitionFailure(jobId, signal, code);
    } finally {
      // Cleanup is NEVER skipped, on any of the three outcomes above: the
      // active controller is unregistered and the per-job working directory is
      // removed even when the durable row is intentionally left active. The
      // backstop goes first, so no late timer can act during the cleanup.
      backstop.dispose();
      ACQUISITION_FAILURES.delete(signal);
      this.activeControllers.delete(jobId);
      if (workDir) {
        await this.cleanup(workDir);
      }
    }
  }

  /**
   * The ONE private diagnostic line of a terminal acquisition failure, written
   * through the injected sink. A failure that never passed through
   * `acquire()`'s catch has no record and writes nothing.
   *
   * The stage is the executor's own provenance, in the precedence `execute()`
   * uses for the code and the durable stop: the acquisition's absolute
   * deadline first, then whichever of a watchdog stop, the lifetime backstop or
   * an observation loss marked the signal — they exclude one another — and
   * otherwise the seam's own rejection. Only that last stage reports the cause
   * the rejection carried; every other stage is the Worker's own stop.
   *
   * Every field is validated and closed (`formatAcquisitionFailureEvent`), and
   * nothing here can throw into the caller: a sink that throws, or a line that
   * fails validation, leaves the already-durable outcome exactly as it is.
   */
  private reportTerminalAcquisitionFailure(jobId: string, signal: AbortSignal, code: unknown): void {
    const failure = ACQUISITION_FAILURES.get(signal);
    if (failure === undefined) return;
    ACQUISITION_FAILURES.delete(signal);
    const report = this.reportAcquisitionFailure;
    if (report === undefined) return;
    try {
      const stage: AcquisitionFailureStage = ACQUISITION_DEADLINE_SIGNALS.has(signal)
        ? "time-limit"
        : INACTIVITY_STOPPED_SIGNALS.has(signal)
          ? "inactivity"
          : LIFETIME_ABORTED_SIGNALS.has(signal)
            ? "lifetime"
            : OBSERVATION_LOST_SIGNALS.has(signal)
              ? "observation-lost"
              : "acquisition";
      const line = formatAcquisitionFailureEvent({
        jobId,
        family: failure.family,
        stage,
        code,
        cause: stage === "acquisition" ? failure.cause : "unknown",
      });
      if (line !== null) report(line);
    } catch {
      /* a diagnostic sink never decides, delays or changes a job's outcome */
    }
  }

  private classifyErrorCode(err: unknown): (typeof WorkerErrorCodeSchema)["_output"] {
    const raw = (err as { code?: unknown } | null)?.code;
    const parsed = WorkerErrorCodeSchema.safeParse(raw);
    return parsed.success ? parsed.data : "PROCESSING_FAILED";
  }

  private async runWorkflow(job: DurableWorkerJob, workDir: string, signal: AbortSignal) {
    const jobId = job.jobId;

    this.checkExecutionLifetime(job);
    this.checkCancelled(signal);

    // ── analyzing ────────────────────────────────────────────────────────────
    // §17/§42: the job re-analyzes its OWN stored URL and re-decides the
    // strategy here. The browser's earlier analysis is not consulted, and the
    // durable `extractor` column is not read back as an input — a queued job's
    // value is null, and a previous attempt's value is history, not authority.
    const analysis = await this.analyzeForExecution(job.url, signal);
    const meta = analysis.video;

    // §8/§18: locate the exact selected item and derive the explicit execution
    // plan from trusted, runtime-validated metadata before any state advances.
    // On the generic path this also pins the single upstream source, so nothing
    // is left to be chosen later.
    const plan = this.derivePlanForExecution(analysis, job.formatId);

    // §8: the strategy persisted here is EVIDENCE of what this execution
    // selected. It is never a browser field, never an input, and never a raw
    // upstream extractor name — `plan.strategy` is the closed
    // `direct` | `yt-dlp` union. No source selector and no upstream format id
    // is persisted: the selection is re-derived on any future attempt (§62).
    const analysisRes = this.store.completeAnalysis(jobId, {
      title: sanitizeForDurableState(meta.title, 1024) || "Video",
      thumbnail: meta.thumbnail || null,
      source: sanitizeForDurableState(meta.source, 2048) || "unknown",
      extractor: plan.strategy,
    });
    if (analysisRes.type !== "updated") return;

    this.checkExecutionLifetime(job);
    this.checkCancelled(signal);

    // ── downloading: ORIGINAL BYTES ONLY ─────────────────────────────────────
    // §4/§36: no FFmpeg work of any kind may start while the durable job says
    // `downloading`. No acquisition branch can convert: the direct downloader
    // takes no format at all, the generic one acquires exactly the one
    // progressive source its plan names, and the split one acquires exactly the
    // two its pair names — in both generic cases with yt-dlp's own FFmpeg made
    // unavailable. None of them probes, merges or otherwise touches media.
    const acquired = await this.acquire(job.url, plan, workDir, signal, jobId);

    // ── processing ───────────────────────────────────────────────────────────
    const procRes = this.store.beginProcessing(jobId);
    if (procRes.type !== "updated") return;

    this.checkExecutionLifetime(job);
    this.checkCancelled(signal);

    // §11/§36: local processing happens strictly AFTER beginProcessing()
    // committed. This is the ONLY place Worker FFmpeg — or, for a split pair,
    // ffprobe and the merge — can be reached, on any strategy.
    const producedPath =
      acquired.kind === "split"
        ? await this.executeSplitPlan(acquired.plan, acquired.sources, workDir, signal)
        : acquired.kind === "clear-hls"
          ? await this.executeClearHlsPlan(acquired.plan, acquired.source, workDir, signal)
          : acquired.kind === "clear-hls-separate-audio"
            ? await this.executeSeparateHlsPlan(acquired.plan, acquired.source, workDir, signal)
            : await this.executePlan(acquired.plan, acquired.original, workDir, signal);

    const validOut = await validateLocalOutput(workDir, producedPath);

    // ── uploading ────────────────────────────────────────────────────────────
    const upRes = this.store.beginUploading(jobId);
    if (upRes.type !== "updated") return;

    this.checkExecutionLifetime(job);
    this.checkCancelled(signal);

    // LD-2b: the upload stage's ONE absolute deadline — from the instant the
    // durable `uploading` transition committed (that row's own `updatedAt`),
    // plus `UPLOAD_TIMEOUT`, and never past the claimed job's execution
    // deadline. Computed once; nothing below receives a duration.
    const uploadDeadlineMs = deriveUploadStageDeadlineMs({
      stageStartedAtMs: upRes.job.updatedAt,
      uploadMs: this.stageTimeLimits.uploadMs,
      executionDeadlineMs: job.expiresAt,
    });

    // §10: the container, MIME and filename extension all come from the plan's
    // single allowlisted target, so the advertised preset and the produced
    // artifact cannot diverge.
    const container = executionPlanTargetContainer(plan);
    const requestedFormatId = executionPlanRequestedFormatId(plan);
    const quality = requestedFormatId.startsWith("preset:")
      ? requestedFormatId.slice("preset:".length)
      : "original";
    const filename = buildDownloadFilename({ title: meta.title, quality, container });

    // The canonical, containment-validated path is the exact path opened.
    const stream = createReadStream(validOut.path);

    // LD-2b: the stage follows this execution's signal — cancellation,
    // operator shutdown and the lifetime backstop reach the in-flight request
    // — and arms its own deadline once, on the same timer hooks.
    let readyResult: FinalizeUploadResult;
    try {
      readyResult = await finalizeJobUpload({
        jobId,
        store: this.store,
        writer: this.writer,
        body: stream,
        filename,
        fileSize: validOut.size,
        mime: mimeForContainer(container),
        quality,
        container,
        stage: {
          signal,
          deadlineMs: uploadDeadlineMs,
          clock: this.getClock,
          timers: this.backstopTimers,
        },
      });
    } finally {
      // LD-2b: this execution opened the file, so it closes it, on every
      // outcome and before its work directory is removed. A body the upload
      // read to its end is already closed; an aborted, failed or never-started
      // one would otherwise keep its descriptor.
      await closeUploadSource(stream);
    }

    if (readyResult.type === "storage_failure") {
      // No existing code is more specific, and object-store detail is not for
      // the browser. What IS known — that the upload failed — is recorded by
      // `failJob()` as the "Upload failed" stage of the `uploading` status
      // this failure leaves.
      throw new AppError("PROCESSING_FAILED");
    }
    if (readyResult.type === "lifetime_expired") {
      // LD-2a: the upload finished after the job's execution lifetime. The ready
      // commit refused it and the uploaded key is already deleted, but the job
      // is still `uploading` and no other writer will end it: this execution
      // fails it — TIMEOUT, stage "Upload failed".
      throw new AppError("TIMEOUT");
    }
    if (readyResult.type === "upload_timeout") {
      // LD-2b: the upload stage's deadline passed first. The request was torn
      // down and the attempted key deleted; the job is still `uploading`. It is
      // a TIMEOUT, stage "Upload failed" — unless a cancellation, a shutdown or
      // the lifetime backstop also reached this execution's signal, which
      // `execute()`'s catch ranks above it.
      throw new AppError("TIMEOUT");
    }
    if (readyResult.type === "aborted") {
      // LD-2b: this execution's signal ended the upload. Its provenance —
      // durable cancellation, operator shutdown, the lifetime backstop — is
      // decided in `execute()`'s catch, never from this error.
      throw new AppError("PROCESSING_FAILED");
    }
    // `job_state_conflict` means another writer already committed a terminal
    // state (cancelled / failed / ready). finalizeJobUpload has deleted the
    // uploaded object; the terminal winner is left exactly as it is.
  }

  /**
   * The downloading phase: routes the plan to exactly ONE acquisition seam and
   * returns its result bound to the plan it was acquired for.
   *
   *   direct                      -> `downloadOriginal`
   *   generic keep/extract-*      -> `downloadGeneric`       (one source)
   *   generic `merge-split`       -> `downloadGenericSplit`  (two sources)
   *   generic `clear-hls-remux`   -> `acquireClearHls`       (HLS-6)
   *
   * The three generic seams are typed on MUTUALLY EXCLUSIVE plan partitions, so
   * a pair cannot reach the single-source seam, a single source cannot reach the
   * split one, and an HLS plan cannot reach either yt-dlp seam — nor they the
   * HLS one. Every seam runs while the durable status is `downloading`, and
   * every result is checked here, at the module boundary, before processing may
   * see it.
   */
  private async acquire(
    url: string,
    plan: ExecutionPlan,
    workDir: string,
    signal: AbortSignal,
    jobId: string,
  ): Promise<AcquiredExecutionMedia> {
    // MAX-FILE-SIZE-4GIB: EVERY plan is preflighted against the workspace it is
    // about to fill — after the trusted plan was derived, before any
    // acquisition seam is reached, and on the canonical per-job workDir.
    await this.assertWorkDirCapacity(workDir, plan);
    this.checkCancelled(signal);

    // VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001: every acquisition seam below receives
    // the SAME absolute deadline, from the one model. Each seam arms it once and
    // keeps its own first-cause latch; nothing here arms a second deadline timer.
    const downloadTimeLimitMs = this.stageTimeLimits.downloadTimeLimitMs;

    // LD-3b: at most one inactivity watchdog per acquisition, only for a plan
    // whose evidence is transport bytes — or, LD-3c, the yt-dlp child's files
    // when enforcement opts in. Since VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001
    // Production supplies the enforcement with that opt-in, so every plan kind
    // there gets exactly one. It decides inactivity and observation loss only;
    // the deadline above stays the seam's own.
    const watch = this.newAcquisitionInactivityWatch(plan, jobId);
    // LD-4b: published read-only while this acquisition is in flight.
    if (watch !== null) this.liveAcquisitionWatchdogs.set(jobId, watch.watchdog);
    try {
      // LD-3a: at most one observer sink per acquisition, and none in
      // Production. A sink factory that fails is an observer failing: the
      // acquisition goes on without it — and never without its watchdog.
      const acquired = await this.acquireThroughSeam(
        url,
        plan,
        workDir,
        signal,
        jobId,
        downloadTimeLimitMs,
        this.newAcquisitionActivityOption(watch?.watchdog ?? null),
        watch?.stops ?? {},
      );
      // The first cause decides: a stop that landed while the seam was still
      // running is the outcome, whatever an implementation returned after it.
      // Processing, and so the upload, are never reached after one.
      if (INACTIVITY_STOPPED_SIGNALS.has(signal)) throw new AppError("TIMEOUT");
      if (OBSERVATION_LOST_SIGNALS.has(signal)) throw new AppError("PROCESSING_FAILED");
      return acquired;
    } catch (err) {
      // VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001: how the SEAM said its
      // acquisition ended, read from the acquisition's one activity record
      // before the watchdog is released. Every seam reports `settled` before it
      // rejects, from its own one-way first-cause latch, and the first report
      // wins; only `deadline-exceeded` — its absolute deadline, first — is
      // recorded. `execute()`'s catch turns it into the stage.
      if (watch?.watchdog.snapshot().outcome === "deadline-exceeded") {
        ACQUISITION_DEADLINE_SIGNALS.add(signal);
      }
      // VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001:
      // this acquisition failed. Recorded, never acted on here: whether it
      // ends the job — and so is reported — is `execute()`'s decision.
      ACQUISITION_FAILURES.set(
        signal,
        Object.freeze({ family: acquisitionFailureFamilyOf(plan), cause: acquisitionFailureCauseOf(err) }),
      );
      throw err;
    } finally {
      // Released the moment the seam settled, before any further await: no
      // watchdog outlives its acquisition, so processing and upload are never
      // watched — and (LD-4b) none is published after it.
      watch?.watchdog.dispose();
      if (watch !== null && this.liveAcquisitionWatchdogs.get(jobId) === watch.watchdog) {
        this.liveAcquisitionWatchdogs.delete(jobId);
      }
    }
  }

  /**
   * The seam dispatch of `acquire()`: exactly one acquisition seam per plan,
   * and its result checked at the module boundary.
   */
  private async acquireThroughSeam(
    url: string,
    plan: ExecutionPlan,
    workDir: string,
    signal: AbortSignal,
    jobId: string,
    downloadTimeLimitMs: number,
    activityOption: { activity: AcquisitionActivitySink } | Record<string, never>,
    // LD-3c: spread into the two yt-dlp seams' contexts only; empty unless the
    // plan is a watched filesystem-observed one.
    stopOption: AcquisitionWatch["stops"],
  ): Promise<AcquiredExecutionMedia> {
    if (plan.strategy === "direct") {
      const original = await this.downloadOriginal(url, {
        workDir,
        signal,
        downloadTimeLimitMs,
        onProgress: this.makeProgressReporter(jobId),
        ...activityOption,
      });
      return { kind: "single", plan, original: assertSingleOriginal(original) };
    }

    const generic = plan.generic;

    // ── HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001: one proven pair ──────
    //
    // Checked FIRST and by equality, like the muxed branch below. The two media
    // playlists the fresh analysis proved are the only locations contacted, and
    // the executor's own progress gate makes a late callback from any
    // implementation inert once the call has settled.
    if (generic.operation === "clear-hls-separate-audio-remux") {
      const report = this.makeProgressReporter(jobId);
      let acquisitionLive = true;
      let source: ClearHlsSeparateAudioAcquired;
      try {
        source = await this.acquireSeparateHls(generic, workDir, {
          signal,
          downloadTimeLimitMs,
          onProgress: (update) => {
            if (acquisitionLive) report(update);
          },
          ...activityOption,
        });
      } finally {
        acquisitionLive = false;
      }
      return {
        kind: "clear-hls-separate-audio",
        plan: generic,
        source: assertAcquiredSeparateHlsMedia(source, this.genericLimits.maxFileSizeBytes),
      };
    }

    // ── HLS-6: one clear-HLS rendition ──────────────────────────────────────
    //
    // Checked FIRST, and by equality rather than by exclusion, so this branch
    // cannot be lost to a later edit of the conditions below it. The plan's own
    // media playlist is the only location contacted: the job's stored page URL
    // is deliberately not passed, because nothing on this path re-extracts.
    //
    // The progress gate is the executor's own, exactly as on the split path.
    // HLS-3 already proves no callback can arrive after it returns — that is
    // its commit-point invariant and it is relied on, not replaced — but this
    // seam is injectable, so the executor states the guarantee for ANY
    // implementation rather than inheriting it from one. Without it a late
    // callback would lose the `downloading` CAS and abort a job that had
    // already succeeded.
    if (generic.operation === "clear-hls-remux") {
      const report = this.makeProgressReporter(jobId);
      let acquisitionLive = true;
      let source: ClearHlsAcquiredMedia;
      try {
        source = await this.acquireClearHls(generic, workDir, {
          signal,
          downloadTimeLimitMs,
          onProgress: (update) => {
            if (acquisitionLive) report(update);
          },
          ...activityOption,
        });
      } finally {
        acquisitionLive = false;
      }
      return { kind: "clear-hls", plan: generic, source: assertAcquiredClearHlsMedia(source) };
    }

    if (generic.operation !== "merge-split") {
      const original = await this.downloadGeneric(url, workDir, generic, {
        limits: this.genericDownloadLimits,
        signal,
        onProgress: this.makeProgressReporter(jobId),
        ...activityOption,
        ...stopOption,
      });
      return {
        kind: "single",
        plan: { strategy: "yt-dlp", generic },
        original: assertSingleOriginal(original),
      };
    }

    // ── SPLIT-04: one approved pair ─────────────────────────────────────────
    //
    // WorkDir ownership, which the split security argument rests on: `workDir`
    // is the canonical per-job directory `createJobDir(jobId)` made for THIS
    // execution. It is never derived from a browser value, exactly one executor
    // runs this job, no other application writer ever targets it, and this
    // executor's `finally` alone removes it. Within it, SPLIT-03 requires an
    // exactly-empty directory before the video run and exactly `{video}` before
    // the audio run, and SPLIT-02 refuses any pre-existing merge output entry.
    // Neither primitive cleans up: partial artifacts stay until this executor
    // unwinds. The 2 × maxFileSizeBytes capacity this relies on was already
    // proven by the plan-aware preflight at the top of this method.

    // Acquisition progress is live only while acquisition is. SPLIT-03 already
    // gates its own monitor; this gate is the executor's, so a late callback
    // from ANY split implementation is inert once the call has settled — before
    // `beginProcessing()` is even attempted — instead of reaching the reporter,
    // losing the `downloading` CAS and aborting a job that had succeeded.
    const report = this.makeProgressReporter(jobId);
    let acquisitionLive = true;
    let sources: unknown;
    try {
      sources = await this.downloadGenericSplit(url, workDir, generic, {
        limits: this.genericDownloadLimits,
        signal,
        onProgress: (update) => {
          if (acquisitionLive) report(update);
        },
        ...activityOption,
        ...stopOption,
      });
    } finally {
      acquisitionLive = false;
    }
    return {
      kind: "split",
      plan: generic,
      sources: assertSplitSources(generic, sources, this.genericLimits.maxFileSizeBytes),
    };
  }

  /**
   * LD-3a: the option object every acquisition seam spreads in. Empty when no
   * sink exists — no watchdog and no observer, which since
   * VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001 is never the Production case
   * — so a seam's context then has no extra key at all.
   *
   * LD-3b: with a watchdog, the ONE sink the seam reports to is the watchdog's,
   * and an LD-3a observer, if any, receives the same events after it. Neither
   * an observer factory that fails nor an observer that throws can keep an
   * event from the watchdog.
   */
  private newAcquisitionActivityOption(
    watchdog: AcquisitionInactivityWatchdog | null,
  ): { activity: AcquisitionActivitySink } | Record<string, never> {
    let sink: AcquisitionActivitySink | undefined;
    try {
      sink = this.createAcquisitionActivitySink?.();
    } catch {
      sink = undefined;
    }
    if (watchdog === null) return sink ? { activity: sink } : {};
    if (sink === undefined) return { activity: watchdog.record };
    const observer = sink;
    return {
      activity: (event) => {
        try {
          watchdog.record(event);
        } catch {
          // The watchdog's own failure goes no further.
        }
        try {
          observer(event);
        } catch {
          // Observer output only.
        }
      },
    };
  }

  /**
   * LD-3b: the inactivity watchdog of ONE acquisition, or null: no enforcement
   * supplied (only an executor a test builds directly; Production always
   * supplies it), or a plan whose evidence is not transport bytes — nor, LD-3c,
   * the yt-dlp child's files with enforcement opting in to them.
   *
   * Its stop is the abort a cancellation sends, on this execution's EXISTING
   * controller, with its provenance recorded first — so the transport teardown,
   * the HLS body disposal, the process-group termination and the work-directory
   * removal are the paths every abort already uses. A signal already aborted for
   * another cause (cancellation, shutdown, the lifetime backstop, a halted
   * progress reporter) is left alone, so that cause stays the outcome. It writes
   * no durable state: `execute()`'s catch classifies the stop.
   *
   * LD-3c: for a filesystem-observed plan the yt-dlp seam is told first, through
   * the stop of the decided cause, so its own latch records `inactivity` or
   * `observation-lost` before the execution abort reaches it as its caller's
   * signal. An observation loss is marked in its own provenance set and is never
   * an inactivity stop.
   */
  private newAcquisitionInactivityWatch(plan: ExecutionPlan, jobId: string): AcquisitionWatch | null {
    const enforcement = this.acquisitionInactivity;
    if (enforcement === undefined) return null;
    const filesystem = enforcement.watchFilesystemObservedPlans && isFilesystemObservedPlan(plan);
    if (!filesystem && !isInactivityWatchedPlan(plan)) return null;
    const controller = this.activeControllers.get(jobId);
    if (controller === undefined) return null;
    const inactivityStop = filesystem ? new AbortController() : null;
    const observationStop = filesystem ? new AbortController() : null;
    const watchdog = createAcquisitionInactivityWatchdog({
      policy: enforcement.policy,
      clock: enforcement.clock,
      timers: enforcement.timers,
      onStall: () => {
        if (controller.signal.aborted) return;
        INACTIVITY_STOPPED_SIGNALS.add(controller.signal);
        inactivityStop?.abort();
        controller.abort(new AppError("TIMEOUT"));
      },
      onObservationLost: () => {
        if (controller.signal.aborted) return;
        OBSERVATION_LOST_SIGNALS.add(controller.signal);
        observationStop?.abort();
        controller.abort(new AppError("PROCESSING_FAILED"));
      },
    });
    return {
      watchdog,
      stops:
        inactivityStop !== null && observationStop !== null
          ? { stopForInactivity: inactivityStop.signal, stopForObservationLoss: observationStop.signal }
          : {},
    };
  }

  /**
   * The plan-aware media-workspace PREFLIGHT (SPLIT-04 §13, generalized from
   * split-only by MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001).
   *
   * The requirement is derived SOLELY from the trusted execution plan, by
   * `workspace-capacity.ts`: 1 × maxFileSizeBytes for keep-original (direct or
   * generic), 2 × for every plan whose original and produced artifact coexist —
   * direct convert / extract-m4a / extract-mp3, generic extract-m4a /
   * extract-mp3, and generic merge-split. Those hard bounds of a successful job
   * ARE the proof, so no padding is added.
   *
   * A lower-bound check at one instant — not a reservation, and no claim that
   * free space cannot change afterwards. Local disk is Worker capacity, not a
   * property of the media, so every refusal is PROCESSING_FAILED, never
   * TOO_LARGE. A ceiling with no honest requirement (not a positive safe
   * integer, or one whose multiple overflows) is refused without reading the
   * filesystem. The measured value is never logged, persisted or put in an
   * error.
   */
  private async assertWorkDirCapacity(workDir: string, plan: ExecutionPlan): Promise<void> {
    let required: number | null;
    try {
      required = requiredWorkspaceBytes(
        this.genericLimits.maxFileSizeBytes,
        workspaceFootprintForPlan(plan),
      );
    } catch {
      throw new AppError("PROCESSING_FAILED");
    }
    if (required === null) throw new AppError("PROCESSING_FAILED");

    let available: number;
    try {
      available = await this.availableWorkDirBytes(workDir);
    } catch {
      throw new AppError("PROCESSING_FAILED");
    }
    if (!Number.isSafeInteger(available) || available < 0) {
      throw new AppError("PROCESSING_FAILED");
    }
    if (available < required) throw new AppError("PROCESSING_FAILED");
  }

  /**
   * SPLIT-04: executes a `merge-split` plan — SPLIT-02's two-input stream-copy
   * merge of the two acquired halves. Reached only after `beginProcessing()`
   * committed, exactly like the one-input path.
   *
   * Every argument is bound here and nowhere else: the video half to
   * `videoPath`, the audio half to `audioPath`, the plan's table-derived target,
   * the processing stage's ONE budget (`processingMs`, never what is left of the
   * acquisition deadline) — which the merge shares across its two input probes,
   * FFmpeg and its output probe — and ONE normal product ceiling for the
   * delivered artifact. No pair member is re-selected, no fallback source
   * exists, and nothing is inferred from codecs.
   */
  private async executeSplitPlan(
    plan: GenericSplitExecutionPlan,
    sources: GenericSplitSourcesDownload,
    workDir: string,
    signal: AbortSignal,
  ): Promise<string> {
    // Checked against SPLIT-02's own closed vocabulary rather than cast: the
    // target chooses both demuxers, the muxer and the output name there.
    const target: string = plan.targetContainer;
    if (!isSplitMergeTarget(target)) throw new AppError("PROCESSING_FAILED");

    const produced = await this.mergeSplit({
      videoPath: sources.video.filePath,
      audioPath: sources.audio.filePath,
      workDir,
      target,
      timeoutMs: this.stageTimeLimits.processingMs,
      maxOutputBytes: this.genericLimits.maxFileSizeBytes,
      signal,
    });

    // The delivered artifact must be the merge's own output: the planned
    // extension, and never one of the two halves handed back as if merged.
    if (!produced.endsWith(`.${target}`)) throw new AppError("PROCESSING_FAILED");
    if (produced === sources.video.filePath || produced === sources.audio.filePath) {
      throw new AppError("PROCESSING_FAILED");
    }
    return produced;
  }

  /**
   * HLS-6: executes a `clear-hls-remux` plan — HLS-4's explicit ffprobe, fixed
   * stream-copy remux and output validation, over the EXACT artifact HLS-3
   * committed. Reached only after `beginProcessing()` committed, exactly like
   * the one-input and two-input paths.
   *
   * Every argument is bound here and nowhere else: the acquired artifact
   * verbatim (never a path rebuilt from a user value, and never re-analyzed in
   * between), this job's server-owned workDir, the same processing stage budget
   * (`processingMs`) the other paths use, and ONE normal product ceiling for the
   * delivered artifact.
   *
   * `convertMedia` and `mergeSplitMedia` are unreachable from here: neither is
   * named on this path, and the plan type could not be handed to either.
   */
  private async executeClearHlsPlan(
    plan: ClearHlsExecutionPlan,
    source: ClearHlsAcquiredMedia,
    workDir: string,
    signal: AbortSignal,
  ): Promise<string> {
    const produced = await this.processClearHls({
      source,
      workDir,
      timeoutMs: this.stageTimeLimits.processingMs,
      maxOutputBytes: this.genericLimits.maxFileSizeBytes,
      signal,
      // A proof-admitted rendition's output requirement — its rung and the
      // existing duration limit — re-established by HLS-4 from the produced
      // output itself (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-
      // IMPLEMENTATION-001). Absent for every declared-audio rendition.
      ...(plan.source.outputRequirement === undefined
        ? {}
        : { outputRequirement: plan.source.outputRequirement }),
    });

    // The delivered artifact must be the remux's OWN output. Read through
    // `unknown` rather than trusted by type: this is a module boundary, and an
    // injected or alternate implementation handing the acquired aggregate back
    // as if it had been processed is exactly the failure this refuses.
    const container: unknown = (produced as { container?: unknown } | null)?.container;
    if (container !== plan.targetContainer) throw new AppError("PROCESSING_FAILED");

    const filePath: unknown = (produced as { filePath?: unknown } | null)?.filePath;
    if (typeof filePath !== "string" || filePath.length === 0) {
      throw new AppError("PROCESSING_FAILED");
    }
    if (filePath === source.filePath) throw new AppError("PROCESSING_FAILED");
    if (!filePath.endsWith(`.${plan.targetContainer}`)) throw new AppError("PROCESSING_FAILED");
    return filePath;
  }

  /**
   * HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001: executes a
   * `clear-hls-separate-audio-remux` plan — the shared timestamp-aware
   * stream-copy merge of the two acquired halves into MP4, over the EXACT
   * acquisition result. Reached only after `beginProcessing()` committed, with
   * the same processing stage budget (`processingMs`) and ONE product ceiling
   * every other path uses.
   *
   * The delivered artifact must be the merge's OWN MP4: never either half
   * handed back as if it had been merged.
   */
  private async executeSeparateHlsPlan(
    plan: ClearHlsSeparateAudioExecutionPlan,
    source: ClearHlsSeparateAudioAcquired,
    workDir: string,
    signal: AbortSignal,
  ): Promise<string> {
    const produced = await this.processSeparateHls({
      source,
      workDir,
      timeoutMs: this.stageTimeLimits.processingMs,
      maxOutputBytes: this.genericLimits.maxFileSizeBytes,
      signal,
    });

    const container: unknown = (produced as { container?: unknown } | null)?.container;
    if (container !== plan.targetContainer) throw new AppError("PROCESSING_FAILED");
    const filePath: unknown = (produced as { filePath?: unknown } | null)?.filePath;
    if (typeof filePath !== "string" || filePath.length === 0) {
      throw new AppError("PROCESSING_FAILED");
    }
    if (filePath === source.video.filePath || filePath === source.audio.filePath) {
      throw new AppError("PROCESSING_FAILED");
    }
    if (!filePath.endsWith(`.${plan.targetContainer}`)) throw new AppError("PROCESSING_FAILED");
    return filePath;
  }

  /**
   * §9 + §10: executes exactly the derived plan. `plan.targetContainer` is a
   * closed union, so no user-supplied string ever becomes an FFmpeg target,
   * an output extension, or a path segment.
   *
   * SPLIT-04: single-source plans only. A `merge-split` plan is not a member
   * of `SingleSourceExecutionPlan`, so it can never be "processed" here as a
   * one-input conversion of one half.
   */
  private async executePlan(
    plan: SingleSourceExecutionPlan,
    original: OriginalDownloadResult,
    workDir: string,
    signal: AbortSignal,
  ): Promise<string> {
    const operation =
      plan.strategy === "direct" ? plan.direct.operation : plan.generic.operation;
    const targetContainer = executionPlanTargetContainer(plan);

    if (operation === "keep-original") {
      if (original.container !== targetContainer) {
        throw new AppError("FORMAT_UNAVAILABLE");
      }
      return original.filePath;
    }

    // Every processing operation across both strategies targets exactly one of
    // these four. Checked rather than cast: `targetContainer` is widened by the
    // union of two plan types, and a silent cast here would be the one place a
    // container outside `convertMedia`'s closed vocabulary could reach FFmpeg.
    if (
      targetContainer !== "mp4" &&
      targetContainer !== "webm" &&
      targetContainer !== "mp3" &&
      targetContainer !== "m4a"
    ) {
      throw new AppError("PROCESSING_FAILED");
    }
    const target = targetContainer;
    const produced = await this.processLocally({
      inputPath: original.filePath,
      workDir,
      target,
      timeoutMs: this.stageTimeLimits.processingMs,
      signal,
    });

    if (!produced.endsWith(`.${target}`)) {
      throw new AppError("PROCESSING_FAILED");
    }
    return produced;
  }

  /**
   * §21: coalesces download progress into at most one durable write per
   * PROGRESS_THROTTLE_MS. Once the store reports a terminal or conflicting
   * state, progress stops permanently and the active execution is aborted, so
   * a late event can never overwrite a terminal durable state.
   */
  private makeProgressReporter(jobId: string) {
    let lastProgressAt: number | null = null;
    let halted = false;

    return (p: {
      progress: number | null;
      downloadedBytes?: number | null;
      totalBytes?: number | null;
      speed?: number | null;
      eta?: number | null;
      stage?: string;
    }) => {
      if (halted) return;
      try {
        const now = this.getClock();
        const isFinal = p.progress === 100;
        if (!isFinal && lastProgressAt !== null && now - lastProgressAt < PROGRESS_THROTTLE_MS) {
          return;
        }
        lastProgressAt = now;

        const upRes = this.store.updateExecutionProgress(jobId, "downloading", {
          progress: p.progress != null && Number.isFinite(p.progress) ? p.progress : null,
          downloadedBytes: finiteInt(p.downloadedBytes),
          totalBytes: finiteInt(p.totalBytes),
          speed: finiteNonNegative(p.speed),
          eta: finiteNonNegative(p.eta),
          stageLabel: sanitizeForDurableState(p.stage || "Downloading", 255) || "Downloading",
        });

        if (upRes.type !== "updated") {
          halted = true;
          this.activeControllers.get(jobId)?.abort(new AppError("PROCESSING_FAILED"));
        }
      } catch {
        halted = true;
        this.activeControllers.get(jobId)?.abort(new AppError("PROCESSING_FAILED"));
      }
    };
  }

  /**
   * LD-2a: the stage-boundary half of the execution-lifetime bound; the
   * backstop timer is the other. `job` is the job as claimed, so its
   * `expiresAt` is the execution deadline, `claimed + L`. Running past it is a
   * TIMEOUT, never EXPIRED: no completed file has expired, and the failure
   * stage still comes from the durable status the job leaves.
   */
  private checkExecutionLifetime(job: DurableWorkerJob) {
    if (this.getClock() >= job.expiresAt) {
      throw new AppError("TIMEOUT");
    }
  }

  /**
   * LD-2a: arms the ONE execution-lifetime backstop of one execution.
   *
   * The deadline is the claimed job's durable `expiresAt` — `claimed + L`,
   * written by the claim itself — never a fresh full-length timeout from now,
   * and nothing renews it: progress, stage transitions and retries never reach
   * it. Every stage honours its own shorter bound, so the backstop fires only
   * if one does not: a hung probe, a hung lookup, an upload that never ends.
   *
   * Firing marks this execution's signal and aborts its EXISTING controller —
   * the abort a cancellation sends — so process-group termination, child
   * cleanup and work-directory removal are the paths every abort already uses.
   * It writes no durable state: `execute()`'s catch classifies the abort as
   * TIMEOUT, below cancellation and shutdown. A signal already aborted for
   * another cause is left alone.
   *
   * Since LD-2b an upload in flight observes the abort too: the upload stage
   * follows this signal, tears down its request and deletes the attempted key.
   * The upload stage's own deadline is capped at this same instant, and the
   * ready commit still requires the lifetime to be running.
   *
   * The timer is unref'd, because the execution's own work holds the event
   * loop, and `dispose()` (idempotent) clears it for good. The delay is
   * clamped into the platform timer range; `L` is far below the limit, so the
   * clamp can only ever make the backstop fire early, never keep it from firing.
   */
  private armExecutionLifetimeBackstop(
    deadlineMs: number,
    controller: AbortController,
  ): { dispose(): void } {
    let disposed = false;
    const delayMs = Math.min(Math.max(deadlineMs - this.getClock(), 0), MAX_TIMER_DELAY_MS);
    const handle = this.backstopTimers.setTimeoutFn(() => {
      if (disposed || controller.signal.aborted) return;
      LIFETIME_ABORTED_SIGNALS.add(controller.signal);
      controller.abort(new AppError("TIMEOUT"));
    }, delayMs);
    handle.unref?.();
    return {
      dispose: () => {
        if (disposed) return;
        disposed = true;
        this.backstopTimers.clearTimeoutFn(handle);
      },
    };
  }

  private checkCancelled(signal: AbortSignal) {
    if (signal.aborted) {
      throw new AppError("PROCESSING_FAILED", "Job cancelled");
    }
  }

  private async cleanup(workDir: string) {
    try {
      await removeJobDir(workDir);
    } catch {
      /* cleanup is best effort and must never mask the terminal state */
    }
  }
}

/**
 * True when a `genericLimits` value carries anything besides the byte ceiling —
 * in practice a time limit, in the pre-LD-1 shape (`downloadTimeoutSeconds`) or
 * the yt-dlp seam's own (`downloadTimeLimitMs`).
 */
function carriesTimeLimit(limits: object): boolean {
  return Reflect.ownKeys(limits).some((key) => key !== "maxFileSizeBytes");
}

/**
 * LD-2b: closes an upload's source file and waits until its descriptor is
 * released. A stream the upload read to its end has already closed; any other
 * — aborted mid-file, failed, or never read at all — is destroyed here.
 */
async function closeUploadSource(stream: ReadStream): Promise<void> {
  if (stream.closed) return;
  await new Promise<void>((resolve) => {
    stream.once("close", () => resolve());
    stream.destroy();
  });
}

function finiteInt(value: number | null | undefined): number | null {
  return value != null && Number.isInteger(value) && value >= 0 ? value : null;
}

function finiteNonNegative(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * SPLIT-04: the production capacity reader — the bytes an unprivileged process
 * may still allocate (`bavail`, not `bfree`) on the filesystem holding
 * `workDir`, via Node's `statfs`.
 *
 * Read as bigint so a very large filesystem cannot lose precision. A value
 * beyond MAX_SAFE_INTEGER is clamped DOWN to it; that can never turn an
 * insufficient filesystem into a sufficient one, because every requirement the
 * gate compares it with is itself a safe integer.
 */
export async function availableBytesOnWorkDirFilesystem(workDir: string): Promise<number> {
  const fs = await statfs(workDir, { bigint: true });
  const bytes = fs.bavail * fs.bsize;
  return bytes > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(bytes);
}

/** True when `value` is one of SPLIT-02's closed merge targets. */
function isSplitMergeTarget(value: string): value is SplitMergeTarget {
  return (SPLIT_MERGE_TARGETS as readonly string[]).includes(value);
}

/**
 * SPLIT-04: a single-source acquisition must hand back ONE local file path.
 *
 * Every real single-source downloader already does; this only makes a result
 * of another shape — a split pair's `{video, audio, totalFileSize}` included —
 * fail closed at the boundary instead of reaching processing as `undefined`.
 */
function assertSingleOriginal(raw: OriginalDownloadResult): OriginalDownloadResult {
  const filePath: unknown = (raw as { filePath?: unknown } | null)?.filePath;
  if (typeof filePath !== "string" || filePath.length === 0) {
    throw new AppError("PROCESSING_FAILED");
  }
  return raw;
}

/**
 * HLS-6: the executor's own proof that clear-HLS acquisition handed back what
 * an acquired aggregate must be — an MPEG-TS one, or since HLS v2 an fMP4 one.
 *
 * HLS-3 already guarantees every property below, and HLS-4 re-validates the
 * same artifact far more strictly before it goes anywhere near a subprocess.
 * This is neither of those: it is the module boundary, where an injected or
 * alternate implementation is not trusted merely because the production one is
 * correct.
 *
 * The SAME OBJECT is returned, never a rebuilt copy. HLS-4's independent
 * validation is defence in depth precisely because it re-reads what acquisition
 * committed; handing it a reconstruction here would quietly remove that.
 */
function assertAcquiredClearHlsMedia(raw: ClearHlsAcquiredMedia): ClearHlsAcquiredMedia {
  const candidate = raw as { filePath?: unknown; segmentType?: unknown; fileSize?: unknown } | null;
  if (typeof candidate !== "object" || candidate === null) {
    throw new AppError("PROCESSING_FAILED");
  }
  // An aggregate of one of the two approved families, stated as such.
  // Anything else must never be allowed to continue as if it were one.
  if (candidate.segmentType !== "mpegts" && candidate.segmentType !== "fmp4") {
    throw new AppError("PROCESSING_FAILED");
  }
  if (typeof candidate.filePath !== "string" || candidate.filePath.length === 0) {
    throw new AppError("PROCESSING_FAILED");
  }
  const fileSize = candidate.fileSize;
  if (typeof fileSize !== "number" || !Number.isSafeInteger(fileSize) || fileSize <= 0) {
    throw new AppError("PROCESSING_FAILED");
  }
  return raw;
}

/**
 * HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001: the executor's own proof that
 * a separate-audio acquisition handed back two fMP4 halves and their exact
 * combined size, within the ONE product budget.
 *
 * The orchestration seam and the merge seam re-prove all of it far more
 * strictly; this is the module boundary, where an injected implementation is
 * not trusted merely because the production one is correct. The SAME object is
 * returned, so the merge seam still validates exactly what acquisition
 * committed. A total over the budget is `TOO_LARGE`, as the split boundary
 * classifies the same condition.
 */
function assertAcquiredSeparateHlsMedia(
  raw: ClearHlsSeparateAudioAcquired,
  maxFileSizeBytes: number,
): ClearHlsSeparateAudioAcquired {
  const candidate = raw as { video?: unknown; audio?: unknown; totalFileSize?: unknown } | null;
  if (typeof candidate !== "object" || candidate === null) throw new AppError("PROCESSING_FAILED");
  const half = (value: unknown): { filePath: string; fileSize: number } => {
    const entry = value as { filePath?: unknown; segmentType?: unknown; fileSize?: unknown } | null;
    if (typeof entry !== "object" || entry === null) throw new AppError("PROCESSING_FAILED");
    if (entry.segmentType !== "fmp4") throw new AppError("PROCESSING_FAILED");
    if (typeof entry.filePath !== "string" || entry.filePath.length === 0) {
      throw new AppError("PROCESSING_FAILED");
    }
    const size = entry.fileSize;
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0) {
      throw new AppError("PROCESSING_FAILED");
    }
    return { filePath: entry.filePath, fileSize: size };
  };
  const video = half(candidate.video);
  const audio = half(candidate.audio);
  if (video.filePath === audio.filePath) throw new AppError("PROCESSING_FAILED");
  const sum = video.fileSize + audio.fileSize;
  if (!Number.isSafeInteger(sum) || candidate.totalFileSize !== sum) throw new AppError("PROCESSING_FAILED");
  if (sum > maxFileSizeBytes) throw new AppError("TOO_LARGE");
  return raw;
}

const SplitSourceArtifactSchema = z
  .object({
    filePath: z.string().min(1),
    container: z.string().min(1),
    fileSize: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

const SplitSourcesDownloadSchema = z
  .object({
    video: SplitSourceArtifactSchema,
    audio: SplitSourceArtifactSchema,
    totalFileSize: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

/**
 * SPLIT-04: the executor's own proof that a split acquisition returned what a
 * pair acquisition must return.
 *
 * SPLIT-03's primitive already guarantees every property below. They are
 * re-proven because this is a module boundary: the executor does not trust an
 * injected or alternate implementation merely because the production one is
 * correct, and malformed data is refused, never interpreted charitably.
 *
 *   - a structurally broken result (a missing half, an empty path, a
 *     non-integer size, a total that is not the exact safe sum of the halves,
 *     one file named twice) is PROCESSING_FAILED — SPLIT-03's own convention
 *     for an acquired artifact that is not what it should be;
 *   - a half whose container is not the one the pair approved is
 *     FORMAT_UNAVAILABLE — the executor's existing convention at this exact
 *     boundary (see `executePlan`'s keep-original check): the acquired media is
 *     not the approved rendition, and substituting it is what §17 forbids;
 *   - a total over the one combined byte budget is TOO_LARGE, as SPLIT-03
 *     classifies the same condition.
 *
 * Nothing here is persisted, and no path appears in any error.
 */
function assertSplitSources(
  plan: GenericSplitExecutionPlan,
  raw: unknown,
  maxFileSizeBytes: number,
): GenericSplitSourcesDownload {
  const parsed = SplitSourcesDownloadSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("PROCESSING_FAILED");
  const { video, audio, totalFileSize } = parsed.data;

  if (video.container !== plan.pair.video.container) throw new AppError("FORMAT_UNAVAILABLE");
  if (audio.container !== plan.pair.audio.container) throw new AppError("FORMAT_UNAVAILABLE");

  if (video.filePath === audio.filePath) throw new AppError("PROCESSING_FAILED");

  const sum = video.fileSize + audio.fileSize;
  if (!Number.isSafeInteger(sum) || totalFileSize !== sum) {
    throw new AppError("PROCESSING_FAILED");
  }
  if (totalFileSize > maxFileSizeBytes) throw new AppError("TOO_LARGE");

  return parsed.data;
}
