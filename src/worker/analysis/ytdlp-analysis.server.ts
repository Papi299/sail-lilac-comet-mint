import { z } from "zod";
import { AppError } from "../../lib/errors.ts";
import { assertSafeUrl } from "../../lib/security/ssrf.server.ts";
import {
  ProcessOutputLimitError,
  runProcess,
  type RunResult,
} from "../../services/processing/process-runner.server.ts";
import {
  SOURCE_QUALITY_MAX_HEIGHT,
  SOURCE_QUALITY_WITHHELD_REASONS,
  VIDEO_METADATA_MAX_PRESETS,
  VideoMetadataSchema,
  WorkerAnalyzeRequestSchema,
  type SourceQuality,
  type SourceQualityWithheldReason,
  type WorkerQualityPreset,
  type WorkerVideoMetadata,
} from "../../shared/worker/contracts.ts";
import {
  GENERIC_VIDEO_SOURCE_CONTAINERS,
  GenericSourceSelectionSchema,
  GenericSplitSourceSelectionSchema,
  genericAcquisitionLayout,
  isGenericSourceProtocol,
  isSafeFormatId,
  splitTargetContainer,
  toGenericSourceContainer,
  type GenericAudioConstraint,
  type GenericPresetSource,
  type GenericSourceContainer,
  type GenericSourceProtocol,
  type GenericSourceSelection,
  type GenericSourceSelections,
  type GenericSplitTargetContainer,
  type GenericVideoConstraint,
} from "../execution/generic-source.ts";
import {
  CLEAR_HLS_PUBLIC_PRESET_FACTS,
  CLEAR_HLS_SHADOW_BEST_PRESET_ID,
  CLEAR_HLS_SHADOW_PRESET_ID_PATTERN,
  acceptClearHlsPlaylistUrl,
  clearHlsHeightMeetsRequirement,
  hasClearHlsPublicPresetFacts,
  isClearHlsShadowProtocol,
  placeClearHlsShadowCandidates,
  projectClearHlsPlacements,
  sameClearHlsOutputRequirement,
  snapshotClearHlsOutputRequirement,
  NO_CLEAR_HLS_PROOF_REFUSALS,
  deriveClearHlsProofRefusals,
  type ClearHlsMediaPlaylistSelections,
  type ClearHlsProofRefusalEntry,
  type ClearHlsProofRefusals,
  type ClearHlsShadowCandidate,
  type ClearHlsShadowPlacements,
} from "../hls/hls-source-selection.ts";
import {
  conflictingResolutionClaimsOutcome,
  muxedAudioProofRefusalCode,
  proveMuxedHlsAudio,
  scratchCleanupFailureOutcome,
  type MuxedAudioProofCandidate,
  type MuxedAudioProofOutcome,
  type MuxedAudioProofResult,
} from "../hls/hls-muxed-audio-proof.server.ts";
import {
  placeClearHlsSeparateAudioPairs,
  projectClearHlsSeparateAudioPlacements,
  type ClearHlsSeparateAudioCandidate,
  type ClearHlsSeparateAudioPlacements,
  type ClearHlsSeparateAudioSelections,
} from "../hls/hls-separate-audio-selection.ts";
import {
  acceptClearHlsMasterUrl,
  proveSeparateHlsAudioPairs,
  type SeparateHlsProvenPair,
  type SeparateHlsVideoCandidate,
} from "../hls/hls-master-pairing.server.ts";
import {
  YTDLP_PROBE_TIMEOUT_MS,
  YTDLP_RUNTIME,
  buildYtdlpEnvironment,
  probeYtdlpRuntime,
  ytdlpPolicyArgs,
  type YtdlpProbeOptions,
  type YtdlpRuntimeStatus,
} from "../runtime/ytdlp-runtime.server.ts";

/**
 * Worker-owned GENERIC yt-dlp analysis (Phase 10C2; connected in Phase 10C3).
 *
 * This module turns one submitted URL into at most one bounded, sanitized
 * `WorkerVideoMetadata` describing a single media item, using a fixed,
 * application-owned yt-dlp command line. It is the analysis half of generic
 * support and nothing more.
 *
 * ─── How it is reached ──────────────────────────────────────────────────────
 *
 * It is Production-reachable, through the generic analysis/execution routing
 * only. The Worker composition root (`runtime.server.ts`) builds its one
 * analysis policy with `createMediaAnalysisPolicy` (`media-analyzer.server.ts`).
 * That direct-first router calls this module, for browser analysis and for the
 * job executor's fresh execution analysis, only when direct analysis answered
 * `EXTRACTOR_UNAVAILABLE` and the operator enabled generic extraction (the
 * `YTDLP_ENABLED` switch, persistently on in Production since Phase 10E).
 * Nothing calls it around the router, and `control-plane-boundary.test.ts`
 * asserts that routing structurally. The Vercel control plane never calls it.
 *
 * ─── What this module is NOT, and must never become here ────────────────────
 *
 *   - It does not download media. `--skip-download` plus `-J`'s implied
 *     simulation means the process acquires metadata and exits. Media
 *     acquisition is a later execution concern: the job executor acts on the
 *     private selections returned here, after this process has exited.
 *   - It does not select a yt-dlp format for download. There is no `-f`
 *     anywhere on this path. An upstream `format_id` is parsed only into the
 *     private Worker execution-analysis selections (see "`format_id` and the
 *     Phase-10C3 change" below), never into the public result.
 *   - It does not reuse the legacy Vercel-era extractor
 *     (`src/services/extractors/ytdlp.server.ts`), its format selector, or its
 *     message mapper. Those carry a download path that runs FFmpeg and a
 *     regex taxonomy that leaks upstream text.
 *
 * ─── Trust posture ──────────────────────────────────────────────────────────
 *
 * Everything yt-dlp prints is UNTRUSTED. The only values that survive into the
 * returned metadata are:
 *
 *   - fields this module validated against a closed Zod schema, then bounded
 *     and sanitized itself;
 *   - values this module owns outright (`extractor`, preset ids, `formats: []`);
 *   - the URL the Worker itself validated, which remains authoritative over
 *     anything upstream reports as `webpage_url` / `original_url`.
 *
 * Raw stdout and stderr exist transiently in memory for classification only.
 * Neither is logged, persisted, attached to an error, or returned.
 */

// ── Bounds ───────────────────────────────────────────────────────────────────

/**
 * Hard ceiling on the analysis subprocess's stdout.
 *
 * This is the FIRST bound in the chain and the only one that constrains what
 * reaches memory at all: the raw format-count bound below can only be applied
 * after `JSON.parse`, which has already materialized the whole document. A
 * legitimate `-J` info document is a few hundred KB even for a site with
 * hundreds of formats, so 4 MiB is generous while still bounding a hostile or
 * malfunctioning extractor by three orders of magnitude.
 *
 * On overflow the process group is terminated and NOTHING is parsed: a
 * truncated JSON document must never be interpreted as extractor output.
 */
export const YTDLP_ANALYSIS_MAX_STDOUT_BYTES = 4 * 1024 * 1024;

/**
 * Hard ceiling on the analysis subprocess's stderr.
 *
 * stderr is only ever read to CLASSIFY a failure into a canonical code, so it
 * needs far less headroom than stdout. Overflow is itself a failure.
 */
export const YTDLP_ANALYSIS_MAX_STDERR_BYTES = 256 * 1024;

/**
 * Maximum raw formats accepted from one info document.
 *
 * Sites with genuinely many renditions (adaptive ladders across several codecs
 * and languages) land in the low hundreds; 512 accepts those and fails closed
 * beyond. Failing closed rather than truncating is deliberate: silently
 * dropping the tail would make preset selection depend on where the cut fell.
 */
export const YTDLP_ANALYSIS_MAX_RAW_FORMATS = 512;

/**
 * Maximum presets this module will ever emit: the contract's own bound.
 *
 * The preset vocabulary is closed and application-owned (see
 * GENERIC_PRESET_ID_PATTERN), so this can never be exceeded by upstream data;
 * it is asserted as a structural invariant rather than trusted.
 */
export const YTDLP_ANALYSIS_MAX_PRESETS = VIDEO_METADATA_MAX_PRESETS;

/** Upper bound on any upstream string that becomes returned metadata. */
export const YTDLP_ANALYSIS_MAX_TITLE_LENGTH = 1024;

/** Bounded wall-clock budget is supplied by the caller; this is the floor. */
export const YTDLP_ANALYSIS_MIN_TIMEOUT_MS = 1_000;

// ── Acquisition eligibility ──────────────────────────────────────────────────
//
// The protocols a candidate may be acquired on are NOT listed here. They are
// `GENERIC_SOURCE_PROTOCOLS` in `generic-source.ts` — the ONE closed vocabulary
// the private selection schema and the acquisition selector also read — so
// analysis can never admit a protocol execution would refuse, or the reverse
// (GENERIC-SEGMENTED-DASH-EXECUTION-001 replaced this module's own copy of the
// list with that one authority).
//
// That vocabulary describes ONE thing: what the generic yt-dlp DOWNLOADER may
// acquire under the native policy. It is not the list of protocols the Product
// can deliver. Native HLS stays outside it, because `HlsFD.real_download`
// inspects the media playlist at DOWNLOAD time and may construct an `FFmpegFD`
// and delegate to it — a decision that depends on manifest bytes this analysis
// never fetches. Clear HLS (HLS-7) is delivered WITHOUT widening it: yt-dlp only
// analyzes such a rendition, and VideoFetch's own playlist preflight, fragment
// transport and post-`beginProcessing()` remux acquire and process it (see
// `clearHlsShadowCandidate` and `composeGenericVideoOwnership`).
//
// Segmented DASH (`http_dash_segments`) IS a member: under the native policy the
// pinned `DashSegmentsFD` fetches and appends the fragments itself and never
// delegates. What a SEGMENTED source may back is narrower than what a
// progressive one may — see `evaluateRawFormat`'s last gate.

/**
 * `live_status` values that make a source ineligible for Phase-10 v1.
 *
 * Per the pinned release's field documentation (`extractor/common.py`), the
 * vocabulary is `is_live`, `is_upcoming`, `was_live`, `not_live`, `post_live`,
 * or absent (unknown). `post_live` means "was live, but the VOD is not yet
 * processed", which is a wait-for-media state, so it is rejected alongside the
 * two obvious ones. `was_live` describes a finished, fixed-length recording
 * and is fine.
 */
export const YTDLP_REJECTED_LIVE_STATUSES = Object.freeze([
  "is_live",
  "is_upcoming",
  "post_live",
] as const);

// Phase 10C2 kept a DENYLIST of non-media extensions here (mhtml, jpg, vtt, …).
// Phase 10C3 replaces it with the closed source-container ALLOWLIST in
// `generic-source.ts`: a denylist has to anticipate every junk extension an
// extractor might invent, while an allowlist rejects them all by default and
// additionally refuses the merely-unsupported ones (mkv, mov, avi) that the
// download path could not honour anyway.

// ── Application-owned preset vocabulary ──────────────────────────────────────

/**
 * The closed set of preset identifiers generic v1 may emit.
 *
 * Every generic preset's `id` and `formatId` must match this pattern, which is
 * how the Phase-10B requirement "no raw yt-dlp format id may become a
 * browser-selectable value" is enforced rather than merely intended. The
 * browser's advanced selector echoes `formatId` back on job creation, so an
 * upstream string appearing here would become a user-controlled selector in a
 * later phase.
 */
export const GENERIC_PRESET_ID_PATTERN = /^preset:(best|2160|1440|1080|720|480|360|240|144|audio|mp3)$/;

/** Resolution buckets, highest first. Mirrors the product's existing ladder. */
const RESOLUTION_STEPS = Object.freeze([
  { minHeight: 2160, id: "preset:2160", label: "2160p / 4K", resolution: "2160p" },
  { minHeight: 1440, id: "preset:1440", label: "1440p", resolution: "1440p" },
  { minHeight: 1080, id: "preset:1080", label: "1080p", resolution: "1080p" },
  { minHeight: 720, id: "preset:720", label: "720p", resolution: "720p" },
  { minHeight: 480, id: "preset:480", label: "480p", resolution: "480p" },
  { minHeight: 360, id: "preset:360", label: "360p", resolution: "360p" },
  { minHeight: 240, id: "preset:240", label: "240p", resolution: "240p" },
  { minHeight: 144, id: "preset:144", label: "144p", resolution: "144p" },
] as const);

// ── Descendant isolation ─────────────────────────────────────────────────────

/**
 * PATH for the analysis child. It resolves nothing.
 *
 * The Phase-10C1 base environment sets `PATH=/usr/bin:/bin` so that
 * well-behaved library code does not fail in surprising ways. For generic
 * ANALYSIS that is too permissive: the Worker image intentionally ships
 * `/usr/bin/ffmpeg` and `/usr/bin/ffprobe`, and yt-dlp resolves both by BARE
 * NAME when no ffmpeg location is configured (see
 * `YTDLP_ANALYSIS_FFMPEG_LOCATION`). Leaving `/usr/bin` on the child's PATH
 * would therefore hand a metadata-only subprocess a working media toolchain.
 *
 * This directory does not exist in the image, so every PATH lookup fails. It is
 * deliberately a nonexistent absolute path rather than an empty string: an
 * empty PATH is interpreted by some resolvers as "use the system default"
 * (`confstr(_CS_PATH)`, which is `/bin:/usr/bin`), which would silently restore
 * exactly what this removes.
 *
 * Nothing the analysis actually needs is discovered through PATH — the Python
 * interpreter, the yt-dlp artifact and the approved Node runtime are all passed
 * as absolute paths.
 */
export const YTDLP_ANALYSIS_PATH = "/nonexistent/videofetch-yt-dlp-analysis-no-path";

/**
 * A fixed, nonexistent location handed to `--ffmpeg-location`.
 *
 * This is the second, independent half of the FFmpeg boundary, and it is the
 * half that works even if the PATH restriction were ever weakened.
 *
 * Verified against yt-dlp 2026.08.19's `FFmpegPostProcessor._determine_executables`:
 *
 *     location = self.get_param('ffmpeg_location', ...)
 *     if location is None:
 *         return {p: p for p in programs}        # bare 'ffmpeg'/'ffprobe' -> PATH
 *     if not os.path.exists(location):
 *         self.report_warning('... does not exist! Continuing without ffmpeg')
 *         return {}                              # nothing resolvable at all
 *
 * So leaving it unset is an active grant of PATH discovery, while a
 * nonexistent location yields an EMPTY executable map. `_paths` being empty
 * makes `_get_ffmpeg_version` return `(None, {})` via its `{None: None}` cache
 * seed — without even attempting a subprocess — so `basename` is None,
 * `available` is False, `probe_available` is False, and
 * `FFmpegFD.available()` (which delegates straight to
 * `FFmpegPostProcessor().available`) is False too.
 *
 * The value is a compile-time constant. It is never read from the request, the
 * environment, or configuration, so no caller and no user can point it at a
 * real binary.
 */
export const YTDLP_ANALYSIS_FFMPEG_LOCATION =
  "/nonexistent/videofetch-yt-dlp-analysis-no-ffmpeg";

/**
 * The COMPLETE environment for an analysis subprocess.
 *
 * Derived from the accepted Phase-10C1 closed environment — which is an
 * allowlist built from nothing, so no ambient variable survives — with PATH
 * replaced by a location that resolves nothing. The base environment is left
 * untouched for its existing callers, notably the diagnostics version probe,
 * which is a non-network invocation with no FFmpeg exposure to worry about.
 */
export function buildYtdlpAnalysisEnvironment(
  opts: { workDir?: string } = {},
): NodeJS.ProcessEnv {
  return Object.freeze({
    ...buildYtdlpEnvironment(opts),
    PATH: YTDLP_ANALYSIS_PATH,
  }) as NodeJS.ProcessEnv;
}

// ── Analysis argument policy ─────────────────────────────────────────────────

/**
 * Bounded network behaviour for a metadata-only run.
 *
 * yt-dlp 2026.08.19 defaults to `--retries 10`, `--extractor-retries 3` and no
 * socket timeout, which inside a ~45 s analysis budget means a single
 * unresponsive host can consume the entire window. These are fixed
 * application-owned constants; nothing here is caller- or user-supplied.
 */
const ANALYSIS_SOCKET_TIMEOUT_SECONDS = 10;
const ANALYSIS_RETRIES = 2;
const ANALYSIS_EXTRACTOR_RETRIES = 1;

/**
 * The analysis-specific argument policy, applied ON TOP of the closed Phase-10C1
 * base policy.
 *
 * Every option is verified against yt-dlp 2026.08.19's own `options.py`:
 *
 *   --dump-single-json     options.py: `'-J', '--dump-single-json'`
 *   --skip-download        options.py: `'--skip-download', '--no-download'`
 *   --no-progress          options.py: `'--no-progress'`
 *   --no-warnings          options.py: `'--no-warnings'`
 *   --no-cache-dir         options.py: `'--no-cache-dir'` -> `cachedir=False`
 *   --socket-timeout       options.py: `'--socket-timeout'`, type float
 *   --retries              options.py: `'-R', '--retries'`
 *   --extractor-retries    options.py: `'--extractor-retries'`
 *
 * `--skip-download` is passed even though `-J` already implies simulation
 * (`dump_single_json` is a member of `any_getting` in `yt_dlp/__init__.py`, so
 * `simulate` resolves true). Stating it explicitly means a future change to
 * either mechanism cannot quietly turn analysis into acquisition.
 *
 * Deliberately ABSENT, and asserted absent by tests: `-o`/`--output`, `-P`,
 * `-f`/`--format`, `--merge-output-format`, `--remux-video`, `-x`, every
 * `--write-*` side file, `--download-archive`, `--download-sections`,
 * `--wait-for-video`, and every credential/proxy/header option.
 */
export function ytdlpAnalysisPolicyArgs(): readonly string[] {
  return Object.freeze([
    // ── result shape ─────────────────────────────────────────────────────
    // One JSON document on stdout. NOTE: per its own help text, this dumps a
    // whole PLAYLIST as one object when the URL refers to one, so it does not
    // by itself enforce the single-item contract. `parseAnalysisInfo` does.
    "--dump-single-json",

    // ── no acquisition ───────────────────────────────────────────────────
    "--skip-download",

    // ── quiet, parseable output ──────────────────────────────────────────
    // `-J` already implies --quiet; these keep stray progress/warning lines
    // off the streams the parser and classifier read.
    "--no-progress",
    "--no-warnings",

    // ── no filesystem residue ────────────────────────────────────────────
    // Without this yt-dlp may write client ids and signatures under
    // ${XDG_CACHE_HOME}/yt-dlp. The environment already points that at an
    // unwritable sentinel; this removes the behaviour rather than relying on
    // the write failing.
    "--no-cache-dir",

    // ── bounded network behaviour ────────────────────────────────────────
    `--socket-timeout=${ANALYSIS_SOCKET_TIMEOUT_SECONDS}`,
    `--retries=${ANALYSIS_RETRIES}`,
    `--extractor-retries=${ANALYSIS_EXTRACTOR_RETRIES}`,

    // ── FFmpeg/ffprobe denial ────────────────────────────────────────────
    // Points yt-dlp at a fixed nonexistent location so it treats FFmpeg and
    // ffprobe as UNAVAILABLE. Leaving this unset is not neutral: the pinned
    // release then resolves both by bare name through PATH. See
    // YTDLP_ANALYSIS_FFMPEG_LOCATION for the exact upstream evidence.
    //
    // This is one of two independent mechanisms; the other is the analysis
    // PATH, which resolves nothing at all.
    `--ffmpeg-location=${YTDLP_ANALYSIS_FFMPEG_LOCATION}`,
  ] as const);
}

/**
 * The COMPLETE argv for one analysis run.
 *
 * The URL is the sole variable element and is always the final positional
 * argument, placed after a bare `--`. Both the base `optparse` parser and
 * yt-dlp's own `parse_known_args` override handle `--` explicitly and stop
 * option processing there, so a URL beginning with `-` or `--` is a URL and
 * cannot be read as an option, an alias, or an option's value.
 */
export function buildYtdlpAnalysisArgv(validatedUrl: string): readonly string[] {
  return Object.freeze([
    YTDLP_RUNTIME.artifactPath,
    ...ytdlpPolicyArgs(),
    ...ytdlpAnalysisPolicyArgs(),
    "--",
    validatedUrl,
  ]);
}

// ── Raw JSON validation ──────────────────────────────────────────────────────

/**
 * The subset of a yt-dlp format object this module is willing to read.
 *
 * Zod strips unknown keys, so this is an allowlist by construction: a field
 * absent from this schema cannot become application data no matter what the
 * extractor emits.
 *
 * ─── `format_id` and the Phase-10C3 change (§10) ────────────────────────────
 *
 * Phase-10C2 deliberately did NOT parse `format_id`, and could therefore claim
 * that no variable anywhere held one. That claim was only affordable because
 * execution did not exist: with no download path, there was nothing to select.
 *
 * Phase 10C3 acquires media, so the Worker must be able to name the exact
 * source it approved. The field is parsed here and the governing rule replaces
 * the old one:
 *
 *   A raw yt-dlp `format_id` may exist only inside a private Worker
 *   execution-analysis structure. It is never browser-facing, never durable,
 *   never request-controlled, never logged, and never passed to yt-dlp without
 *   strict validation and application-owned selector construction.
 *
 * Concretely, within this module the value can only ever reach
 * `GenericSourceSelection` (private, returned by `analyzeGenericMediaInternal`
 * alone). `WorkerVideoMetadata` still exposes `formats: []` and preset ids that
 * are application-owned literals, so the public result is unchanged.
 */
const RawFormatSchema = z.object({
  format_id: z.string().nullish(),
  ext: z.string().nullish(),
  height: z.number().finite().nullish(),
  width: z.number().finite().nullish(),
  fps: z.number().finite().nullish(),
  vcodec: z.string().nullish(),
  acodec: z.string().nullish(),
  filesize: z.number().finite().nullish(),
  filesize_approx: z.number().finite().nullish(),
  protocol: z.string().nullish(),
  format_note: z.string().nullish(),
  /**
   * A yt-dlp SORTING helper, not a stream-presence flag.
   *
   * `_fill_sorting_fields` sets `audio_ext = "none"` on EVERY format whose
   * `vcodec != "none"`, so a perfectly ordinary muxed video arrives carrying
   * `audio_ext: "none"`. It is parsed here only so regressions can assert that
   * classification is unaffected by it; nothing may read it as evidence about
   * whether a format carries audio, in either direction (§5).
   */
  audio_ext: z.string().nullish(),
  /**
   * The normalized source SHAPE the same function derives: `video_ext = ext`
   * unless the format is explicitly audio-only, in which case `"none"`.
   *
   * Unlike `audio_ext` this one IS load-bearing, but only as corroborating
   * shape evidence — never as a codec. It is what lets an UNKNOWN `vcodec`
   * establish a video-bearing source (§6), and what makes a contradiction
   * against a stated `vcodec` fail closed (§7).
   */
  video_ext: z.string().nullish(),
  /**
   * The upstream per-format protection marker, read for the rendition
   * inventory ONLY (GENERIC-SOURCE-RENDITION-INVENTORY-001).
   *
   * Declared as `unknown` so that no value can make parsing fail: before this
   * field was read, Zod stripped it, and a document must not become invalid
   * merely because the inventory now looks at it. Only the exact string
   * `"maybe"` means anything, and nothing on the acquisition side reads it.
   * The pinned runtime REMOVES formats whose marker is otherwise truthy before
   * `-J` prints (`YoutubeDL.py` `process_video_result`), so "maybe" is the only
   * value a surviving format carries.
   */
  has_drm: z.unknown().optional(),
  /**
   * The raw per-format media location (HLS-5).
   *
   * SENSITIVE and PRIVATE. For an `m3u8_native` rendition this is the media
   * playlist the extractor selected, routinely carrying a signed query string,
   * an expiring token and opaque CDN identity. It exists here for exactly one
   * purpose: clear-HLS acquisition cannot re-run yt-dlp as its downloader, so
   * the exact playlist location is the only provenance HLS-6 can act on.
   *
   * It is emphatically NOT read on the progressive path, which keeps its
   * existing behaviour of re-selecting the source through a validated
   * application-owned yt-dlp selector rather than trusting an upstream URL.
   *
   * Declared as `unknown` for the same reason as `has_drm`: before this field
   * was read Zod stripped it, and one rendition's junk `url` — a number, an
   * object, anything — must not make an otherwise valid document invalid. A
   * bad value means "this HLS shadow candidate does not exist", never "the
   * whole analysis fails". `acceptClearHlsPlaylistUrl` is the only reader, and
   * it establishes the string type itself.
   *
   * Governing rule, narrower than the one for `format_id`: this value may exist
   * only inside the private HLS selection map of ONE execution analysis. It is
   * never browser-facing, never durable, never logged, never interpolated into
   * an error, and never re-read from a previous attempt.
   */
  url: z.unknown().optional(),
  /**
   * The raw per-format Master Playlist location
   * (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001).
   *
   * SENSITIVE, PRIVATE, TRANSIENT and UNTRUSTED. It is read for exactly one
   * purpose: to LOCATE the master whose own `EXT-X-STREAM-INF` → `AUDIO` →
   * `EXT-X-MEDIA` relationship may prove a separate-audio pair for a video-only
   * `m3u8_native` row. It is not pairing evidence by itself, and nothing else
   * reads it — not the progressive path, not the muxed clear-HLS path.
   *
   * `unknown` for the same reason as `url`: one rendition's junk must not make
   * the document invalid, and `acceptClearHlsMasterUrl` establishes the type.
   * It never leaves the analysis pass that read it: the separate-audio
   * selection carries only the two proven media-playlist URLs, so no master
   * location survives into a plan. Never browser-facing, durable, logged, or
   * part of an error.
   */
  manifest_url: z.unknown().optional(),
});
type RawFormat = z.infer<typeof RawFormatSchema>;

/**
 * The subset of a yt-dlp info document this module is willing to read.
 *
 * `entries` is declared as `unknown` purely so its PRESENCE is observable:
 * without a declaration Zod would strip it and the multi-video check below
 * could never fire.
 *
 * `title` is intentionally unbounded HERE and truncated later. A very long
 * title is not malformed input, and rejecting the whole analysis over one
 * would be a worse outcome than bounding the string.
 */
const RawInfoSchema = z.object({
  _type: z.string().nullish(),
  title: z.string().nullish(),
  duration: z.number().finite().nullish(),
  is_live: z.boolean().nullish(),
  live_status: z.string().nullish(),
  entries: z.unknown().optional(),
  // `hasTooManyRawFormats` refuses an oversized list before this schema runs, to
  // keep `too_many_formats`; the bound here makes the schema fail closed alone.
  formats: z.array(RawFormatSchema).max(YTDLP_ANALYSIS_MAX_RAW_FORMATS).nullish(),
  ext: z.string().nullish(),
  /**
   * The pinned runtime's own record that protected formats EXISTED and were
   * removed before `-J` printed (`info_dict['_has_drm']`, `True` or `None`).
   * `unknown` for the same reason as the per-format `has_drm`; only an exact
   * `true` means anything, and it states existence, never a quality.
   */
  _has_drm: z.unknown().optional(),
});
type RawInfo = z.infer<typeof RawInfoSchema>;

/** Everything `RawInfoSchema` reads except the formats, whose elements it never touches. */
const RawInfoWithoutFormatsSchema = RawInfoSchema.omit({ formats: true });

/** Why a result was refused. Stable, non-secret, safe to test against. */
export type AnalysisRejection =
  | "malformed_json"
  | "invalid_shape"
  | "not_single_video"
  | "multi_entry"
  | "live_source"
  | "too_many_formats";

export type AnalysisParseResult =
  | { readonly ok: true; readonly info: RawInfo }
  | { readonly ok: false; readonly rejection: AnalysisRejection };

/**
 * Validates one `-J` document down to a single, non-live media item.
 *
 * The single-item gate is `_type === "video"` EXACTLY. This is reliable in the
 * pinned release because `YoutubeDL.sanitize_info` — the function that produces
 * every `-J` document — calls `info_dict.setdefault('_type', 'video')`, so the
 * key is always present and always explicit. A playlist, channel or feed
 * carries `playlist`; a multi-part show carries `multi_video`; an unresolved
 * indirection carries `url` or `url_transparent`. Every one of those is
 * refused, as is any value this module does not recognize: an unknown shape is
 * rejected rather than guessed at.
 *
 * A document over the raw-format bound is refused without reading one element,
 * so it can never cost one validation issue per element. It still gets the same
 * answer as any other document in the same order: its other fields are judged
 * first, then the single-item and live gates, and only then `too_many_formats`.
 * The one thing that cannot be reported any more is a bad element in an
 * oversized list, which was `invalid_shape` when every element was walked.
 */
export function parseAnalysisInfo(stdout: string): AnalysisParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return { ok: false, rejection: "malformed_json" };
  }

  if (hasTooManyRawFormats(parsed)) {
    const withoutFormats = RawInfoWithoutFormatsSchema.safeParse(parsed);
    if (!withoutFormats.success) return { ok: false, rejection: "invalid_shape" };
    return { ok: false, rejection: singleItemRejection(withoutFormats.data) ?? "too_many_formats" };
  }

  const checked = RawInfoSchema.safeParse(parsed);
  if (!checked.success) return { ok: false, rejection: "invalid_shape" };
  const rejection = singleItemRejection(checked.data);
  if (rejection !== null) return { ok: false, rejection };

  return { ok: true, info: checked.data };
}

/** Reads only the list's length, so no element is visited or copied. */
function hasTooManyRawFormats(document: unknown): boolean {
  if (typeof document !== "object" || document === null) return false;
  const formats = (document as { formats?: unknown }).formats;
  return Array.isArray(formats) && formats.length > YTDLP_ANALYSIS_MAX_RAW_FORMATS;
}

function singleItemRejection(
  info: Pick<RawInfo, "_type" | "entries" | "is_live" | "live_status">,
): AnalysisRejection | null {
  // Single-item contract, primary gate.
  if (info._type !== "video") return "not_single_video";

  // Single-item contract, independent second gate. `--no-playlist` is defence
  // in depth only (it is not even consulted for playlist-only URLs), and a
  // `video` result has no business carrying entries, so their presence means
  // the document is not the single item it claims to be.
  if (info.entries !== undefined && info.entries !== null) return "multi_entry";

  // Live and wait-for-media states.
  if (info.is_live === true) return "live_source";
  if (
    typeof info.live_status === "string" &&
    (YTDLP_REJECTED_LIVE_STATUSES as readonly string[]).includes(info.live_status)
  ) {
    return "live_source";
  }

  return null;
}

// ── Candidate selection ──────────────────────────────────────────────────────

type Candidate = {
  readonly hasVideo: boolean;
  /**
   * Audio presence is PROVEN: exactly `audioConstraint === "codec-present"`.
   * Every audio claim a generic preset makes is gated on this, so an unknown
   * audio state can never be advertised as carrying audio. `false` means "not
   * proven", never "proven absent" — that distinction lives in
   * `audioConstraint` alone.
   */
  readonly hasAudio: boolean;
  readonly height: number | null;
  readonly fps: number | null;
  /** Allowlisted SOURCE container. Never a defaulted or arbitrary extension. */
  readonly container: GenericSourceContainer;
  readonly videoCodec: string | null;
  readonly audioCodec: string | null;
  /**
   * The positive-integer upstream-DECLARED size (`filesize`), else `null`
   * (SOURCE-FILESIZE-ESTIMATE-DRIFT-001).
   *
   * This is the only size that leaves the candidate: it becomes the public
   * preset `fileSize` and the private selection `fileSize`, which download
   * progress reads as its total. It is never an estimate — `filesize_approx`
   * can be a nominal-bitrate figure that materially overstates the bytes
   * actually delivered — and it is neither verified nor the eventual output
   * size. `null` weakens nothing: acquisition enforces actual bytes.
   */
  readonly fileSize: number | null;
  /**
   * PRIVATE. The size-POLICY value: a positive-integer declared `filesize`,
   * else a positive-integer `filesize_approx`, else `null` (`knownFileSize`).
   *
   * It exists so an approximation keeps doing the conservative jobs it did
   * before: the per-format and pair size-limit admission gates, and the
   * within-rung ranking tiebreak. It is not a size claim, and it must never
   * reach public metadata, a `GenericSourceSelection`, progress, durable state
   * or the browser.
   */
  readonly limitSize: number | null;
  /**
   * PRIVATE. The one raw upstream identifier this candidate was approved with,
   * already proven to satisfy the safe grammar. It exists so execution can name
   * the exact source it approved; it must never leave this module except inside
   * a `GenericSourceSelection`.
   */
  readonly formatId: string;
  /** PRIVATE. The acquisition protocol this candidate was approved on. */
  readonly protocol: GenericSourceProtocol;
  /**
   * PRIVATE. HOW video presence was established, so the acquisition selector
   * can bind the same evidence rather than assuming a known codec (§11).
   */
  readonly videoConstraint: GenericVideoConstraint;
  /**
   * PRIVATE. WHAT analysis knew about audio — `classifyCodecState(acodec)`,
   * one-for-one — so the acquisition selector can re-select the same state
   * instead of rebuilding it from the narrower `hasAudio` boolean.
   */
  readonly audioConstraint: GenericAudioConstraint;
  /**
   * Position in the upstream list. The final, fully deterministic tiebreak.
   *
   * The list is the pinned runtime's `-J` `formats`, which it sorts WORST
   * FIRST: `YoutubeDL.sort_formats` sorts ascending by
   * `FormatSorter.calculate_preference`, and its own `b`/`best` selector takes
   * the LAST match (`matches[::-1]`). A higher index is therefore the
   * runtime's more preferred format — which says nothing about perceptual
   * quality or resolution, only about the runtime's own ordering.
   */
  readonly index: number;
};

/** Projects a candidate into the private execution descriptor. */
function toSelection(c: Candidate): GenericSourceSelection {
  return GenericSourceSelectionSchema.parse({
    formatId: c.formatId,
    protocol: c.protocol,
    container: c.container,
    hasVideo: c.hasVideo,
    hasAudio: c.hasAudio,
    videoConstraint: c.videoConstraint,
    audioConstraint: c.audioConstraint,
    fileSize: c.fileSize,
  });
}

/**
 * Wraps one candidate as a SINGLE-source preset fulfilment.
 *
 * SPLIT-01 made the per-preset value a discriminated union so that a preset may
 * instead be fulfilled by a video-only + audio-only pair. This is the half that
 * names exactly ONE upstream source; `toSplitSource` is the other half.
 */
function toSingleSource(c: Candidate): GenericPresetSource {
  return { kind: "single", source: toSelection(c) };
}

/**
 * Projects a video-only candidate and its audio-only partner into a validated
 * SPLIT preset fulfilment, or `null` when they are not a pair (SPLIT-05 §11).
 *
 * `GenericSplitSourceSelectionSchema` is the FINAL authority on pair validity,
 * and it is invoked here rather than re-stated: video present, video audio
 * proven absent, audio video proven absent, audio proven present, two different
 * upstream ids, and a container combination in the closed table. A rejection is
 * answered by returning `null` — the pair simply does not exist — never by
 * catching and weakening it.
 *
 * Both members are built by the SAME `toSelection` conversion single-source
 * selections use, so a pair member can never be a differently-shaped descriptor
 * that happens to satisfy the pair schema.
 */
function toSplitSource(video: Candidate, audio: Candidate): GenericPresetSource | null {
  const pair = GenericSplitSourceSelectionSchema.safeParse({
    video: toSelection(video),
    audio: toSelection(audio),
  });
  return pair.success ? { kind: "split", pair: pair.data } : null;
}

/**
 * The three states a yt-dlp codec field can actually be in.
 *
 * Collapsing these to a boolean is the root of both Phase-10D generic defects,
 * so they are named explicitly and never conflated (§4/§49):
 *
 *   PRESENT   a real codec string. The stream is proven to exist.
 *   ABSENT    the exact marker `"none"`. yt-dlp is stating that the stream is
 *             NOT there. This is the ONLY value that proves absence.
 *   UNKNOWN   `null`, `undefined`, `""` or the string `"null"`. The extractor
 *             did not tell us the codec identity. It is emphatically NOT a
 *             statement that the stream is missing — the Generic HTML5 path
 *             reaches exactly this state for a perfectly ordinary muxed mp4.
 *
 * "unknown is not absent" is the whole point: `vcodec = null` says we do not
 * know the codec; `vcodec = "none"` says there is no video stream.
 */
export type CodecState = "present" | "absent" | "unknown";

/**
 * Classifies one raw codec field.
 *
 * Surrounding whitespace and letter case are folded before comparison. The
 * pinned runtime emits exactly lowercase `none`, so folding changes nothing for
 * real output; it exists so an odd upstream variant such as `"NONE"` is read as
 * the absence marker it plainly is rather than as a codec literally named
 * "NONE". Both directions of that fold are the conservative one: it can only
 * ever withdraw a stream-presence claim, never manufacture one.
 */
export function classifyCodecState(codec: string | null | undefined): CodecState {
  if (typeof codec !== "string") return "unknown";
  const normalized = codec.trim().toLowerCase();
  if (normalized.length === 0 || normalized === "null") return "unknown";
  if (normalized === "none") return "absent";
  return "present";
}

function isPresentCodec(codec: string | null | undefined): boolean {
  return classifyCodecState(codec) === "present";
}

/**
 * Maps a classified `acodec` onto the private audio constraint, one-for-one.
 *
 * Deliberately total and lossless: unknown stays unknown. Collapsing it to
 * `absent` is what made the selector unable to re-select the very format it
 * came from, and collapsing it to `codec-present` would claim audio that
 * nothing proves (GENERIC-V1-AUDIO-CONSTRAINT-CORRECTION-001).
 */
function toAudioConstraint(state: CodecState): GenericAudioConstraint {
  switch (state) {
    case "present":
      return "codec-present";
    case "absent":
      return "absent";
    case "unknown":
      return "unknown";
  }
}

/** Folds a raw container/extension field for comparison, or null when absent. */
function normalizeExtField(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return normalized.length === 0 ? null : normalized;
}

/** Normalizes a codec string to a small closed vocabulary, or null. */
export function normalizeCodecName(codec: string | null | undefined): string | null {
  if (!isPresentCodec(codec) || typeof codec !== "string") return null;
  const c = codec.toLowerCase();
  if (c.startsWith("avc") || c.includes("h264")) return "h264";
  if (c.includes("av01") || c.includes("av1")) return "av1";
  if (c.includes("vp09") || c.includes("vp9")) return "vp9";
  if (c.includes("vp8")) return "vp8";
  if (c.includes("hev") || c.includes("h265") || c.includes("hevc")) return "h265";
  if (c.includes("mp4a") || c.includes("aac")) return "aac";
  if (c.includes("opus")) return "opus";
  if (c.includes("mp3")) return "mp3";
  if (c.includes("vorbis")) return "vorbis";
  if (c.includes("flac")) return "flac";
  // Unknown codecs keep only their leading component, bounded.
  return (c.split(".")[0] ?? c).slice(0, 32);
}

/**
 * Turns validated raw formats into the v1-eligible candidate set.
 *
 * A format is eligible only when ALL of the following hold. Every one of them
 * is a boundary the generic DOWNLOAD path must also honour, so an ineligible
 * format is never advertised even though analysis itself could describe it
 * perfectly well. "Advertise only what can actually be acquired" is the rule:
 * a preset that would fail at download time is worse than an absent one,
 * because the user has already chosen it by then.
 *
 *   1. its protocol is explicitly a member of `GENERIC_SOURCE_PROTOCOLS`
 *      (`http`, `https` or `http_dash_segments`);
 *   2. its upstream `format_id` satisfies the safe literal grammar (§11);
 *   3. its container is in the closed source allowlist for its stream shape (§15);
 *   4. it carries video, audio, or both — an empty format describes nothing;
 *   5. its VIDEO shape is establishable as exactly one of the three approved
 *      constraints, with no contradiction between `vcodec` and `video_ext`;
 *   6. any KNOWN size is within the configured maximum;
 *   7. a SEGMENTED source is a proven split-pair half — video with audio
 *      proven absent, or audio proven present with video proven absent
 *      (GENERIC-SEGMENTED-DASH-EXECUTION-001).
 *
 * Gates 2-6 apply to a segmented source exactly as they do to a progressive
 * one; the protocol is never a reason to weaken any of them, and a segmented
 * format that fails one of them is withheld for THAT reason.
 *
 * Requirement 1 is deliberately strict about ABSENCE too: a format with no
 * `protocol` field is not eligible. yt-dlp derives a missing protocol from the
 * media URL at download time, which analysis cannot do without trusting an
 * upstream URL, and an unknown acquisition mode is exactly the ambiguity the
 * single-item/native-acquisition rules say to refuse rather than guess.
 *
 * Requirement 5 is the Phase-10D correction. Codec fields are read as three
 * states rather than two (see `classifyCodecState`), because the pinned runtime
 * distinguishes "there is no video stream" (`vcodec == "none"`) from "we did
 * not report the codec" (`vcodec == null`) — and conflating them made every
 * real Generic HTML5 source ineligible. An unestablishable or self-contradicting
 * video shape makes the whole format ineligible rather than being downgraded to
 * a weaker claim, because a claim the acquisition selector cannot re-select is
 * a preset that fails after the user has already chosen it.
 *
 * Each format is judged by `evaluateRawFormat`, which also reports WHICH gate
 * refused it so the rendition inventory can account for it. This function keeps
 * only the accepted candidates; the accept/reject decision is the evaluator's
 * alone, so the two cannot drift apart.
 */
export function selectCandidates(
  formats: readonly RawFormat[],
  limits: { readonly maxFileSizeBytes: number },
): Candidate[] {
  return acceptedCandidates(evaluateRawFormats(formats, limits));
}

/**
 * The gate that refused one raw format, in the order the gates run. PRIVATE:
 * it feeds the rendition inventory, whose public summary maps it onto the
 * closed withheld-reason vocabulary. The first failing gate is the one reported.
 */
export type CandidateRejection =
  | "protocol-missing"
  | "protocol-unsupported"
  | "unsafe-format-id"
  | "non-media-note"
  | "video-shape-contradiction"
  | "video-shape-unestablished"
  | "no-stream"
  | "container-not-allowed"
  | "size-over-limit"
  | "segmented-not-split-half";

export type FormatEvaluation =
  | { readonly ok: true; readonly candidate: Candidate }
  | { readonly ok: false; readonly rejection: CandidateRejection };

/** One evaluation per raw format, index-aligned with `formats`. */
export function evaluateRawFormats(
  formats: readonly RawFormat[],
  limits: { readonly maxFileSizeBytes: number },
): FormatEvaluation[] {
  return formats.map((raw, index) => evaluateRawFormat(raw, index, limits));
}

function acceptedCandidates(evaluations: readonly FormatEvaluation[]): Candidate[] {
  const out: Candidate[] = [];
  for (const evaluation of evaluations) {
    if (evaluation.ok) out.push(evaluation.candidate);
  }
  return out;
}

/** The storyboard / preview-image rule, shared with the rendition inventory. */
function isNonMediaNote(raw: RawFormat): boolean {
  const note = (raw.format_note ?? "").toLowerCase();
  return note.includes("storyboard") || note.includes("preview image");
}

/**
 * ONE upstream size field read as a byte count: the value itself when it is a
 * positive integer, else `null` (GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001).
 *
 * The raw schema deliberately accepts any finite number, so one odd field costs
 * that field and not the whole document. This is where a value either becomes a
 * byte count or is treated exactly like an absent field. A fraction is not a
 * byte count and is never rounded, floored or truncated into a different one;
 * zero and negatives are not sizes either.
 *
 * Every reader of `filesize` / `filesize_approx` goes through here, so the
 * policy size, the declared size and the observed size state cannot drift onto
 * different readings. An integer past 2^53 is still an integer here; it can
 * never pass a size gate, because the configured ceiling is a safe integer.
 */
function positiveIntegerSize(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * The ONE size-POLICY precedence rule: a declared byte count, else an
 * estimated one, else unknown. Extracted so the progressive gate and the
 * HLS shadow gate cannot drift onto different readings of the same two fields.
 *
 * It feeds admission and ranking ONLY (`Candidate.limitSize`). What the Worker
 * publishes, and what progress reads, is `declaredFileSize` alone.
 *
 * Precedence is decided per field, AFTER each is read as a byte count: a
 * malformed declared size is unavailable, so it cannot suppress a usable
 * estimate that would otherwise refuse the format
 * (GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001).
 *
 * `null` means UNKNOWN, never zero and never "no limit". Metadata size is not
 * a security boundary in either path: the byte ceilings that matter are
 * enforced during acquisition.
 */
function knownFileSize(raw: RawFormat): number | null {
  return declaredFileSize(raw) ?? positiveIntegerSize(raw.filesize_approx);
}

/**
 * The positive-integer upstream-DECLARED size, else `null`
 * (SOURCE-FILESIZE-ESTIMATE-DRIFT-001; GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001).
 *
 * Deliberately no fallback to `filesize_approx`, and nothing is rounded,
 * synthesized or inferred — not from duration, bitrate, container or height.
 * In the pinned runtime an approximation is either extractor-supplied or
 * yt-dlp's own `duration × tbr` product, and `-J` does not say which, so it is
 * never presented as a size. A fractional `filesize` is `null` here, so it can
 * never reach the integer `GenericSourceSelection.fileSize` contract.
 */
function declaredFileSize(raw: RawFormat): number | null {
  return positiveIntegerSize(raw.filesize);
}

/**
 * Judges ONE raw format against every eligibility gate of `selectCandidates`,
 * in order, returning the approved candidate or the first gate that refused it.
 */
function evaluateRawFormat(
  raw: RawFormat,
  index: number,
  limits: { readonly maxFileSizeBytes: number },
): FormatEvaluation {
  const reject = (rejection: CandidateRejection): FormatEvaluation => ({ ok: false, rejection });
  const protocol = typeof raw.protocol === "string" ? raw.protocol.toLowerCase() : null;
  if (protocol === null) return reject("protocol-missing");
  if (!isGenericSourceProtocol(protocol)) return reject("protocol-unsupported");

  // §11: a candidate whose upstream identifier does not satisfy the approved
  // literal grammar is NOT executable, so it must not be advertised either.
  // Advertising a preset the download path would refuse to acquire would move
  // the failure from analysis (where it is one clear FORMAT_UNAVAILABLE) to
  // mid-job, after the user already chose it.
  if (!isSafeFormatId(raw.format_id)) return reject("unsafe-format-id");
  const formatId = raw.format_id;

  if (isNonMediaNote(raw)) return reject("non-media-note");

  // ── Audio presence ───────────────────────────────────────────────────
  //
  // `acodec` is the SOLE authority (§5). `audio_ext` takes no part, in either
  // direction, because `_fill_sorting_fields` in the pinned release sets it
  // to "none" on EVERY format whose `vcodec != "none"`:
  //
  //     else:
  //         format['video_ext'] = format['ext']
  //         format['audio_ext'] = 'none'
  //
  // It is a sorting/container helper, not a muxed-audio-presence flag. Gating
  // on it made `hasVideo && hasAudio` structurally impossible for real output
  // from ANY site, so no generic video preset could ever be built (§D1).
  //
  // The three states survive as they are. `hasAudio` is the NARROWER
  // statement — audio is PROVEN — so unknown is `false` there while staying
  // `unknown` in the private constraint; it is never rewritten as absent to
  // fit the boolean. Nothing correlational (container, `tbr`, `abr`, `asr`,
  // `audio_channels`, `format_note`) substitutes for a present `acodec`.
  const audioConstraint = toAudioConstraint(classifyCodecState(raw.acodec));
  const hasAudio = audioConstraint === "codec-present";

  // ── Video presence ───────────────────────────────────────────────────
  //
  // Three inputs, in decreasing order of authority: the codec state, the
  // normalized `video_ext` shape, and the source `ext`. A candidate becomes
  // executable only when they agree; where they contradict each other the
  // format is refused outright rather than resolved in whichever direction
  // happens to make it usable (§7).
  const videoState = classifyCodecState(raw.vcodec);
  const sourceExt = normalizeExtField(raw.ext);
  const videoExt = normalizeExtField(raw.video_ext);

  let videoConstraint: GenericVideoConstraint;
  if (videoState === "present") {
    // A named video codec alongside `video_ext: "none"` is a contradiction:
    // one field says the stream exists, the other says the normalized shape
    // has no video part. Neither may be preferred over the other.
    if (videoExt === "none") return reject("video-shape-contradiction");
    videoConstraint = "codec-present";
  } else if (videoState === "absent") {
    // Proven audio-only. `video_ext` may be absent (hand-written documents)
    // or "none" (real pinned output); anything else contradicts `vcodec`.
    if (videoExt !== null && videoExt !== "none") return reject("video-shape-contradiction");
    videoConstraint = "absent";
  } else {
    // UNKNOWN codec identity. Do NOT invent a codec, and do NOT read this as
    // absence. Video may be established here only from coherent source-shape
    // evidence (§6): `video_ext` must be a real container, it must equal the
    // source `ext`, and that container must be in the generic VIDEO
    // allowlist. This is the pinned Generic HTML5 case, where
    // `_parse_html5_media_entries` clobbers the parsed `vcodec` with `None`
    // via `f.update(formats[0])` (§D2).
    const shaped =
      videoExt !== null && videoExt !== "none" && sourceExt !== null && videoExt === sourceExt;
    // Without that evidence the video shape is simply not established. It is
    // NOT downgraded to `absent`: claiming absence would emit a
    // `[vcodec="none"]` constraint that the real (null-vcodec) format could
    // never satisfy, so the Worker would advertise a preset acquisition is
    // guaranteed to fail on. Refusing the candidate is the honest outcome
    // and keeps "advertise only what can actually be acquired" true (§8).
    // A coherent shape in a container outside the allowlist is refused just the
    // same; it is reported apart only so the inventory can name the container.
    if (!shaped) return reject("video-shape-unestablished");
    if (!(GENERIC_VIDEO_SOURCE_CONTAINERS as readonly string[]).includes(sourceExt)) {
      return reject("container-not-allowed");
    }
    videoConstraint = "video-ext";
  }

  const hasVideo = videoConstraint !== "absent";
  if (!hasVideo && !hasAudio) return reject("no-stream");

  // §15: the source container comes from a closed allowlist, chosen by stream
  // shape, and an unknown or absent extension is a REJECTION rather than a
  // silent default to mp4. The value becomes a real file suffix, a MIME
  // decision and an `[ext=...]` selector constraint, so guessing it would
  // make all three wrong at once. This also subsumes the old non-media
  // extension denylist: storyboards, images and subtitle tracks simply are
  // not in the allowlist.
  const container = toGenericSourceContainer(raw.ext, { hasVideo });
  if (container === null) return reject("container-not-allowed");

  // A known size already over the limit must not be advertised. An UNKNOWN
  // size is not a rejection: the download path enforces an actual byte limit
  // independently, and metadata size is not a security boundary.
  //
  // The gate reads the POLICY size, so an approximation over the limit is
  // still refused exactly as before; only the declared size is carried on as
  // the candidate's `fileSize` (SOURCE-FILESIZE-ESTIMATE-DRIFT-001).
  const limitSize = knownFileSize(raw);
  if (limitSize !== null && limitSize > limits.maxFileSizeBytes) return reject("size-over-limit");
  const fileSize = declaredFileSize(raw);

  // Gate 7 (GENERIC-SEGMENTED-DASH-EXECUTION-001), deliberately LAST so a
  // segmented format failing any ordinary gate above is reported for that
  // gate. A segmented source is admitted only as a proven split-pair half:
  // exactly the shapes `isSplitVideoCandidate` / `isSplitAudioCandidate`
  // accept. Only a pair's merge — the Worker's own FFmpeg, after
  // `beginProcessing()` — rewrites and validates the fragmented artifact the
  // pinned `FragmentFD` leaves; a muxed or unknown-audio segmented source would
  // be kept verbatim, which nothing has proven safe. The private selection and
  // plan schemas state the same rule, so it cannot be bypassed from here.
  if (genericAcquisitionLayout(protocol) === "segmented") {
    const videoHalf = hasVideo && audioConstraint === "absent";
    const audioHalf = !hasVideo && audioConstraint === "codec-present";
    if (!videoHalf && !audioHalf) return reject("segmented-not-split-half");
  }

  return {
    ok: true,
    candidate: {
      hasVideo,
      hasAudio,
      height: typeof raw.height === "number" && raw.height > 0 ? Math.floor(raw.height) : null,
      fps: typeof raw.fps === "number" && raw.fps > 0 ? Math.round(raw.fps * 100) / 100 : null,
      container,
      videoCodec: hasVideo ? normalizeCodecName(raw.vcodec) : null,
      audioCodec: hasAudio ? normalizeCodecName(raw.acodec) : null,
      fileSize,
      limitSize,
      formatId,
      protocol,
      videoConstraint,
      audioConstraint,
      index,
    },
  };
}

/**
 * Ranks two candidates WITHIN one resolution bucket. Lower sorts first.
 *
 * Resolution is never traded away here, because ranking only ever runs inside a
 * single bucket: a 1080p candidate is compared against other 1080p candidates
 * and never against a 720p one, whatever their codecs. Within a bucket the
 * order is container, then video codec, then audio codec, then the larger known
 * size, then higher fps, then upstream position — total and deterministic, with
 * no reliance on sort stability.
 *
 * Upstream position decides only a COMPLETE tie of everything above, and then
 * the HIGHER index wins: the pinned runtime lists formats worst first (see
 * `Candidate.index`), so the later of two otherwise equal candidates is the one
 * it prefers — and the one its own `b*` atom would pick among rows matching the
 * same execution selector. Preferring the earlier position picked the runtime's
 * less preferred candidate (VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001).
 *
 * "Known size" is the POLICY size (`limitSize`), approximation included, so
 * withholding estimates from presentation changed no source selection
 * (SOURCE-FILESIZE-ESTIMATE-DRIFT-001).
 */
function compareCandidates(a: Candidate, b: Candidate): number {
  const containerRank = (c: Candidate) => (c.container === "mp4" ? 0 : c.container === "m4a" ? 1 : c.container === "webm" ? 2 : 3);
  const videoRank = (c: Candidate) => {
    switch (c.videoCodec) {
      case "h264":
        return 0;
      case "h265":
        return 1;
      case "vp9":
        return 2;
      case "av1":
        return 3;
      default:
        return 4;
    }
  };
  const audioRank = (c: Candidate) => {
    switch (c.audioCodec) {
      case "aac":
        return 0;
      case "mp3":
        return 1;
      case "opus":
        return 2;
      default:
        return 3;
    }
  };

  return (
    containerRank(a) - containerRank(b) ||
    videoRank(a) - videoRank(b) ||
    audioRank(a) - audioRank(b) ||
    (b.limitSize ?? 0) - (a.limitSize ?? 0) ||
    (b.fps ?? 0) - (a.fps ?? 0) ||
    b.index - a.index
  );
}

function bestOf(candidates: readonly Candidate[]): Candidate | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort(compareCandidates)[0] ?? null;
}

// ── Split pairing (SPLIT-05) ─────────────────────────────────────────────────

/**
 * Is this candidate usable as the VIDEO half of a split pair? (§6)
 *
 * All four conditions are stated explicitly rather than being collapsed into
 * `hasVideo && !hasAudio`, because the last one is the whole point:
 * `audioConstraint === "absent"` means yt-dlp SAID there is no audio stream.
 * An `unknown` audio state is `hasAudio: false` too, and it is NOT video-only —
 * it is a source whose audio nothing established either way. Promoting it here
 * because doing so would form a pair is exactly the collapse
 * GENERIC-V1-AUDIO-CONSTRAINT-CORRECTION-001 exists to prevent: the pair would
 * acquire audio twice and then discard the source's own track via the stream
 * map, a substitution the user never asked for (§29).
 */
function isSplitVideoCandidate(c: Candidate): boolean {
  return (
    c.hasVideo &&
    c.videoConstraint !== "absent" &&
    c.hasAudio === false &&
    c.audioConstraint === "absent"
  );
}

/**
 * Is this candidate usable as the AUDIO half of a split pair? (§6/§30)
 *
 * Video must be PROVEN absent, not merely unknown: an unknown-video partner
 * might actually carry video, in which case the "pair" is not a split pair at
 * all. Audio must be PROVEN present, which is the same standard every existing
 * generic audio preset already requires.
 */
function isSplitAudioCandidate(c: Candidate): boolean {
  return (
    c.hasVideo === false &&
    c.videoConstraint === "absent" &&
    c.hasAudio &&
    c.audioConstraint === "codec-present"
  );
}

/**
 * The closed pairing families, expressed as VIDEO container -> AUDIO container.
 *
 * Deliberately the same two rows as `splitTargetContainer`'s table, stated here
 * as the PARTNER-SELECTION vocabulary rather than re-derived from it. The table
 * remains the authority on validity: every pair these families propose is still
 * validated through `GenericSplitSourceSelectionSchema`, so widening this list
 * alone can never widen what is actually mergeable.
 */
const SPLIT_FAMILIES = Object.freeze([
  Object.freeze({ video: "mp4", audio: "m4a" }),
  Object.freeze({ video: "webm", audio: "webm" }),
] as const);

/**
 * The PAIR-level known-size ADMISSION gate. It reads the POLICY size
 * (`limitSize`), so an approximation takes part exactly as it always has.
 *
 * `selectCandidates` already refused either half individually over the ceiling;
 * this is the additional check a pair needs, because two halves that each fit
 * can still be too large together (§13).
 *
 *   both sizes known   -> the sum, gated against the ceiling. The sum must be a
 *                         safe integer: beyond 2^53 an addition silently stops
 *                         being exact, and a budget decision made on an inexact
 *                         number is not a decision.
 *   either unknown     -> admitted (§14). The pair is not refused: SPLIT-03
 *                         enforces ACTUAL bytes against a combined budget,
 *                         which is the real security boundary. Metadata size
 *                         never was one.
 *
 * What the pair ADVERTISES is a separate question, answered by
 * `pairDeclaredSize` (SOURCE-FILESIZE-ESTIMATE-DRIFT-001).
 */
function pairWithinSizeLimit(video: Candidate, audio: Candidate, maxFileSizeBytes: number): boolean {
  if (video.limitSize === null || audio.limitSize === null) return true;
  const combined = video.limitSize + audio.limitSize;
  return Number.isSafeInteger(combined) && combined <= maxFileSizeBytes;
}

/**
 * The size an ADMITTED split preset advertises: the safe sum of both members'
 * DECLARED sizes, else `null` (§15; SOURCE-FILESIZE-ESTIMATE-DRIFT-001).
 *
 * The private split selection does not carry this sum. It retains each
 * member's individual declared `fileSize`, and download progress later
 * recomputes the aggregate total from those members via `splitKnownTotal()`.
 *
 * `null` whenever either member's size is unknown OR only approximate — no
 * estimate is invented, and no approximation is summed into a claim. Even the
 * declared sum describes the two INPUTS, not the merged output, whose container
 * overhead differs. A pair that reaches here has passed `pairWithinSizeLimit`,
 * whose policy sizes equal these declared ones whenever both are declared, so
 * this sum was already gated.
 */
function pairDeclaredSize(video: Candidate, audio: Candidate): number | null {
  if (video.fileSize === null || audio.fileSize === null) return null;
  const combined = video.fileSize + audio.fileSize;
  return Number.isSafeInteger(combined) ? combined : null;
}

/**
 * ONE advertisable VIDEO rendition, however it is fulfilled (§17).
 *
 * The abstraction exists so that ranking, bucketing and preset construction see
 * one kind of thing. A split pair is deliberately NOT squeezed into the shape of
 * a single `Candidate`: doing so would need a synthetic candidate carrying one
 * half's id and the other half's codec, which is precisely the drift the private
 * source descriptor exists to prevent.
 *
 * `video` is the common ranking input for both kinds — the audio partner has no
 * say in resolution (§22) and, being fixed per family, no say in ordering (§25).
 * `targetContainer` and `fileSize` are the FINAL public values, derived once
 * here so no later step has to re-decide them.
 */
type VideoFulfillment =
  | {
      readonly kind: "single";
      readonly video: Candidate;
      readonly source: GenericPresetSource;
      readonly targetContainer: GenericSourceContainer;
      readonly fileSize: number | null;
    }
  | {
      readonly kind: "split";
      readonly video: Candidate;
      readonly audio: Candidate;
      readonly source: GenericPresetSource;
      readonly targetContainer: GenericSplitTargetContainer;
      readonly fileSize: number | null;
    };

/**
 * Ranks two fulfilments WITHIN one resolution bucket. Lower sorts first.
 *
 * Exactly like `compareCandidates`, resolution is never traded away here,
 * because ranking only ever runs inside one bucket.
 *
 * KIND OUTRANKS EVERYTHING ELSE (§24). At equal resolution a muxed source wins
 * over a pair whatever its container, codec, size or fps, because one-source
 * delivery needs no merge at all: fewer acquisitions, no local FFmpeg work, and
 * no second way for the job to fail. The preference is only ever paid for with
 * things other than quality — a higher-resolution split still beats a lower
 * muxed rendition, which is decided by bucketing before this function is
 * reached (§23).
 *
 * Below kind, both cases defer to the EXISTING candidate ranking on the video
 * half, so single-vs-single ordering is byte-for-byte what it was, and
 * split-vs-split ordering introduces no second policy. It stays total: the only
 * way two fulfilments could share a video candidate is one being muxed and the
 * other video-only, which one candidate cannot be at once.
 */
function compareFulfillments(a: VideoFulfillment, b: VideoFulfillment): number {
  const kindRank = (f: VideoFulfillment) => (f.kind === "single" ? 0 : 1);
  return kindRank(a) - kindRank(b) || compareCandidates(a.video, b.video);
}

function bestFulfillment(fulfillments: readonly VideoFulfillment[]): VideoFulfillment | null {
  if (fulfillments.length === 0) return null;
  return [...fulfillments].sort(compareFulfillments)[0] ?? null;
}

/**
 * Is this candidate a MUXED video source: video plus PROVEN audio, in one file?
 *
 * The only single-source shape the proven video tier accepts, and the only
 * video-bearing shape Worker FFmpeg may extract audio from. `hasAudio` is
 * exactly `audioConstraint === "codec-present"` (see `selectCandidates`), so an
 * unknown-audio source is never muxed as far as advertising is concerned.
 */
function isMuxedVideoCandidate(c: Candidate): boolean {
  return c.hasVideo && c.hasAudio;
}

/**
 * Is this candidate usable as an UNKNOWN-AUDIO single video source?
 * (GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-IMPLEMENTATION-001)
 *
 * Video is established, and nothing establishes audio EITHER way: `acodec` was
 * missing, null, empty or `"null"`. Every eligibility gate in `selectCandidates`
 * has already been passed — protocol, safe id, container, coherent video shape,
 * known size — so this adds no admission of its own; it only names the shape.
 *
 * All four conditions are stated explicitly, mirroring `isSplitVideoCandidate`,
 * because the unknown-vs-absent distinction is the whole point. An `absent`
 * audio state is `hasAudio: false` too, and it is deliberately NOT accepted
 * here: a proven video-only rendition stays governed by the split rules alone,
 * and ordinary silent-video advertising is outside this capability.
 */
function isUnknownAudioVideoCandidate(c: Candidate): boolean {
  return (
    c.hasVideo &&
    c.videoConstraint !== "absent" &&
    c.hasAudio === false &&
    c.audioConstraint === "unknown"
  );
}

/**
 * Builds every advertisable VIDEO fulfilment backed by PROVEN audio.
 *
 * Muxed candidates become `single` fulfilments unconditionally, exactly as
 * before. Split fulfilments are additionally built only when the WORKER's own
 * FFmpeg is available (§8), because the merge is Worker-local work performed
 * after `beginProcessing()` commits — yt-dlp is never asked to merge, and the
 * absence of Worker FFmpeg is never answered by widening yt-dlp's authority.
 *
 * ONE audio partner is chosen per family, for the WHOLE result (§9), and there
 * is no alternate-partner fallback (§10): a video candidate that cannot pair
 * with its family's partner simply has no split fulfilment. Scanning lower-
 * ranked audio tracks until one fit would make the advertised audio depend on
 * which video rung the user picked, which is per-preset source substitution by
 * another name.
 */
function planProvenVideoFulfillments(
  candidates: readonly Candidate[],
  opts: { readonly ffmpegAvailable: boolean; readonly maxFileSizeBytes: number },
): ProvenVideoPlan {
  // Muxed single-source video candidates only — video plus PROVEN audio. An
  // unknown-audio candidate is not muxed as far as advertising is concerned.
  const muxedVideo = candidates.filter(isMuxedVideoCandidate);

  const fulfillments: VideoFulfillment[] = muxedVideo.map((c) => ({
    kind: "single",
    video: c,
    source: toSingleSource(c),
    targetContainer: c.container,
    fileSize: c.fileSize,
  }));

  const shortfalls = new Map<Candidate, SplitShortfall>();
  const splitVideo = candidates.filter(isSplitVideoCandidate);

  if (!opts.ffmpegAvailable) {
    for (const video of splitVideo) shortfalls.set(video, "no-merge");
    return { fulfillments, shortfalls };
  }

  // The ONE partner per family, chosen once, by the existing deterministic
  // candidate ranking. Keyed by the VIDEO container it serves.
  const audioOnly = candidates.filter(isSplitAudioCandidate);
  const partners = new Map<GenericSourceContainer, Candidate>();
  for (const family of SPLIT_FAMILIES) {
    const partner = bestOf(audioOnly.filter((c) => c.container === family.audio));
    if (partner) partners.set(family.video, partner);
  }

  for (const video of splitVideo) {
    const audio = partners.get(video.container);
    if (!audio) {
      shortfalls.set(video, "no-partner");
      continue;
    }

    // The target is derived from the closed table and from nowhere else, so a
    // family row that drifted from the table produces no pair rather than a
    // pair with an invented target (§19).
    const targetContainer = splitTargetContainer(video.container, audio.container);
    if (targetContainer === null) {
      shortfalls.set(video, "pair-invalid");
      continue;
    }

    if (!pairWithinSizeLimit(video, audio, opts.maxFileSizeBytes)) {
      shortfalls.set(video, "pair-size");
      continue;
    }

    // The schema is the last word. A rejection reduces capability; it is never
    // caught and worked around (§11).
    const source = toSplitSource(video, audio);
    if (source === null) {
      shortfalls.set(video, "pair-invalid");
      continue;
    }

    fulfillments.push({
      kind: "split",
      video,
      audio,
      source,
      targetContainer,
      fileSize: pairDeclaredSize(video, audio),
    });
  }

  return { fulfillments, shortfalls };
}

/**
 * Why a proven-video-only candidate yielded NO split fulfilment. PRIVATE, read
 * only by the rendition inventory; recording it changes no fulfilment.
 *
 *   no-merge      Worker FFmpeg is unavailable, so no pair is built at all;
 *   no-partner    no proven audio-only candidate in this video's family;
 *   pair-size     the pair's known combined size is over the limit;
 *   pair-invalid  the closed table or the pair schema refused the pair.
 */
type SplitShortfall = "no-merge" | "no-partner" | "pair-size" | "pair-invalid";

/** The proven tier, plus why each proven-video-only candidate did not pair. */
type ProvenVideoPlan = {
  readonly fulfillments: VideoFulfillment[];
  readonly shortfalls: ReadonlyMap<Candidate, SplitShortfall>;
};

/** The proven tier's fulfilments alone, for callers that need nothing else. */
function buildProvenVideoFulfillments(
  candidates: readonly Candidate[],
  opts: { readonly ffmpegAvailable: boolean; readonly maxFileSizeBytes: number },
): VideoFulfillment[] {
  return planProvenVideoFulfillments(candidates, opts).fulfillments;
}

/**
 * Chooses the ONE video fulfilment tier the whole result advertises from
 * (GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-IMPLEMENTATION-001).
 *
 *   proven    every muxed and split fulfilment, exactly as before this task.
 *   unknown   ONLY when the proven tier is EMPTY: every single progressive
 *             candidate whose video is established and whose audio is unknown.
 *
 * The tier is chosen for the WHOLE result, never per rung. The moment any
 * proven fulfilment exists, unknown-audio candidates affect no video preset at
 * all — not `preset:best`, not an otherwise-empty rung — so every source that
 * was advertisable before keeps a byte-identical preset list. A higher-resolution
 * unknown source never displaces a lower proven one, because "has audio" is not
 * a property the user should silently lose by picking a sharper rung.
 *
 * The proven tier depends on Worker FFmpeg (a pair needs its merge), so a
 * result whose ONLY proven fulfilment was a pair has an empty proven tier when
 * FFmpeg is unavailable, and the unknown tier may then engage. That is
 * intentional: the pair cannot be offered, and the unknown source is exactly as
 * deliverable as it is anywhere else.
 *
 * Fallback fulfilments are ordinary `single` fulfilments, ranked by the same
 * `compareFulfillments` → `compareCandidates` path. Within the unknown tier every
 * candidate is single with a null audio codec, so ranking is exactly the
 * existing single-source video ranking; nothing site-specific is added.
 */
function planVideoFulfillments(
  candidates: readonly Candidate[],
  opts: { readonly ffmpegAvailable: boolean; readonly maxFileSizeBytes: number },
): VideoFulfillmentPlan {
  const proven = planProvenVideoFulfillments(candidates, opts);
  if (proven.fulfillments.length > 0) return { tier: "proven", ...proven };

  return {
    tier: "unknown",
    shortfalls: proven.shortfalls,
    fulfillments: candidates.filter(isUnknownAudioVideoCandidate).map((c) => ({
      kind: "single",
      video: c,
      source: toSingleSource(c),
      targetContainer: c.container,
      fileSize: c.fileSize,
    })),
  };
}

/** The tier the whole result advertises from, and its fulfilments. */
type VideoFulfillmentPlan = ProvenVideoPlan & { readonly tier: "proven" | "unknown" };

/**
 * The result of preset construction: the browser-safe presets, plus the PRIVATE
 * per-preset source selections execution needs.
 *
 * The two are produced together so they cannot drift: a preset with no
 * selection would be unacquirable, and a selection with no preset would be
 * unreachable.
 */
export type GenericPresetBuild = {
  readonly presets: WorkerQualityPreset[];
  readonly selections: GenericSourceSelections;
};

/**
 * Builds the generic preset list.
 *
 * VIDEO presets come from two kinds of fulfilment, ranked together (SPLIT-05):
 *
 *   - a MUXED candidate carrying video AND proven audio in ONE source, which is
 *     the only kind that existed before SPLIT-05 and is unchanged here;
 *   - an approved video-only + audio-only PAIR, merged LOCALLY by the Worker's
 *     own FFmpeg after `beginProcessing()` commits.
 *
 * The browser is told nothing about which. Both produce an ordinary
 * application-owned preset — `preset:1080` is `preset:1080` — because how a
 * rendition is fulfilled is a Worker implementation detail and the public
 * vocabulary is closed (§12/§20/§21).
 *
 * yt-dlp still performs NO merge. `+` appears in no selector, its FFmpeg stays
 * unresolvable, and each half of a pair is acquired by its own independent
 * single-source invocation (§52).
 *
 * AUDIO presets are unchanged and remain SINGLE-source (§28): an audio-only
 * source kept verbatim, or a muxed source the Worker extracts from with its own
 * FFmpeg. A pair's chosen audio partner may well also be the best ordinary
 * audio-only candidate — that is the same candidate winning two independent
 * rankings, not a coupling.
 *
 * "Carries audio" still means PROVEN audio: `hasAudio`, i.e. an
 * `audioConstraint` of `codec-present`. A source whose `acodec` is unknown is
 * never advertised as muxed video, as a split video half, as audio, or as MP3,
 * because nothing establishes that it has an audio stream at all
 * (GENERIC-V1-AUDIO-CONSTRAINT-CORRECTION-001, §29).
 *
 * It MAY back an ordinary VIDEO preset as a whole-result FALLBACK tier, used
 * only when no proven video fulfilment exists (see `planVideoFulfillments`;
 * GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-IMPLEMENTATION-001). Such a preset states
 * `hasAudio: false` and `audioCodec: null`, which for a generic preset means
 * "audio is not proven", never "audio is proven absent"; the private selection
 * keeps `audioConstraint: "unknown"`, which is the only place the distinction
 * lives. `analyzeGenericMediaInternal` asserts every emitted preset/selection
 * pair against the rule for its shape (`assertGenericPresetBuild`).
 *
 * `maxFileSizeBytes` is needed for the PAIR-level combined-size gate (§13/§16).
 * It is injected rather than imported so this module still cannot reach
 * process-wide configuration and tests can vary it without mutating global
 * state.
 */
export function buildGenericPresets(
  candidates: readonly Candidate[],
  opts: { readonly ffmpegAvailable: boolean; readonly maxFileSizeBytes: number },
): GenericPresetBuild {
  const { presets, selections } = constructGenericPresets(candidates, opts);
  return { presets, selections };
}

/**
 * `buildGenericPresets`, plus the PRIVATE provenance the rendition inventory
 * reads: which candidates back an advertised VIDEO preset, and the fulfilment
 * plan (tier and split shortfalls) the presets were built from. It is the one
 * construction; nothing here is re-derived for the inventory.
 *
 * `videoBacking` names, per progressive VIDEO preset id, the candidate behind
 * it (a pair's video half). HLS-7 needs it because the FINAL result may give
 * `preset:best` to clear HLS, and the inventory must then read deliverability
 * off the presets that survived rather than off every preset constructed.
 */
type GenericPresetConstruction = GenericPresetBuild & {
  readonly advertisedVideo: ReadonlySet<Candidate>;
  readonly videoBacking: ReadonlyMap<string, Candidate>;
  readonly videoPlan: VideoFulfillmentPlan;
};

function constructGenericPresets(
  candidates: readonly Candidate[],
  opts: { readonly ffmpegAvailable: boolean; readonly maxFileSizeBytes: number },
): GenericPresetConstruction {
  const presets: WorkerQualityPreset[] = [];
  // PRIVATE, and parallel to `presets` by construction: every preset pushed
  // below records the exact candidate it was derived from, in the same step.
  // Keeping the two together is what lets execution re-find the approved source
  // without re-deriving it from the browser-facing preset, which carries no
  // upstream identity at all.
  const selections: Record<string, GenericPresetSource> = {};

  // Muxed single-source video candidates only — video plus PROVEN audio. Also
  // the only video-bearing sources audio may be extracted from, below.
  const muxedVideo = candidates.filter(isMuxedVideoCandidate);

  // Every advertisable video rendition of the ONE tier this result uses: muxed
  // and split alike, ranked together — or, only when neither exists, the
  // unknown-audio singles.
  const videoPlan = planVideoFulfillments(candidates, opts);
  const videoFulfillments = videoPlan.fulfillments;

  // PRIVATE: the video half of every fulfilment an advertised video preset
  // names. Recorded in the same step as the selection, like it.
  const advertisedVideo = new Set<Candidate>();
  const videoBacking = new Map<string, Candidate>();

  const videoPreset = (
    id: string,
    label: string,
    resolution: string | null,
    f: VideoFulfillment,
  ): WorkerQualityPreset => ((selections[id] = f.source), advertisedVideo.add(f.video), videoBacking.set(id, f.video), {
    id,
    label,
    resolution,
    // The FINAL container: the source's own for a muxed fulfilment, the closed
    // table's derived target for a pair. Never a second, independently guessed
    // value (§20/§75).
    container: f.targetContainer,
    // Combined DECLARED size for a pair, the source's own declared size for a
    // single fulfilment, `null` when anything is unknown or only approximate
    // (§15; SOURCE-FILESIZE-ESTIMATE-DRIFT-001).
    fileSize: f.fileSize,
    hasVideo: true,
    // DERIVED from the member that would carry the audio stream — the single
    // source itself, or the pair's AUDIO member — never hard-coded. That member's
    // `hasAudio` is PROVEN audio, so this is `true` for a muxed source and for
    // every pair, and `false` for an unknown-audio fallback source, whose audio
    // is simply not proven. It is never a claim of absence.
    hasAudio: f.kind === "single" ? f.video.hasAudio : f.audio.hasAudio,
    // The product contract is `id === formatId`, and both are
    // application-owned. No upstream identifier is involved in either — a pair
    // holds two of them, and neither appears here (§12).
    formatId: id,
    videoCodec: f.video.videoCodec,
    // The half that actually carries the stream: the muxed source itself, or
    // the pair's AUDIO member. `null` for an unknown-audio source, whose
    // candidate carries no audio codec because none was proven.
    audioCodec: f.kind === "single" ? f.video.audioCodec : f.audio.audioCodec,
    fps: f.video.fps,
  });

  // "Best available" is the winner of the highest bucket that has one, so it
  // can never be a lower resolution than a named preset that is also offered.
  // Resolution dominates ACROSS buckets, so a 1080p pair beats a 720p muxed
  // source here; kind only decides ties WITHIN one bucket (§23/§24).
  const bucketed = RESOLUTION_STEPS.map((step) => ({
    step,
    best: bestFulfillment(
      videoFulfillments.filter((f) => f.video.height !== null && f.video.height >= step.minHeight),
    ),
  }));

  const overallBest = bucketed.find((b) => b.best !== null);
  if (overallBest?.best) {
    presets.push(
      videoPreset("preset:best", "Best available", overallBest.step.resolution, overallBest.best),
    );
  } else {
    // No height information anywhere, but a usable fulfilment exists: offer it
    // as "best" with an unknown resolution rather than dropping video whole.
    // Single still outranks split at equivalent unknown height (§27).
    const anyVideo = bestFulfillment(videoFulfillments);
    if (anyVideo) presets.push(videoPreset("preset:best", "Best available", null, anyVideo));
  }

  // Named ladder rungs. Each rung is the best fulfilment AT that height exactly,
  // so a 1080p source does not also masquerade as the 720p option. A pair's
  // bucket comes from its VIDEO half; the audio partner has no say (§22/§26).
  for (const step of RESOLUTION_STEPS) {
    const inBucket = videoFulfillments.filter((f) => {
      const height = f.video.height;
      if (height === null) return false;
      if (height < step.minHeight) return false;
      // Exactly this rung: a taller source belongs to a higher rung only.
      return !RESOLUTION_STEPS.some((s) => s.minHeight > step.minHeight && height >= s.minHeight);
    });
    const best = bestFulfillment(inBucket);
    if (best) presets.push(videoPreset(step.id, step.label, step.resolution, best));
  }

  // Audio. An audio-ONLY source needs no local processing; a muxed source needs
  // Worker FFmpeg, so it is offered only when FFmpeg is actually available.
  //
  // Deliberately UNTOUCHED by SPLIT-05 (§28). The audio presets keep their own
  // ranking and stay `kind: "single"`: a merge is only ever how a VIDEO preset
  // gets its audio. When a pair's family partner also wins here, that is the
  // same candidate winning two independent rankings — not a coupling, and not a
  // shared selection.
  //
  // Equally UNTOUCHED by the unknown-audio video tier. Both source pools below
  // require PROVEN audio (`hasAudio`), so an unknown-audio candidate — even one
  // currently backing every video preset — can never become an audio or MP3
  // source: extracting from a silent file is a `PROCESSING_FAILED`, not a
  // download.
  //
  // And both pools are PROGRESSIVE only (GENERIC-SEGMENTED-DASH-EXECUTION-001).
  // An audio product is a single-source plan, and a single-source plan never
  // names a segmented source: a proven audio-only DASH candidate may be a
  // pair's audio half above, but it is never kept verbatim or extracted here.
  // (A muxed segmented candidate cannot exist at all — see `evaluateRawFormat`.)
  const audioOnly = candidates.filter(
    (c) => c.hasAudio && !c.hasVideo && genericAcquisitionLayout(c.protocol) === "progressive",
  );
  const bestAudioOnly = bestOf(audioOnly);
  const audioSource = bestAudioOnly ?? (opts.ffmpegAvailable ? bestOf(muxedVideo) : null);

  if (audioSource) {
    // The SOURCE is `audioSource`; the ADVERTISED container may differ from it
    // (a muxed source advertised as m4a is extracted by the Worker's own FFmpeg
    // after `processing` begins, never by yt-dlp).
    selections["preset:audio"] = toSingleSource(audioSource);
    presets.push({
      id: "preset:audio",
      label: "Audio only",
      resolution: "audio",
      container: bestAudioOnly ? bestAudioOnly.container : "m4a",
      fileSize: bestAudioOnly ? bestAudioOnly.fileSize : null,
      hasVideo: false,
      hasAudio: true,
      formatId: "preset:audio",
      videoCodec: null,
      audioCodec: audioSource.audioCodec,
      fps: null,
    });

    // MP3 is always a Worker-side transcode, so it needs FFmpeg regardless of
    // which kind of source was chosen.
    if (opts.ffmpegAvailable) {
      selections["preset:mp3"] = toSingleSource(audioSource);
      presets.push({
        id: "preset:mp3",
        label: "Audio only (MP3)",
        resolution: "audio",
        container: "mp3",
        fileSize: null,
        hasVideo: false,
        hasAudio: true,
        formatId: "preset:mp3",
        videoCodec: null,
        audioCodec: "mp3",
        fps: null,
      });
    }
  }

  return { presets, selections, advertisedVideo, videoBacking, videoPlan };
}

/**
 * Structural assertions on preset construction's OWN output.
 *
 * These cannot be triggered by upstream data; they exist so that a future edit
 * which widened the preset vocabulary, leaked an upstream identifier, or quietly
 * widened what the Worker can acquire fails loudly HERE — as one canonical
 * `EXTRACTION_FAILED` — rather than silently at the browser or mid-job.
 *
 * The audio rules are SHAPE-AWARE, not relaxed. Each preset is checked against
 * the private selection behind it, with the rule that actually applies to that
 * pairing:
 *
 *   `preset:audio` / `preset:mp3`   one source with PROVEN audio. Unchanged.
 *   video preset, one source        the public `hasAudio` equals the private
 *                                   PROOF, and the private state is exactly
 *                                   `codec-present` (true) or `unknown` (false,
 *                                   with no audio codec). `absent` is a split
 *                                   half's shape and is refused as a single.
 *   video preset, pair              public `hasAudio: true`; the pair invariants.
 *
 * Writing this as one flat "every selection has proven audio" check would be
 * wrong in both directions: it would reject every valid split pair and every
 * unknown-audio fallback preset, and the obvious "fix" for that — dropping the
 * check — would let an unknown or absent audio state reach an audio product, or
 * a public audio claim drift from its proof, unnoticed.
 *
 * The unknown-audio tier is additionally asserted to be a FALLBACK: it may not
 * coexist with a proven-backed video preset, and it may not be used at all when
 * the candidate set has a proven video fulfilment to offer
 * (GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-IMPLEMENTATION-001). That rule governs the
 * PROGRESSIVE family's own tier choice, which is made before clear HLS is
 * composed in, and is checked over progressive-owned presets exactly as before.
 *
 * ─── Ownership (HLS-7) ──────────────────────────────────────────────────────
 *
 * With `hlsSelections`, every advertised preset must be owned by EXACTLY ONE
 * private map — `selections` or `hlsSelections`, never both and never neither —
 * and neither map may hold a key nothing advertises. A clear-HLS-owned preset
 * must be a VIDEO-ladder id, must state exactly `CLEAR_HLS_PUBLIC_PRESET_FACTS`,
 * must sit behind a retained playlist URL the static policy still returns
 * unchanged, and may exist only when Worker FFmpeg is available, because every
 * HLS job ends in a local remux. A progressive-owned preset must NOT state those
 * facts: that asymmetry is what lets the planner cross-check a preset's family
 * against the map that claims it. And `preset:best` must belong to the same
 * family, and for HLS the same rendition, as the tallest named rung on offer.
 *
 * Omitting `hlsSelections` means "no HLS-owned preset", which is exactly the
 * pre-HLS-7 contract.
 */
export function assertGenericPresetBuild(
  build: GenericPresetBuild & {
    readonly hlsSelections?: ClearHlsMediaPlaylistSelections;
    readonly separateHlsSelections?: ClearHlsSeparateAudioSelections;
  },
  context: {
    readonly candidates: readonly Candidate[];
    readonly ffmpegAvailable: boolean;
    readonly maxFileSizeBytes: number;
  },
): void {
  const { presets, selections } = build;
  const hlsSelections = build.hlsSelections ?? {};
  const separateHlsSelections = build.separateHlsSelections ?? {};
  const fail = (): never => {
    throw new AppError("EXTRACTION_FAILED");
  };
  const owns = (map: object, id: string) => Object.prototype.hasOwnProperty.call(map, id);

  if (presets.length > YTDLP_ANALYSIS_MAX_PRESETS) fail();
  for (const preset of presets) {
    if (!GENERIC_PRESET_ID_PATTERN.test(preset.id)) fail();
    if (preset.formatId !== preset.id) fail();
    // Every advertised preset must be acquirable, by exactly ONE family. A
    // preset without a private owner could only fail later, after the user had
    // chosen it; a preset with two would leave execution a choice to make.
    const progressive = owns(selections, preset.id) && Boolean(selections[preset.id]);
    const hls = owns(hlsSelections, preset.id);
    const separate = owns(separateHlsSelections, preset.id);
    if ([progressive, hls, separate].filter(Boolean).length !== 1) fail();
  }
  // ...and nothing may be selectable that was never advertised.
  for (const id of [
    ...Object.keys(selections),
    ...Object.keys(hlsSelections),
    ...Object.keys(separateHlsSelections),
  ]) {
    if (!presets.some((p) => p.id === id)) fail();
  }

  let provenVideoPresets = 0;
  let unknownAudioVideoPresets = 0;

  for (const preset of presets) {
    // ── CLEAR-HLS (HLS-7) ─────────────────────────────────────────────────────
    if (owns(hlsSelections, preset.id)) {
      if (!CLEAR_HLS_SHADOW_PRESET_ID_PATTERN.test(preset.id)) fail();
      if (!hasClearHlsPublicPresetFacts(preset)) fail();
      if (!context.ffmpegAvailable) fail();
      const selection = hlsSelections[preset.id];
      if (selection === undefined || !Object.isFrozen(selection)) fail();
      if (acceptClearHlsPlaylistUrl(selection!.playlistUrl) !== selection!.playlistUrl) fail();
      // (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001)
      // A proof-admitted selection carries a valid output requirement, and its
      // own claimed height is on that requirement's rung.
      if (Object.hasOwn(selection!, "outputRequirement")) {
        const requirement = snapshotClearHlsOutputRequirement(selection!.outputRequirement);
        const height = selection!.height;
        if (requirement === null || height === null || !clearHlsHeightMeetsRequirement(height, requirement)) fail();
      }
      continue;
    }

    // ── SEPARATE-AUDIO CLEAR-HLS (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001)
    //
    // The same public facts as muxed clear HLS — nothing tells the browser
    // which HLS family backs a preset — two accepted, different media
    // playlists, and Worker FFmpeg for the merge.
    if (owns(separateHlsSelections, preset.id)) {
      if (!CLEAR_HLS_SHADOW_PRESET_ID_PATTERN.test(preset.id)) fail();
      if (!hasClearHlsPublicPresetFacts(preset)) fail();
      if (!context.ffmpegAvailable) fail();
      const pair = separateHlsSelections[preset.id];
      if (pair === undefined || !Object.isFrozen(pair)) fail();
      if (acceptClearHlsPlaylistUrl(pair!.videoPlaylistUrl) !== pair!.videoPlaylistUrl) fail();
      if (acceptClearHlsPlaylistUrl(pair!.audioPlaylistUrl) !== pair!.audioPlaylistUrl) fail();
      if (pair!.videoPlaylistUrl === pair!.audioPlaylistUrl) fail();
      continue;
    }

    // A progressive preset never states the clear-HLS facts. Unreachable from
    // construction — proven audio always carries the codec that proved it —
    // and asserted because the planner relies on it.
    if (hasClearHlsPublicPresetFacts(preset)) fail();

    const value = selections[preset.id]!;
    const audioProduct = preset.id === "preset:audio" || preset.id === "preset:mp3";

    if (value.kind === "single") {
      const source = value.source;

      // A single source is always PROGRESSIVE: only a pair may name a
      // segmented source (GENERIC-SEGMENTED-DASH-EXECUTION-001). Construction
      // never builds one, and the plan schema would refuse it; asserting it
      // here makes it a property of the analyzer's output as well.
      if (genericAcquisitionLayout(source.protocol) !== "progressive") fail();

      if (audioProduct) {
        // An audio product is built on PROVEN audio and on nothing else. An
        // unknown source here would be an extraction from a file that may well
        // be silent (GENERIC-V1-AUDIO-CONSTRAINT-CORRECTION-001).
        if (preset.hasVideo !== false || preset.hasAudio !== true) fail();
        if (source.audioConstraint !== "codec-present" || source.hasAudio !== true) fail();
        continue;
      }

      // An ordinary VIDEO preset fulfilled by ONE source.
      if (preset.hasVideo !== true) fail();
      if (source.hasVideo !== true || source.videoConstraint === "absent") fail();
      // The public audio claim IS the private proof — in both directions. A
      // proven source behind `false` would hide audio the user is getting; an
      // unproven source behind `true` would promise audio nothing established.
      if (preset.hasAudio !== source.hasAudio) fail();

      switch (source.audioConstraint) {
        case "codec-present":
          if (source.hasAudio !== true) fail();
          provenVideoPresets += 1;
          break;
        case "unknown":
          if (source.hasAudio !== false || preset.audioCodec !== null) fail();
          unknownAudioVideoPresets += 1;
          break;
        default:
          // `absent`: proven video-only. That is a split pair's VIDEO half, and
          // advertising it as an ordinary single video is outside this
          // capability — whatever the public boolean would have said.
          fail();
      }
      continue;
    }

    // ── SPLIT (SPLIT-05 §33) ──────────────────────────────────────────────────
    //
    // SPLIT-01 fail-closed here unconditionally, because no acquisition or merge
    // path existed. SPLIT-02..04 built that path, so the unconditional rejection
    // is replaced by the assertions that actually apply to a pair — not removed.

    // A merge is only ever how a VIDEO preset gets its audio, and a pair always
    // carries proven audio through its audio member.
    if (audioProduct) fail();
    if (preset.hasVideo !== true || preset.hasAudio !== true) fail();

    // `GenericSplitSourceSelectionSchema` is invoked rather than re-implemented:
    // it is the authority on all six pair invariants (video present, video audio
    // proven absent, audio video proven absent, audio proven present, different
    // upstream ids, closed container combination), and re-deriving them here
    // would create a second, driftable copy of the rules.
    if (!GenericSplitSourceSelectionSchema.safeParse(value.pair).success) fail();

    // Restated at THIS level, deliberately and narrowly: the two unknown-vs-absent
    // facts are the ones a future relaxation would be most tempted to soften, and
    // they are the ones that make a pair a pair rather than a silent substitution
    // (§29/§30). The container table and the id-difference are left to the schema
    // alone, which is the only place they are stated.
    if (value.pair.video.audioConstraint !== "absent") fail();
    if (value.pair.audio.videoConstraint !== "absent") fail();
    if (value.pair.audio.audioConstraint !== "codec-present") fail();

    // A pair can only be fulfilled by the Worker's OWN FFmpeg. Advertising one
    // without it would promise a merge nothing can perform (§8). Construction is
    // already gated on this; asserting it makes the gate a property of the
    // analyzer's output rather than of one filter inside preset building.
    if (!context.ffmpegAvailable) fail();

    provenVideoPresets += 1;
  }

  // The unknown-audio tier is a FALLBACK for the whole result. It may not share
  // the video ladder with a proven-backed rung, and it may not be used while the
  // candidates offer ANY proven video fulfilment — advertised or not — because
  // that is exactly the case in which it must affect no video preset at all.
  if (unknownAudioVideoPresets > 0) {
    if (provenVideoPresets > 0) fail();
    if (buildProvenVideoFulfillments(context.candidates, context).length > 0) fail();
  }

  // `preset:best` is never a different family — or, for clear HLS, a different
  // rendition — from the tallest named rung on offer (HLS-7). For a
  // progressive-only result this holds trivially: everything is progressive.
  const topRung = RESOLUTION_STEPS.find((step) => presets.some((p) => p.id === step.id));
  if (topRung && presets.some((p) => p.id === CLEAR_HLS_SHADOW_BEST_PRESET_ID)) {
    const bestIsHls = owns(hlsSelections, CLEAR_HLS_SHADOW_BEST_PRESET_ID);
    if (bestIsHls !== owns(hlsSelections, topRung.id)) fail();
    if (bestIsHls) {
      const best = hlsSelections[CLEAR_HLS_SHADOW_BEST_PRESET_ID]!;
      const rung = hlsSelections[topRung.id]!;
      if (best.playlistUrl !== rung.playlistUrl || best.height !== rung.height) fail();
      if (!sameClearHlsOutputRequirement(best.outputRequirement, rung.outputRequirement)) fail();
    }
    // The same rule for the separate-audio family: `preset:best` is the very
    // pair behind the tallest rung, or not separate-audio at all.
    const bestIsSeparate = owns(separateHlsSelections, CLEAR_HLS_SHADOW_BEST_PRESET_ID);
    if (bestIsSeparate !== owns(separateHlsSelections, topRung.id)) fail();
    if (bestIsSeparate) {
      const best = separateHlsSelections[CLEAR_HLS_SHADOW_BEST_PRESET_ID]!;
      const rung = separateHlsSelections[topRung.id]!;
      if (
        best.videoPlaylistUrl !== rung.videoPlaylistUrl ||
        best.audioPlaylistUrl !== rung.audioPlaylistUrl ||
        best.height !== rung.height
      ) {
        fail();
      }
    }
  }
}

// ── Rendition inventory (GENERIC-SOURCE-RENDITION-INVENTORY-001) ─────────────
//
// Everything above decides what VideoFetch ADVERTISES, and a format that fails
// a gate simply disappears. The inventory keeps a bounded record of every
// VIDEO-LIKE format it observed and of the one boundary that kept it from being
// delivered, so the public summary can say "2160p was observed, 720p is
// deliverable" instead of presenting 720p as the best there is.
//
// It OBSERVES and CLASSIFIES only. It reads the same evaluations and the same
// construction the presets came from, it never feeds a preset, a selection or a
// plan, and it is transient: summarized into `sourceQuality`, then dropped.

/**
 * Containers the inventory accepts as VIDEO evidence when a format names no
 * video codec. An OBSERVATION vocabulary, deliberately wider than the generic
 * acquisition allowlist: a `mov` rendition is observed here and then withheld
 * as an unsupported container. Widening it changes what is reported, never
 * what is acquired.
 */
const OBSERVED_VIDEO_CONTAINERS = Object.freeze([
  "mp4", "m4v", "webm", "mov", "mkv", "flv", "f4v", "3gp",
  "ts", "m2ts", "mts", "avi", "ogv", "wmv", "mpg", "mpeg",
] as const);
type ObservedVideoContainer = (typeof OBSERVED_VIDEO_CONTAINERS)[number];

/** Extensions that are never a video rendition, whatever the codec fields say. */
const NON_MEDIA_EXTENSIONS = Object.freeze([
  "mhtml", "jpg", "jpeg", "png", "webp", "gif", "avif",
  "vtt", "srt", "ass", "ssa", "ttml", "json", "html", "xml",
] as const);

/** Private bound on a recorded frame rate. Anything above it is not a fact. */
const MAX_OBSERVED_FPS = 1_000;

function isObservedVideoContainer(ext: string): ext is ObservedVideoContainer {
  return (OBSERVED_VIDEO_CONTAINERS as readonly string[]).includes(ext);
}

/**
 * One VIDEO-LIKE rendition the analysis observed, deliverable or not.
 *
 * PRIVATE and transient. Every field is a bounded number or a closed
 * application-owned value: no format id, protocol string, URL, note or codec
 * string survives into it.
 */
export type ObservedVideoRendition = {
  /** Position in the upstream list, which is also the evaluation's. */
  readonly index: number;
  readonly height: number | null;
  readonly width: number | null;
  readonly fps: number | null;
  readonly protocol: "progressive" | "hls" | "dash-segmented" | "other" | "unknown";
  readonly container: ObservedVideoContainer | "other" | "unknown";
  /** How video was established: a named codec, or a coherent container shape. */
  readonly videoEvidence: "codec" | "shape";
  readonly audio: CodecState;
  /** `exact` is a declared `filesize`; `estimated` is `filesize_approx` alone. */
  readonly size: "exact" | "estimated" | "unknown";
  readonly maybeProtected: boolean;
};

/**
 * What current capability did with one observed rendition, finer-grained than
 * the public reason it maps to (`withheldReasonFor`).
 *
 *   deliverable          an advertised VIDEO preset is fulfilled by it — alone,
 *                        as the video half of a pair, or (HLS-7) as the admitted
 *                        clear-HLS rendition behind an HLS-owned preset;
 *   CandidateRejection   the first eligibility gate that refused it. An HLS
 *                        row is `protocol-unsupported` here whenever clear HLS
 *                        does not take part: it failed an HLS admission gate,
 *                        or Worker FFmpeg is unavailable for this analysis;
 *   SplitShortfall       a proven-video-only candidate that did not pair;
 *   no-audio             ditto, and the result has no proven audio-only
 *                        candidate at all;
 *   fallback-suppressed  an unknown-audio candidate the proven tier displaced;
 *   not-selected         in the advertised tier, but another rendition won its
 *                        rung, or it has no height while others do. Since
 *                        HLS-7 this includes an admitted clear-HLS rendition
 *                        whose rung a progressive fulfilment kept, or that
 *                        lost its rung to an earlier HLS rendition;
 *   unclassified         none of the above. Unreachable for an observed
 *                        rendition; kept so the mapping stays total.
 */
export type RenditionDisposition =
  | "deliverable"
  | CandidateRejection
  | SplitShortfall
  | "no-audio"
  | "fallback-suppressed"
  | "not-selected"
  | "unclassified";

type WithheldCause = Exclude<RenditionDisposition, "deliverable">;

export type InventoriedRendition = {
  readonly observed: ObservedVideoRendition;
  readonly disposition: RenditionDisposition;
};

export type RenditionInventory = {
  readonly renditions: readonly InventoriedRendition[];
  /** The document's top-level `_has_drm` was exactly `true`. */
  readonly protectedUnenumerated: boolean;
  /** Some surviving format's `has_drm` was exactly `"maybe"`. */
  readonly maybeProtectedObserved: boolean;
};

function observedDimension(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !(value > 0)) return null;
  const whole = Math.floor(value);
  return whole >= 1 && whole <= SOURCE_QUALITY_MAX_HEIGHT ? whole : null;
}

function observedProtocol(protocol: string | null | undefined): ObservedVideoRendition["protocol"] {
  if (typeof protocol !== "string" || protocol.length === 0) return "unknown";
  switch (protocol.toLowerCase()) {
    case "http":
    case "https":
      return "progressive";
    case "m3u8":
    case "m3u8_native":
      return "hls";
    case "http_dash_segments":
    case "http_dash_segments_generator":
      return "dash-segmented";
    default:
      return "other";
  }
}

/**
 * Is this raw format a VIDEO-LIKE rendition, and if so what was observed?
 *
 * The evidence standard is the one the eligibility gates already use, applied
 * without the acquisition-only conditions (protocol, id grammar, acquisition
 * container allowlist, size):
 *
 *   - never a storyboard / preview-image note, and never a non-media extension;
 *   - a PRESENT `vcodec`: a named codec is positive video evidence;
 *   - an ABSENT `vcodec` ("none"): not video, whatever else it says;
 *   - an UNKNOWN `vcodec`: video only when `video_ext` equals `ext` and that
 *     extension is a known video container — the Generic-HTML5 shape rule,
 *     widened from the acquisition allowlist to the observation vocabulary.
 *
 * Audio-only, image and other junk rows therefore never inflate the observed
 * height. Every candidate that can back a video preset satisfies this rule, so
 * whatever is deliverable is also observed.
 */
function observeVideoRendition(raw: RawFormat, index: number): ObservedVideoRendition | null {
  if (isNonMediaNote(raw)) return null;
  const ext = normalizeExtField(raw.ext);
  if (ext !== null && (NON_MEDIA_EXTENSIONS as readonly string[]).includes(ext)) return null;

  let videoEvidence: ObservedVideoRendition["videoEvidence"];
  switch (classifyCodecState(raw.vcodec)) {
    case "present":
      videoEvidence = "codec";
      break;
    case "absent":
      return null;
    case "unknown":
      if (ext === null || normalizeExtField(raw.video_ext) !== ext || !isObservedVideoContainer(ext)) {
        return null;
      }
      videoEvidence = "shape";
      break;
  }

  return {
    index,
    height: observedDimension(raw.height),
    width: observedDimension(raw.width),
    fps:
      typeof raw.fps === "number" && raw.fps > 0 && raw.fps <= MAX_OBSERVED_FPS
        ? Math.round(raw.fps * 100) / 100
        : null,
    protocol: observedProtocol(raw.protocol),
    container: ext === null ? "unknown" : isObservedVideoContainer(ext) ? ext : "other",
    videoEvidence,
    audio: classifyCodecState(raw.acodec),
    // The same precedence and byte-count reading the size gate uses, so an
    // estimate is never recorded as a declared size.
    size:
      declaredFileSize(raw) !== null
        ? "exact"
        : positiveIntegerSize(raw.filesize_approx) !== null
          ? "estimated"
          : "unknown",
    maybeProtected: raw.has_drm === "maybe",
  };
}

/**
 * Reads one observed rendition's outcome off the REAL evaluation, the REAL
 * construction and the REAL final ownership. Nothing here re-decides
 * eligibility, pairing, tiering or which family owns a rung.
 *
 * Clear HLS is read FIRST, and by upstream index: an admitted HLS rendition is
 * refused by the progressive evaluator on protocol, so its evaluation says
 * nothing about what the final result did with it. The index is the exact raw
 * row HLS placement chose, so a duplicated URL/height pair cannot be confused
 * with the row that actually won, and a rendition behind both `preset:best`
 * and its named rung is still one observed rendition.
 */
function dispositionOf(
  index: number,
  evaluation: FormatEvaluation,
  construction: GenericPresetConstruction,
  ownership: GenericVideoOwnership,
  hasProvenAudioOnly: boolean,
): RenditionDisposition {
  if (ownership.hlsParticipates && ownership.admittedHlsIndexes.has(index)) {
    return ownership.deliverableHlsIndexes.has(index) ? "deliverable" : "not-selected";
  }
  // A separate-audio video row whose pair the master PROVED: deliverable when a
  // final preset is backed by it, otherwise a rendition that lost its rung.
  // An unproven or unconsidered row falls through to its progressive
  // evaluation, which refuses it on protocol — the `unsupported_protocol` it
  // was always reported as.
  if (ownership.provenSeparateIndexes.has(index)) {
    return ownership.deliverableSeparateIndexes.has(index) ? "deliverable" : "not-selected";
  }
  if (!evaluation.ok) return evaluation.rejection;
  const c = evaluation.candidate;
  if (ownership.advertisedVideo.has(c)) return "deliverable";

  if (isSplitVideoCandidate(c)) {
    const shortfall = construction.videoPlan.shortfalls.get(c);
    // No shortfall means it DID pair; the pair simply lost its rung.
    if (shortfall === undefined) return "not-selected";
    if ((shortfall === "no-merge" || shortfall === "no-partner") && !hasProvenAudioOnly) {
      return "no-audio";
    }
    return shortfall;
  }
  if (isUnknownAudioVideoCandidate(c)) {
    return construction.videoPlan.tier === "proven" ? "fallback-suppressed" : "not-selected";
  }
  if (isMuxedVideoCandidate(c)) return "not-selected";
  return "unclassified";
}

/** Maps a private cause onto the closed public vocabulary. Total by construction. */
function withheldReasonFor(cause: WithheldCause): SourceQualityWithheldReason {
  switch (cause) {
    // `segmented-not-split-half`: a segmented rendition that is not a proven
    // video-only split half (for a VIDEO-like row: muxed, or audio unknown) is a
    // stream type current delivery does not support — exactly this reason.
    case "protocol-missing":
    case "protocol-unsupported":
    case "segmented-not-split-half":
      return "unsupported_protocol";
    case "container-not-allowed":
      return "unsupported_container";
    case "video-shape-contradiction":
      return "unsupported_stream_shape";
    case "unsafe-format-id":
      return "unsafe_selector_identity";
    case "size-over-limit":
    case "pair-size":
      return "size_limit_exceeded";
    case "no-audio":
      return "audio_pair_unavailable";
    case "no-merge":
    case "no-partner":
      return "split_pair_unsupported";
    case "fallback-suppressed":
      return "fallback_suppressed";
    case "not-selected":
      return "not_selected";
    // `pair-invalid` is reachable; the four after it are not, because the
    // observation rule already excludes storyboards, stream-less rows and
    // unestablished video shapes. They are listed so the mapping stays total.
    case "pair-invalid":
    case "non-media-note":
    case "no-stream":
    case "video-shape-unestablished":
    case "unclassified":
      return "other_unsupported";
  }
}

// ── Clear-HLS admission (HLS-5) ──────────────────────────────────────────────

/**
 * Judges ONE raw format for the clear-HLS channel. HLS v2 left admission
 * unchanged: the segment family of a rendition (MPEG-TS or fMP4) is decided by
 * its media playlist, which analysis never fetches, so the same admitted
 * rendition may be acquired either way at execution time.
 *
 * This runs entirely beside the progressive path and changes nothing about its
 * eligibility. An HLS format is still refused by `evaluateRawFormat` as
 * `protocol-unsupported`, so yt-dlp is never asked to acquire it. What HLS-7
 * changed is what happens to a candidate admitted HERE: when Worker FFmpeg is
 * available, `composeGenericVideoOwnership` may give it a rung the progressive
 * family does not fulfil, and it is then an ordinary advertised video preset
 * acquired by VideoFetch itself. A row that fails any gate below, or any HLS
 * row while FFmpeg is unavailable, is still reported as `unsupported_protocol`.
 *
 * The gates, in order, and every one of them conservative:
 *
 *   PROTOCOL   exactly `m3u8_native`. See `CLEAR_HLS_V1_SHADOW_PROTOCOL`.
 *
 *   VIDEO      established by the SAME evidence standard analysis already
 *              applies to every rendition (`observeVideoRendition`): a named
 *              `vcodec`, or — when the codec identity is unknown — coherent
 *              `video_ext`/`ext` shape in a known video container. A format
 *              with video PROVEN absent is not a candidate, and storyboards,
 *              preview images, subtitle rows and other non-media observations
 *              are excluded by that same function. No video presence is
 *              invented here.
 *
 *              One gate is applied ON TOP of the observation standard: a named
 *              `vcodec` alongside `video_ext: "none"` is a self-contradiction —
 *              one field says the stream exists, the other says the normalized
 *              shape has no video part — and the acquisition evaluator already
 *              refuses it outright rather than preferring either side. The
 *              inventory tolerates it because its job is to COUNT what was
 *              seen; a shadow selection is a statement about what could be
 *              acquired, so it fails closed here too.
 *
 *   AUDIO      PROVEN present: `classifyCodecState(acodec) === "present"`.
 *              Unknown is not enough and absent is not enough. The MUXED
 *              family has no audio pairing — HLS v2 did not add one, because
 *              the pinned yt-dlp exposes no video→audio rendition relationship
 *              to pair on — and HLS-4's approved local media shape is
 *              exactly one video plus exactly one audio — so a rendition whose
 *              audio nothing establishes has no viable path through the rest
 *              of the muxed chain. A video-only row is the separate-audio
 *              family's business instead (`separateHlsVideoCandidate`), and
 *              only a fetched Master Playlist can pair it. This is a metadata
 *              screen, not a claim that metadata proves segment stream shape;
 *              HLS-2 and HLS-4 remain the semantic authorities at their own
 *              boundaries.
 *
 *   SIZE       a KNOWN size already over the ceiling is not shadow-selected.
 *              Unknown size stays permissible because HLS-3 enforces actual
 *              bytes, and metadata size is not a security boundary.
 *
 *   URL        statically accepted and bounded by `acceptClearHlsPlaylistUrl`.
 *              No DNS, no request, no redirect, no manifest read.
 *
 * Any failed gate returns `null`, meaning simply "there is no HLS shadow
 * candidate here". It is never an analysis failure: ordinary metadata for this
 * document stays available regardless of how bad one HLS rendition's private
 * provenance is.
 *
 * No gate here fetches anything. Admission is a METADATA screen, and an
 * advertised HLS preset is not a promise that a later manifest still passes:
 * the fresh execution analysis re-derives the URL, and HLS-2's preflight —
 * during `downloading` — is the authoritative semantic check, fail-closed.
 */
function clearHlsShadowCandidate(
  raw: RawFormat,
  index: number,
  limits: { readonly maxFileSizeBytes: number },
): ClearHlsShadowCandidate | null {
  const rendition = clearHlsShadowRendition(raw, index, limits);
  if (rendition === null) return null;
  if (rendition.observed.audio !== "present") return null;
  return { playlistUrl: rendition.playlistUrl, height: rendition.observed.height, index };
}

/**
 * Every clear-HLS admission gate EXCEPT the audio gate — PROTOCOL, VIDEO (with
 * the `video_ext: "none"` contradiction), SIZE and URL, exactly as documented
 * on `clearHlsShadowCandidate` — shared by that function and by the muxed-audio
 * proof candidate screen, so the two can never apply different gates
 * (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001).
 * Every gate is a pure predicate, so their order changes nothing.
 */
function clearHlsShadowRendition(
  raw: RawFormat,
  index: number,
  limits: { readonly maxFileSizeBytes: number },
): { readonly observed: ObservedVideoRendition; readonly playlistUrl: string } | null {
  if (!isClearHlsShadowProtocol(raw.protocol)) return null;

  const observed = observeVideoRendition(raw, index);
  if (observed === null) return null;
  if (observed.videoEvidence === "codec" && normalizeExtField(raw.video_ext) === "none") {
    return null;
  }

  const size = knownFileSize(raw);
  if (size !== null && size > limits.maxFileSizeBytes) return null;

  const playlistUrl = acceptClearHlsPlaylistUrl(raw.url);
  if (playlistUrl === null) return null;

  return { observed, playlistUrl };
}

// ── Muxed clear-HLS with UNKNOWN audio: the first-resource proof's candidates ─
// VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001

/**
 * Judges ONE raw format as a candidate for the bounded first-resource proof
 * (`hls-muxed-audio-proof.server.ts`). A metadata screen only — nothing is
 * fetched here, and a candidate is not eligible for anything until the proof
 * returns PROVEN for it:
 *
 *   SHADOW GATES  every `clearHlsShadowCandidate` gate except audio
 *                 (`clearHlsShadowRendition`): `m3u8_native`, established
 *                 video with no `video_ext: "none"` contradiction, the size
 *                 gate, and the static playlist-URL acceptance;
 *   AUDIO         UNKNOWN. Declared-present rows are the existing muxed path
 *                 and declared-absent rows the separate-audio family's; both
 *                 are untouched;
 *   PROTECTION    not marked possibly protected (`has_drm` exactly `true` or
 *                 `"maybe"`). HLS-1 independently refuses every encrypted
 *                 playlist before any segment is requested;
 *   RUNG          a declared height that falls on a named rung. The proof's
 *                 rung check needs a claim to check, so an unknown height can
 *                 fill nothing.
 */
function muxedHlsProofCandidate(
  raw: RawFormat,
  index: number,
  limits: { readonly maxFileSizeBytes: number },
): { readonly index: number; readonly playlistUrl: string; readonly height: number; readonly presetId: string } | null {
  const rendition = clearHlsShadowRendition(raw, index, limits);
  if (rendition === null) return null;
  if (rendition.observed.audio !== "unknown") return null;
  if (raw.has_drm === true || raw.has_drm === "maybe") return null;
  const height = rendition.observed.height;
  const presetId = rungFor(height);
  if (height === null || presetId === null) return null;
  return { index, playlistUrl: rendition.playlistUrl, height, presetId };
}

/** One rung's bounds on the application ladder: its floor and the next taller floor. */
function rungBounds(presetId: string): { readonly minHeight: number; readonly maxHeightExclusive: number | null } | null {
  const at = RESOLUTION_STEPS.findIndex((step) => step.id === presetId);
  if (at < 0) return null;
  return {
    minHeight: RESOLUTION_STEPS[at]!.minHeight,
    maxHeightExclusive: at === 0 ? null : RESOLUTION_STEPS[at - 1]!.minHeight,
  };
}

// ── Separate-audio clear-HLS admission (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001)

/**
 * Raw row dimensions for the separate-audio master consistency check: BOTH
 * absent, or BOTH whole numbers on the observed-height contract. Anything else
 * (one missing, a fraction, out of bounds) is `undefined` — not a candidate.
 */
function separateHlsDimensions(raw: RawFormat): { width: number | null; height: number | null } | undefined {
  const width = raw.width ?? null;
  const height = raw.height ?? null;
  if (width === null && height === null) return { width: null, height: null };
  const bounded = (value: number | null) =>
    value !== null && Number.isSafeInteger(value) && value >= 1 && value <= SOURCE_QUALITY_MAX_HEIGHT;
  return bounded(width) && bounded(height) ? { width, height } : undefined;
}

/**
 * Judges ONE raw format as a separate-audio VIDEO candidate — a metadata screen
 * that runs beside the progressive and muxed clear-HLS paths and feeds neither.
 * It fetches nothing and pairs nothing: a candidate is only something the
 * master proof may consider. Every gate is conservative:
 *
 *   PROTOCOL   exactly `m3u8_native`, the muxed family's admitted protocol.
 *   VIDEO      a NAMED video codec (the grouped variant's `CODECS`), with no
 *              `video_ext: "none"` contradiction, by the same observation rule.
 *   AUDIO      PROVEN ABSENT (`acodec: "none"`) — the row is explicitly NOT
 *              audio-bearing. Unknown audio is not a separate-audio candidate.
 *   SIZE       a known size already over the ceiling is refused.
 *   DIMENSIONS both absent, or both whole numbers in bounds (the master's
 *              `RESOLUTION` is checked against them).
 *   URL        statically accepted AND already canonical — the raw string is
 *              exactly the retained serialisation — because the proof compares
 *              it, as is, with the master-resolved variant URL.
 *   UNIQUE     no other row of this document reports the same accepted URL:
 *              the -J side of the identity guard, so one URL can never stand
 *              for two different rows.
 *   MASTER     `manifest_url` accepted by `acceptClearHlsMasterUrl` (absolute
 *              canonical join-stable public http(s)). A locator only.
 *
 * Any failed gate is `null`: there is no candidate, and the row keeps whatever
 * disposition it already had.
 */
function separateHlsVideoCandidate(
  raw: RawFormat,
  index: number,
  limits: { readonly maxFileSizeBytes: number },
  acceptedUrlCounts: ReadonlyMap<string, number>,
): SeparateHlsVideoCandidate | null {
  if (!isClearHlsShadowProtocol(raw.protocol)) return null;
  const observed = observeVideoRendition(raw, index);
  if (observed === null || observed.videoEvidence !== "codec") return null;
  if (normalizeExtField(raw.video_ext) === "none") return null;
  if (observed.audio !== "absent") return null;

  const size = knownFileSize(raw);
  if (size !== null && size > limits.maxFileSizeBytes) return null;

  const dimensions = separateHlsDimensions(raw);
  if (dimensions === undefined) return null;

  const videoPlaylistUrl = acceptClearHlsPlaylistUrl(raw.url);
  if (videoPlaylistUrl === null || videoPlaylistUrl !== raw.url) return null;
  if (acceptedUrlCounts.get(videoPlaylistUrl) !== 1) return null;

  const masterUrl = acceptClearHlsMasterUrl(raw.manifest_url);
  if (masterUrl === null) return null;

  return Object.freeze({
    videoPlaylistUrl,
    masterUrl,
    width: dimensions.width,
    height: dimensions.height,
    index,
  });
}

/** The application rung a height falls on — tallest first — or `null`. */
function rungFor(height: number | null): string | null {
  if (height === null) return null;
  return RESOLUTION_STEPS.find((step) => height >= step.minHeight)?.id ?? null;
}

// ── Family ownership: progressive/split + clear HLS (HLS-7) ──────────────────

/**
 * The FINAL video ladder after the two acquisition families are composed, and
 * the private facts the inventory reads off it.
 *
 *   presets / selections / hlsSelections
 *                          what analysis returns. The two private maps are
 *                          DISJOINT: every advertised preset is in exactly one.
 *   advertisedVideo        progressive candidates (a pair's video half) behind
 *                          a FINAL progressive-owned video preset.
 *   hlsParticipates        clear HLS took part in this result at all — exactly
 *                          "Worker FFmpeg is available".
 *   admittedHlsIndexes     upstream index of every row HLS admission accepted.
 *   deliverableHlsIndexes  upstream index of every row behind a FINAL HLS-owned
 *                          preset. Each index is one raw rendition, however
 *                          many presets it backs.
 *   separateHlsSelections  (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001) the
 *                          third private map: the proven pair behind each FINAL
 *                          separate-audio-owned preset. Disjoint from both.
 *   provenSeparateIndexes  upstream index of every video row whose pair the
 *                          master proof established.
 *   deliverableSeparateIndexes
 *                          those behind a FINAL separate-audio-owned preset.
 *
 * PRIVATE and transient. No index leaves analysis.
 */
type GenericVideoOwnership = {
  readonly presets: WorkerQualityPreset[];
  readonly selections: GenericSourceSelections;
  readonly hlsSelections: ClearHlsMediaPlaylistSelections;
  readonly separateHlsSelections: ClearHlsSeparateAudioSelections;
  readonly advertisedVideo: ReadonlySet<Candidate>;
  readonly hlsParticipates: boolean;
  readonly admittedHlsIndexes: ReadonlySet<number>;
  readonly deliverableHlsIndexes: ReadonlySet<number>;
  readonly provenSeparateIndexes: ReadonlySet<number>;
  readonly deliverableSeparateIndexes: ReadonlySet<number>;
  /**
   * (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001)
   * The floor of the TALLEST final named rung — the rung `preset:best` resolves
   * to — or `null` when the final ladder has no named rung.
   */
  readonly bestRungMinHeight: number | null;
};

/** Proven separate-audio pairs placed on the ladder, and every proven row's index. */
type SeparateHlsOwnershipInput = {
  readonly placements: ClearHlsSeparateAudioPlacements;
  readonly provenIndexes: ReadonlySet<number>;
};

const NO_SEPARATE_HLS: SeparateHlsOwnershipInput = Object.freeze({
  placements: Object.freeze({}),
  provenIndexes: new Set<number>(),
});

/** The public preset a clear-HLS-owned rung advertises. No field is upstream data. */
function clearHlsPublicPreset(
  id: string,
  label: string,
  resolution: string | null,
): WorkerQualityPreset {
  return {
    id,
    label,
    resolution,
    container: CLEAR_HLS_PUBLIC_PRESET_FACTS.container,
    fileSize: CLEAR_HLS_PUBLIC_PRESET_FACTS.fileSize,
    hasVideo: CLEAR_HLS_PUBLIC_PRESET_FACTS.hasVideo,
    hasAudio: CLEAR_HLS_PUBLIC_PRESET_FACTS.hasAudio,
    // `id === formatId`, both application-owned — exactly as for every other
    // generic preset. No playlist URL or upstream identity fills any field.
    formatId: id,
    videoCodec: CLEAR_HLS_PUBLIC_PRESET_FACTS.videoCodec,
    audioCodec: CLEAR_HLS_PUBLIC_PRESET_FACTS.audioCodec,
    fps: CLEAR_HLS_PUBLIC_PRESET_FACTS.fps,
  };
}

/**
 * Composes the mature progressive/split ladder with clear-HLS placements into
 * ONE final ladder, deciding once — here, during THIS source's analysis — which
 * family owns every advertised video preset (HLS-7).
 *
 * The rules, and nothing else:
 *
 *   FFMPEG       clear HLS takes part only when Worker FFmpeg is available,
 *                because every HLS job ends in a local remux after
 *                `beginProcessing()`. Without it the progressive result is
 *                returned exactly as constructed, and `hlsSelections` is empty.
 *
 *   NAMED RUNG   for each rung of the application's closed ladder:
 *                  1. a progressive/split fulfilment for that exact rung wins;
 *                  2. otherwise an HLS placement on that rung fills it;
 *                  3. otherwise the rung is absent.
 *                HLS fills gaps and never displaces a progressive rung. The
 *                progressive family keeps its own whole-result tier choice
 *                (including the unknown-audio fallback), made before this runs.
 *
 *   BEST         `preset:best` belongs to whichever family owns the TALLEST
 *                final named rung, and is backed by that very rung's
 *                fulfilment — so progressive keeps it at an equal rung, and a
 *                taller HLS rung takes it. With no named rung at all, the
 *                progressive unknown-height `preset:best` wins when present,
 *                and otherwise an HLS unknown-height placement may back it.
 *
 * The ladder is the ranking vocabulary. No upstream format id, codec, bitrate
 * or size is compared across families, and no decision is left to execution:
 * the planner reads ownership off the maps and never chooses a family.
 *
 * SEPARATE-AUDIO CLEAR HLS (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001) is
 * the third family and the LAST resort per rung: progressive, then muxed clear
 * HLS, then a PROVEN separate-audio pair. It only ever fills a rung neither
 * mature family fulfils, and it takes `preset:best` on exactly the muxed
 * family's terms — when its rung is the tallest final rung, or, with no named
 * rung at all, as the last unknown-height fallback.
 *
 * A progressive-only document (no admitted HLS candidate and no proven pair)
 * returns the construction's own presets and selections, so its output is
 * byte-for-byte what it was before HLS-7.
 */
function composeGenericVideoOwnership(
  construction: GenericPresetConstruction,
  placements: ClearHlsShadowPlacements,
  admittedHlsIndexes: ReadonlySet<number>,
  separate: SeparateHlsOwnershipInput,
  opts: { readonly ffmpegAvailable: boolean },
): GenericVideoOwnership {
  const progressiveOnly: GenericVideoOwnership = {
    presets: construction.presets,
    selections: construction.selections,
    hlsSelections: Object.freeze({}),
    separateHlsSelections: Object.freeze({}),
    advertisedVideo: construction.advertisedVideo,
    hlsParticipates: opts.ffmpegAvailable,
    admittedHlsIndexes,
    deliverableHlsIndexes: new Set<number>(),
    provenSeparateIndexes: opts.ffmpegAvailable ? separate.provenIndexes : new Set<number>(),
    deliverableSeparateIndexes: new Set<number>(),
    bestRungMinHeight:
      RESOLUTION_STEPS.find((step) => construction.presets.some((p) => p.id === step.id))?.minHeight ?? null,
  };
  if (
    !opts.ffmpegAvailable ||
    (Object.keys(placements).length === 0 && Object.keys(separate.placements).length === 0)
  ) {
    return progressiveOnly;
  }

  const progressive = new Map(construction.presets.map((p) => [p.id, p] as const));
  type Owned =
    | { readonly owner: "progressive"; readonly preset: WorkerQualityPreset }
    | { readonly owner: "clear-hls"; readonly preset: WorkerQualityPreset; readonly placed: ClearHlsShadowCandidate }
    | {
        readonly owner: "clear-hls-separate-audio";
        readonly preset: WorkerQualityPreset;
        readonly pair: ClearHlsSeparateAudioCandidate;
      };

  // Named rungs, tallest first: progressive wins its own rung; muxed HLS fills
  // a gap; a proven separate-audio pair fills a gap muxed HLS left.
  const rungs: Owned[] = [];
  let tallest: { readonly step: (typeof RESOLUTION_STEPS)[number]; readonly owned: Owned } | null = null;
  for (const step of RESOLUTION_STEPS) {
    const own = progressive.get(step.id);
    const placed = placements[step.id];
    const pair = separate.placements[step.id];
    const owned: Owned | null = own
      ? { owner: "progressive", preset: own }
      : placed
        ? { owner: "clear-hls", preset: clearHlsPublicPreset(step.id, step.label, step.resolution), placed }
        : pair
          ? {
              owner: "clear-hls-separate-audio",
              preset: clearHlsPublicPreset(step.id, step.label, step.resolution),
              pair,
            }
          : null;
    if (owned === null) continue;
    rungs.push(owned);
    tallest ??= { step, owned };
  }

  // `preset:best`: the tallest final rung's family and fulfilment.
  const bestPreset = (resolution: string | null) =>
    clearHlsPublicPreset(CLEAR_HLS_SHADOW_BEST_PRESET_ID, "Best available", resolution);
  let best: Owned | null = null;
  const progressiveBest = progressive.get(CLEAR_HLS_SHADOW_BEST_PRESET_ID);
  if (tallest !== null) {
    const top = tallest.owned;
    if (top.owner === "progressive") {
      best = progressiveBest ? { owner: "progressive", preset: progressiveBest } : null;
    } else if (top.owner === "clear-hls") {
      best = { owner: "clear-hls", preset: bestPreset(tallest.step.resolution), placed: top.placed };
    } else {
      best = { owner: "clear-hls-separate-audio", preset: bestPreset(tallest.step.resolution), pair: top.pair };
    }
  } else if (progressiveBest) {
    best = { owner: "progressive", preset: progressiveBest };
  } else {
    const placed = placements[CLEAR_HLS_SHADOW_BEST_PRESET_ID];
    const pair = separate.placements[CLEAR_HLS_SHADOW_BEST_PRESET_ID];
    best = placed
      ? { owner: "clear-hls", preset: bestPreset(null), placed }
      : pair
        ? { owner: "clear-hls-separate-audio", preset: bestPreset(null), pair }
        : null;
  }

  const video = best === null ? rungs : [best, ...rungs];
  // Audio products are the progressive family's, untouched: clear HLS has no
  // audio product, and is never an extraction source.
  const audio = construction.presets.filter((p) => !p.hasVideo);

  const progressiveIds = new Set(video.filter((o) => o.owner === "progressive").map((o) => o.preset.id));
  for (const p of audio) progressiveIds.add(p.id);

  // The FINAL private maps, disjoint by construction. Progressive keeps the
  // construction's own insertion order, so an unchanged ladder is unchanged.
  const selections: Record<string, GenericPresetSource> = {};
  for (const [id, value] of Object.entries(construction.selections)) {
    if (progressiveIds.has(id)) selections[id] = value;
  }
  const hlsOwned: Record<string, ClearHlsShadowCandidate> = {};
  const separateOwned: Record<string, ClearHlsSeparateAudioCandidate> = {};
  for (const o of video) {
    if (o.owner === "clear-hls") hlsOwned[o.preset.id] = o.placed;
    if (o.owner === "clear-hls-separate-audio") separateOwned[o.preset.id] = o.pair;
  }

  const advertisedVideo = new Set<Candidate>();
  for (const o of video) {
    if (o.owner !== "progressive") continue;
    const backing = construction.videoBacking.get(o.preset.id);
    if (backing) advertisedVideo.add(backing);
  }

  return {
    presets: [...video.map((o) => o.preset), ...audio],
    selections,
    hlsSelections: projectClearHlsPlacements(hlsOwned),
    separateHlsSelections: projectClearHlsSeparateAudioPlacements(separateOwned),
    advertisedVideo,
    hlsParticipates: true,
    admittedHlsIndexes,
    deliverableHlsIndexes: new Set(Object.values(hlsOwned).map((c) => c.index)),
    provenSeparateIndexes: separate.provenIndexes,
    deliverableSeparateIndexes: new Set(Object.values(separateOwned).map((c) => c.index)),
    bestRungMinHeight: tallest === null ? null : tallest.step.minHeight,
  };
}

type GenericFormatOptions = {
  readonly ffmpegAvailable: boolean;
  readonly maxFileSizeBytes: number;
  /** The document's top-level `_has_drm`, uninterpreted. */
  readonly protectionSignal?: unknown;
};

/**
 * Everything the synchronous half of one document's pass decides, kept so the
 * separate-audio master proof can run between it and the final composition.
 * PRIVATE and transient.
 */
type GenericFormatPlan = {
  readonly formats: readonly RawFormat[];
  readonly opts: GenericFormatOptions;
  readonly evaluations: readonly FormatEvaluation[];
  readonly candidates: readonly Candidate[];
  readonly construction: GenericPresetConstruction;
  readonly hasProvenAudioOnly: boolean;
  /** Every declared-audio muxed clear-HLS candidate, before placement. */
  readonly hlsCandidates: readonly ClearHlsShadowCandidate[];
  readonly hlsPlacements: ClearHlsShadowPlacements;
  readonly admittedHlsIndexes: ReadonlySet<number>;
  /**
   * The separate-audio candidates WORTH a master proof: admitted rows whose
   * rung neither mature family fulfils (or, when the ladder would otherwise be
   * empty, unknown-height rows for `preset:best`). Empty without Worker FFmpeg.
   */
  readonly separateHlsCandidates: readonly SeparateHlsVideoCandidate[];
};

/**
 * The SYNCHRONOUS half: eligibility, construction, muxed clear-HLS placement,
 * and the separate-audio candidates that could fill an otherwise unavailable
 * rung. No I/O.
 *
 * Relevance is decided against the progressive + muxed composition itself, so
 * a source whose rungs those families already fulfil — every muxed-HLS-only
 * source among them — gains no master request at all.
 */
function planGenericFormats(formats: readonly RawFormat[], opts: GenericFormatOptions): GenericFormatPlan {
  const evaluations = evaluateRawFormats(formats, opts);
  const candidates = acceptedCandidates(evaluations);
  const construction = constructGenericPresets(candidates, opts);
  const hasProvenAudioOnly = candidates.some(isSplitAudioCandidate);

  const hlsCandidates: ClearHlsShadowCandidate[] = [];
  formats.forEach((raw, index) => {
    const hls = clearHlsShadowCandidate(raw, index, opts);
    if (hls !== null) hlsCandidates.push(hls);
  });
  // The SAME rung boundaries the public video presets are built from, passed
  // rather than restated, so the two ladders cannot drift apart.
  const hlsPlacements = placeClearHlsShadowCandidates(hlsCandidates, RESOLUTION_STEPS);
  const admittedHlsIndexes = new Set(hlsCandidates.map((c) => c.index));

  const separateHlsCandidates: SeparateHlsVideoCandidate[] = [];
  if (opts.ffmpegAvailable) {
    const base = composeGenericVideoOwnership(construction, hlsPlacements, admittedHlsIndexes, NO_SEPARATE_HLS, opts);
    const owned = new Set(base.presets.map((p) => p.id));
    const ladderEmpty =
      !owned.has(CLEAR_HLS_SHADOW_BEST_PRESET_ID) && RESOLUTION_STEPS.every((step) => !owned.has(step.id));

    // The -J side of the identity guard counts EVERY row's accepted URL.
    const acceptedUrlCounts = new Map<string, number>();
    for (const raw of formats) {
      const url = acceptClearHlsPlaylistUrl(raw.url);
      if (url !== null) acceptedUrlCounts.set(url, (acceptedUrlCounts.get(url) ?? 0) + 1);
    }
    formats.forEach((raw, index) => {
      const candidate = separateHlsVideoCandidate(raw, index, opts, acceptedUrlCounts);
      if (candidate === null) return;
      const rung = rungFor(candidate.height);
      if (rung !== null ? !owned.has(rung) : ladderEmpty) separateHlsCandidates.push(candidate);
    });
  }

  return {
    formats,
    opts,
    evaluations,
    candidates,
    construction,
    hasProvenAudioOnly,
    hlsCandidates: Object.freeze(hlsCandidates),
    hlsPlacements,
    admittedHlsIndexes,
    separateHlsCandidates: Object.freeze(separateHlsCandidates),
  };
}

/** The proven separate-audio pairs a plan admits: only for candidates IT offered. */
function admittedSeparatePairs(
  plan: GenericFormatPlan,
  provenPairs: readonly SeparateHlsProvenPair[],
): ClearHlsSeparateAudioCandidate[] {
  const offered = new Map(plan.separateHlsCandidates.map((c) => [c.index, c] as const));
  const proven: ClearHlsSeparateAudioCandidate[] = [];
  for (const pair of provenPairs) {
    const candidate = offered.get(pair.index);
    if (candidate === undefined || candidate.videoPlaylistUrl !== pair.videoPlaylistUrl) continue;
    if (pair.height !== candidate.height) continue;
    proven.push(
      Object.freeze({
        videoPlaylistUrl: pair.videoPlaylistUrl,
        audioPlaylistUrl: pair.audioPlaylistUrl,
        height: pair.height,
        index: pair.index,
      }),
    );
  }
  return proven;
}

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: what
 * one document offers the bounded first-resource proof. Pure; no I/O.
 *
 * Runs AFTER the separate-audio master proof, because a proof may only fill a
 * rung that every other family leaves EMPTY: the composition it is measured
 * against is progressive, then declared-audio muxed clear HLS, then the
 * separate-audio pairs the master proof established. A proof never competes
 * with any of them, and a document they already serve gains no request.
 *
 *   ONE PER RUNG  each empty rung's candidate is its placement winner — the
 *                 HIGHEST upstream index, PR #133's rule. Other rows on the
 *                 rung are never inspected;
 *   TALLEST FIRST the offer is ordered by rung, tallest first; the proof
 *                 itself enforces the per-analysis cap;
 *   ONE URL, ONE CLAIM
 *                 when ANY other row of the document reports the same accepted
 *                 playlist URL with a different rung claim — another rung, an
 *                 unknown height, or no video at all — the rung's candidate is
 *                 INELIGIBLE `conflicting_resolution_claims`, with no request.
 *                 One playlist's evidence can never stand for contradictory
 *                 resolution claims.
 *
 * Without Worker FFmpeg nothing is offered: no muxed clear-HLS preset could be
 * advertised anyway.
 */
function planMuxedHlsProof(
  plan: GenericFormatPlan,
  provenPairs: readonly SeparateHlsProvenPair[],
): {
  readonly offered: readonly MuxedAudioProofCandidate[];
  readonly conflicting: readonly MuxedAudioProofCandidate[];
} {
  const none = { offered: Object.freeze([]), conflicting: Object.freeze([]) };
  if (!plan.opts.ffmpegAvailable) return none;

  const proven = admittedSeparatePairs(plan, provenPairs);
  const base = composeGenericVideoOwnership(
    plan.construction,
    plan.hlsPlacements,
    plan.admittedHlsIndexes,
    {
      placements: placeClearHlsSeparateAudioPairs(proven, RESOLUTION_STEPS),
      provenIndexes: new Set(proven.map((pair) => pair.index)),
    },
    plan.opts,
  );
  const owned = new Set(base.presets.map((p) => p.id));

  const winners = new Map<string, MuxedAudioProofCandidate>();
  plan.formats.forEach((raw, index) => {
    const candidate = muxedHlsProofCandidate(raw, index, plan.opts);
    if (candidate === null || owned.has(candidate.presetId)) return;
    const previous = winners.get(candidate.presetId);
    if (previous === undefined || index > previous.index) winners.set(candidate.presetId, Object.freeze(candidate));
  });
  if (winners.size === 0) return none;

  // The rung claims every row of the document makes for each accepted URL.
  const claims = new Map<string, Set<string | null>>();
  plan.formats.forEach((raw, index) => {
    const url = acceptClearHlsPlaylistUrl(raw.url);
    if (url === null) return;
    const observed = observeVideoRendition(raw, index);
    const claim = observed === null ? null : rungFor(observed.height);
    const set = claims.get(url) ?? new Set<string | null>();
    set.add(claim);
    claims.set(url, set);
  });

  const offered: MuxedAudioProofCandidate[] = [];
  const conflicting: MuxedAudioProofCandidate[] = [];
  for (const step of RESOLUTION_STEPS) {
    const candidate = winners.get(step.id);
    if (candidate === undefined) continue;
    const set = claims.get(candidate.playlistUrl);
    if (set === undefined || set.size !== 1 || !set.has(candidate.presetId)) conflicting.push(candidate);
    else offered.push(candidate);
  }
  return { offered: Object.freeze(offered), conflicting: Object.freeze(conflicting) };
}

/**
 * The muxed-audio proof as one document's analysis ran it, for the second half
 * of the pass: what `planMuxedHlsProof` offered and classified, the prover's
 * `results` for the offered candidates, and the analysis's EXISTING
 * maximum-duration limit, carried into every admitted rendition's output
 * requirement.
 */
type MuxedHlsProofReport = {
  readonly offered: readonly MuxedAudioProofCandidate[];
  readonly conflicting: readonly MuxedAudioProofCandidate[];
  readonly results: readonly MuxedAudioProofResult[];
  readonly maxVideoDurationSeconds: number;
};

/**
 * Settles one analysis's muxed-audio proof: which candidates become clear-HLS
 * candidates, and the refusal entry every planned candidate contributes. Pure.
 *
 * ONLY A SUCCESSFUL PROOF ESTABLISHES ELIGIBILITY, and only for the candidate
 * it was run for:
 *
 *   IDENTITY   a result counts only when its `candidate` IS one of the objects
 *              this analysis offered — reference identity, not field equality —
 *              so a result can never be transplanted onto another candidate,
 *              another rung or another document;
 *   DOCUMENT   the offered candidate is re-derived from THIS document's own row
 *              at its index, under the same gates, and must agree in every
 *              field: URL, height and rung claim;
 *   RUNG       the proof's measured coded height falls on the claimed rung (the
 *              proof's own decision, re-checked);
 *   ONE ANSWER an offered candidate with no result, or with more than one, is a
 *              composition fault: it is not admitted, and it refuses as a LOCAL
 *              failure, so a fault can never pass for a deterministic outcome;
 *   CLEAN      a result whose accounting does not report its scratch removed is
 *              a LOCAL failure whatever it claims (F1 of
 *              VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001). The prover
 *              already reports it so; this keeps the rule at the boundary.
 *
 * A conflicting candidate is INELIGIBLE `conflicting_resolution_claims` — no
 * request was ever made for it. Every admitted candidate carries its rung's
 * bounds and the existing duration limit as its output requirement.
 */
function settleMuxedHlsProof(
  plan: GenericFormatPlan,
  report: MuxedHlsProofReport,
): { readonly admitted: readonly ClearHlsShadowCandidate[]; readonly entries: readonly ClearHlsProofRefusalEntry[] } {
  const admitted: ClearHlsShadowCandidate[] = [];
  const entries: ClearHlsProofRefusalEntry[] = [];
  const entry = (candidate: MuxedAudioProofCandidate, outcome: MuxedAudioProofOutcome | null) => {
    const bounds = rungBounds(candidate.presetId);
    if (bounds === null) return;
    entries.push(
      Object.freeze({
        presetId: candidate.presetId,
        rungMinHeight: bounds.minHeight,
        refusal: outcome === null ? "PROCESSING_FAILED" : muxedAudioProofRefusalCode(outcome),
      }),
    );
  };

  for (const candidate of report.conflicting) entry(candidate, conflictingResolutionClaimsOutcome());

  for (const candidate of report.offered) {
    const answers = report.results.filter((result) => result.candidate === candidate);
    if (answers.length !== 1) {
      entry(candidate, null);
      continue;
    }
    if (answers[0]!.accounting.scratchRemoved !== true) {
      entry(candidate, scratchCleanupFailureOutcome());
      continue;
    }
    const outcome = answers[0]!.outcome;
    if (outcome.status !== "proven") {
      entry(candidate, outcome);
      continue;
    }
    const row = plan.formats[candidate.index];
    const fresh = row === undefined ? null : muxedHlsProofCandidate(row, candidate.index, plan.opts);
    const bounds = rungBounds(candidate.presetId);
    if (
      fresh === null ||
      bounds === null ||
      fresh.playlistUrl !== candidate.playlistUrl ||
      fresh.height !== candidate.height ||
      fresh.presetId !== candidate.presetId ||
      rungFor(outcome.evidence.codedHeight) !== candidate.presetId
    ) {
      entry(candidate, null);
      continue;
    }
    entry(candidate, outcome);
    admitted.push(
      Object.freeze({
        playlistUrl: candidate.playlistUrl,
        height: candidate.height,
        index: candidate.index,
        outputRequirement: Object.freeze({
          minHeight: bounds.minHeight,
          maxHeightExclusive: bounds.maxHeightExclusive,
          maxDurationSeconds: report.maxVideoDurationSeconds,
        }),
      }),
    );
  }
  return { admitted: Object.freeze(admitted), entries: Object.freeze(entries) };
}

/**
 * The second half: compose the final ladder with whatever pairs the master
 * proof and renditions the first-resource proof established, then read the
 * inventory off it. Pure.
 *
 * A proven pair is admitted only for a candidate THIS plan offered — same
 * upstream index, same video playlist — so nothing else can inject a pair; a
 * proven muxed rendition only as `settleMuxedHlsProof` admits it. Admitted
 * renditions join the declared-audio muxed candidates in ONE placement by the
 * same rung boundaries and PR #133 rule, and composition is unchanged: each
 * sits on a rung every other family left empty, so it can displace nothing.
 *
 * `hlsProofRefusals` is derived from the FINAL ownership's Best — see
 * `deriveClearHlsProofRefusals`.
 */
function completeGenericFormats(
  plan: GenericFormatPlan,
  provenPairs: readonly SeparateHlsProvenPair[],
  muxed: MuxedHlsProofReport | null = null,
): {
  readonly candidates: readonly Candidate[];
  readonly build: GenericPresetBuild;
  readonly inventory: RenditionInventory;
  readonly hlsSelections: ClearHlsMediaPlaylistSelections;
  readonly separateHlsSelections: ClearHlsSeparateAudioSelections;
  readonly hlsProofRefusals: ClearHlsProofRefusals;
} {
  const { formats, opts, evaluations, construction, hasProvenAudioOnly } = plan;
  const proven = admittedSeparatePairs(plan, provenPairs);

  const settled = muxed === null ? null : settleMuxedHlsProof(plan, muxed);
  const admitted = settled?.admitted ?? [];
  const hlsPlacements =
    admitted.length === 0
      ? plan.hlsPlacements
      : placeClearHlsShadowCandidates([...plan.hlsCandidates, ...admitted], RESOLUTION_STEPS);
  const admittedHlsIndexes =
    admitted.length === 0
      ? plan.admittedHlsIndexes
      : new Set([...plan.admittedHlsIndexes, ...admitted.map((c) => c.index)]);

  const ownership = composeGenericVideoOwnership(
    construction,
    hlsPlacements,
    admittedHlsIndexes,
    {
      placements: placeClearHlsSeparateAudioPairs(proven, RESOLUTION_STEPS),
      provenIndexes: new Set(proven.map((pair) => pair.index)),
    },
    opts,
  );

  const renditions: InventoriedRendition[] = [];
  formats.forEach((raw, index) => {
    const observed = observeVideoRendition(raw, index);
    if (observed === null) return;
    renditions.push({
      observed,
      disposition: dispositionOf(index, evaluations[index]!, construction, ownership, hasProvenAudioOnly),
    });
  });

  return {
    candidates: plan.candidates,
    build: { presets: ownership.presets, selections: ownership.selections },
    inventory: {
      renditions,
      protectedUnenumerated: opts.protectionSignal === true,
      maybeProtectedObserved: formats.some((raw) => raw.has_drm === "maybe"),
    },
    hlsSelections: ownership.hlsSelections,
    separateHlsSelections: ownership.separateHlsSelections,
    hlsProofRefusals:
      settled === null ? NO_CLEAR_HLS_PROOF_REFUSALS : deriveClearHlsProofRefusals(settled.entries, ownership.bestRungMinHeight),
  };
}

/**
 * The separate-audio candidates one document would offer the master proof —
 * exactly what `analyzeGenericMediaInternal` passes it. Pure; exported so the
 * relevance rule can be pinned without a network.
 */
export function separateHlsProofCandidates(
  formats: readonly RawFormat[],
  opts: GenericFormatOptions,
): readonly SeparateHlsVideoCandidate[] {
  return planGenericFormats(formats, opts).separateHlsCandidates;
}

/**
 * The generic eligibility → construction → ownership → inventory pass for ONE
 * document.
 *
 * Pure, and exactly what `analyzeGenericMediaInternal` runs around its one
 * asynchronous step. Progressive eligibility and construction are exactly what
 * `selectCandidates` + `buildGenericPresets` produce; clear-HLS admission runs
 * beside them and never feeds them; `composeGenericVideoOwnership` then
 * decides, once, which family owns each advertised video preset; and the
 * inventory reads every rendition's outcome off that FINAL result.
 *
 * `build.selections`, `hlsSelections` and `separateHlsSelections` are the three
 * PRIVATE maps, disjoint: together they own every advertised preset exactly
 * once. Each carries only the rungs the final result gives its family — not
 * every rung that family could have filled. For a document with no admitted HLS
 * candidate and no proven separate-audio pair every value here is bit-for-bit
 * what it was before HLS-7.
 */
export function analyzeGenericFormats(
  formats: readonly RawFormat[],
  opts: GenericFormatOptions,
  /**
   * Pairs the separate-audio master proof established for this document's
   * candidates (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001). Omitted — the
   * synchronous, network-free reading — no separate-audio preset exists.
   */
  provenSeparatePairs: readonly SeparateHlsProvenPair[] = [],
): {
  readonly candidates: readonly Candidate[];
  readonly build: GenericPresetBuild;
  readonly inventory: RenditionInventory;
  readonly hlsSelections: ClearHlsMediaPlaylistSelections;
  readonly separateHlsSelections: ClearHlsSeparateAudioSelections;
} {
  // The synchronous, network-free reading runs no first-resource proof, so no
  // unknown-audio muxed rendition is admitted here.
  const { candidates, build, inventory, hlsSelections, separateHlsSelections } = completeGenericFormats(
    planGenericFormats(formats, opts),
    provenSeparatePairs,
  );
  return { candidates, build, inventory, hlsSelections, separateHlsSelections };
}

/**
 * Aggregates the private inventory into the tiny public `sourceQuality`.
 *
 *   observedMaxHeight     the tallest observed rendition, whatever its outcome;
 *   deliverableMaxHeight  the tallest rendition behind an advertised VIDEO
 *                         preset of either family, by its OWN height — an
 *                         848×384 source behind `preset:360` counts as 384,
 *                         not 360. Audio presets never count;
 *   withheld              one entry per reason present, in vocabulary order.
 *
 * Every observed rendition is either deliverable or withheld, so the observed
 * maximum is always the larger of the other two — the invariant
 * `SourceQualitySchema` enforces. No height is inferred from a protection
 * signal, and nothing identifies an individual rendition.
 */
export function summarizeSourceQuality(inventory: RenditionInventory): SourceQuality {
  const taller = (a: number | null, b: number | null) =>
    a === null ? b : b === null ? a : Math.max(a, b);

  let observedMaxHeight: number | null = null;
  let deliverableMaxHeight: number | null = null;
  const withheld = new Map<
    SourceQualityWithheldReason,
    { readonly count: number; readonly maxObservedHeight: number | null }
  >();

  for (const { observed, disposition } of inventory.renditions) {
    observedMaxHeight = taller(observedMaxHeight, observed.height);
    if (disposition === "deliverable") {
      deliverableMaxHeight = taller(deliverableMaxHeight, observed.height);
      continue;
    }
    const reason = withheldReasonFor(disposition);
    const entry = withheld.get(reason) ?? { count: 0, maxObservedHeight: null };
    withheld.set(reason, {
      count: entry.count + 1,
      maxObservedHeight: taller(entry.maxObservedHeight, observed.height),
    });
  }

  return {
    observedMaxHeight,
    deliverableMaxHeight,
    withheld: SOURCE_QUALITY_WITHHELD_REASONS.flatMap((reason) => {
      const entry = withheld.get(reason);
      return entry ? [{ reason, ...entry }] : [];
    }),
    protectedUnenumerated: inventory.protectedUnenumerated,
    maybeProtectedObserved: inventory.maybeProtectedObserved,
  };
}

// ── Sanitization ─────────────────────────────────────────────────────────────

// eslint-disable-next-line no-control-regex -- matching control characters is this regex's entire purpose
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/g;

/**
 * Bounds and cleans an upstream string before it becomes returned metadata.
 *
 * Control characters are replaced rather than escaped: they have no legitimate
 * place in a title and are the raw material for terminal-escape and log-forging
 * payloads. They collapse to a SPACE rather than to nothing, because deleting
 * them outright welds words together across a line break — a title of
 * "Chapter one\nThe beginning" would otherwise render as "Chapter oneThe
 * beginning". The subsequent whitespace collapse absorbs the runs this creates.
 */
export function sanitizeUpstreamText(
  value: string | null | undefined,
  maxLength: number,
  fallback: string,
): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(CONTROL_CHARACTERS, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length === 0) return fallback;
  return cleaned.slice(0, maxLength);
}

// ── Error classification ─────────────────────────────────────────────────────

/**
 * Maps a failed run to a canonical Worker error code.
 *
 * This is a small, deliberately shallow classifier over a handful of stable
 * upstream phrases. It is NOT the legacy `mapExtractorMessage`: that one is a
 * large regex taxonomy whose branches return `AppError`s carrying text derived
 * from the input, which is precisely what must not cross this boundary.
 *
 * The contract here is narrow: raw text goes IN, a canonical code comes OUT,
 * and the text is never stored, logged or attached to the returned error.
 * Anything unrecognized collapses to `EXTRACTION_FAILED`.
 */
export function classifyAnalysisFailure(rawStderr: string): AppError["code"] {
  const text = rawStderr.toLowerCase();

  if (text.includes("unsupported url") || text.includes("no suitable extractor")) {
    return "UNSUPPORTED_SITE";
  }
  if (
    text.includes("private video") ||
    text.includes("video unavailable") ||
    text.includes("has been removed") ||
    text.includes("account associated with this video has been terminated") ||
    text.includes("sign in") ||
    text.includes("login required") ||
    text.includes("members-only") ||
    text.includes("age-restricted") ||
    text.includes("this video is not available")
  ) {
    return "VIDEO_UNAVAILABLE";
  }
  if (text.includes("no video formats found") || text.includes("requested format is not available")) {
    return "FORMAT_UNAVAILABLE";
  }
  if (text.includes("timed out") || text.includes("timeout")) {
    return "TIMEOUT";
  }
  if (
    text.includes("unable to download webpage") ||
    text.includes("connection refused") ||
    text.includes("connection reset") ||
    text.includes("temporary failure in name resolution") ||
    text.includes("network is unreachable")
  ) {
    return "NETWORK_ERROR";
  }
  return "EXTRACTION_FAILED";
}

// ── The analyzer ─────────────────────────────────────────────────────────────

/**
 * The narrow limits slice the analyzer needs.
 *
 * Deliberately a small injected object rather than an import of the legacy
 * global `@/lib/config`: this module must not be able to reach Vercel-era
 * configuration, and tests must be able to vary the bounds without mutating
 * process-wide state.
 */
export type GenericAnalysisLimits = {
  readonly analysisTimeoutSeconds: number;
  readonly maxVideoDurationSeconds: number;
  readonly maxFileSizeBytes: number;
};

export type GenericAnalysisDeps = {
  readonly limits: GenericAnalysisLimits;
  /** Whether the Worker's OWN FFmpeg is usable for post-`downloading` work. */
  readonly ffmpegAvailable?: boolean;
  readonly signal?: AbortSignal;
  /** Test seams. Production uses the real hardened runner, probe and clock. */
  readonly runner?: typeof runProcess;
  readonly probeRuntime?: (opts: YtdlpProbeOptions) => Promise<YtdlpRuntimeStatus>;
  readonly validateUrl?: (raw: string) => Promise<{ url: string; hostname: string }>;
  /**
   * Monotonic-enough millisecond clock for the shared subprocess deadline.
   * Injectable so budget arithmetic can be tested without real sleeps.
   */
  readonly clock?: () => number;
  /**
   * The separate-audio master proof (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001).
   * Production: `proveSeparateHlsAudioPairs`, the zero-redirect safe-HTTP
   * master seam. A test seam only, like the three above.
   */
  readonly proveSeparateHlsPairs?: typeof proveSeparateHlsAudioPairs;
  /**
   * The bounded first-resource proof of unknown-audio muxed clear HLS
   * (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001).
   * Production: `proveMuxedHlsAudio`, behind the Worker-wide proof slot. A test
   * seam only, like the four above.
   */
  readonly proveMuxedHlsAudio?: typeof proveMuxedHlsAudio;
};

/**
 * The EXECUTION-side analysis result (§9).
 *
 * `video` is exactly what the browser may see. `selections` is the private
 * progressive/split half: one validated source descriptor per preset that
 * family owns, each carrying the raw upstream `format_id` the Worker approved.
 *
 * `hlsSelections` (HLS-5, activated by HLS-7) is the SECOND private map: the
 * exact media-playlist URL behind each preset the final result gives to clear
 * HLS. The two maps are DISJOINT and together own every advertised preset
 * exactly once, so the key's location IS the family decision — the planner
 * reads it and never makes one of its own. They stay separate types because
 * they name different things: a yt-dlp-selectable source versus a playlist
 * VideoFetch fetches itself.
 *
 * `separateHlsSelections` (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001) is the
 * THIRD private map: the video + audio media-playlist pair behind each preset
 * the final result gives to separate-audio clear HLS — a pair the fetched
 * Master Playlist itself proved. Disjoint from the other two.
 *
 * `hlsProofRefusals` (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-
 * IMPLEMENTATION-001) is the transient-aware refusal record this analysis's
 * first-resource proofs imply (`deriveClearHlsProofRefusals`). The planner evaluates
 * it before any family may fulfil a request. Always present on this
 * analyzer's results; optional in the type, where `undefined` means no proof
 * ran.
 *
 * This type is returned by `analyzeGenericMediaInternal` and by nothing else.
 * No private map may cross Worker HTTP, enter `WorkerVideoMetadata`, enter
 * SQLite, reach Vercel or the browser, be logged, or appear in an error — and
 * the two HLS maps additionally may not be persisted or reused across
 * attempts, because a signed playlist URL expires. The same holds for the
 * refusal record and for every proof result behind it: proofs stay private to
 * the analysis that ran them, and an execution analysis runs its own.
 */
export type GenericInternalAnalysis = {
  readonly video: WorkerVideoMetadata;
  readonly selections: GenericSourceSelections;
  readonly hlsSelections: ClearHlsMediaPlaylistSelections;
  readonly separateHlsSelections: ClearHlsSeparateAudioSelections;
  readonly hlsProofRefusals?: ClearHlsProofRefusals;
};

/**
 * Analyzes one generic URL with the pinned yt-dlp runtime, returning BOTH the
 * browser-safe metadata and the private execution selections.
 *
 * Callers on the HTTP path must use `analyzeGenericMedia` instead, which drops
 * the private half.
 *
 * Order of operations is a security property, not a style choice:
 *
 *   1. validate the request shape;
 *   2. run the Worker's own URL/SSRF validation;
 *   3. verify the EXACT pinned runtime;
 *   4. only then start a network-capable subprocess.
 *
 * Steps 1 and 2 complete before ANY process is spawned — the version probe
 * included — so an unsafe or malformed URL causes zero yt-dlp processes, zero
 * Node/EJS descendants, and no DNS or TCP activity attributable to it.
 *
 * Step 3 exists because a user URL must never be executed by an unverified
 * runtime. A missing, mismatched, malformed or unrunnable yt-dlp fails closed
 * as `EXTRACTOR_UNAVAILABLE` rather than falling back to whatever is on disk.
 *
 * The initial URL check is defence in depth and NOT a claim about yt-dlp's own
 * networking: once running, yt-dlp issues its own secondary requests, follows
 * its own redirects, and fetches manifests, fragments and extractor APIs that
 * this validation never sees. Those are constrained in Production by the
 * external media network namespace, its nftables policy and the watchdog — an
 * architecture this module deliberately does not restate as a boolean.
 */
export async function analyzeGenericMediaInternal(
  url: string,
  deps: GenericAnalysisDeps,
): Promise<GenericInternalAnalysis> {
  const runner = deps.runner ?? runProcess;
  const probe = deps.probeRuntime ?? probeYtdlpRuntime;
  const validate = deps.validateUrl ?? assertSafeUrl;
  const clock = deps.clock ?? Date.now;

  // 1. Request shape. Rejected before anything is spawned.
  const shape = WorkerAnalyzeRequestSchema.safeParse({ url });
  if (!shape.success) throw new AppError("INVALID_URL");

  // 2. The Worker's own URL/SSRF validation. Also before anything is spawned.
  //    Its AppErrors (INVALID_URL, NETWORK_ERROR) propagate unchanged.
  const { url: safeUrl, hostname } = await validate(shape.data.url);

  // 3. One deadline for the WHOLE subprocess phase.
  //
  //    `analysisTimeoutSeconds` is the caller's budget for analyzing this URL,
  //    not a per-subprocess allowance. The probe and the network analysis
  //    therefore share it: giving the network run a fresh full budget after the
  //    probe had already spent part of one would let the pair take up to twice
  //    what the configuration permits.
  const budgetMs = Math.max(
    YTDLP_ANALYSIS_MIN_TIMEOUT_MS,
    Math.floor(deps.limits.analysisTimeoutSeconds * 1000),
  );
  const deadline = clock() + budgetMs;

  // An already-cancelled caller gets no subprocess at all — not even the probe.
  // The runner would refuse to spawn anyway, but checking here makes "nothing
  // was started" a property of this function rather than of its dependencies.
  if (deps.signal?.aborted) {
    throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
  }

  // 4. Exact pinned-runtime gate. Only now may a process exist at all, and this
  //    one is the non-network version probe. It is capped by whichever is
  //    smaller: its own conservative maximum, or what is left of the budget.
  const probeBudgetMs = Math.min(YTDLP_PROBE_TIMEOUT_MS, deadline - clock());
  if (probeBudgetMs <= 0) throw new AppError("TIMEOUT");

  const runtime = await probe({ signal: deps.signal, timeoutMs: probeBudgetMs });
  if (!runtime.available) throw new AppError("EXTRACTOR_UNAVAILABLE");

  // 5. Generic network analysis, with only the REMAINING budget. If the probe
  //    consumed all of it, the network-capable subprocess is never started.
  const networkTimeoutMs = deadline - clock();
  if (networkTimeoutMs <= 0) throw new AppError("TIMEOUT");

  let result: RunResult;
  try {
    result = await runner({
      command: YTDLP_RUNTIME.pythonPath,
      args: [...buildYtdlpAnalysisArgv(safeUrl)],
      timeoutMs: networkTimeoutMs,
      // The analysis-specific environment, whose PATH resolves nothing. This is
      // NOT the shared base environment: that one keeps /usr/bin on PATH, where
      // this image's ffmpeg and ffprobe live.
      env: buildYtdlpAnalysisEnvironment(),
      signal: deps.signal,
      maxStdoutBytes: YTDLP_ANALYSIS_MAX_STDOUT_BYTES,
      maxStderrBytes: YTDLP_ANALYSIS_MAX_STDERR_BYTES,
    });
  } catch (err: unknown) {
    // Cancellation propagates verbatim so a caller can tell it apart.
    if (deps.signal?.aborted) throw err;
    if (err instanceof ProcessOutputLimitError) {
      // Over-limit output is never parsed and never described. The process
      // group is already terminated by the runner.
      throw new AppError("EXTRACTION_FAILED");
    }
    if (err instanceof AppError && err.code === "TIMEOUT") throw new AppError("TIMEOUT");
    throw new AppError("EXTRACTOR_UNAVAILABLE");
  }

  if (result.code !== 0) {
    // stderr is read here and NOWHERE else: classified into a canonical code
    // and then dropped with the RunResult. It is never logged, persisted,
    // attached to the thrown error, or returned.
    throw new AppError(classifyAnalysisFailure(result.stderr));
  }

  const parsed = parseAnalysisInfo(result.stdout);
  if (!parsed.ok) {
    switch (parsed.rejection) {
      case "live_source":
        // Live and wait-for-media sources are out of scope for Phase-10 v1;
        // this also protects the recorded FFmpeg acquisition boundary.
        throw new AppError("VIDEO_UNAVAILABLE");
      case "not_single_video":
      case "multi_entry":
        // Playlists, channels, feeds and multi-video shows are a separate
        // product feature, not a failure of this one.
        throw new AppError("UNSUPPORTED_SITE");
      default:
        throw new AppError("EXTRACTION_FAILED");
    }
  }

  const info = parsed.info;

  // Duration bound, enforced before any metadata is returned. An UNKNOWN
  // duration stays null and is not a rejection.
  const duration = typeof info.duration === "number" && info.duration > 0 ? info.duration : null;
  if (duration !== null && duration > deps.limits.maxVideoDurationSeconds) {
    throw new AppError("TOO_LONG");
  }

  const ffmpegAvailable = deps.ffmpegAvailable ?? false;
  // Eligibility, preset construction, family ownership and the rendition
  // inventory: progressive presets and selections are exactly what
  // `selectCandidates` + `buildGenericPresets` produce, the clear-HLS families
  // only fill rungs they leave empty, and the inventory reads the final result.
  const plan = planGenericFormats(info.formats ?? [], {
    ffmpegAvailable,
    // The per-format size gate, and the PAIR-level combined-size budget
    // (§13/§16) — one ceiling for both.
    maxFileSizeBytes: deps.limits.maxFileSizeBytes,
    protectionSignal: info._has_drm,
  });

  // 6. The ONE bounded network step analysis itself performs
  //    (HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001): the separate-audio
  //    MASTER proof, and only for candidates that could fill an otherwise
  //    unavailable rung. It shares this analysis's single deadline, requests
  //    only master documents (zero redirects, deduplicated, capped), and never
  //    a media playlist, map or segment; yt-dlp above stayed metadata-only and
  //    no FFmpeg was involved. A pair it cannot prove simply does not exist —
  //    the analysis itself never fails for it — but a cancelled analysis is
  //    still cancelled.
  let provenPairs: readonly SeparateHlsProvenPair[] = [];
  if (plan.separateHlsCandidates.length > 0) {
    const proofBudgetMs = deadline - clock();
    if (proofBudgetMs > 0) {
      provenPairs = await (deps.proveSeparateHlsPairs ?? proveSeparateHlsAudioPairs)({
        candidates: plan.separateHlsCandidates,
        timeoutMs: proofBudgetMs,
        ...(deps.signal ? { signal: deps.signal } : {}),
      });
    }
    if (deps.signal?.aborted) {
      throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
    }
  }

  // 7. The bounded FIRST-RESOURCE proof of unknown-audio muxed clear HLS
  //    (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001),
  //    and only for the placement winner of a rung that every other family —
  //    progressive, declared-audio muxed clear HLS and the pairs step 6 just
  //    proved — leaves EMPTY. It shares this analysis's single deadline (its
  //    own phase deadline can only shorten it), waits a bounded time for the
  //    Worker-wide proof slot, requests through HLS-2's preflight and the
  //    safe-HTTP seam, and probes a bounded first resource with the local-only
  //    ffprobe. A rendition it cannot prove simply has no preset — the
  //    analysis itself never fails for it — but a cancelled analysis is still
  //    cancelled. Every result stays inside this analysis.
  const muxedOffer = planMuxedHlsProof(plan, provenPairs);
  let muxed: MuxedHlsProofReport | null = null;
  if (muxedOffer.offered.length > 0 || muxedOffer.conflicting.length > 0) {
    const results =
      muxedOffer.offered.length === 0
        ? []
        : await (deps.proveMuxedHlsAudio ?? proveMuxedHlsAudio)({
            candidates: muxedOffer.offered,
            analysisDeadlineMs: deadline,
            clock,
            rungFor,
            ...(deps.signal ? { signal: deps.signal } : {}),
          });
    if (deps.signal?.aborted) {
      throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
    }
    muxed = {
      offered: muxedOffer.offered,
      conflicting: muxedOffer.conflicting,
      results,
      maxVideoDurationSeconds: deps.limits.maxVideoDurationSeconds,
    };
  }

  const { candidates, build, inventory, hlsSelections, separateHlsSelections, hlsProofRefusals } =
    completeGenericFormats(plan, provenPairs, muxed);
  const { presets, selections } = build;

  // Structural, ownership and shape-aware audio assertions on this module's OWN
  // output, including the fallback-only rule for the unknown-audio video tier.
  // Any violation is one canonical EXTRACTION_FAILED; see
  // `assertGenericPresetBuild`.
  assertGenericPresetBuild(
    { presets, selections, hlsSelections, separateHlsSelections },
    { candidates, ffmpegAvailable, maxFileSizeBytes: deps.limits.maxFileSizeBytes },
  );

  const video = VideoMetadataSchema.parse({
    title: sanitizeUpstreamText(info.title, YTDLP_ANALYSIS_MAX_TITLE_LENGTH, "Video"),
    // Conservative Phase-10 v1 policy: an extractor-provided thumbnail URL is a
    // secondary network destination that would be handed straight to the
    // browser. No repository mechanism validates or proxies such a URL today,
    // so none is exposed. The resulting missing-thumbnail UX for generic
    // sources is intentional and recorded.
    thumbnail: null,
    duration,
    // Derived from the URL the WORKER validated, never from upstream.
    source: hostname,
    // The application-owned execution-strategy identity. Deliberately not the
    // upstream `extractor` / `extractor_key`, which is an arbitrary string the
    // source controls.
    extractor: "yt-dlp",
    // The validated submitted URL stays authoritative. Upstream `webpage_url`
    // and `original_url` are not parsed at all, so neither can override it.
    webpageUrl: safeUrl,
    // Phase-10 v1 exposes NO raw formats. The browser's advanced selector
    // echoes `formats[].id` back as `formatId`, so anything listed here would
    // become a browser-controlled selector in a later phase.
    formats: [],
    presets,
    capabilities: {
      mp3: presets.some((p) => p.id === "preset:mp3"),
      // SPLIT-05 §31: for GENERIC metadata, `merge` means exactly "at least one
      // preset advertised for THIS source is fulfilled by the approved
      // Worker-local split merge". It does NOT mean yt-dlp may merge — yt-dlp
      // merges nothing, here or anywhere else on this path — nor that the
      // browser may submit raw split selectors, nor that every item needs a
      // merge.
      //
      // Derived from the FINAL selection map, so it can never claim a capability
      // the user cannot actually choose, and can never stay false while a
      // split-backed preset is on offer. A merely POSSIBLE but unselected pair
      // sets nothing. That map holds only progressive/split-owned presets, so a
      // clear-HLS preset never sets it either: its local FFmpeg work is a
      // single-input remux, not the split merge this flag has always meant.
      // A separate-audio clear-HLS preset (HLS-SEPARATE-AUDIO-PAIRING-
      // IMPLEMENTATION-001) does not set it either, deliberately: it is a
      // clear-HLS preset whose public facts are exactly the muxed family's, and
      // no public value — this flag included — may reveal which HLS family, or
      // that a master-proven audio pairing, backs a preset.
      //
      // The `ffmpegAvailable` conjunction is redundant at runtime — split
      // construction is already gated on it, and the loop above re-asserts that
      // — and is retained because this is a PUBLIC capability claim, and it
      // should read as conditional on the thing that makes it true.
      merge:
        ffmpegAvailable && Object.values(selections).some((value) => value.kind === "split"),
    },
    // What this run OBSERVED versus what it can deliver, aggregated into
    // bounded numbers and closed reasons (GENERIC-SOURCE-RENDITION-INVENTORY-001).
    // Informational only: nothing selects, plans or acquires from it.
    sourceQuality: summarizeSourceQuality(inventory),
  });

  // `video` was built by `VideoMetadataSchema.parse`, whose closed schema has
  // no place for any private map, so the public half cannot carry one even by
  // accident. The three private maps and the refusal record ride beside it and
  // go no further than the execution analysis that requested them.
  return { video, selections, hlsSelections, separateHlsSelections, hlsProofRefusals };
}

/**
 * The BROWSER-SAFE generic analyzer.
 *
 * Returns the validated public metadata and nothing else. The private source
 * selections are dropped here rather than merely "not used", so a caller on the
 * HTTP path cannot reach them even by accident — which is the whole point of
 * the split (§9).
 */
export async function analyzeGenericMedia(
  url: string,
  deps: GenericAnalysisDeps,
): Promise<WorkerVideoMetadata> {
  const internal = await analyzeGenericMediaInternal(url, deps);
  return internal.video;
}
