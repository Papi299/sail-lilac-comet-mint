import { createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { extractDomain } from "@/lib/validation/url";
import { disposeHttpBody, safeGet, safeHead } from "@/lib/security/safe-http.server";
import {
  buildPresets,
  mimeForContainer,
  normalizeCodec,
  resolutionFromHeight,
} from "@/services/extractors/normalize";
import type {
  DownloadContext,
  DownloadFormatRequest,
  DownloadResult,
  MediaExtractor,
} from "@/services/extractors/types";
import { convertMedia, ffmpegAvailable } from "@/services/processing/ffmpeg.server";
import {
  observeAcquisitionSettlement,
  reportActivity,
  type AcquisitionActivitySink,
} from "@/services/downloads/acquisition-activity";
import { httpStatusCause, withAcquisitionFailureCause } from "@/services/downloads/acquisition-failure-cause";
import type { NormalizedFormat, QualityPreset, VideoMetadata } from "@/types/media";

const MEDIA_EXT = new Set([
  "mp4",
  "webm",
  "mkv",
  "mov",
  "m4v",
  "avi",
  "ogv",
  "m4a",
  "mp3",
  "ogg",
  "wav",
  "aac",
  "flac",
  "opus",
]);

function extensionFromUrl(url: string): string | null {
  try {
    const path = new URL(url).pathname;
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    return MEDIA_EXT.has(ext) ? ext : null;
  } catch {
    return null;
  }
}

const MEDIA_TYPES = /^(video|audio)\//;

export const directExtractor: MediaExtractor = {
  id: "direct",
  name: "Direct media",
  canHandle(url: string) {
    return Boolean(extensionFromUrl(url));
  },
  async getMetadata(url: string) {
    return _probeDirect(url);
  },
  async getFormats(url: string) {
    const meta = await _probeDirect(url);
    return meta.formats;
  },
  async download(url, format, ctx) {
    return downloadDirect(url, format, ctx);
  },
};

/**
 * Worker-side probe. Identical to the application probe except that:
 *
 * - an SSRF refusal during the optional HEAD is NOT swallowed: for Worker
 *   analysis, a redirect into a private address space is a hard rejection, not
 *   a missing content-length. Ordinary HEAD failures stay optional.
 * - a preset publishes the source's size only when the Worker fulfils it with
 *   the original bytes (`withWorkerPresetSizes`).
 */
export async function probeDirectWorker(url: string, signal?: AbortSignal): Promise<VideoMetadata> {
  return withWorkerPresetSizes(
    await _probeDirect(url, signal, { rejectUnsafeHeadRedirects: true }),
  );
}

/**
 * DIRECT-PRESET-FILESIZE-PROVENANCE-001: `direct-original.fileSize` is the
 * source's HEAD `Content-Length`, and it stays that. A preset may repeat it
 * only when the Worker fulfils the preset by returning those ORIGINAL bytes.
 * Every other preset publishes `null`: a converted or extracted artifact's size
 * is unknown until processing completes, and nothing here estimates it.
 *
 * Worker-only, because the rule mirrors the Worker's planner. The application's
 * own `downloadDirect` fulfils presets by different rules and keeps the sizes
 * `_probeDirect` gives it.
 */
function withWorkerPresetSizes(meta: VideoMetadata): VideoMetadata {
  const original = meta.formats.find((f) => f.id === "direct-original");
  return {
    ...meta,
    presets: meta.presets.map((preset) => ({
      ...preset,
      fileSize: original && keepsOriginalBytes(original, preset) ? original.fileSize : null,
    })),
  };
}

/**
 * True only where `deriveDirectExecutionPlan` (src/worker/execution/format-plan.ts)
 * plans `keep-original`. Mirrored rather than imported, so this service module
 * never depends on Worker execution; the Worker direct-analysis suite holds the
 * two together for every preset the probe can advertise.
 */
function keepsOriginalBytes(original: NormalizedFormat, preset: QualityPreset): boolean {
  // Always `extract-mp3`, even from an MP3 source.
  if (preset.id === "preset:mp3") return false;
  // `extract-m4a` from a video source; kept only when the source is already
  // audio-only and its container is advertised unchanged.
  if (preset.id === "preset:audio") {
    return !original.hasVideo && !preset.hasVideo && preset.container === original.container;
  }
  // Video presets are kept only in the source's own container, otherwise `convert`.
  return original.hasVideo && preset.hasVideo && preset.container === original.container;
}

async function _probeDirect(
  url: string,
  signal?: AbortSignal,
  opts?: { rejectUnsafeHeadRedirects?: boolean },
): Promise<VideoMetadata> {
  const ext = extensionFromUrl(url) || "mp4";
  let contentLength: number | null = null;
  let contentType: string | null = null;
  try {
    const head = await safeHead(url, { timeoutMs: Math.min(config.analysisTimeoutMs, 20_000), signal });
    contentLength = parseLen(headerString(head.headers["content-length"]));
    contentType = headerString(head.headers["content-type"]);
  } catch (err) {
    if (signal?.aborted) {
      signal.throwIfAborted();
    }
    if (
      opts?.rejectUnsafeHeadRedirects &&
      err instanceof AppError &&
      err.code === "INVALID_URL"
    ) {
      throw err;
    }
    // HEAD is optional; do not fetch the body during analyze, and never
    // pass a remote URL to FFmpeg.
  }

  const type = (contentType || "").toLowerCase();
  const hasVideo = !["mp3", "m4a", "aac", "wav", "ogg", "flac", "opus"].includes(ext) && !type.startsWith("audio/");
  const hasAudio = true;
  const format: NormalizedFormat = {
    id: "direct-original",
    resolution: hasVideo ? resolutionFromHeight(null) : "audio",
    width: null,
    height: null,
    fps: null,
    container: ext,
    videoCodec: hasVideo ? normalizeCodec(null) : null,
    audioCodec: hasAudio ? normalizeCodec(null) : null,
    bitrate: null,
    fileSize: contentLength,
    hasVideo,
    hasAudio,
    formatNote: contentType,
  };

  const mp3 = await ffmpegAvailable(signal);
  const title = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || "Video");
  return {
    title: title.replace(/\.[a-z0-9]+$/i, "") || "Video",
    thumbnail: null,
    duration: null,
    source: extractDomain(url),
    extractor: "direct",
    webpageUrl: url,
    formats: [format],
    presets: buildPresets([format], { mp3, ffmpeg: mp3 }),
    capabilities: { mp3, merge: mp3 },
  };
}

/** The Worker entry's context: the shared `DownloadContext` plus its acquisition limit. */
export type DirectWorkerDownloadContext = DownloadContext & {
  /** The Worker's ONE absolute acquisition deadline (`DOWNLOAD_TIME_LIMIT`), in milliseconds. */
  readonly downloadTimeLimitMs: number;
  /** Observation only (LD-3a): reported to, never consulted. */
  readonly activity?: AcquisitionActivitySink;
};

/**
 * §5: Worker-safe original-media download primitive.
 *
 * Downloads the ORIGINAL direct media byte stream over the existing hardened,
 * SSRF-pinned `safeGet` path and returns the local artifact plus the trusted
 * source-derived metadata. It deliberately accepts NO formatId and NO
 * preferredContainer, and it never runs FFmpeg or any conversion: Worker
 * Phase-6 requires that all local processing happen strictly after the durable
 * job has transitioned into `processing`.
 *
 * VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001: the transfer is bounded by
 * `ctx.downloadTimeLimitMs`, the Worker's ONE acquisition deadline
 * (`DOWNLOAD_TIME_LIMIT`), which the executor supplies on every call. This
 * entry has no default of its own and never reads the legacy module budget: a
 * missing or malformed limit is a composition fault and fails closed before
 * any request.
 */
export function downloadDirectOriginalWorker(
  url: string,
  ctx: DirectWorkerDownloadContext,
): Promise<{ filePath: string; container: string; mime: string; fileSize: number }> {
  return observeAcquisitionSettlement(
    ctx.activity,
    () => ctx.signal?.aborted === true,
    () => acquireDirectOriginal(url, ctx),
  );
}

async function acquireDirectOriginal(
  url: string,
  ctx: DirectWorkerDownloadContext,
): Promise<{ filePath: string; container: string; mime: string; fileSize: number }> {
  const timeLimitMs: unknown = (ctx as { downloadTimeLimitMs?: unknown }).downloadTimeLimitMs;
  if (typeof timeLimitMs !== "number" || !Number.isSafeInteger(timeLimitMs) || timeLimitMs <= 0) {
    throw new AppError("PROCESSING_FAILED");
  }
  const ext = extensionFromUrl(url) || "bin";
  const dest = join(ctx.workDir, `source.${ext}`);
  await streamDownload(url, dest, ctx, timeLimitMs, ctx.activity);
  const st = await stat(dest);
  if (st.size > config.maxFileSize) throw new AppError("TOO_LARGE");
  return {
    filePath: dest,
    container: ext,
    mime: mimeForContainer(ext),
    fileSize: st.size,
  };
}

async function downloadDirect(
  url: string,
  format: DownloadFormatRequest,
  ctx: DownloadContext,
): Promise<DownloadResult> {
  const ext = extensionFromUrl(url) || "bin";
  const dest = join(ctx.workDir, `source.${ext}`);
  // The legacy application path keeps its own module budget. The Worker never
  // reaches this function (see `downloadDirectOriginalWorker`).
  await streamDownload(url, dest, ctx, config.downloadTimeoutMs);
  const st = await stat(dest);
  if (st.size > config.maxFileSize) throw new AppError("TOO_LARGE");

  let filePath = dest;
  let container = ext;
  if (format.formatId === "preset:mp3" || format.convertMp3) {
    ctx.onProgress?.({ progress: null, stage: "converting" });
    filePath = await convertMedia({
      inputPath: dest,
      workDir: ctx.workDir,
      target: "mp3",
      timeoutMs: config.downloadTimeoutMs,
      signal: ctx.signal,
    });
    container = "mp3";
  } else if (format.preferredContainer && format.preferredContainer !== ext) {
    const target = format.preferredContainer === "webm" ? "webm" : "mp4";
    ctx.onProgress?.({ progress: null, stage: "converting" });
    filePath = await convertMedia({
      inputPath: dest,
      workDir: ctx.workDir,
      target,
      timeoutMs: config.downloadTimeoutMs,
      signal: ctx.signal,
    });
    container = target;
  }

  const outStat = await stat(filePath);
  return {
    filePath,
    container,
    mime: mimeForContainer(container),
    fileSize: outStat.size,
    quality: format.formatId.startsWith("preset:") ? format.formatId.replace("preset:", "") : "original",
  };
}

/**
 * The absolute-deadline timer seam (MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001).
 * Production uses the real `setTimeout`; tests replace it so the deadline
 * contract is proven without waiting on a wall clock.
 */
export type DirectDownloadDeadlineTimer = {
  readonly set: (onDeadline: () => void, ms: number) => unknown;
  readonly clear: (handle: unknown) => void;
};

const REAL_DEADLINE_TIMER: DirectDownloadDeadlineTimer = {
  set: (onDeadline, ms) => setTimeout(onDeadline, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

let deadlineTimer: DirectDownloadDeadlineTimer = REAL_DEADLINE_TIMER;

export function setDirectDownloadDeadlineTimerForTests(timer: DirectDownloadDeadlineTimer | null): void {
  deadlineTimer = timer ?? REAL_DEADLINE_TIMER;
}

/**
 * Direct acquisition under ONE absolute deadline of `timeLimitMs`
 * (MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001): the Worker's `DOWNLOAD_TIME_LIMIT`
 * for the Worker entry (VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001), the legacy
 * module budget for the legacy application path.
 *
 * `safeGet`'s `timeoutMs` is a socket INACTIVITY timeout: a server trickling a
 * byte just often enough never trips it, and before this deadline existed such
 * a download could hold the single-flight Worker indefinitely. The generic path
 * already shares one deadline across its whole subprocess phase; this gives
 * the direct path the same whole-transfer bound. The socket-idle timeout is the
 * same value, as it always was.
 *
 * The deadline is armed ONCE, before the request, and covers resolution,
 * redirects, headers and the entire body. Progress never re-arms it. Its timer
 * is cleared and the caller's abort listener removed on every settlement.
 *
 * One operation-owned controller carries whichever abort comes FIRST — the
 * caller's cancellation or the deadline — into the request and into the
 * pipeline, which destroys both the response body and the file stream. The
 * first cause is latched, so a cancellation stays a cancellation and an
 * expired deadline is reported as `TIMEOUT`.
 */
async function streamDownload(
  url: string,
  dest: string,
  ctx: DownloadContext,
  timeLimitMs: number,
  activity?: AcquisitionActivitySink,
) {
  const controller = new AbortController();
  let abortCause = null as "caller" | "deadline" | null;
  const abortOnce = (cause: "caller" | "deadline", reason: unknown) => {
    if (abortCause !== null) return;
    abortCause = cause;
    controller.abort(reason);
  };

  const callerSignal = ctx.signal;
  const relayCallerAbort = () => abortOnce("caller", callerSignal?.reason);
  const deadline = deadlineTimer.set(
    () => abortOnce("deadline", new AppError("TIMEOUT")),
    timeLimitMs,
  );
  reportActivity(activity, { kind: "deadline-armed", limitMs: timeLimitMs });
  reportActivity(activity, { kind: "phase-started", phase: "single" });
  if (callerSignal) {
    if (callerSignal.aborted) relayCallerAbort();
    else callerSignal.addEventListener("abort", relayCallerAbort, { once: true });
  }

  try {
    await transferDirectBody(url, dest, ctx, controller.signal, timeLimitMs, activity);
    reportActivity(activity, { kind: "phase-ended" });
  } catch (err) {
    reportActivity(activity, {
      kind: "settled",
      outcome: abortCause === "deadline" ? "deadline-exceeded" : abortCause === "caller" ? "cancelled" : "failed",
    });
    if (abortCause === "deadline") throw new AppError("TIMEOUT");
    throw err;
  } finally {
    deadlineTimer.clear(deadline);
    callerSignal?.removeEventListener("abort", relayCallerAbort);
  }
}

async function transferDirectBody(
  url: string,
  dest: string,
  ctx: DownloadContext,
  signal: AbortSignal,
  socketIdleMs: number,
  activity?: AcquisitionActivitySink,
) {
  const res = await safeGet(url, {
    signal,
    timeoutMs: socketIdleMs,
  });
  if (signal.aborted) {
    // The response arrived after the operation was already aborted.
    disposeHttpBody(res.body);
    signal.throwIfAborted();
  }
  // The private diagnostic cause (VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-
  // FAILURE-DIAGNOSTICS-001) rides beside each error, from the status number
  // alone; the codes are unchanged.
  if (res.status === 404) {
    disposeHttpBody(res.body);
    throw withAcquisitionFailureCause(new AppError("VIDEO_UNAVAILABLE"), "http_404");
  }
  if (res.status < 200 || res.status >= 300 || !res.body) {
    disposeHttpBody(res.body);
    throw withAcquisitionFailureCause(new AppError("NETWORK_ERROR"), httpStatusCause(res.status));
  }
  const type = headerString(res.headers["content-type"]) || "";
  if (type.startsWith("text/html")) {
    disposeHttpBody(res.body);
    throw new AppError("EXTRACTION_FAILED");
  }
  const total = parseLen(headerString(res.headers["content-length"]));
  let downloaded = 0;
  const started = Date.now();
  const nodeReadable = res.body as Readable;
  nodeReadable.on("data", (chunk: Buffer | string) => {
    const length = typeof chunk === "string" ? Buffer.byteLength(chunk) : chunk.length;
    downloaded += length;
    if (downloaded > config.maxFileSize) {
      nodeReadable.destroy(new AppError("TOO_LARGE"));
      return;
    }
    // Only bytes that passed the ceiling, counted as they arrive: the in-process
    // transport count, and independent of the size check above.
    reportActivity(activity, { kind: "bytes", totalBytes: downloaded, evidence: "transport" });
    const elapsed = (Date.now() - started) / 1000;
    const speed = elapsed > 0 ? downloaded / elapsed : null;
    const progress = total ? Math.min(99, Math.round((downloaded / total) * 100)) : null;
    const eta = speed && total ? Math.max(0, (total - downloaded) / speed) : null;
    ctx.onProgress?.({
      progress,
      downloadedBytes: downloaded,
      totalBytes: total,
      speed,
      eta,
      stage: "downloading",
    });
  });
  // MEDIA-EXECUTION-FAILURE-CLASSIFICATION-001: once the response has begun, a
  // transport failure — a reset, or the source closing before the body is
  // complete — reaches here from Node as a raw error ("aborted" / ECONNRESET).
  // That is the SOURCE failing, not local work, so it is NETWORK_ERROR, and its
  // text is dropped. The side that failed FIRST decides: once either fails,
  // `pipeline` destroys the other, so a later error on the response says
  // nothing about the cause. Both listeners are attached before `pipeline`
  // attaches its own, so they observe that order. A failure of the local file
  // stream stays unclassified — an internal failure, as before — and an
  // AppError (the size ceiling above) or an abort propagates unchanged.
  const sink = createWriteStream(dest);
  let firstFailure: "source" | "sink" | null = null;
  nodeReadable.on("error", () => {
    firstFailure ??= "source";
  });
  sink.on("error", () => {
    firstFailure ??= "sink";
  });
  try {
    // `signal` destroys the body AND the file stream on abort, whichever of the
    // caller's cancellation or the absolute deadline fired first.
    await pipeline(nodeReadable, sink, { signal });
  } catch (err) {
    if (err instanceof AppError || signal.aborted) throw err;
    // The local file stream failed FIRST: still unclassified here, exactly as
    // before, but its private diagnostic cause is local I/O.
    if (firstFailure === "sink") throw withAcquisitionFailureCause(err, "local_io");
    if (firstFailure !== "source") throw err;
    throw new AppError("NETWORK_ERROR");
  }
}

function headerString(value: string | string[] | undefined): string | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function parseLen(value: string | null): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function looksLikeDirectMedia(url: string): boolean {
  return Boolean(extensionFromUrl(url));
}

export { MEDIA_TYPES };
