import { stat as fsStat, readdir as fsReaddir, lstat as fsLstat, realpath as fsRealpath } from "node:fs/promises";
import { isAbsolute, join, resolve, dirname, basename } from "node:path";
import { AppError } from "../../lib/errors.ts";
import { assertSafeUrl } from "../../lib/security/ssrf.server.ts";
import {
  ProcessOutputLimitError,
  runProcess,
  type RunResult,
} from "../../services/processing/process-runner.server.ts";
import {
  observeAcquisitionSettlement,
  reportActivity,
  type AcquisitionActivityOutcome,
  type AcquisitionActivityPhase,
  type AcquisitionActivitySink,
} from "../../services/downloads/acquisition-activity.ts";
import {
  httpStatusCause,
  withAcquisitionFailureCause,
  type AcquisitionFailureCause,
} from "../../services/downloads/acquisition-failure-cause.ts";
import {
  YTDLP_PROBE_TIMEOUT_MS,
  YTDLP_RUNTIME,
  buildYtdlpEnvironment,
  probeYtdlpRuntime,
  ytdlpPolicyArgs,
  type YtdlpProbeOptions,
  type YtdlpRuntimeStatus,
} from "../runtime/ytdlp-runtime.server.ts";
import {
  buildGenericFormatSelector,
  genericAcquisitionLayout,
  type GenericAcquisitionLayout,
  type GenericSourceSelection,
} from "./generic-source.ts";
import {
  GenericExecutionPlanSchema,
  type GenericSingleSourceExecutionPlan,
  type GenericSplitExecutionPlan,
} from "./format-plan.ts";

/**
 * Worker-owned GENERIC ORIGINAL ACQUISITION (Phase 10C3 §20), and — since
 * SPLIT-03 — the DUAL-SOURCE acquisition of one approved split pair.
 *
 * Two primitives, deliberately distinct in contract and in type:
 *
 *   `downloadGenericOriginal`      one single-source plan -> exactly ONE local
 *                                  original source artifact;
 *   `downloadGenericSplitSources`  one `merge-split` plan -> exactly TWO local
 *                                  source artifacts, the pair's video-only and
 *                                  audio-only members, acquired SEQUENTIALLY
 *                                  as two independent single-source runs under
 *                                  one deadline and one combined byte budget.
 *
 * Both are the network half of generic execution and nothing else. The split
 * merge itself is SPLIT-02's `mergeSplitMedia`, which only the executor may
 * reach, after `beginProcessing()` commits — never this module.
 *
 * ─── The lifecycle boundary this module protects ────────────────────────────
 *
 *     downloading = network acquisition ONLY
 *     processing  = Worker-owned local FFmpeg ONLY
 *
 * Everything in this file exists to keep yt-dlp from performing local media
 * work while the durable job still says `downloading`. That is enforced by five
 * independent mechanisms, no one of which is trusted alone (§24):
 *
 *   1. `--downloader=native`, inherited from the closed base policy, so a
 *      progressive source uses `HttpFD` and a segmented-DASH source uses
 *      `DashSegmentsFD` with NO fragment delegate (the pinned runtime maps its
 *      `dash_frag_urls` lookup to nothing under `native`);
 *   2. ONE approved source PER SUBPROCESS, on a protocol from the closed
 *      `GENERIC_SOURCE_PROTOCOLS` vocabulary — a split pair is two runs, never
 *      one `+`-joined selection — so no HLS or other delegating downloader is
 *      reachable and no merge is possible;
 *   3. a PATH that resolves nothing, so `ffmpeg`/`ffprobe` cannot be found by
 *      bare name;
 *   4. `--ffmpeg-location` pointed at a fixed nonexistent path, which makes the
 *      pinned release treat FFmpeg as unavailable outright;
 *   5. `--fixup=never`, so no post-download media repair is attempted even if
 *      something were available. For a segmented source this is load-bearing,
 *      not defence in depth: the pinned runtime marks every MPD-derived format
 *      `is_dash_periods`, and its default fixup would run
 *      `FFmpegFixupDuplicateMoovPP` (and `FFmpegFixupM4aPP` for DASH m4a) on
 *      every such download.
 *
 * GENERIC-SEGMENTED-DASH-EXECUTION-001: a segmented source is acquired ONLY as
 * one half of a split pair (the plan schema refuses it anywhere else), so the
 * fragmented artifact `DashSegmentsFD` leaves is always rewritten and validated
 * by the Worker's own merge after `beginProcessing()` — never delivered as is.
 *
 * ─── What this module must never do ─────────────────────────────────────────
 *
 * No FFmpeg work, no transcode, no remux, no stream merge, no audio extraction,
 * no format re-selection, and never more than one returned file per approved
 * source. Audio extraction and MP3 transcoding — and, once integrated, the
 * split merge — are the JobExecutor's, performed with the Worker's own FFmpeg
 * strictly after `beginProcessing()` commits.
 */

// ── Bounds ───────────────────────────────────────────────────────────────────

/**
 * Hard ceiling on the acquisition subprocess's stdout.
 *
 * Far smaller than the analysis ceiling because NO document is expected. The
 * command runs with quiet mode OFF (see `ytdlpDownloadPolicyArgs`), but also
 * with `--no-progress` and `--no-warnings`, so a correct run prints only
 * yt-dlp's own handful of one-line status messages. 64 KiB bounds that with
 * wide headroom while still bounding a malfunctioning extractor tightly;
 * overflow is itself a failure.
 */
export const YTDLP_DOWNLOAD_MAX_STDOUT_BYTES = 64 * 1024;

/**
 * Hard ceiling on the acquisition subprocess's stderr.
 *
 * stderr is read only to classify a failure into a canonical code. 128 KiB
 * accommodates a multi-line traceback; overflow is itself a failure.
 */
export const YTDLP_DOWNLOAD_MAX_STDERR_BYTES = 128 * 1024;

/**
 * Polling interval for the actual-byte size guard (§31).
 *
 * The Worker runs ONE job at a time (`WORKER_MAX_CONCURRENT_JOBS = 1`), so a
 * single timer at this cadence is negligible. 150 ms bounds the overshoot past
 * the limit to roughly one interval's worth of transfer while staying far away
 * from a busy loop.
 */
export const YTDLP_DOWNLOAD_SIZE_POLL_MS = 150;

// ── Retry policy (VIDEOFETCH-LD3D-YTDLP-RETRY-SAFEGUARDS-001) ────────────────

/**
 * One closed, source-owned yt-dlp retry policy: the four values the
 * acquisition command passes, and nothing else. No environment variable,
 * request field or configuration can supply or widen one.
 */
export type YtdlpAcquisitionRetryPolicy = Readonly<{
  /** `--socket-timeout`: seconds one socket operation (connect, one receive) may wait for bytes. */
  socketTimeoutSeconds: number;
  /** `--retries`: the HTTP downloader's retry budget (attempts = retries + 1). */
  retries: number;
  /** `--fragment-retries`: the per-fragment budget of a segmented run. */
  fragmentRetries: number;
  /** `--extractor-retries`: the budget of an extractor's own known-error retries. */
  extractorRetries: number;
}>;

/**
 * The ONLY two retry policies an acquisition can run under.
 *
 * What the pinned yt-dlp 2026.08.19 does with them, read out of its source
 * (`utils/_utils.py` `RetryManager`, `downloader/http.py`,
 * `downloader/fragment.py`, `downloader/common.py`):
 *
 *   - a budget of N retries is N + 1 attempts; there is no sleep between them
 *     (`--retry-sleep` is never passed, and the pinned default is none), and
 *     the release honours no server-requested retry delay;
 *   - PROGRESSIVE: `HttpFD` holds ONE `--retries` budget for the WHOLE file.
 *     Bytes received never refund an attempt. A transport error, a read that
 *     waits longer than `--socket-timeout` for a byte, an HTTP 5xx or a short
 *     body each spend one, and the retry resumes with `Range` from the
 *     `.part`'s size (a server ignoring `Range` restarts the file from 0);
 *   - SEGMENTED: every FRAGMENT gets its own `--fragment-retries` budget,
 *     spent only by an HTTP error (in practice a 4xx) escaping the fragment's
 *     inner HTTP downloader, and every fragment ATTEMPT gets a fresh
 *     `--retries` budget inside that downloader for transport errors and 5xx.
 *     A fragment that exhausts either is fatal: `--abort-on-unavailable-fragments`
 *     ends the run, which exits non-zero;
 *   - `--extractor-retries` is spent only by the extractors that use the
 *     pinned `InfoExtractor.RetryManager` (the generic extractor does not).
 *
 * Every retry runs INSIDE the yt-dlp subprocess, so none of them can reach
 * past this module's boundaries: the subprocess shares the acquisition's ONE
 * absolute deadline (the runner's budget is what is left of it, and the
 * runner SIGKILLs the whole process group when it passes or the operation
 * aborts), the actual-byte guard reads the real files whatever yt-dlp is
 * doing, and a zero exit is still only yt-dlp's opinion. The Worker itself
 * never retries an acquisition.
 *
 *   bounded   the policy of every acquisition no inactivity watchdog owns —
 *             Production's today, byte-for-byte the arguments this module has
 *             always passed. yt-dlp is its own stall authority: a source that
 *             sends nothing gives up after three silent attempts of 10 s.
 *             The price: the budget is one per FILE, so a source that keeps
 *             delivering but falls silent for 10 s or more three times in one
 *             file is ended too, whatever it delivered in between.
 *
 *   watched   the approved long-download policy (LD-3d), and ONLY for an
 *             acquisition the executor has attached an inactivity watchdog to.
 *             Pauses shorter than 30 s spend nothing, and twenty retries let a
 *             source that keeps making meaningful progress survive repeated
 *             silences — while the WATCHDOG, not yt-dlp's counter, decides when
 *             a source is dead: no meaningful growth for its window stops the
 *             run long before the budget (21 attempts of up to 30 s) is spent.
 *             Every count stays finite, and the absolute deadline still ends
 *             the acquisition whatever yt-dlp would still try.
 *
 * Raising the budget WITHOUT the watchdog would let a dead source hold the
 * Worker's single job slot until the absolute deadline instead of about 30 s,
 * which is why the larger budget is bound to the watchdog's presence (see
 * `selectYtdlpAcquisitionRetryPolicy`) and never to configuration.
 */
export const YTDLP_ACQUISITION_RETRY_POLICIES = Object.freeze({
  bounded: Object.freeze({ socketTimeoutSeconds: 10, retries: 2, fragmentRetries: 1, extractorRetries: 1 }),
  watched: Object.freeze({ socketTimeoutSeconds: 30, retries: 20, fragmentRetries: 3, extractorRetries: 1 }),
} as const satisfies Record<string, YtdlpAcquisitionRetryPolicy>);

export type YtdlpAcquisitionRetryPolicyName = keyof typeof YTDLP_ACQUISITION_RETRY_POLICIES;

/**
 * The retry policy ONE acquisition call runs under: `watched` only when the
 * caller supplied BOTH of an inactivity watchdog's stops — which the executor
 * does only for a filesystem-observed plan it has armed a watchdog for — and
 * `bounded` for anything less, fail-closed. Read once per call, so both halves
 * of a split pair run under the same policy.
 */
export function selectYtdlpAcquisitionRetryPolicy(
  deps: Pick<GenericDownloadDeps, "stopForInactivity" | "stopForObservationLoss">,
): YtdlpAcquisitionRetryPolicyName {
  return deps.stopForInactivity !== undefined && deps.stopForObservationLoss !== undefined ? "watched" : "bounded";
}

/** A policy count as an argument: a positive safe integer, or the command is refused. */
function retryCountArg(value: number): string {
  if (!Number.isSafeInteger(value) || value < 1) throw new AppError("PROCESSING_FAILED");
  return String(value);
}

/** Floor on the acquisition budget, mirroring the analysis floor. */
export const YTDLP_DOWNLOAD_MIN_TIMEOUT_MS = 1_000;

// ── Descendant isolation (§21) ───────────────────────────────────────────────

/**
 * PATH for the acquisition child. It resolves nothing.
 *
 * Same reasoning as the analysis PATH, and it matters MORE here: this child is
 * the one actually holding media bytes, so a discoverable `/usr/bin/ffmpeg`
 * would be a working local toolchain attached to a process running while the
 * durable job says `downloading`.
 *
 * Deliberately a nonexistent ABSOLUTE path rather than an empty string: an
 * empty PATH is interpreted by some resolvers as "use the system default"
 * (`confstr(_CS_PATH)` → `/bin:/usr/bin`), silently restoring what this removes.
 */
export const YTDLP_DOWNLOAD_PATH = "/nonexistent/videofetch-yt-dlp-no-path";

/**
 * A fixed, nonexistent location handed to `--ffmpeg-location`.
 *
 * Verified against yt-dlp 2026.08.19's `FFmpegPostProcessor._determine_executables`:
 * leaving the option UNSET is an active grant of PATH discovery
 * (`return {p: p for p in programs}`), whereas a nonexistent location warns and
 * returns an EMPTY executable map. With `_paths` empty, `_get_ffmpeg_version`
 * short-circuits to `(None, {})`, so `available` and `probe_available` are both
 * False and `FFmpegFD.available()` — which delegates straight to
 * `FFmpegPostProcessor().available` — is False too.
 *
 * A compile-time constant: never read from the request, environment or
 * configuration, so no caller and no user can point it at a real binary.
 */
export const YTDLP_DOWNLOAD_FFMPEG_LOCATION = "/nonexistent/videofetch-yt-dlp-no-ffmpeg";

/** The fixed, server-owned output template (§28). */
export const YTDLP_DOWNLOAD_OUTPUT_BASENAME = "source";

/**
 * SPLIT-03: the fixed, server-owned output basenames of a split pair's halves.
 *
 * One per ROLE, never shared, and both distinct from the single-source
 * `source`. A valid WebM pair has TWO `.webm` sources, so the extension alone
 * cannot keep the halves apart — the basename must. Like `source`, neither is
 * derived from anything upstream- or browser-controlled; the only
 * interpolation in either template remains `%(ext)s`.
 */
export const YTDLP_SPLIT_OUTPUT_BASENAMES = Object.freeze({
  video: "video-source",
  audio: "audio-source",
} as const);

/** Which half of an approved split pair one acquisition run fetches. */
export type GenericSplitRole = keyof typeof YTDLP_SPLIT_OUTPUT_BASENAMES;

/**
 * The COMPLETE environment for an acquisition subprocess.
 *
 * The Phase-10C1 closed allowlist with PATH replaced by a location that
 * resolves nothing. `HOME`/`TMPDIR`/XDG roots point at the job's own workDir, so
 * even a future release consulting them finds nothing an operator or attacker
 * placed there.
 */
export function buildYtdlpDownloadEnvironment(opts: { workDir: string }): NodeJS.ProcessEnv {
  return Object.freeze({
    ...buildYtdlpEnvironment({ workDir: opts.workDir }),
    PATH: YTDLP_DOWNLOAD_PATH,
  }) as NodeJS.ProcessEnv;
}

// ── Argument policy (§23) ────────────────────────────────────────────────────

/**
 * The acquisition-specific argument policy, applied ON TOP of the closed
 * Phase-10C1 base policy.
 *
 * Every option is verified against yt-dlp 2026.08.19's own `options.py`:
 *
 *   --no-cache-dir         `'--no-cache-dir'`      -> cachedir=False
 *   --no-quiet             `'--no-quiet'`          -> quiet=False (the release default, stated)
 *   --no-progress          `'--no-progress'`
 *   --no-warnings          `'--no-warnings'`
 *   --socket-timeout       `'--socket-timeout'`, float
 *   --retries              `'-R', '--retries'`
 *   --fragment-retries     `'--fragment-retries'`
 *   --extractor-retries    `'--extractor-retries'`
 *   --ffmpeg-location      `'--ffmpeg-location'`
 *   --fixup                `'--fixup'`, choices ('never','ignore','warn','detect_or_warn','force')
 *   --max-filesize         `'--max-filesize'`
 *   --concurrent-fragments `'-N', '--concurrent-fragments'`
 *   --no-keep-fragments    `'--no-keep-fragments'`
 *   --abort-on-unavailable-fragments
 *                          `'--abort-on-unavailable-fragments', '--no-skip-unavailable-fragments'`
 *                          -> skip_unavailable_fragments=False
 *   --no-mtime             `'--no-mtime'`
 *   --no-overwrites        `'-w', '--no-overwrites'`
 *   --format               `'-f', '--format'`
 *   --output               `'-o', '--output'`
 *
 * Deliberately ABSENT, and asserted absent by tests (§24): `-x`,
 * `--extract-audio`, `--audio-format`, `--merge-output-format`, `--remux-video`,
 * `--recode-video`, `--download-sections`, `--exec`, `--exec-before-download`,
 * `--downloader-args`, `--external-downloader`, `--external-downloader-args`,
 * every `--write-*` side file, `--load-info-json`, `--wait-for-video`, and
 * output to stdout.
 *
 * `--no-part` is deliberately NOT passed. Keeping yt-dlp's default `.part`
 * behaviour is what gives the actual-byte guard a predictable path to watch
 * while bytes are still arriving (§30).
 *
 * LD-3d: the four retry values come from ONE named policy of
 * `YTDLP_ACQUISITION_RETRY_POLICIES`, `bounded` unless the caller names
 * `watched`. Nothing else about the command depends on the policy, and no
 * other retry, sleep or resume option is ever passed: `--retry-sleep`,
 * `--file-access-retries`, `--http-chunk-size`, `--throttled-rate`, the
 * `--sleep-*` options, `--no-continue` and `--no-part` stay absent, and a
 * count is never `infinite`.
 */
export function ytdlpDownloadPolicyArgs(opts: {
  readonly formatSelector: string;
  readonly outputTemplate: string;
  readonly maxFileSizeBytes: number;
  readonly retryPolicy?: YtdlpAcquisitionRetryPolicyName;
}): readonly string[] {
  const policyName: string = opts.retryPolicy ?? "bounded";
  // A name outside the closed table (a JavaScript caller, a cast) is refused, never guessed.
  if (!Object.hasOwn(YTDLP_ACQUISITION_RETRY_POLICIES, policyName)) throw new AppError("PROCESSING_FAILED");
  const retry: YtdlpAcquisitionRetryPolicy = YTDLP_ACQUISITION_RETRY_POLICIES[policyName as YtdlpAcquisitionRetryPolicyName];
  return Object.freeze([
    // ── no filesystem residue ────────────────────────────────────────────
    "--no-cache-dir",

    // ── console streams ──────────────────────────────────────────────────
    // Quiet mode is deliberately OFF. In the pinned release `quiet` gates
    // console output and nothing else: `YoutubeDL.to_screen`, which stream the
    // screen is, and the `noprogress` default, which `--no-progress` sets
    // explicitly below. Under `--quiet` the downloader's one `--max-filesize`
    // refusal line is swallowed, and a refused download becomes
    // indistinguishable from any other run that exits 0 and leaves nothing
    // (see `isPinnedMaxFilesizeRefusal`).
    //
    // Progress and warnings stay off, so stdout carries only yt-dlp's own
    // short status lines. They are held in bounded process memory and read
    // for that one witness; stderr alone classifies a failed run. Neither
    // stream is ever logged, persisted or returned.
    "--no-quiet",
    "--no-progress",
    "--no-warnings",

    // ── bounded network behaviour (one closed retry policy, LD-3d) ───────
    `--socket-timeout=${retryCountArg(retry.socketTimeoutSeconds)}`,
    `--retries=${retryCountArg(retry.retries)}`,
    `--fragment-retries=${retryCountArg(retry.fragmentRetries)}`,
    `--extractor-retries=${retryCountArg(retry.extractorRetries)}`,

    // ── FFmpeg denial ────────────────────────────────────────────────────
    `--ffmpeg-location=${YTDLP_DOWNLOAD_FFMPEG_LOCATION}`,

    // ── postprocessing denial ────────────────────────────────────────────
    // Defence in depth beyond "FFmpeg is unavailable": this removes the fixup
    // BEHAVIOUR rather than relying on its tool being missing (§22).
    "--fixup=never",

    // ── size bound, defence in depth ─────────────────────────────────────
    // Effective only when the server declares a Content-Length: the pinned
    // `HttpFD.real_download` checks `max_filesize` inside `if data_len is not
    // None`. An unknown or decompressed length keeps streaming, which is
    // exactly why this is NOT sufficient and the actual-byte guard exists.
    // When it DOES refuse, the pinned release exits 0, and the refusal keeps
    // its TOO_LARGE meaning only through the witness
    // `isPinnedMaxFilesizeRefusal` reads from stdout. It refuses before
    // writing anything — or, when the refused response is a LATER one of the
    // same download (the next chunk of an extractor-chunked source, or a
    // resumed retry), after the earlier responses filled this run's `.part`.
    //
    // For a segmented source the pinned `FragmentFD` hands this value to each
    // FRAGMENT's own quiet `HttpFD`, so it bounds one fragment's declared
    // length — never the aggregate — and a refusal there prints no witness
    // and surfaces as a failed fragment (a non-zero exit). The segmented
    // actual-byte guard, not this option, is what bounds the whole run.
    `--max-filesize=${maxFileSizeArg(opts.maxFileSizeBytes)}`,

    // ── fragment policy ──────────────────────────────────────────────────
    // A progressive source never fragments. A segmented-DASH source does, and
    // for it all three options are load-bearing (GENERIC-SEGMENTED-DASH-
    // EXECUTION-001):
    //
    //   - ONE fragment in flight at a time, so the fragment-aware byte guard
    //     sees at most one fragment beside the aggregate, and fragment
    //     retries share this run's single deadline sequentially;
    //   - completed fragments are deleted as soon as they are appended;
    //   - a fragment that cannot be fetched ABORTS the run. The pinned
    //     default is to SKIP any fragment after the first, report
    //     "Skipping fragment", and exit 0 with media silently missing from the
    //     middle of the artifact. Here it is a failed run instead: the pinned
    //     release reports the error and exits non-zero.
    "--concurrent-fragments=1",
    "--no-keep-fragments",
    "--abort-on-unavailable-fragments",

    // ── filesystem hygiene ───────────────────────────────────────────────
    // No upstream mtime is applied, and an existing file is never
    // overwritten. LD-3d correction, from the pinned runtime: `--no-overwrites`
    // does NOT stop an existing file from being reused — given an existing
    // final file the pinned release reports it "already downloaded", fetches
    // nothing and exits 0, and its default `--continue` resumes an existing
    // `.part`. What keeps residue out is the Worker's own proof that the job
    // directory holds exactly what it expects before every child (an empty
    // directory, or a split pair's validated video half).
    "--no-mtime",
    "--no-overwrites",

    // ── the single approved source ───────────────────────────────────────
    `--format=${opts.formatSelector}`,

    // ── fixed, server-owned destination ──────────────────────────────────
    `--output=${opts.outputTemplate}`,
  ] as const);
}

/** `--max-filesize` takes a plain byte count here; no unit suffix is used. */
function maxFileSizeArg(bytes: number): string {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) {
    throw new AppError("PROCESSING_FAILED");
  }
  return String(bytes);
}

/**
 * The COMPLETE argv for one acquisition run.
 *
 * The URL is the sole free-form element and is always the final positional
 * argument, after a bare `--`. Both `optparse` and yt-dlp's own
 * `parse_known_args` override stop option processing at `--`, so a URL
 * beginning with `-` is a URL and cannot be read as an option or its value.
 */
export function buildYtdlpDownloadArgv(opts: {
  readonly validatedUrl: string;
  readonly workDir: string;
  /**
   * SPLIT-01: a SINGLE-source plan only. `merge-split` names two upstream
   * sources and has no single `source` to bind, so it is excluded by type
   * rather than by a runtime check that a future edit could drop.
   *
   * HLS-6: `clear-hls-remux` is excluded the same way, and it matters more here
   * than anywhere else — its `source` holds a SIGNED media-playlist URL, and
   * this function's whole job is to turn a source into yt-dlp argv. The
   * partition is what makes "the playlist URL can never become a subprocess
   * argument" a compile-time fact. The separate-audio operation, carrying two
   * such URLs, is excluded by the same partition.
   */
  readonly plan: GenericSingleSourceExecutionPlan;
  readonly maxFileSizeBytes: number;
  /** LD-3d: `bounded` unless named (see `selectYtdlpAcquisitionRetryPolicy`). */
  readonly retryPolicy?: YtdlpAcquisitionRetryPolicyName;
}): readonly string[] {
  return buildAcquisitionArgv({
    validatedUrl: opts.validatedUrl,
    source: opts.plan.source,
    outputTemplate: outputTemplateFor(opts.workDir),
    maxFileSizeBytes: opts.maxFileSizeBytes,
    retryPolicy: opts.retryPolicy ?? "bounded",
  });
}

/**
 * SPLIT-03: the COMPLETE argv for ONE half of an approved split pair.
 *
 * `role` selects BOTH the pair member AND the output basename, so the video
 * member's selector can only ever write `video-source.*` and the audio
 * member's only `audio-source.*` — a binding made here, structurally, rather
 * than by two independent arguments a caller could cross.
 *
 * Exactly ONE source per invocation. The selector is that member's own
 * complete `buildGenericFormatSelector` expression; the two members are never
 * joined into a `video+audio` yt-dlp selection, which would hand yt-dlp the
 * choice of sources AND its own FFmpeg merge while the durable job still says
 * `downloading`.
 */
export function buildYtdlpSplitDownloadArgv(opts: {
  readonly validatedUrl: string;
  readonly workDir: string;
  /** A `merge-split` plan only; the single-source builder excludes it by type. */
  readonly plan: GenericSplitExecutionPlan;
  readonly role: GenericSplitRole;
  /** This half's allowance: the combined budget minus bytes already acquired. */
  readonly maxFileSizeBytes: number;
  /** LD-3d: `bounded` unless named; both halves of one call share the call's policy. */
  readonly retryPolicy?: YtdlpAcquisitionRetryPolicyName;
}): readonly string[] {
  return buildAcquisitionArgv({
    validatedUrl: opts.validatedUrl,
    source: opts.plan.pair[opts.role],
    outputTemplate: splitOutputTemplateFor(opts.workDir, opts.role),
    maxFileSizeBytes: opts.maxFileSizeBytes,
    retryPolicy: opts.retryPolicy ?? "bounded",
  });
}

/**
 * The one place an acquisition command is assembled: ONE approved source, the
 * closed base policy, the closed acquisition policy, a fixed output template,
 * and the URL last.
 *
 * Private, and shared by both public builders, so the single-source run and
 * each half of a split pair cannot drift onto different policies. It takes a
 * single source selection; there is no parameter through which a second
 * source, a selector string or a raw yt-dlp argument could arrive.
 */
function buildAcquisitionArgv(opts: {
  readonly validatedUrl: string;
  readonly source: GenericSourceSelection;
  readonly outputTemplate: string;
  readonly maxFileSizeBytes: number;
  readonly retryPolicy: YtdlpAcquisitionRetryPolicyName;
}): readonly string[] {
  return Object.freeze([
    YTDLP_RUNTIME.artifactPath,
    ...ytdlpPolicyArgs(),
    ...ytdlpDownloadPolicyArgs({
      formatSelector: buildGenericFormatSelector(opts.source),
      outputTemplate: opts.outputTemplate,
      maxFileSizeBytes: opts.maxFileSizeBytes,
      retryPolicy: opts.retryPolicy,
    }),
    "--",
    opts.validatedUrl,
  ]);
}

/**
 * The fixed output template (§28).
 *
 * `%(ext)s` is the ONLY interpolation, and the acquired extension is then
 * required to equal the container the plan approved. No title, id, format id,
 * uploader or other extractor-controlled field can influence the path, so no
 * upstream string ever becomes a filename component.
 */
export function outputTemplateFor(workDir: string): string {
  return join(workDir, `${YTDLP_DOWNLOAD_OUTPUT_BASENAME}.%(ext)s`);
}

/** The exact final path a correct run must produce. */
export function expectedSourcePath(workDir: string, container: string): string {
  return join(workDir, `${YTDLP_DOWNLOAD_OUTPUT_BASENAME}.${container}`);
}

/** The `.part` path yt-dlp streams into before renaming. */
export function expectedPartPath(workDir: string, container: string): string {
  return `${expectedSourcePath(workDir, container)}.part`;
}

/**
 * SPLIT-03: the fixed output template for ONE half of a split pair.
 *
 * Same rule as `outputTemplateFor`: `%(ext)s` is the only interpolation, and
 * the acquired extension must then equal that member's approved container.
 */
export function splitOutputTemplateFor(workDir: string, role: GenericSplitRole): string {
  return join(workDir, `${YTDLP_SPLIT_OUTPUT_BASENAMES[role]}.%(ext)s`);
}

/** SPLIT-03: the exact final path one half of a pair must produce. */
export function expectedSplitSourcePath(
  workDir: string,
  role: GenericSplitRole,
  container: string,
): string {
  return join(workDir, `${YTDLP_SPLIT_OUTPUT_BASENAMES[role]}.${container}`);
}

/** SPLIT-03: the `.part` path that half streams into before renaming. */
export function expectedSplitPartPath(
  workDir: string,
  role: GenericSplitRole,
  container: string,
): string {
  return `${expectedSplitSourcePath(workDir, role, container)}.part`;
}

// ── Error classification (§34) ───────────────────────────────────────────────

/**
 * LD-3d: the pinned release's report of an exhausted download retry, read from
 * LOWER-CASED stderr. `RetryManager.report_retry` formats
 * `f'{e}. Giving up after {count - 1} retries'` and `FileDownloader.report_retry`
 * prefixes `[download] Got error: `; the capture is the last error's text.
 */
const PINNED_RETRY_EXHAUSTION_LINE = /\[download\] got error: (.*)\. giving up after \d+ retries/;

/** The last errors that make an exhausted download retry a NETWORK failure (lower-cased; see `classifyDownloadFailure`). */
const PINNED_NETWORK_LAST_ERROR = /^(?:http error 5\d\d\b|downloaded \d+ bytes, expected \d+ bytes$|\d+ bytes read(?:, \d+ more expected)?$)/;

/**
 * Maps a failed acquisition to a canonical Worker error code.
 *
 * Same narrow contract as the analysis classifier: raw text goes IN, a
 * canonical code comes OUT, and the text is never stored, logged or attached to
 * the returned error. Anything unrecognized collapses to `EXTRACTION_FAILED`.
 *
 * It is fed a failed run's STDERR, where the pinned release reports every
 * error — never its stdout, which carries yt-dlp's status lines and, through
 * them, the URL and other upstream-controlled text.
 */
export function classifyDownloadFailure(raw: string): AppError["code"] {
  const text = raw.toLowerCase();

  // Checked FIRST: a size refusal is more specific than the generic format and
  // network phrases that may accompany it.
  if (text.includes("larger than max-filesize") || text.includes("file is too large")) {
    return "TOO_LARGE";
  }
  if (
    text.includes("requested format is not available") ||
    text.includes("requested format not available") ||
    text.includes("no video formats found")
  ) {
    return "FORMAT_UNAVAILABLE";
  }
  if (
    text.includes("private video") ||
    text.includes("video unavailable") ||
    text.includes("has been removed") ||
    text.includes("sign in") ||
    text.includes("login required") ||
    text.includes("members-only") ||
    text.includes("age-restricted") ||
    text.includes("this video is not available")
  ) {
    return "VIDEO_UNAVAILABLE";
  }
  // LD-3d: an EXHAUSTED download retry is classified by its last error, never
  // by a word that happens to appear in it. The pinned release reports the
  // exhaustion of a file's (or a fragment attempt's) HTTP budget as exactly
  // `[download] Got error: <last error>. Giving up after <n> retries`. When the
  // last error is the source's server answering 5xx, or a connection that kept
  // ending short of its length (the pinned `ContentTooShortError`, "Downloaded
  // X bytes, expected Y bytes", or `IncompleteRead`, "X bytes read[, Y more
  // expected]"), the source failed at the network level after extraction had
  // succeeded: NETWORK_ERROR — not EXTRACTION_FAILED, and not TIMEOUT merely
  // because a 504's reason phrase is "Gateway Timeout". A last error of
  // "timed out" (yt-dlp's own silence budget ran out) still falls through to
  // TIMEOUT below, and a 4xx keeps its existing code.
  const exhausted = PINNED_RETRY_EXHAUSTION_LINE.exec(text);
  if (exhausted !== null && PINNED_NETWORK_LAST_ERROR.test(exhausted[1]!)) {
    return "NETWORK_ERROR";
  }
  if (text.includes("timed out") || text.includes("timeout")) {
    return "TIMEOUT";
  }
  // VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001: a run
  // whose every error the pinned release reported as its OWN local file work —
  // and as nothing else — failed in the Worker's workspace, not at the source:
  // PROCESSING_FAILED, the code every other local workspace failure already
  // uses. Before this, an open or write failure fell through to
  // EXTRACTION_FAILED, and an escaped storage error matched "unable to
  // download" below as NETWORK_ERROR. Checked after every rule above, so
  // TOO_LARGE, FORMAT_UNAVAILABLE, VIDEO_UNAVAILABLE, the LD-3d exhausted-retry
  // rule and TIMEOUT keep exactly what they decided; mixed or contradictory
  // evidence is not local I/O (see `diagnoseDownloadFailure`).
  if (diagnoseDownloadFailure(raw) === "local_io") {
    return "PROCESSING_FAILED";
  }
  if (
    text.includes("unable to download") ||
    text.includes("connection refused") ||
    text.includes("connection reset") ||
    text.includes("temporary failure in name resolution") ||
    text.includes("network is unreachable")
  ) {
    return "NETWORK_ERROR";
  }
  return "EXTRACTION_FAILED";
}

// ── Failure diagnosis (VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001)
//
// Every structure below is one the pinned release prints itself, matched
// against ONE whole lower-cased `ERROR: ` line of stderr, anchored at both
// ends where the structure has a fixed end. Upstream text cannot start a line
// on its own: a reason phrase, a host or a path only ever appears INSIDE a
// structure, and only the status number of an HTTP error is read from one.

/**
 * The pinned release's own LOCAL file-access failures, as the whole line
 * begins. Each is printed by a local file operation and by nothing that reads
 * the network, so any errno qualifies:
 *
 *   `unable to open for writing: [Errno N] …`   HttpFD opening its `.part`;
 *   `unable to write data: [Errno N] …`         HttpFD writing a received block;
 *   `Unable to rename file: [Errno N] …` and
 *   `Unable to remove file: [Errno N] …`        the downloader's file-access
 *                                               retry wrapper, with or without
 *                                               its "Giving up" suffix.
 */
const PINNED_LOCAL_FILE_FAILURE_LINE =
  /^error: (?:unable to open for writing|unable to write data|unable to (?:rename|remove) file): \[errno \d{1,4}\] /;

/**
 * An `OSError` that escaped the pinned downloader, reported as
 * `Unable to download video: [Errno N] …` — the flush of a `.part` at close,
 * for one. The pinned networking layer raises every transport failure as a
 * `TransportError` (`unable to download video data: …`), never as this. Read
 * as local I/O ONLY for the storage errnos, which Linux and macOS number alike:
 * EIO (5), EFBIG (27) and ENOSPC (28). EPERM and EACCES stay out on purpose:
 * on Linux a local firewall rule refuses a connection with them.
 */
const PINNED_ESCAPED_STORAGE_FAILURE_LINE = /^error: unable to download video: \[errno (?:5|27|28)\] /;

/** The pinned `ContentTooShortError` report. */
const PINNED_CONTENT_TOO_SHORT_LINE = /^error: content too short \(expected \d+ bytes and served \d+\)$/;

/** A fragment run's consequence of the error reported before it — never a cause of its own. */
const PINNED_FRAGMENT_ABORT_LINE = /^error: fragment \d+ not found, unable to continue$/;

/** The exhausted-retry report (LD-3d, above); with a single attempt it has no "Giving up" suffix. */
const PINNED_EXHAUSTED_RETRY_ERROR_LINE = /^error: \[download\] got error: (.+?)(?:\. giving up after \d+ retries)?$/;

/** A `TransportError` or `HTTPError` the pinned networking layer raised during the download. */
const PINNED_TRANSPORT_FAILURE_LINE = /^error: unable to download video data: (.+)$/;

/** `HTTP Error <status>: <reason>`: the status is read, the server's reason phrase never is. */
const PINNED_HTTP_ERROR_TEXT = /^http error (\d{3}): /;
/** glibc's and macOS's resolver failures, as Python renders a `gaierror`. */
const PINNED_DNS_FAILURE_TEXT =
  /^\[errno -?\d{1,4}\] (?:name or service not known|temporary failure in name resolution|no address associated with hostname|non-recoverable failure in name resolution|nodename nor servname provided, or not known)$/;
const PINNED_CONNECT_FAILURE_TEXT = /^\[errno \d{1,4}\] (?:connection refused|network is unreachable|no route to host|host is down)$/;
const PINNED_RESET_TEXT = /^(?:\[errno \d{1,4}\] connection reset by peer|remote end closed connection without response)$/;
/** Python's `ssl.SSLError` rendering, `[SSL: REASON] … (_ssl.c:N)`. */
const PINNED_TLS_FAILURE_TEXT = /^\[ssl(?:: [a-z0-9_]+)?\] .*\(_ssl\.c:\d+\)$/;
/** The pinned `ContentTooShortError` and `IncompleteRead` texts. */
const PINNED_SHORT_READ_TEXT = /^(?:downloaded \d+ bytes, expected \d+ bytes|\d+ bytes read(?:, \d+ more expected)?)$/;
/** A socket operation's own timeout: never a status, whatever its reason phrase says. */
const PINNED_SOCKET_TIMEOUT_TEXT =
  /^(?:timed out|the read operation timed out|the write operation timed out|_ssl\.c:\d+: the handshake operation timed out|\[errno \d{1,4}\] (?:operation|connection) timed out)$/;

/** The cause one transport error's text states, or `unknown`. An HTTP status decides first, by number. */
function causeOfPinnedErrorText(text: string): AcquisitionFailureCause {
  const http = PINNED_HTTP_ERROR_TEXT.exec(text);
  if (http !== null) return httpStatusCause(Number(http[1]));
  if (PINNED_DNS_FAILURE_TEXT.test(text)) return "dns";
  if (PINNED_CONNECT_FAILURE_TEXT.test(text)) return "connect";
  if (PINNED_RESET_TEXT.test(text)) return "reset";
  if (PINNED_TLS_FAILURE_TEXT.test(text)) return "tls";
  if (PINNED_SHORT_READ_TEXT.test(text)) return "short_read";
  if (PINNED_SOCKET_TIMEOUT_TEXT.test(text)) return "socket_timeout";
  return "unknown";
}

/** The cause one `ERROR: ` line states; `null` for a consequence line that states none. */
function causeOfPinnedErrorLine(line: string): AcquisitionFailureCause | null {
  if (PINNED_LOCAL_FILE_FAILURE_LINE.test(line) || PINNED_ESCAPED_STORAGE_FAILURE_LINE.test(line)) {
    return "local_io";
  }
  if (PINNED_CONTENT_TOO_SHORT_LINE.test(line)) return "short_read";
  if (PINNED_FRAGMENT_ABORT_LINE.test(line)) return null;
  const text = PINNED_EXHAUSTED_RETRY_ERROR_LINE.exec(line)?.[1] ?? PINNED_TRANSPORT_FAILURE_LINE.exec(line)?.[1];
  return text === undefined ? "unknown" : causeOfPinnedErrorText(text);
}

/**
 * The closed private cause of a failed run, read from its STDERR alone — the
 * same input, and the same rules of use, as `classifyDownloadFailure`: the text
 * goes in, a closed token comes out, and nothing of the text is kept.
 *
 * Each `ERROR: ` line states one cause (an unrecognized line states `unknown`,
 * a consequence line none); every other line is ignored. EXACTLY one distinct
 * cause across the run is the run's cause. None, or two that disagree — a
 * genuine mixture, or an adversarial line beside a real one — is `unknown`:
 * a cause is never chosen between contradictory reports.
 */
export function diagnoseDownloadFailure(raw: string): AcquisitionFailureCause {
  const causes = new Set<AcquisitionFailureCause>();
  for (const physical of raw.split("\n")) {
    // The pinned release prints `ERROR: \r[download] …`: the CR is formatting.
    const line = physical.replaceAll("\r", "").toLowerCase();
    if (!line.startsWith("error: ")) continue;
    const cause = causeOfPinnedErrorLine(line);
    if (cause === null) continue;
    causes.add(cause);
    if (causes.size > 1) return "unknown";
  }
  const [only] = causes;
  return only ?? "unknown";
}

// ── The pinned `--max-filesize` refusal ──────────────────────────────────────

/**
 * The ONE line yt-dlp 2026.08.19 prints when `--max-filesize` refuses a
 * download. Its `HttpFD.real_download` checks each response's declared length,
 * plus the bytes this download already holds, before it reads that body:
 *
 *     if data_len is not None:
 *         data_len = int(data_len) + ctx.resume_len
 *         ...
 *         if max_data_len is not None and data_len > max_data_len:
 *             self.to_screen(
 *                 f'\r[download] File is larger than max-filesize ({data_len} bytes > {max_data_len} bytes). Aborting.')
 *             return False
 *
 * To the pinned release that is not an error. `FileDownloader.download`
 * returns `(False, True)`, `process_info` merely skips post-processing, nothing
 * reaches `report_error`, and the process exits 0 — with no final file. This
 * line is therefore the only thing that separates "refused as too large" from
 * any other run that exits 0 without an artifact, an empty playlist among
 * them. Both numbers are Python `int`s: plain decimal, no sign, no leading
 * zero, no unit.
 *
 * WHERE it refuses decides what it leaves (see `isPinnedRefusalShape`). On a
 * download's first response `resume_len` is 0 and no destination is open yet,
 * so nothing is written. A source fetched in HTTP chunks — the extractor's
 * `downloader_options.http_chunk_size`, which the pinned YouTube extractor sets
 * to `10 << 20` on its https formats — makes every chunk a new response, raised
 * through `NextFragment` with `resume_len` carried over; a later chunk is then
 * refused with the earlier chunks already in this run's `.part`.
 */
const MAX_FILESIZE_REFUSAL_LINE =
  /^\[download\] File is larger than max-filesize \(([1-9][0-9]*) bytes > ([1-9][0-9]*) bytes\)\. Aborting\.$/;

/**
 * The banner the pinned `__process_playlist` prints for a playlist or
 * multi-video result, before any entry is processed and even when there are
 * none. Such a run can end its output with a line carrying an
 * upstream-controlled title, so it is never read as a size refusal.
 */
const PLAYLIST_BANNER_LINE = /^\[download\] Downloading (?:playlist|multi_video): /;

/**
 * True when `stdout` ends with the pinned downloader's own `--max-filesize`
 * refusal of THIS run's allowance.
 *
 *   - The refusal must be the FINAL non-empty line. After refusing a single
 *     video the pinned release prints nothing more, so any later line means
 *     something else ran afterwards.
 *   - It must name exactly `allowanceBytes`: the value this module passed as
 *     `--max-filesize` for this very run. For a split pair's audio half that is
 *     the remainder, never the whole budget.
 *   - Its declared length must really exceed that allowance.
 *   - No playlist banner may appear anywhere.
 *
 * A witness, never a classification on its own: `runMonitoredAcquisition` also
 * requires a zero exit, no earlier cause, and a job directory holding exactly
 * what such a refusal can leave (`isPinnedRefusalShape`). The text is read
 * here and dropped; none of it is stored, logged, returned or attached to an
 * error.
 */
export function isPinnedMaxFilesizeRefusal(stdout: string, allowanceBytes: number): boolean {
  if (!Number.isSafeInteger(allowanceBytes) || allowanceBytes <= 0) return false;
  // The line is written as `\r[download] ...\n`: CR and LF both end a line.
  const lines = stdout.split(/[\r\n]+/).filter((line) => line.length > 0);
  if (lines.some((line) => PLAYLIST_BANNER_LINE.test(line))) return false;
  const match = MAX_FILESIZE_REFUSAL_LINE.exec(lines.at(-1) ?? "");
  if (match === null) return false;
  const [, declared, ceiling] = match;
  if (ceiling !== String(allowanceBytes)) return false;
  // A declared length is upstream-controlled and may exceed 2^53.
  return BigInt(declared) > BigInt(ceiling);
}

// ── Public shapes ────────────────────────────────────────────────────────────

/**
 * What caused this acquisition's abort, if anything.
 *
 * One-way: whoever writes it first owns the interpretation for the rest of the
 * call. `caller` covers user cancellation and operator shutdown alike — both
 * arrive through the caller's signal — while `overflow` is this module's own
 * byte guard.
 *
 * VIDEOFETCH-LD3C-YTDLP-OBSERVATION-HARDENING-001 adds the two stops an
 * acquisition watchdog can decide, each arriving through its OWN signal
 * (`stopForInactivity`, `stopForObservationLoss`), so neither is ever read as
 * the caller's cancellation: `inactivity` (no meaningful growth for the window:
 * TIMEOUT) and `observation-lost` (the run's files could not be observed for the
 * allowance: PROCESSING_FAILED, a Worker-side fault that says nothing about the
 * source). Both reuse the operation's one controller, so the process group is
 * terminated exactly as for every other abort.
 */
type AbortCause = "caller" | "overflow" | "inactivity" | "observation-lost" | null;

export type GenericDownloadLimits = {
  /**
   * The acquisition byte ceiling. For a split pair it is ONE COMBINED budget —
   * video bytes plus audio bytes together — never a separate allowance per half.
   */
  readonly maxFileSizeBytes: number;
  /**
   * ONE subprocess budget for the whole call, the runtime probe included, in
   * milliseconds. The Worker's `WorkerTimeLimits.downloadTimeLimitMs`
   * (`DOWNLOAD_TIME_LIMIT`), handed down by the executor; for a split pair it
   * bounds the probe and both halves together.
   */
  readonly downloadTimeLimitMs: number;
};

export type GenericDownloadProgress = {
  readonly progress: number | null;
  readonly downloadedBytes: number | null;
  readonly totalBytes: number | null;
  readonly speed: number | null;
  readonly eta: number | null;
  readonly stage: string;
};

export type GenericOriginalDownload = {
  /** Canonical absolute path of the single acquired artifact. */
  readonly filePath: string;
  /** The approved source container; equals the file's real extension. */
  readonly container: string;
  readonly fileSize: number;
};

/**
 * SPLIT-03: one validated LOCAL split-source artifact.
 *
 * Deliberately the same three fields as a single-source result. No upstream
 * format id, selector, argv, source URL or codec string crosses the function
 * boundary: those stay inside the private plan.
 */
export type GenericSplitSourceArtifact = {
  /** Absolute path of the artifact, proven physically inside the workDir. */
  readonly filePath: string;
  /** That member's approved source container; equals the real extension. */
  readonly container: string;
  readonly fileSize: number;
};

/** SPLIT-03: the two acquired halves of one approved split pair. */
export type GenericSplitSourcesDownload = {
  readonly video: GenericSplitSourceArtifact;
  readonly audio: GenericSplitSourceArtifact;
  /** `video.fileSize + audio.fileSize`, proven within the combined budget. */
  readonly totalFileSize: number;
};

export type GenericDownloadDeps = {
  readonly limits: GenericDownloadLimits;
  readonly signal?: AbortSignal;
  readonly onProgress?: (p: GenericDownloadProgress) => void;
  /** Observation only (LD-3a): reported to, never consulted. */
  readonly activity?: AcquisitionActivitySink;
  /**
   * LD-3c: a stop decided by this acquisition's inactivity watchdog — no
   * meaningful growth for the window. Its own cause (`inactivity`, TIMEOUT),
   * never a cancellation. Supplied only by the executor, and only when injected
   * enforcement opts in to the filesystem-observed plans; Production supplies none.
   */
  readonly stopForInactivity?: AbortSignal;
  /**
   * LD-3c: a stop decided because this acquisition's files could not be
   * observed for the allowance. Its own cause (`observation-lost`,
   * PROCESSING_FAILED), never a stall and never a cancellation. Supplied exactly
   * like `stopForInactivity`.
   */
  readonly stopForObservationLoss?: AbortSignal;
  /** Test seams. Production uses the real hardened runner, probe, clock and fs. */
  readonly runner?: typeof runProcess;
  readonly probeRuntime?: (opts: YtdlpProbeOptions) => Promise<YtdlpRuntimeStatus>;
  readonly validateUrl?: (raw: string) => Promise<{ url: string; hostname: string }>;
  readonly clock?: () => number;
  /**
   * Test seam for the monitor's FILE observation (LD-3c meaning): a number is
   * the file's size (validated; an impossible one is `invalid-size`), `null` is
   * an absent file, and a throw is an unreadable file classified by its `code`
   * (`ENOENT` still meaning absent). See `observeFilesystemFile`.
   */
  readonly statSize?: (path: string) => Promise<number | null>;
  /**
   * Test seam for the job-directory listing. The monitor classifies a throw by
   * its `code` (`ENOENT`: the job directory is absent); the artifact proofs
   * refuse any throw, as before.
   */
  readonly readDir?: (path: string) => Promise<string[]>;
  readonly sizePollMs?: number;
};

// ── Filesystem observation (LD-3c) ───────────────────────────────────────────

/**
 * Why a filesystem observation produced no byte count: a CLOSED,
 * application-owned vocabulary. No path, message or operating-system text is
 * ever kept, reported or attached to anything.
 */
export type FilesystemObservationFailure =
  /** EACCES, EPERM. */
  | "permission"
  /** EIO. */
  | "io"
  /** EMFILE, ENFILE, ENOMEM, EAGAIN, EBUSY. */
  | "resource"
  /** ENOTDIR, ELOOP, ENAMETOOLONG: the path does not resolve as a plain path. */
  | "path"
  /** The entry exists and is not a regular file (a directory, a FIFO, a socket, a device). */
  | "not-a-regular-file"
  /** An entry `stat` cannot follow although `lstat` sees it: a dangling link. */
  | "unsupported-entry"
  /** A size that is not a finite, non-negative safe integer. */
  | "invalid-size"
  /** Anything else. */
  | "other";

/**
 * One observation of ONE file, in a closed, serializable shape. `absent` is
 * used only when the filesystem says there is no entry at all; `unreadable`
 * never masquerades as zero bytes, and `absent` never as an empty file.
 */
export type FileObservation =
  | { readonly kind: "bytes"; readonly bytes: number }
  | { readonly kind: "absent" }
  | { readonly kind: "unreadable"; readonly failure: FilesystemObservationFailure };

/** One listing of ONE directory, in the same closed shape. */
export type DirectoryObservation =
  | { readonly kind: "entries"; readonly names: readonly string[] }
  | { readonly kind: "absent" }
  | { readonly kind: "unreadable"; readonly failure: FilesystemObservationFailure };

const ABSENT = Object.freeze({ kind: "absent" as const });

const OBSERVATION_FAILURE_BY_CODE: Readonly<Record<string, FilesystemObservationFailure>> = Object.freeze({
  EACCES: "permission",
  EPERM: "permission",
  EIO: "io",
  EMFILE: "resource",
  ENFILE: "resource",
  ENOMEM: "resource",
  EAGAIN: "resource",
  EBUSY: "resource",
  ENOTDIR: "path",
  ELOOP: "path",
  ENAMETOOLONG: "path",
});

/** The error's `code`, if it is a string: the ONLY thing read from a thrown value. */
function errorCode(err: unknown): string | null {
  const code = typeof err === "object" && err !== null ? (err as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : null;
}

function unreadable(failure: FilesystemObservationFailure): FileObservation & DirectoryObservation {
  return Object.freeze({ kind: "unreadable" as const, failure });
}

/** A thrown filesystem error as a closed observation: ENOENT is absence, everything else is unreadable. */
function observationFromError(err: unknown): FileObservation & DirectoryObservation {
  const code = errorCode(err);
  if (code === "ENOENT") return ABSENT;
  return unreadable(code !== null && Object.hasOwn(OBSERVATION_FAILURE_BY_CODE, code) ? OBSERVATION_FAILURE_BY_CODE[code]! : "other");
}

/** A byte count is reported only when it is a real size. */
function observedSize(size: unknown): FileObservation {
  return typeof size === "number" && Number.isSafeInteger(size) && size >= 0
    ? Object.freeze({ kind: "bytes" as const, bytes: size })
    : unreadable("invalid-size");
}

type ObservationFs = {
  readonly stat: (path: string) => Promise<{ isFile(): boolean; readonly size: number }>;
  readonly lstat: (path: string) => Promise<{ isSymbolicLink(): boolean }>;
};

const REAL_OBSERVATION_FS: ObservationFs = { stat: fsStat, lstat: fsLstat };

/**
 * Observes ONE file. Never throws.
 *
 * `bytes` is exactly the reading the byte guard has always taken — `stat`, which
 * follows a link — of a regular file with a real size. A `stat` that says ENOENT
 * is confirmed with `lstat`: only when there is no entry at all is the file
 * `absent`; an entry `stat` cannot follow (a dangling link) is
 * `unsupported-entry`. A file that appears between the two calls is `absent`
 * for this sample and seen by the next.
 */
export async function observeFilesystemFile(path: string, fs: ObservationFs = REAL_OBSERVATION_FS): Promise<FileObservation> {
  let stats: { isFile(): boolean; readonly size: number };
  try {
    stats = await fs.stat(path);
  } catch (err: unknown) {
    const observed = observationFromError(err);
    if (observed.kind !== "absent") return observed;
    try {
      return (await fs.lstat(path)).isSymbolicLink() ? unreadable("unsupported-entry") : ABSENT;
    } catch (lstatErr: unknown) {
      return observationFromError(lstatErr);
    }
  }
  if (!stats.isFile()) return unreadable("not-a-regular-file");
  return observedSize(stats.size);
}

/** Lists ONE directory. Never throws. A listing that is not an array of names is `other`. */
export async function observeFilesystemDirectory(
  path: string,
  readDir: (path: string) => Promise<unknown> = (p) => fsReaddir(p),
): Promise<DirectoryObservation> {
  let names: unknown;
  try {
    names = await readDir(path);
  } catch (err: unknown) {
    return observationFromError(err);
  }
  if (!Array.isArray(names) || !names.every((name) => typeof name === "string")) return unreadable("other");
  return Object.freeze({ kind: "entries" as const, names: Object.freeze([...(names as string[])]) });
}

/**
 * The file observer an acquisition uses: the real one, or the injected
 * `statSize` seam read with its LD-3c meaning (number: size; null: absent;
 * throw: classified). Never throws either way.
 */
function fileObserverFor(deps: Pick<GenericDownloadDeps, "statSize">): (path: string) => Promise<FileObservation> {
  const seam = deps.statSize;
  if (seam === undefined) return (path) => observeFilesystemFile(path);
  return async (path) => {
    let size: unknown;
    try {
      size = await seam(path);
    } catch (err: unknown) {
      return observationFromError(err);
    }
    return size === null ? ABSENT : observedSize(size);
  };
}

/** The directory observer an acquisition's monitor uses: real, or the `readDir` seam. */
function directoryObserverFor(deps: Pick<GenericDownloadDeps, "readDir">): (path: string) => Promise<DirectoryObservation> {
  const seam = deps.readDir;
  return seam === undefined ? (path) => observeFilesystemDirectory(path) : (path) => observeFilesystemDirectory(path, seam);
}

/**
 * LD-3c: links a watchdog's two stop signals to an operation's first-cause
 * latch. Each latches ITS cause — never `caller` — unless a cause is already
 * latched (first wins) or the operation's own absolute deadline has passed (the
 * runner's TIMEOUT owns that outcome). Returns the unlink.
 */
function linkAcquisitionStops(
  deps: Pick<GenericDownloadDeps, "stopForInactivity" | "stopForObservationLoss">,
  abortOnce: (cause: "inactivity" | "observation-lost", reason: unknown) => void,
  deadlinePassed: () => boolean,
): () => void {
  const unlinks: Array<() => void> = [];
  const links = [
    [deps.stopForInactivity, "inactivity", "TIMEOUT"],
    [deps.stopForObservationLoss, "observation-lost", "PROCESSING_FAILED"],
  ] as const;
  for (const [signal, cause, code] of links) {
    if (signal === undefined) continue;
    const relay = () => {
      if (!deadlinePassed()) abortOnce(cause, new AppError(code));
    };
    if (signal.aborted) {
      relay();
      continue;
    }
    signal.addEventListener("abort", relay, { once: true });
    unlinks.push(() => signal.removeEventListener("abort", relay));
  }
  return () => {
    for (const unlink of unlinks.splice(0)) unlink();
  };
}

// ── The downloader ───────────────────────────────────────────────────────────

/**
 * Acquires the ONE original source described by a generic execution plan.
 *
 * Order of operations is a security property, not a style choice:
 *
 *   1. re-validate the plan;
 *   2. re-validate the submitted URL (§25);
 *   3. verify the EXACT pinned runtime (§26);
 *   4. only then start a network-capable subprocess.
 *
 * Steps 1 and 2 complete before ANY process is spawned — the version probe
 * included — so an unsafe or malformed URL causes zero yt-dlp processes and no
 * DNS or TCP activity attributable to it. The URL is re-checked even though
 * analysis already validated it, because analysis-time DNS state is not
 * download-time DNS state.
 *
 * The initial check is defence in depth and NOT a claim about yt-dlp's own
 * networking: once running, yt-dlp issues its own secondary requests and follows
 * its own redirects. Those are constrained in Production by the external media
 * network namespace, its nftables policy and the watchdog.
 */
export function downloadGenericOriginal(
  url: string,
  workDir: string,
  plan: GenericSingleSourceExecutionPlan,
  deps: GenericDownloadDeps,
): Promise<GenericOriginalDownload> {
  return observeAcquisitionSettlement(
    deps.activity,
    () => deps.signal?.aborted === true,
    () => acquireGenericOriginal(url, workDir, plan, deps),
  );
}

async function acquireGenericOriginal(
  url: string,
  workDir: string,
  plan: GenericSingleSourceExecutionPlan,
  deps: GenericDownloadDeps,
): Promise<GenericOriginalDownload> {
  const runner = deps.runner ?? runProcess;
  const probe = deps.probeRuntime ?? probeYtdlpRuntime;
  const validate = deps.validateUrl ?? assertSafeUrl;
  const clock = deps.clock ?? Date.now;
  const observeFile = fileObserverFor(deps);
  const observeDirectory = directoryObserverFor(deps);
  const readDir = deps.readDir ?? ((p: string) => fsReaddir(p));
  const pollMs = deps.sizePollMs ?? YTDLP_DOWNLOAD_SIZE_POLL_MS;

  // 1. The plan is re-parsed rather than trusted: it crossed a module boundary,
  //    and it is what builds the format selector.
  const checkedPlan = GenericExecutionPlanSchema.safeParse(plan);
  if (!checkedPlan.success) throw new AppError("FORMAT_UNAVAILABLE");

  // SPLIT-01: this primitive acquires exactly ONE source with yt-dlp, and says
  // so. A `merge-split` plan names two, so it is REFUSED here rather than
  // partially honoured — acquiring only the video half would hand the executor a
  // silently audio-less artifact, which is precisely the substitution §17
  // forbids.
  //
  // HLS-6 adds the second refusal on the same terms. A `clear-hls-remux` plan
  // names a media PLAYLIST, not a media file: it has no `source.container`, no
  // declared size and no yt-dlp format selector, and its bytes are acquired by
  // VideoFetch's own fragment transport with no yt-dlp subprocess at all. There
  // is no partial honouring available even in principle.
  //
  // CORRECTION-01: both refusals are ALSO unreachable by type. The `plan`
  // parameter is `GenericSingleSourceExecutionPlan`, so no legitimate
  // TypeScript caller can supply either operation — not through the executor's
  // `DownloadGenericOriginalFn` seam, and not by calling this exported function
  // directly. A compile-time assertion in the test suite pins that, so widening
  // this parameter back to the whole union fails `tsc` rather than silently
  // reopening the boundary.
  //
  // The runtime refusal is NOT redundant and is deliberately kept. This is a
  // module boundary, and a narrow signature binds only callers the compiler
  // checked: JavaScript callers, deliberate casts and stale compiled callers
  // can all still arrive here. The re-parse above widens back to the whole
  // union precisely so a forged value has a discriminant to be refused by, and
  // that refusal lands BEFORE URL validation, before the runtime probe, and
  // therefore before any DNS, network or subprocess work. Tests exercise both
  // refusals through explicit test-only casts.
  //
  // HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001 adds the third refusal on
  // exactly the same terms: a `clear-hls-separate-audio-remux` plan names TWO
  // signed media playlists and is acquired by VideoFetch's own transport.
  if (
    checkedPlan.data.operation === "merge-split" ||
    checkedPlan.data.operation === "clear-hls-remux" ||
    checkedPlan.data.operation === "clear-hls-separate-audio-remux"
  ) {
    throw new AppError("FORMAT_UNAVAILABLE");
  }
  const validPlan = checkedPlan.data;

  if (!isAbsolute(workDir)) throw new AppError("PROCESSING_FAILED");
  const maxBytes = deps.limits.maxFileSizeBytes;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new AppError("PROCESSING_FAILED");
  }
  // The acquisition time limit is injected, never defaulted here: a missing or
  // malformed one is a composition fault, refused before any work.
  if (!hasAcquisitionTimeLimit(deps.limits)) {
    throw new AppError("PROCESSING_FAILED");
  }

  // 2. The Worker's own URL/SSRF validation, before anything is spawned. Its
  //    AppErrors (INVALID_URL, NETWORK_ERROR) propagate unchanged.
  const { url: safeUrl } = await validate(url);

  // An already-cancelled caller gets no subprocess at all — not even the probe.
  if (deps.signal?.aborted) {
    throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
  }

  // 3. ONE deadline for the WHOLE subprocess phase (§26). The probe and the
  //    acquisition SHARE it: giving the network run a fresh full budget after
  //    the probe already spent part of one would let the pair take up to twice
  //    what the configuration permits.
  const deadline = clock() + acquisitionBudgetMs(deps.limits);
  reportActivity(deps.activity, { kind: "deadline-armed", limitMs: acquisitionBudgetMs(deps.limits) });

  const probeBudgetMs = Math.min(YTDLP_PROBE_TIMEOUT_MS, deadline - clock());
  if (probeBudgetMs <= 0) throw deadlinePassedAtBoundary(deps.activity);

  const runtime = await probe({ signal: deps.signal, timeoutMs: probeBudgetMs });
  if (!runtime.available) throw new AppError("EXTRACTOR_UNAVAILABLE");

  // LD-3d: the job directory must be EXACTLY empty before the child exists —
  // the same proof each half of a split pair already runs. The pinned
  // release's default `--continue` RESUMES any `source.<ext>.part` it finds
  // (a `Range` request from that file's size, spliced onto whatever it holds),
  // and under `--no-overwrites` an existing `source.<ext>` is reported "already
  // downloaded" with no request at all and a zero exit. A retry must never
  // splice, or deliver, bytes this run did not fetch. Nothing is deleted and
  // continued past: residue is refused.
  await assertExactEntries(workDir, [], readDir);

  const networkTimeoutMs = deadline - clock();
  if (networkTimeoutMs <= 0) throw deadlinePassedAtBoundary(deps.activity);

  const container = validPlan.source.container;
  const finalPath = expectedSourcePath(workDir, container);
  const partPath = expectedPartPath(workDir, container);
  // LD-3d: ONE retry policy for this call, decided by whether an inactivity
  // watchdog owns it — never by configuration or by the request.
  const retryPolicy = selectYtdlpAcquisitionRetryPolicy(deps);

  // ── the actual-byte guard (§30) ──────────────────────────────────────────
  //
  // `--max-filesize` is defence in depth only. This is the enforcement: it
  // watches the bytes that actually landed, so an unknown or misdeclared
  // Content-Length cannot stream past the limit.
  //
  // The controller is OWNED here and linked to the caller's signal, so one
  // abort path reaches the process group whether the trigger was the user, a
  // shutdown, or this guard.
  const controller = new AbortController();

  // ── first-cause abort latch (CORRECTION-01 §11) ──────────────────────────
  //
  // A plain `overflowed` boolean was not enough: a sample that finished LATER
  // could set it after the caller had already cancelled, silently rewriting a
  // user cancellation as a size refusal. Cause is therefore recorded ONCE, by
  // whoever aborts first, and is never mutated afterwards.
  //
  // Both orderings are covered: caller-then-overflow stays a cancellation, and
  // overflow-then-caller stays TOO_LARGE.
  let abortCause: AbortCause = null;
  const abortOnce = (cause: NonNullable<AbortCause>, reason: unknown) => {
    if (abortCause !== null) return;
    abortCause = cause;
    controller.abort(reason);
  };

  const relayCallerAbort = () => abortOnce("caller", deps.signal?.reason);
  if (deps.signal) {
    if (deps.signal.aborted) relayCallerAbort();
    else deps.signal.addEventListener("abort", relayCallerAbort, { once: true });
  }
  // LD-3c: a watchdog's stop latches its own cause on the same controller.
  const unlinkStops = linkAcquisitionStops(deps, abortOnce, () => clock() >= deadline);

  let lastBytes = 0;
  let lastAt = clock();
  const startedAt = lastAt;
  const knownTotal =
    validPlan.source.fileSize !== null && validPlan.source.fileSize <= maxBytes
      ? validPlan.source.fileSize
      : null;

  // Every size the monitor observes for this run arrives here — and ONLY while
  // the run's monitor is still live: `runMonitoredAcquisition` owns that
  // liveness gate (CORRECTION-01 §7/§8). The byte policy and the progress
  // arithmetic below are the single-source downloader's own, unchanged: a
  // single-source plan is always progressive (the plan schema refuses a
  // segmented source here), so its two readings are one number.
  const onObserved = ({ guardBytes, progressBytes: observed }: ObservedAcquisitionBytes) => {
    if (guardBytes > maxBytes) {
      abortOnce("overflow", new AppError("TOO_LARGE"));
      return;
    }

    const now = clock();
    const elapsedMs = now - lastAt;
    const speed = elapsedMs > 0 ? ((observed - lastBytes) * 1000) / elapsedMs : null;
    lastBytes = observed;
    lastAt = now;

    if (!deps.onProgress) return;
    const progress =
      knownTotal !== null && knownTotal > 0
        ? Math.min(100, Math.max(0, (observed / knownTotal) * 100))
        : null;
    const eta =
      knownTotal !== null && speed !== null && speed > 0
        ? Math.max(0, (knownTotal - observed) / speed)
        : null;
    deps.onProgress({
      progress,
      downloadedBytes: observed,
      totalBytes: knownTotal,
      // Averaged over the whole run rather than one interval, so a single slow
      // poll does not report an implausible spike.
      speed:
        now > startedAt ? Math.max(0, (observed * 1000) / (now - startedAt)) : null,
      eta,
      stage: "Downloading",
    });
  };

  try {
    await runMonitoredAcquisition({
      runner,
      maxFileSizeBytes: maxBytes,
      buildArgv: (allowance) =>
        buildYtdlpDownloadArgv({
          validatedUrl: safeUrl,
          workDir,
          plan: validPlan,
          maxFileSizeBytes: allowance,
          retryPolicy,
        }),
      workDir,
      // The executor's fresh per-job directory: a successful run leaves exactly
      // `source.<ext>` in it, and a refused one leaves it empty — or holding
      // only `source.<ext>.part`, when a later response was the refused one.
      entriesBefore: [],
      priorArtifacts: [],
      readDir,
      timeoutMs: networkTimeoutMs,
      signal: controller.signal,
      callerSignal: deps.signal,
      abortCause: () => abortCause,
      layout: genericAcquisitionLayout(validPlan.source.protocol),
      partPath,
      finalPath,
      observeFile,
      observeDirectory,
      pollMs,
      onObserved,
      activity: deps.activity,
      activityPhase: "single",
    });
  } finally {
    deps.signal?.removeEventListener("abort", relayCallerAbort);
    unlinkStops();
  }

  return validateAcquiredSource({
    workDir,
    container,
    finalPath,
    maxBytes,
    readDir,
  });
}

/**
 * The ONE subprocess budget of an acquisition call, floored like analysis.
 *
 * Shared, so a split pair is bounded by exactly the configured limit a single
 * source is — the same `downloadTimeLimitMs`, the same floor — and never by a
 * budget of its own.
 */
function acquisitionBudgetMs(limits: GenericDownloadLimits): number {
  return Math.max(YTDLP_DOWNLOAD_MIN_TIMEOUT_MS, Math.floor(limits.downloadTimeLimitMs));
}

/**
 * VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001: the acquisition's ONE absolute
 * deadline has already passed at a step boundary — before the probe, before a
 * child, or between the two halves of a pair, where no runner is running to
 * time out. That IS the deadline ending the acquisition, so it is recorded as
 * such in the LD-3a activity record (the first `settled` wins) before the
 * TIMEOUT it has always been. The executor reads that record to tell the
 * absolute time limit from every other TIMEOUT.
 */
function deadlinePassedAtBoundary(activity: AcquisitionActivitySink | undefined): AppError {
  reportActivity(activity, { kind: "settled", outcome: "deadline-exceeded" });
  return new AppError("TIMEOUT");
}

/** True when the injected acquisition limit is a positive safe integer of milliseconds. */
function hasAcquisitionTimeLimit(limits: GenericDownloadLimits): boolean {
  const ms: unknown = (limits as { downloadTimeLimitMs?: unknown }).downloadTimeLimitMs;
  return typeof ms === "number" && Number.isSafeInteger(ms) && ms > 0;
}

// ── Segmented acquisition grammar (GENERIC-SEGMENTED-DASH-EXECUTION-001) ─────

/**
 * What ONE job-directory entry is to a SEGMENTED run whose final artifact is
 * named `finalName` — read against the pinned `FragmentFD` naming and nothing
 * wider:
 *
 *   `<final>`                    aggregate, after the final rename
 *   `<final>.part`               aggregate, while fragments are appended
 *   `<final>.part-Frag<N>.part`  the fragment in flight
 *   `<final>.part-Frag<N>`       a completed fragment, about to be appended to
 *                                the aggregate and removed
 *   `<final>.ytdl`               the downloader's JSON bookkeeping file
 *   anything else                unexpected
 *
 * Read out of the pinned 2026.08.19 `fragment.py`, and exercised against the
 * pinned artifact by the runtime contract test: `_download_fragment` names a
 * fragment `'%s-Frag%d' % (ctx['tmpfilename'], ctx['fragment_index'])`, where
 * `tmpfilename` is `<final>.part` and the index is `DashSegmentsFD`'s
 * `frag_index`, counting from 1 (plain decimal: no sign, no leading zero); the
 * fragment's own `HttpQuietDownloader` streams into that name plus `.part`
 * and renames it on success; `ytdl_filename()` is `<final>.ytdl`.
 *
 * The classification decides only what the byte guard and progress COUNT. It
 * never makes an entry acceptable: a successful run must still leave exactly
 * its final artifact (`assertExactEntries`), so a surviving fragment, `.part`,
 * `.ytdl` or unexpected entry is refused there, not here.
 */
export type SegmentedAcquisitionEntry =
  | "aggregate"
  | "fragment-in-flight"
  | "fragment-complete"
  | "bookkeeping"
  | "unexpected";

const SEGMENTED_FRAGMENT_SUFFIX = /^\.part-Frag[1-9][0-9]{0,8}(\.part)?$/;

export function classifySegmentedAcquisitionEntry(
  finalName: string,
  entry: string,
): SegmentedAcquisitionEntry {
  if (entry === finalName || entry === `${finalName}.part`) return "aggregate";
  if (entry === `${finalName}.ytdl`) return "bookkeeping";
  if (entry.startsWith(finalName)) {
    const match = SEGMENTED_FRAGMENT_SUFFIX.exec(entry.slice(finalName.length));
    if (match !== null) return match[1] === undefined ? "fragment-complete" : "fragment-in-flight";
  }
  return "unexpected";
}

/**
 * One sample of what ONE acquisition run holds, in two readings.
 *
 *   guardBytes     what the byte GUARD charges: the aggregate, the fragment in
 *                  flight, every completed fragment's bytes that are not yet in
 *                  the aggregate, and every unexpected entry. No fragment, and
 *                  no entry of any name, escapes the ceiling.
 *   progressBytes  the media acquired so far, each byte ONCE: the aggregate, the
 *                  fragment in flight, and a completed fragment's not-yet-
 *                  appended bytes only when they are known exactly.
 *
 * "Not yet in the aggregate" is exact whenever the monitor saw that fragment in
 * flight: under `--concurrent-fragments=1` the pinned `FragmentFD` appends
 * fragments strictly one after another, so while fragment N is in flight the
 * aggregate holds exactly the bytes before N. A completed fragment the monitor
 * never saw in flight is charged WHOLE by the guard — it may then be counted a
 * second time inside the aggregate it is being appended to, which is the
 * conservative direction — and not at all by progress, which therefore never
 * counts a fragment twice.
 *
 * For a progressive run the two are the same single number the monitor has
 * always produced.
 */
type ObservedAcquisitionBytes = {
  readonly guardBytes: number;
  readonly progressBytes: number;
};

// ── One monitored acquisition subprocess (shared) ────────────────────────────

/**
 * Runs ONE acquisition subprocess under the actual-byte monitor (§30), and
 * resolves only once it has exited zero — with its monitor already dead.
 *
 * Shared by the single-source downloader and by EACH half of a split pair, so
 * the load-bearing lifecycle rules below exist once rather than in two copies
 * that could drift. It owns no byte policy and no progress arithmetic:
 * `onObserved` receives what THIS run holds on disk and decides both.
 *
 * WHAT is observed follows the run's acquisition layout
 * (GENERIC-SEGMENTED-DASH-EXECUTION-001):
 *
 *   progressive  the run's `.part`, else its final path — exactly as before,
 *                one stat each, and one number for both readings;
 *   segmented    every entry the run added to the job directory, read against
 *                the pinned `FragmentFD` grammar (`classifySegmentedAcquisitionEntry`),
 *                the aggregate first, and charged as `ObservedAcquisitionBytes`
 *                describes: the aggregate, the fragment in flight, completed
 *                fragment bytes not yet appended, and anything unexpected.
 *
 * Nor does it own an abort cause. The first-cause latch belongs to the calling
 * OPERATION and is only read here, through `abortCause`, so the two runs of a
 * split pair are interpreted by one latch rather than two that could disagree.
 */
async function runMonitoredAcquisition(opts: {
  readonly runner: typeof runProcess;
  /**
   * THIS run's byte allowance: what `--max-filesize` receives, and the only
   * ceiling a refusal line may name. One value for both, so the command and
   * the refusal classification cannot disagree about which run they describe.
   */
  readonly maxFileSizeBytes: number;
  /**
   * Built lazily, inside the guarded region — where the single-source
   * downloader has always built it — so an argv failure is classified by the
   * same catch as every other failure of the run. It is handed the allowance
   * rather than closing over a copy of its own.
   */
  readonly buildArgv: (maxFileSizeBytes: number) => readonly string[];
  readonly workDir: string;
  /**
   * The job directory's exact entries before this run. A size refusal must
   * leave precisely these behind — plus, at most, this run's own `.part` (see
   * `isPinnedRefusalShape`): nothing else created and nothing removed.
   */
  readonly entriesBefore: readonly string[];
  /**
   * The artifacts already validated in this job directory before this run:
   * none, or a split pair's video half before its audio run. A size refusal
   * must leave each of them exactly as it was validated.
   */
  readonly priorArtifacts: readonly GenericSplitSourceArtifact[];
  readonly readDir: (path: string) => Promise<string[]>;
  readonly timeoutMs: number;
  /** The operation-owned controller's signal: one abort path to the group. */
  readonly signal: AbortSignal;
  /** The caller's own signal, consulted only to recognise a real cancellation. */
  readonly callerSignal: AbortSignal | undefined;
  /** Reads the operation's one-way first-cause latch. */
  readonly abortCause: () => AbortCause;
  /** How THIS run's approved source lays its bytes down; chooses the sampler. */
  readonly layout: GenericAcquisitionLayout;
  readonly partPath: string;
  readonly finalPath: string;
  /** LD-3c: closed, typed observations; neither ever throws. */
  readonly observeFile: (path: string) => Promise<FileObservation>;
  readonly observeDirectory: (path: string) => Promise<DirectoryObservation>;
  readonly pollMs: number;
  /** Called synchronously, and ONLY while this run's monitor is live. */
  readonly onObserved: (observed: ObservedAcquisitionBytes) => void;
  /** Observation only (LD-3a): never consulted, and never part of the byte guard. */
  readonly activity: AcquisitionActivitySink | undefined;
  readonly activityPhase: AcquisitionActivityPhase;
}): Promise<void> {
  const { observeFile, partPath, finalPath } = opts;

  // ── monitor liveness gate (CORRECTION-01 §7/§8) ──────────────────────────
  //
  // `clearInterval` alone proves nothing: a sample already suspended on a
  // filesystem await resumes AFTER the timer is gone and would then emit
  // progress or abort, crossing the acquisition -> processing boundary. Worse,
  // by then the executor may have committed `beginProcessing()`, so a late
  // `downloading` progress write would be a state conflict that aborts a job
  // which had actually succeeded.
  //
  // So every side effect is gated on a liveness flag that `stopMonitor()` clears
  // SYNCHRONOUSLY. Because the event loop is single-threaded, any continuation
  // scheduled after that point observes `false` and becomes a pure no-op.
  //
  // SPLIT-03: the flag is per RUN. When a split pair's video run settles, its
  // monitor is dead before the video artifact is validated, before the audio
  // monitor exists and before the audio child is spawned — so a late video
  // sample can neither report progress during audio nor abort the audio child.
  let monitorActive = true;

  // Activity evidence (LD-3a), reported only from inside the gated samples below
  // and only after the byte guard has seen the sample. `onObserved` decides what
  // the guard and progress count; this reports the same raw per-run reading,
  // never a split pair's monotonic display floor.
  //
  // LD-3c: each sample first CONCLUDES, from typed observations, one of
  //
  //   a reading   a complete byte count for this run          -> `bytes`
  //   absent      the run holds no file (no entry at all)     -> nothing until the
  //               run has held bytes, then `sample-gap`: a file the run held
  //               being gone is never 0 bytes and never a discard
  //   unreadable  a file or the job directory could not be read, or a
  //               segmented listing could not be read completely
  //                                                           -> `sample-gap`,
  //               from the phase's start: an observer that cannot see is never
  //               "no file yet", so the window never runs on missing evidence
  //
  // The byte guard and the browser progress are fed exactly as before, from
  // every byte count a sample could read, whatever it concludes.
  let seenBytes = false;
  const reportReading = (totalBytes: number) => {
    seenBytes ||= totalBytes > 0;
    reportActivity(opts.activity, { kind: "bytes", totalBytes, evidence: "filesystem" });
  };
  const reportAbsent = () => {
    if (seenBytes) reportActivity(opts.activity, { kind: "sample-gap" });
  };
  const reportUnreadable = () => {
    reportActivity(opts.activity, { kind: "sample-gap" });
  };

  const sampleProgressive = async () => {
    if (!monitorActive) return;

    // Either path may be absent: before yt-dlp creates the file, and after it
    // renames `.part` away. Neither is an error. The final path is read only
    // when the `.part` held no byte count, exactly as before.
    const part = await observeFile(partPath);
    if (!monitorActive) return;

    const final = part.kind === "bytes" ? null : await observeFile(finalPath);
    if (!monitorActive) return;

    const readable = part.kind === "bytes" ? part : final?.kind === "bytes" ? final : null;
    if (readable !== null) {
      opts.onObserved({ guardBytes: readable.bytes, progressBytes: readable.bytes });
      // A final file read beside an unreadable `.part` is a lower bound, not a
      // complete reading: the guard charges it, the evidence does not take it.
      if (part.kind === "unreadable") reportUnreadable();
      else reportReading(readable.bytes);
      return;
    }

    if (part.kind === "absent" && final?.kind === "absent") reportAbsent();
    else reportUnreadable();
  };

  // GENERIC-SEGMENTED-DASH-EXECUTION-001. A segmented run's in-flight fragment
  // has an index-bearing name no fixed path can anticipate, so the job
  // directory itself is listed. Everything the run ADDED counts — entries that
  // were there before it (a split pair's validated video half) are the
  // caller's, already inside its combined budget. Names are only classified
  // here, never accepted: a transient entry the job directory legitimately
  // sees mid-run (`HOME` and `TMPDIR` point into it) is still counted by the
  // guard, and the run's success is decided by the exact directory proof that
  // follows it.
  const finalName = basename(finalPath);
  // PER RUN: for each fragment seen in flight, the aggregate size it will
  // extend (see `ObservedAcquisitionBytes`). At most the one or two fragments
  // currently on disk are remembered; the rest are pruned.
  const aggregateBefore = new Map<string, number>();
  const sampleSegmented = async () => {
    if (!monitorActive) return;

    // LD-3c: a missing or unreadable JOB DIRECTORY is never "no file yet". It
    // is the run's own workspace, created before the run and removed only after
    // it, unlike a fragment, which legitimately comes and goes.
    const listing = await opts.observeDirectory(opts.workDir);
    if (!monitorActive) return;
    if (listing.kind !== "entries") {
      reportUnreadable();
      return;
    }

    const before = new Set(opts.entriesBefore);
    const owned = listing.names
      .filter((name) => !before.has(name))
      .map((name) => ({ name, kind: classifySegmentedAcquisitionEntry(finalName, name) }))
      // The bookkeeping file is JSON state, not media, and is bounded by the
      // pinned writer (a handful of integers); it is refused at completion.
      .filter((entry) => entry.kind !== "bookkeeping")
      // The aggregate FIRST, so every fragment below is stat'ed after it.
      .sort((a, b) => Number(a.kind !== "aggregate") - Number(b.kind !== "aggregate"));
    if (owned.length === 0) {
      // Nothing of this run on disk: before the first write, just what the job
      // directory looks like; afterwards, the files it held are gone.
      reportAbsent();
      return;
    }

    let aggregate = 0;
    // LD-3c: whether `aggregate` is a REAL reading of every aggregate entry
    // listed — none listed is a true zero — so it can serve as the base a
    // fragment in flight will extend. An unreadable or raced aggregate never
    // becomes a guessed base of zero.
    let aggregateKnown = true;
    let inFlight = 0;
    let unexpected = 0;
    const completed: Array<{ readonly name: string; readonly size: number }> = [];
    let sized = 0;
    let complete = true;
    for (const entry of owned) {
      // Any entry may vanish between the listing and its stat — a fragment is
      // renamed, appended and removed in quick succession. That is not an
      // error, but it is not a complete reading either: the next sample sees
      // the new state, and this one is never evidence of fewer bytes.
      const seen = await observeFile(join(opts.workDir, entry.name));
      if (!monitorActive) return;
      if (seen.kind !== "bytes") {
        complete = false;
        if (entry.kind === "aggregate") aggregateKnown = false;
        continue;
      }
      const size = seen.bytes;
      sized += 1;
      switch (entry.kind) {
        case "aggregate":
          aggregate += size;
          break;
        case "fragment-in-flight": {
          inFlight += size;
          // This fragment was still in flight AFTER the aggregate was read, so
          // that reading predates its append: it is exactly the aggregate this
          // fragment will extend — when it was read.
          const fragment = entry.name.slice(0, -".part".length);
          if (aggregateKnown && !aggregateBefore.has(fragment)) aggregateBefore.set(fragment, aggregate);
          break;
        }
        case "fragment-complete":
          completed.push({ name: entry.name, size });
          break;
        default:
          unexpected += size;
      }
    }
    if (sized === 0) {
      // Every entry listed vanished or could not be read.
      reportUnreadable();
      return;
    }

    let pendingCharged = 0;
    let pendingKnown = 0;
    for (const fragment of completed) {
      const base = aggregateBefore.get(fragment.name);
      if (base === undefined) {
        // Never seen in flight: charged whole, and never counted as progress.
        pendingCharged += fragment.size;
        continue;
      }
      const notYetAppended = Math.max(0, base + fragment.size - aggregate);
      pendingCharged += notYetAppended;
      pendingKnown += notYetAppended;
    }
    const present = new Set(owned.map((entry) => entry.name));
    for (const fragment of [...aggregateBefore.keys()]) {
      if (!present.has(fragment) && !present.has(`${fragment}.part`)) aggregateBefore.delete(fragment);
    }

    opts.onObserved({
      guardBytes: aggregate + inFlight + pendingCharged + unexpected,
      progressBytes: aggregate + inFlight + pendingKnown,
    });
    // A partial reading is charged by the guard but is never evidence: three
    // such dips would otherwise confirm a discard whose recovery is then
    // credited as new bytes.
    if (complete) reportReading(aggregate + inFlight + pendingKnown);
    else reportUnreadable();
  };

  const sample = opts.layout === "segmented" ? sampleSegmented : sampleProgressive;

  let timer: ReturnType<typeof setInterval> | null = null;
  let sampling = false;
  const startMonitor = () => {
    timer = setInterval(() => {
      // Never overlap samples: a slow stat must not queue more work.
      if (sampling) return;
      sampling = true;
      void sample()
        .catch(() => {
          /* a stat failure must never throw into the event loop */
        })
        .finally(() => {
          sampling = false;
        });
    }, opts.pollMs);
    // The timer must never keep the process alive on its own (§31).
    timer.unref?.();
  };
  /**
   * Permanently disarms the monitor. Idempotent.
   *
   * Clearing the flag comes FIRST and synchronously, so an in-flight sample is
   * neutralised even though its filesystem await has not resolved yet. The
   * timer is then cleared so no further sample is scheduled.
   */
  const stopMonitor = () => {
    monitorActive = false;
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  let result: RunResult;
  try {
    reportActivity(opts.activity, { kind: "phase-started", phase: opts.activityPhase });
    startMonitor();
    result = await opts.runner({
      command: YTDLP_RUNTIME.pythonPath,
      args: [...opts.buildArgv(opts.maxFileSizeBytes)],
      timeoutMs: opts.timeoutMs,
      env: buildYtdlpDownloadEnvironment({ workDir: opts.workDir }),
      signal: opts.signal,
      maxStdoutBytes: YTDLP_DOWNLOAD_MAX_STDOUT_BYTES,
      maxStderrBytes: YTDLP_DOWNLOAD_MAX_STDERR_BYTES,
    });
    // Disarm on the success path too, synchronously, so no in-flight sample can
    // emit progress or abort while the artifact is being validated, while the
    // next half of a split pair starts, or once the executor moves on to
    // `beginProcessing()`.
    stopMonitor();
    reportActivity(opts.activity, { kind: "phase-ended" });
  } catch (err: unknown) {
    // Disarm FIRST, before anything is interpreted. Otherwise a sample whose
    // stat resolves in this same turn could still latch a cause and convert an
    // already-determined TIMEOUT into a TOO_LARGE (§13).
    stopMonitor();
    reportActivity(opts.activity, { kind: "settled", outcome: failedRunOutcome(opts, err) });

    // An internal size abort is a TOO_LARGE, not a cancellation. Checked before
    // the signal so it cannot be misreported as the user's own cancel (§30) —
    // and, because the cause latch is one-way, a caller abort that arrived
    // afterwards cannot overwrite it either.
    if (opts.abortCause() === "overflow") throw new AppError("TOO_LARGE");
    // LD-3c: a watchdog's stop is its own outcome, on the same terms: read from
    // the one-way latch, before the caller's signal, so the execution abort that
    // follows a stop can never turn it into a cancellation.
    if (opts.abortCause() === "inactivity") throw new AppError("TIMEOUT");
    if (opts.abortCause() === "observation-lost") throw new AppError("PROCESSING_FAILED");
    // Real cancellation propagates verbatim so the executor can tell it apart.
    if (opts.callerSignal?.aborted) throw err;
    if (err instanceof ProcessOutputLimitError) {
      // Over-limit output is never surfaced. The process group is already
      // terminated by the runner.
      throw new AppError("EXTRACTION_FAILED");
    }
    if (err instanceof AppError && err.code === "TIMEOUT") throw new AppError("TIMEOUT");
    throw new AppError("EXTRACTOR_UNAVAILABLE");
  } finally {
    stopMonitor();
  }

  if (result.code !== 0) {
    // stderr ALONE classifies a failed run: every error the pinned release
    // reports goes there. stdout carries yt-dlp's status lines, which echo the
    // URL and upstream-controlled strings, so it must never steer a failure
    // code. Both streams are read only in this function — stdout through
    // `isPinnedMaxFilesizeRefusal` — and then dropped with the RunResult:
    // never logged, persisted, attached to the thrown error, or returned. The
    // closed cause travels beside the error, never inside it.
    throw withAcquisitionFailureCause(
      new AppError(classifyDownloadFailure(result.stderr)),
      diagnoseDownloadFailure(result.stderr),
    );
  }

  // ── a zero exit that is the pinned downloader's size refusal ─────────────
  //
  // A zero exit is yt-dlp's opinion, and for a `--max-filesize` refusal that
  // opinion is "nothing went wrong" (see `isPinnedMaxFilesizeRefusal`).
  // Without this step the refusal reaches artifact validation as a missing
  // file, and a size refusal is reported as a processing failure.
  //
  // TOO_LARGE needs ALL of: the witness for THIS run's allowance, no earlier
  // cause, and a job directory holding exactly what that refusal can leave —
  // nothing new, or only this run's own partial `.part` — with every artifact
  // validated before this run intact. Anything short of that returns, and the
  // ordinary validation refuses it exactly as before.
  //
  // The witness is `HttpFD`'s own line for a PROGRESSIVE download. A segmented
  // run never prints it: its fragments are fetched by the pinned
  // `HttpQuietDownloader`, whose `to_screen` is a no-op, and a refused fragment
  // is a failed fragment that exits non-zero. So a segmented run's stdout is
  // never read as a size refusal at all; its bytes are bounded by the segmented
  // guard, and a zero exit is judged by the exact directory proof alone.
  if (opts.layout !== "progressive") return;
  if (!isPinnedMaxFilesizeRefusal(result.stdout, opts.maxFileSizeBytes)) return;
  throwIfEarlierCause(opts);
  if (!(await isPinnedRefusalShape(opts))) return;
  // The shape proof yielded to the event loop, so check again: a cause that
  // arrived meanwhile was still established before this classification.
  throwIfEarlierCause(opts);
  throw new AppError("TOO_LARGE");
}

/**
 * How a run that REJECTED ended, for the activity record. The same order as the
 * failure path it mirrors, and it reads only what that path reads. A runner
 * TIMEOUT is this acquisition's absolute deadline: the runner's budget is what
 * was left of it. A non-zero exit never comes through here, so a stderr that
 * says "timed out" stays a failure rather than a deadline.
 */
function failedRunOutcome(
  opts: {
    readonly abortCause: () => AbortCause;
    readonly callerSignal: AbortSignal | undefined;
  },
  err: unknown,
): AcquisitionActivityOutcome {
  const cause = opts.abortCause();
  // LD-3c: a watchdog's stop is neither a cancellation nor the absolute deadline.
  if (cause === "overflow" || cause === "inactivity" || cause === "observation-lost") return "failed";
  if (opts.callerSignal?.aborted) return "cancelled";
  if (err instanceof AppError && err.code === "TIMEOUT") return "deadline-exceeded";
  return "failed";
}

/**
 * True when the job directory holds EXACTLY what a pinned `--max-filesize`
 * refusal of this run can leave behind. There are two such shapes, and only
 * two (see `MAX_FILESIZE_REFUSAL_LINE`):
 *
 *   A. refused on the download's FIRST response: `entriesBefore`, untouched;
 *   B. refused on a LATER response — the next chunk of a chunked source, or a
 *      resumed retry: `entriesBefore` plus this run's own `.part`, holding
 *      what the earlier responses delivered.
 *
 * In shape B the `.part` must pass the same containment, symlink and
 * regular-file proof as a delivered artifact, and hold at least one byte and
 * no more than this run's allowance: the pinned check admitted each earlier
 * response only while `resume_len` plus its length stayed within it. A `.part`
 * past the allowance is the actual-byte guard's to report, never this shape's.
 *
 * In both shapes, every artifact validated before this run must still pass its
 * own proof at exactly its validated size.
 *
 * A question, never an assertion. Anything else — an unreadable directory, a
 * final file, a side file, a fragment, another name or extension, a symlink,
 * a directory or a FIFO where the `.part` should be — is "no", and the
 * ordinary validation then refuses it exactly as before. Nothing is deleted:
 * the `.part` is left for the job directory's lifecycle owner, the executor.
 */
async function isPinnedRefusalShape(opts: {
  readonly workDir: string;
  readonly entriesBefore: readonly string[];
  readonly priorArtifacts: readonly GenericSplitSourceArtifact[];
  readonly partPath: string;
  readonly maxFileSizeBytes: number;
  readonly readDir: (path: string) => Promise<string[]>;
}): Promise<boolean> {
  let entries: string[];
  try {
    entries = await opts.readDir(opts.workDir);
  } catch {
    return false;
  }
  if (!sameEntries(entries, opts.entriesBefore)) {
    // Not shape A, so it is shape B or nothing.
    if (!sameEntries(entries, [...opts.entriesBefore, basename(opts.partPath)])) return false;
    const partBytes = await containedFileSizeOrNull(
      opts.workDir,
      opts.partPath,
      opts.maxFileSizeBytes,
    );
    if (partBytes === null) return false;
  }
  for (const prior of opts.priorArtifacts) {
    const size = await containedFileSizeOrNull(opts.workDir, prior.filePath, prior.fileSize);
    if (size !== prior.fileSize) return false;
  }
  return true;
}

/**
 * Throws for a cause that was established BEFORE a zero exit is interpreted,
 * in the order the failure path uses: an internal overflow stays TOO_LARGE, a
 * watchdog's stop stays its own outcome (LD-3c), and a caller abort — a user
 * cancellation or an operator shutdown — stays a cancellation and is never
 * reported as a size refusal.
 */
function throwIfEarlierCause(opts: {
  readonly abortCause: () => AbortCause;
  readonly callerSignal: AbortSignal | undefined;
}): void {
  if (opts.abortCause() === "overflow") throw new AppError("TOO_LARGE");
  if (opts.abortCause() === "inactivity") throw new AppError("TIMEOUT");
  if (opts.abortCause() === "observation-lost") throw new AppError("PROCESSING_FAILED");
  if (opts.callerSignal?.aborted) {
    throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
  }
}

// ── The split-pair downloader (SPLIT-03) ─────────────────────────────────────

/** One half's fixed, role-derived destination. */
type SplitHalfPaths = {
  readonly role: GenericSplitRole;
  readonly container: string;
  /** The approved member's acquisition layout: which grammar monitors it. */
  readonly layout: GenericAcquisitionLayout;
  /** The exact directory entry a successful run of this half leaves behind. */
  readonly name: string;
  readonly finalPath: string;
  readonly partPath: string;
};

function splitHalfPaths(
  workDir: string,
  role: GenericSplitRole,
  member: GenericSourceSelection,
): SplitHalfPaths {
  const container = member.container;
  return {
    role,
    container,
    layout: genericAcquisitionLayout(member.protocol),
    name: `${YTDLP_SPLIT_OUTPUT_BASENAMES[role]}.${container}`,
    finalPath: expectedSplitSourcePath(workDir, role, container),
    partPath: expectedSplitPartPath(workDir, role, container),
  };
}

/**
 * The aggregate total for PROGRESS, or `null`.
 *
 * Known only when BOTH members reported a positive safe-integer size and their
 * safe sum fits the combined budget. It is a progress hint and nothing else:
 * no byte decision anywhere reads it, in either direction (§15).
 */
function splitKnownTotal(
  pair: GenericSplitExecutionPlan["pair"],
  maxBytes: number,
): number | null {
  const video = pair.video.fileSize;
  const audio = pair.audio.fileSize;
  if (video === null || audio === null) return null;
  if (!Number.isSafeInteger(video) || !Number.isSafeInteger(audio)) return null;
  if (video <= 0 || audio <= 0) return null;
  const sum = video + audio;
  return Number.isSafeInteger(sum) && sum <= maxBytes ? sum : null;
}

/**
 * Acquires BOTH sources of one approved split pair: the video-only member,
 * then the audio-only member, as two independent single-source yt-dlp runs.
 *
 * PRODUCT-REACHABLE. Since SPLIT-04 the JobExecutor calls this for a
 * `merge-split` plan, while the durable job says `downloading`, and since
 * SPLIT-05 generic analysis builds split preset sources, so ordinary
 * Production jobs reach it.
 *
 * Order of operations is a security property:
 *
 *   1. re-validate the plan — a pair, and nothing else;
 *   2. re-validate the submitted URL (§25) — ONE URL, used by both halves;
 *   3. refuse an already-cancelled caller;
 *   4. fix ONE deadline for the whole call;
 *   5. verify the EXACT pinned runtime, ONCE;
 *   6. VIDEO: exactly-empty workDir -> acquire -> validate;
 *   7. AUDIO: exactly-{video} workDir -> acquire within the REMAINING time and
 *      bytes -> validate;
 *   8. assert the combined size one final time.
 *
 * Steps 1-3 complete before ANY process is spawned, exactly as for a single
 * source. Everything after them shares:
 *
 *   - ONE deadline: probe + video + audio together get the configured budget
 *     once, never a fresh budget per subprocess;
 *   - ONE combined byte budget: `videoBytes + audioBytes <= maxFileSizeBytes`,
 *     enforced on ACTUAL bytes — extractor-reported sizes are progress hints,
 *     never authority;
 *   - ONE operation-owned AbortController linked to the caller, reaching
 *     whichever subprocess currently owns execution;
 *   - ONE first-cause latch, so a cancellation stays a cancellation and an
 *     overflow stays TOO_LARGE whichever half was running;
 *   - ONE monotonic aggregate progress stream.
 *
 * Strictly sequential, video first. The halves never overlap, which is what
 * keeps the byte budget, the deadline, cancellation and failure attribution
 * simple enough to audit.
 *
 * It performs NO local media work — no FFmpeg, no ffprobe, no merge — and
 * imports nothing that could. A failure of EITHER half fails the whole call:
 * there is no partial result, no substitute source and no retry. The workDir is
 * left to its lifecycle owner, the JobExecutor, to remove.
 */
export function downloadGenericSplitSources(
  url: string,
  workDir: string,
  plan: GenericSplitExecutionPlan,
  deps: GenericDownloadDeps,
): Promise<GenericSplitSourcesDownload> {
  return observeAcquisitionSettlement(
    deps.activity,
    () => deps.signal?.aborted === true,
    () => acquireGenericSplitSources(url, workDir, plan, deps),
  );
}

async function acquireGenericSplitSources(
  url: string,
  workDir: string,
  plan: GenericSplitExecutionPlan,
  deps: GenericDownloadDeps,
): Promise<GenericSplitSourcesDownload> {
  const runner = deps.runner ?? runProcess;
  const probe = deps.probeRuntime ?? probeYtdlpRuntime;
  const validate = deps.validateUrl ?? assertSafeUrl;
  const clock = deps.clock ?? Date.now;
  const observeFile = fileObserverFor(deps);
  const observeDirectory = directoryObserverFor(deps);
  const readDir = deps.readDir ?? ((p: string) => fsReaddir(p));
  const pollMs = deps.sizePollMs ?? YTDLP_DOWNLOAD_SIZE_POLL_MS;

  // 1. The plan is re-parsed rather than trusted. The whole-plan schema is the
  //    authority for everything a pair must satisfy — `strategy: "yt-dlp"`,
  //    the SPLIT-01 pair invariants, the closed video-preset vocabulary, and a
  //    target equal to the closed pair table's — so none of that is restated
  //    here as a check that could never fire. What this adds is the refusal of
  //    every OTHER operation: the input type already excludes single-source
  //    plans, and this makes it true at runtime as well.
  const checkedPlan = GenericExecutionPlanSchema.safeParse(plan);
  if (!checkedPlan.success) throw new AppError("FORMAT_UNAVAILABLE");
  if (checkedPlan.data.operation !== "merge-split") throw new AppError("FORMAT_UNAVAILABLE");
  const validPlan = checkedPlan.data;

  if (!isAbsolute(workDir)) throw new AppError("PROCESSING_FAILED");
  const maxBytes = deps.limits.maxFileSizeBytes;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new AppError("PROCESSING_FAILED");
  }
  // The acquisition time limit is injected, never defaulted here: a missing or
  // malformed one is a composition fault, refused before any work.
  if (!hasAcquisitionTimeLimit(deps.limits)) {
    throw new AppError("PROCESSING_FAILED");
  }

  // Each half's fixed final and `.part` paths, from ROLE + approved container.
  // The role basenames differ, so these four paths cannot collide — and that is
  // proven here, before anything runs, rather than assumed (§18).
  const video = splitHalfPaths(workDir, "video", validPlan.pair.video);
  const audio = splitHalfPaths(workDir, "audio", validPlan.pair.audio);
  const paths = [video.finalPath, video.partPath, audio.finalPath, audio.partPath];
  if (new Set(paths).size !== paths.length) throw new AppError("PROCESSING_FAILED");
  // LD-3d: ONE retry policy for the whole call, so both halves run under the
  // same one; each half's subprocess holds its own yt-dlp budget, but never a
  // deadline of its own (the audio half gets what the video half left).
  const retryPolicy = selectYtdlpAcquisitionRetryPolicy(deps);

  // 2. The Worker's own URL/SSRF validation, ONCE, before anything is spawned.
  //    Both halves use this same validated URL: the API has no way to accept
  //    a second one.
  const { url: safeUrl } = await validate(url);

  // 3. An already-cancelled caller gets no subprocess at all.
  if (deps.signal?.aborted) {
    throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
  }

  // 4. ONE deadline for the WHOLE call — probe, video and audio. Each
  //    subprocess receives only what is left of it.
  const deadline = clock() + acquisitionBudgetMs(deps.limits);
  reportActivity(deps.activity, { kind: "deadline-armed", limitMs: acquisitionBudgetMs(deps.limits) });

  // ONE operation-owned controller and ONE first-cause latch for the whole
  // call, linked to the caller before the probe starts, so user cancellation
  // and operator shutdown reach whichever subprocess currently owns execution
  // and both halves are interpreted by the same latch (CORRECTION-01 §11).
  const controller = new AbortController();
  let abortCause: AbortCause = null;
  const abortOnce = (cause: NonNullable<AbortCause>, reason: unknown) => {
    if (abortCause !== null) return;
    abortCause = cause;
    controller.abort(reason);
  };
  const relayCallerAbort = () => abortOnce("caller", deps.signal?.reason);
  if (deps.signal) {
    if (deps.signal.aborted) relayCallerAbort();
    else deps.signal.addEventListener("abort", relayCallerAbort, { once: true });
  }
  // LD-3c: a watchdog's stop latches its own cause on the same controller, for
  // whichever half is running, under the one deadline.
  const unlinkStops = linkAcquisitionStops(deps, abortOnce, () => clock() >= deadline);

  // Nothing is running between the halves, so a pending abort there is a
  // caller cancellation — or an overflow, or a watchdog's stop, the video run
  // latched in its final instant. The latch decides which, exactly as it does
  // mid-run.
  const throwIfAborted = () => {
    if (!controller.signal.aborted) return;
    if (abortCause === "overflow") throw new AppError("TOO_LARGE");
    if (abortCause === "inactivity") throw new AppError("TIMEOUT");
    if (abortCause === "observation-lost") throw new AppError("PROCESSING_FAILED");
    throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
  };

  try {
    // 5. The EXACT pinned runtime, probed ONCE for both halves, inside the
    //    shared deadline and under the operation's controller.
    const probeBudgetMs = Math.min(YTDLP_PROBE_TIMEOUT_MS, deadline - clock());
    if (probeBudgetMs <= 0) throw deadlinePassedAtBoundary(deps.activity);
    const runtime = await probe({ signal: controller.signal, timeoutMs: probeBudgetMs });
    if (!runtime.available) throw new AppError("EXTRACTOR_UNAVAILABLE");

    // ── one monotonic aggregate progress stream (§31-§37) ──────────────────
    //
    // The durable job just says `downloading`, so the stream is ONE stream,
    // never "video 0->100, then audio 0->100". `downloadedBytes` counts actual
    // bytes: the observed video bytes, then the VALIDATED video bytes plus the
    // observed audio bytes.
    const knownTotal = splitKnownTotal(validPlan.pair, maxBytes);
    const startedAt = clock();
    let reportedBytes = 0;
    const report = (aggregate: number) => {
      // A monotonic floor: a restarted `.part` must never make the aggregate
      // visibly move backwards.
      reportedBytes = Math.max(reportedBytes, aggregate);
      if (!deps.onProgress) return;
      const downloaded = reportedBytes;
      const now = clock();
      // Averaged over the whole acquisition, and NOT reset at the audio
      // boundary.
      const speed =
        now > startedAt ? Math.max(0, (downloaded * 1000) / (now - startedAt)) : null;
      deps.onProgress({
        // Without a coherent total there is no honest percentage — and never
        // one made up from the configured maximum.
        progress:
          knownTotal !== null
            ? Math.min(100, Math.max(0, (downloaded / knownTotal) * 100))
            : null,
        downloadedBytes: downloaded,
        totalBytes: knownTotal,
        speed,
        eta:
          knownTotal !== null && speed !== null && speed > 0
            ? Math.max(0, (knownTotal - downloaded) / speed)
            : null,
        stage: "Downloading",
      });
    };

    /**
     * One half: exact prior directory state -> spawn within the REMAINING time
     * and bytes -> exact posterior directory state -> independent artifact
     * proof. No ffprobe: stream shape was approved by fresh analysis and bound
     * by the selector; probing local media is processing, not downloading.
     */
    const acquireHalf = async (
      half: SplitHalfPaths,
      acquiredBytes: number,
      entriesBefore: readonly string[],
      // The validated artifacts among `entriesBefore`, re-proven only if this
      // half's run is a `--max-filesize` refusal (see `isPinnedRefusalShape`).
      priorArtifacts: readonly GenericSplitSourceArtifact[],
    ): Promise<GenericSplitSourceArtifact> => {
      // Refuses ANY residue — including a pre-existing entry at this half's own
      // final or `.part` path (§41). Nothing is deleted and continued past.
      await assertExactEntries(workDir, entriesBefore, readDir);

      // Synchronous from here to the spawn, so nothing can interleave between
      // these checks and the child starting.
      throwIfAborted();
      const allowance = maxBytes - acquiredBytes;
      if (allowance <= 0) throw new AppError("TOO_LARGE");
      const timeoutMs = deadline - clock();
      if (timeoutMs <= 0) throw deadlinePassedAtBoundary(deps.activity);

      await runMonitoredAcquisition({
        runner,
        maxFileSizeBytes: allowance,
        buildArgv: (runAllowance) =>
          buildYtdlpSplitDownloadArgv({
            validatedUrl: safeUrl,
            workDir,
            plan: validPlan,
            role: half.role,
            maxFileSizeBytes: runAllowance,
            retryPolicy,
          }),
        workDir,
        // Exactly what this half found: nothing before the video run, the
        // validated video artifact before the audio one.
        entriesBefore,
        priorArtifacts,
        readDir,
        timeoutMs,
        signal: controller.signal,
        callerSignal: deps.signal,
        abortCause: () => abortCause,
        // Per HALF, from that member's own approved protocol: a DASH video
        // half and an HTTPS audio half are monitored each by its own grammar.
        layout: half.layout,
        partPath: half.partPath,
        finalPath: half.finalPath,
        observeFile,
        observeDirectory,
        pollMs,
        onObserved: ({ guardBytes, progressBytes }) => {
          // The COMBINED live guard: bytes already validated for earlier halves
          // plus EVERY byte this half's run holds — for a segmented half, its
          // aggregate and any fragment on disk — measured from actual files.
          if (acquiredBytes + guardBytes > maxBytes) {
            abortOnce("overflow", new AppError("TOO_LARGE"));
            return;
          }
          // Progress counts each acquired byte once; `report` keeps the one
          // aggregate stream monotonic across fragment moves and restarts.
          report(acquiredBytes + progressBytes);
        },
        activity: deps.activity,
        activityPhase: half.role,
      });

      await assertExactEntries(workDir, [...entriesBefore, half.name], readDir);
      return statAcquiredArtifact({
        workDir,
        container: half.container,
        finalPath: half.finalPath,
        maxBytes: allowance,
      });
    };

    // 6. VIDEO first, from an EMPTY job directory, with the whole byte budget.
    const videoArtifact = await acquireHalf(video, 0, [], []);

    // 7. AUDIO second — only after the video artifact is proven — with only what
    //    the video left of the deadline and of the byte budget.
    const audioArtifact = await acquireHalf(
      audio,
      videoArtifact.fileSize,
      [video.name],
      [videoArtifact],
    );

    // The audio run shared the job directory, so the video artifact returned
    // must still be the one that was validated.
    const videoNow = await statAcquiredArtifact({
      workDir,
      container: video.container,
      finalPath: video.finalPath,
      maxBytes,
    });
    if (videoNow.fileSize !== videoArtifact.fileSize) throw new AppError("PROCESSING_FAILED");

    // 8. The acquisition layer's final combined-size assertion. The merged
    //    output is bounded again, separately, by the merge primitive; neither
    //    check replaces the other, and no merge headroom is assumed here.
    const totalFileSize = videoArtifact.fileSize + audioArtifact.fileSize;
    if (!Number.isSafeInteger(totalFileSize) || totalFileSize > maxBytes) {
      throw new AppError("TOO_LARGE");
    }

    return { video: videoArtifact, audio: audioArtifact, totalFileSize };
  } finally {
    deps.signal?.removeEventListener("abort", relayCallerAbort);
    unlinkStops();
  }
}

// ── Final artifact validation (§29) ──────────────────────────────────────────

/**
 * Independently validates the local original after a successful exit.
 *
 * A zero exit status is yt-dlp's opinion; this is the Worker's. Every property
 * the rest of the pipeline relies on is proven here rather than assumed, and an
 * unexpected local shape is refused rather than guessed at — picking "the
 * probable file" out of an unexpected directory is exactly how a fragment or a
 * leftover artifact becomes the delivered media.
 */
async function validateAcquiredSource(opts: {
  workDir: string;
  container: string;
  finalPath: string;
  maxBytes: number;
  readDir: (path: string) => Promise<string[]>;
}): Promise<GenericOriginalDownload> {
  const { workDir, container, finalPath, maxBytes, readDir } = opts;

  const expectedName = `${YTDLP_DOWNLOAD_OUTPUT_BASENAME}.${container}`;

  // A successful run leaves EXACTLY the one expected file. This single check
  // subsumes: a surviving `.part`, retained fragments (`.part-FragN`), a second
  // media file from a merge that should not have happened, and any side file a
  // future option might write.
  await assertExactEntries(workDir, [expectedName], readDir);

  return statAcquiredArtifact({ workDir, container, finalPath, maxBytes });
}

/**
 * Proves the job directory holds EXACTLY `expected` — no more, no fewer —
 * whatever order the directory happens to enumerate in.
 *
 * Shared by both primitives. The single-source downloader expects one name; a
 * split pair expects, in turn, nothing, then the video artifact, then both.
 * An unexpected entry is refused rather than guessed about: picking "the
 * probable file" out of an unexpected directory is exactly how a fragment or
 * a leftover artifact becomes the delivered media.
 */
async function assertExactEntries(
  workDir: string,
  expected: readonly string[],
  readDir: (path: string) => Promise<string[]>,
): Promise<void> {
  let entries: string[];
  try {
    entries = await readDir(workDir);
  } catch {
    throw new AppError("PROCESSING_FAILED");
  }
  if (!sameEntries(entries, expected)) throw new AppError("PROCESSING_FAILED");
}

/** Order-independent exact equality, duplicates included. */
function sameEntries(actual: readonly string[], expected: readonly string[]): boolean {
  if (actual.length !== expected.length) return false;
  const a = [...actual].sort();
  const e = [...expected].sort();
  return a.every((name, i) => name === e[i]);
}

/**
 * Containment, symlink, regular-file and size proof for ONE acquired artifact.
 *
 * `maxBytes` is that artifact's allowance: the whole limit for a single source
 * or a split pair's video half, and only the remainder for its audio half.
 */
async function statAcquiredArtifact(opts: {
  workDir: string;
  container: string;
  finalPath: string;
  maxBytes: number;
}): Promise<GenericOriginalDownload> {
  const { workDir, container, finalPath, maxBytes } = opts;
  const size = await proveContainedFile(workDir, finalPath, maxBytes);
  return { filePath: resolve(finalPath), container, fileSize: size };
}

/**
 * The proof itself, for ONE file directly inside the job directory: resolves to
 * its size, or throws. Shared by every acquired artifact and by a refused run's
 * `.part` (through `containedFileSizeOrNull`), so both meet one definition.
 */
async function proveContainedFile(workDir: string, path: string, maxBytes: number): Promise<number> {
  // Containment, symlink and regular-file checks against the CANONICAL path.
  const resolvedWorkDir = resolve(workDir);
  const resolvedFile = resolve(path);
  if (!resolvedFile.startsWith(resolvedWorkDir + "/")) {
    throw new AppError("PROCESSING_FAILED");
  }

  let size: number;
  try {
    const link = await fsLstat(resolvedFile);
    if (link.isSymbolicLink()) throw new AppError("PROCESSING_FAILED");

    const canonical = await fsRealpath(resolvedFile);
    // The canonical parent must be the canonical workDir, so a symlinked
    // ancestor cannot place the file outside the job's own directory.
    if (dirname(canonical) !== (await fsRealpath(resolvedWorkDir))) {
      throw new AppError("PROCESSING_FAILED");
    }

    const s = await fsStat(canonical);
    if (!s.isFile()) throw new AppError("PROCESSING_FAILED");
    if (!Number.isSafeInteger(s.size)) throw new AppError("PROCESSING_FAILED");
    if (s.size <= 0) throw new AppError("PROCESSING_FAILED");
    // The final stat is the LAST of the three size gates (metadata bound,
    // --max-filesize, live watcher). It catches a file that grew past the limit
    // between the final poll and process exit.
    if (s.size > maxBytes) throw new AppError("TOO_LARGE");
    size = s.size;
  } catch (err: unknown) {
    if (err instanceof AppError) throw err;
    throw new AppError("PROCESSING_FAILED");
  }

  return size;
}

/**
 * `proveContainedFile` as a question, for `isPinnedRefusalShape`: the proven
 * size, or `null` for anything the proof refuses — including a file past
 * `maxBytes`, which is never re-read as a size refusal here.
 */
async function containedFileSizeOrNull(
  workDir: string,
  path: string,
  maxBytes: number,
): Promise<number | null> {
  try {
    return await proveContainedFile(workDir, path, maxBytes);
  } catch {
    return null;
  }
}
