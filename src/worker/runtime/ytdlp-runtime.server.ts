import { createHash } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { open as openFile, type FileHandle } from "node:fs/promises";
import { AppError } from "../../lib/errors.ts";
import { runProcess, type RunResult } from "../../services/processing/process-runner.server.ts";

/**
 * Worker-owned yt-dlp RUNTIME foundation (Phase 10C1).
 *
 * This module owns exactly one thing: the identity of the pinned yt-dlp
 * runtime shipped in the Worker image, and the closed argument/environment
 * policy every future invocation of it must use.
 *
 * It deliberately owns NONE of the following, and must never gain them here:
 *   - analysis or download of a user-supplied URL;
 *   - URL handling, validation or interpretation of any kind;
 *   - format selection or `-f` construction;
 *   - output templates or filesystem destinations;
 *   - a generic extractor registry or media dispatch.
 *
 * The only yt-dlp subprocess operation this module performs — and, after
 * Phase 10C1, the only one that exists anywhere in Production Worker code —
 * is a NON-NETWORK version probe. Generic user-URL execution is a later,
 * separately authorized phase. Before that probe runs, the module also reads
 * the installed artifact once and compares its SHA-256 with the pin (LD-3e):
 * a file read, never an execution.
 *
 * This module replaces the Worker's former dependence on the legacy
 * `src/services/extractors/ytdlp.server.ts`, which the diagnostics probe used
 * to reach only to run `--version`. That legacy module is a Vercel-era
 * extractor whose `download()` path performs FFmpeg work; the Worker must not
 * load it at all.
 */

/**
 * The exact pinned runtime this image ships.
 *
 * Every value here is asserted against `Dockerfile.worker` by
 * `container-policy.test.ts`, and against the vendored patch by
 * `ytdlp-patched-runtime-policy.test.ts`, so the code and the image cannot
 * drift apart. Changing the runtime means changing this object, the vendored
 * patch and the Dockerfile in the same reviewed commit.
 *
 * Since LD-3e (VIDEOFETCH-LD3E-PINNED-YTDLP-PATCHED-RUNTIME-SOURCE-
 * IMPLEMENTATION-001) the installed artifact is NOT the upstream asset itself:
 * it is that asset with exactly two archive members replaced by the reviewed
 * files in `vendor/yt-dlp/2026.11.23-videofetch-ld3e/` — the chunk correction
 * (`yt_dlp/downloader/http.py`) and a distinct identity (`yt_dlp/version.py`)
 * — built deterministically at image-build time. `upstream` pins the asset the
 * build starts from; `expectedVersion`, `sha256` and `sizeBytes` pin the file
 * the Worker actually runs. Upgrades are code-review and deployment events,
 * never runtime events: no environment variable, configuration value or
 * request field can select another artifact or identity.
 *
 * Since VIDEOFETCH-YTDLP-CONTROLLED-RUNTIME-UPGRADE-AND-COMPATIBILITY-
 * ASSESSMENT-001 the base is upstream 2026.11.23. Its `http.py` is byte-identical
 * to 2026.08.19's, so the same accepted chunk correction is forward-ported
 * unchanged; only the identity member and the pins are new. The previous
 * runtime (`2026.08.19+videofetch.ld3e1`, 2dfa21ec…) keeps its reviewed sources
 * in `vendor/yt-dlp/2026.08.19-videofetch-ld3e/`, which no build reads.
 *
 * Comments across the Worker that cite "yt-dlp 2026.08.19" behaviour name the
 * release that behaviour was verified against. The upstream code those comments
 * were checked to read is unchanged in 2026.11.23, compared member by member
 * and, inside changed members, definition by definition: `options.py`,
 * `postprocessor/ffmpeg.py`, `extractor/generic.py` and
 * `downloader/{__init__,common,dash,hls,http}.py` (`http.py` before its
 * replacement) are byte-identical, and these definitions are AST-equal:
 * `RetryManager` and `FormatSorter._fill_sorting_fields` in `utils/_utils.py`,
 * the MPD and M3U8 parsers, `_parse_html5_media_entries` and
 * `InfoExtractor.RetryManager` in `extractor/common.py`, and `process_info` and
 * `_build_format_filter` in `YoutubeDL.py`. Two cited definitions did change,
 * without effect here: `build_format_selector`'s ONE change tests
 * `tokenize.ENCODING` directly instead of through `getattr` (the same value on
 * Python 3.11), and `downloader/fragment.py`'s one change is inside its
 * `os.name == 'nt'` branch.
 */
export const YTDLP_RUNTIME = Object.freeze({
  /**
   * Debian Bookworm's system interpreter. yt-dlp 2026.11.23 raises ImportError
   * on Python < 3.11 (`yt_dlp/__init__.py`); Bookworm ships 3.11, so the
   * requirement is satisfied by the base image with no venv and no pip.
   */
  pythonPath: "/usr/bin/python3",

  /** Minimum interpreter the pinned yt-dlp release accepts. */
  minPythonVersion: "3.11",

  /**
   * The official platform-independent Unix zipimport executable, installed
   * root-owned and mode 0555 on the read-only root filesystem. It is NOT the
   * PyInstaller build: that one unpacks itself into a temporary directory at
   * every run, which is incompatible with this container's read-only root and
   * its `noexec` media tmpfs.
   */
  artifactPath: "/usr/local/lib/videofetch/yt-dlp",

  /**
   * The installed artifact's identity, exactly as its `--version` prints it.
   * The probe accepts this string and nothing else.
   *
   * `2026.11.23` keeps the upstream release traceable; `+videofetch.ld3e1` is a
   * PEP 440 local version label that no upstream build (release or nightly,
   * whose versions are digits only) can print. The unmodified upstream
   * artifact prints `2026.11.23` and is therefore refused, and so is the
   * previous runtime, which prints `2026.08.19+videofetch.ld3e1`.
   */
  expectedVersion: "2026.11.23+videofetch.ld3e1",

  /**
   * SHA-256 of the exact installed artifact (the LD-3e patched build). Checked
   * at image-build time in `Dockerfile.worker`, and by `probeYtdlpRuntime`
   * BEFORE the file is executed.
   */
  sha256: "ea1031044cb850b0b05a32de89309e0bf65de59875882e82f7afbb1c517688dd",

  /** The installed artifact's exact size: the probe's digest read never reads more than this plus one byte. */
  sizeBytes: 3_088_893,

  /** The upstream release asset the image build starts from. */
  upstream: Object.freeze({
    /** The upstream release. */
    version: "2026.11.23",
    /** The exact asset the image fetches. Immutable release URL, never `latest`. */
    releaseUrl:
      "https://github.com/yt-dlp/yt-dlp/releases/download/2026.11.23/yt-dlp",
    /** Published in the release's SHA2-256SUMS; enforced by `ADD --checksum` at build time. */
    sha256: "e8665ed64d6b9172773e812f891fb707a0cb1ee8d9ef4fc1acb00cabee4c5256",
  }),

  /**
   * The `yt_dlp_ejs` package version bundled INSIDE the zipimport artifact
   * (`yt_dlp_ejs/_version.py`), matching the version its vendored solver
   * expects (`.../jsc/_builtin/vendor/_info.py`). Because the requisite
   * package ships in the artifact, `--no-remote-components` costs nothing:
   * yt-dlp never needs to fetch EJS from npm or GitHub at runtime.
   */
  bundledEjsVersion: "0.8.0",
} as const);

/** Bounded wall-clock budget for the version probe. */
export const YTDLP_PROBE_TIMEOUT_MS = 15_000;

/**
 * Environment variables that must never reach the yt-dlp child.
 *
 * This list is DOCUMENTATION and a test target, not the mechanism: the
 * environment builder constructs a fresh object and never spreads
 * `process.env`, so exclusion is structural rather than subtractive. A new
 * dangerous variable appearing in the Worker's ambient environment therefore
 * cannot leak just because nobody remembered to add it here.
 */
export const YTDLP_FORBIDDEN_ENVIRONMENT = Object.freeze([
  // Proxy configuration would redirect every media request through a host the
  // safe-egress policy never vetted.
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "no_proxy",
  // Interpreter hijacking: an injected module search path is arbitrary code.
  "PYTHONPATH",
  "PYTHONHOME",
  "PYTHONUSERBASE",
  "PYTHONSTARTUP",
  // Ambient configuration discovery roots.
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "XDG_DATA_HOME",
  // NOTE: the Worker's own secrets and object-store settings are deliberately
  // NOT enumerated here. Naming them would scatter secret identifiers outside
  // the server-only composition layers that own them — a boundary
  // `control-plane-boundary.test.ts` enforces across the whole repository —
  // and it would buy nothing: `buildYtdlpEnvironment` is an allowlist, so
  // every variable absent from it is excluded whether or not anyone wrote it
  // down. The test below proves that structurally, using sentinel values.
] as const);

/**
 * Builds the COMPLETE environment for a yt-dlp subprocess.
 *
 * Allowlist by construction: the returned object is created from nothing, so
 * no ambient variable can survive. `HOME`, `TMPDIR` and the XDG roots are
 * pointed at the caller's own working directory (or an unwritable sentinel)
 * so that even if a future yt-dlp version consults them, it finds nothing the
 * operator or an attacker placed there.
 */
export function buildYtdlpEnvironment(opts: { workDir?: string } = {}): NodeJS.ProcessEnv {
  // A path that cannot exist as a real configuration root. Config discovery is
  // already disabled by argument policy; this is the second layer.
  const base = opts.workDir ?? "/nonexistent";
  return Object.freeze({
    // Minimal search path. Every executable this policy uses is addressed by
    // absolute path, so PATH exists only to keep well-behaved library code
    // from failing in surprising ways.
    PATH: "/usr/bin:/bin",
    // Never the Worker's real home: a `~/.config/yt-dlp/config` or a `~/.netrc`
    // discovered here would be ambient configuration.
    HOME: base,
    TMPDIR: base,
    XDG_CONFIG_HOME: `${base}/.config`,
    XDG_CACHE_HOME: `${base}/.cache`,
    // Defence in depth for the interpreter itself.
    PYTHONNOUSERSITE: "1",
    PYTHONDONTWRITEBYTECODE: "1",
    // Deterministic, locale-independent output so the version comparison and
    // any future parsing cannot shift under a different host locale.
    LC_ALL: "C.UTF-8",
    LANG: "C.UTF-8",
  }) as NodeJS.ProcessEnv;
}

/**
 * The approved JavaScript runtime.
 *
 * yt-dlp 2026.08.19 enables ONLY `deno` by default (`--js-runtimes` defaults to
 * `['deno']`; unchanged in 2026.11.23, whose `options.py` is byte-identical),
 * and resolves an unlocated runtime by searching PATH. Neither is
 * acceptable here: Deno is not in this image, and ambient discovery is exactly
 * what the closed policy exists to prevent.
 *
 * The path is derived from the running Worker process rather than from
 * configuration, so it is by definition the Node binary this image already
 * trusts and executes, and there is no operator-supplied executable path to
 * validate or get wrong.
 */
export function approvedJsRuntimePath(): string {
  return process.execPath;
}

/**
 * The closed base argument policy applied to EVERY yt-dlp invocation.
 *
 * Callers may not extend this with arbitrary options: the only parameter is
 * the working directory, and the returned array is frozen. Nothing here
 * accepts, interpolates or forwards user input, and there is deliberately no
 * URL, no `-f` and no `-o` — Phase 10C1 has no user-URL execution path at all.
 *
 * Every flag below is verified against yt-dlp 2026.08.19's own `options.py`
 * rather than assumed from historical spelling (2026.11.23's `options.py` is
 * byte-identical; the parsed effective options are re-checked in the image by
 * `deploy/acceptance/ytdlp-generic/verify-download-policy.py`). In particular
 * the plugin switch is `--no-plugin-dirs` (there is no `--no-plugins` in this release),
 * and `--no-js-runtimes` MUST precede `--js-runtimes` because the latter
 * appends to whatever the former did not clear.
 */
export function ytdlpPolicyArgs(opts: { workDir?: string } = {}): readonly string[] {
  void opts;
  return Object.freeze([
    // ── configuration isolation ──────────────────────────────────────────
    // No system, user, home, XDG or portable (cwd) yt-dlp config is loaded.
    "--ignore-config",
    "--no-config-locations",

    // ── plugin isolation ─────────────────────────────────────────────────
    // Clears the default plugin search directories. A yt-dlp plugin is
    // arbitrary Python running inside the media namespace; Phase-10 v1 allows
    // none.
    "--no-plugin-dirs",

    // ── JavaScript runtime policy ────────────────────────────────────────
    // Clear the built-in default (`deno`) and every previously enabled
    // runtime, then enable exactly Node at the exact binary this Worker is
    // already running. Deno, Bun and QuickJS remain disabled and unlocatable.
    "--no-js-runtimes",
    `--js-runtimes=node:${approvedJsRuntimePath()}`,

    // ── remote component policy ──────────────────────────────────────────
    // Never fetch EJS (or anything else) from npm or GitHub at runtime. The
    // requisite yt_dlp_ejs package is bundled in the pinned artifact, so this
    // is a hard assertion of the default rather than a functional loss.
    "--no-remote-components",

    // ── update policy ────────────────────────────────────────────────────
    // Belt to the read-only, root-owned artifact's braces. The Worker can
    // never rewrite its own runtime; this makes the intent explicit too.
    "--no-update",

    // ── credential policy ────────────────────────────────────────────────
    // Phase-10 v1 is public-sources-only. `--netrc` is deliberately NOT
    // passed (it defaults to off and this release has no `--no-netrc`), and
    // no username, password, token or authorization header is ever supplied.
    "--no-cookies",
    "--no-cookies-from-browser",

    // ── selection policy ─────────────────────────────────────────────────
    // Phase-10 generic v1 is SINGLE MEDIA ITEM ONLY. One submitted URL may
    // yield at most one accepted media item; playlists, channels and feeds
    // are separate future product features and must never arrive implicitly
    // through a yt-dlp default.
    //
    // Scope, precisely, per `_yes_playlist` in the pinned release: when a URL
    // carries BOTH a playlist id and a video id, this makes yt-dlp take just
    // the video. When the URL is playlist-only, `_yes_playlist` returns before
    // consulting this option at all — and extractors that build a
    // `playlist_result` directly (channels, feeds) never call it. So this is
    // defence in depth against video-vs-playlist ambiguity, NOT proof that a
    // playlist or multi-video result cannot be returned.
    //
    // The later generic-analysis layer must therefore reject playlist and
    // multi-video result types outright. See the runbook's "single-item
    // contract" section.
    "--no-playlist",

    // ── downloader policy ────────────────────────────────────────────────
    // Acquisition uses yt-dlp's NATIVE downloader. See YTDLP_FFMPEG_ACQUISITION_MODES
    // below for what this does and does not guarantee — it is emphatically not
    // "yt-dlp will never invoke FFmpeg".
    //
    // `--downloader` parses as `[PROTO:]NAME` into a dict, so a bare value
    // becomes `{default: "native"}`. It is a fixed application-owned constant:
    // no caller, and no user, can choose a downloader or pass downloader args.
    "--downloader=native",
  ] as const);
}

/**
 * Source modes where yt-dlp 2026.08.19 (and 2026.11.23, whose
 * `yt_dlp/downloader/__init__.py` is byte-identical) selects `FFmpegFD` for
 * ACQUISITION even under `--downloader=native`, and which later generic
 * integration must therefore reject (or separately design for) rather than execute.
 *
 * This matters because of an accepted Worker invariant:
 *
 *     downloading  = network acquisition
 *     processing   = local FFmpeg/remux/transcode/extraction
 *
 * A yt-dlp download that internally shells out to FFmpeg performs local media
 * work while the durable job still says `downloading`, which breaks that
 * boundary. Phase 10C1 has no user-URL execution path at all, so nothing here
 * is enforced yet; this list is the recorded integration gate.
 *
 * Determined by reading `yt_dlp/downloader/__init__.py` in the pinned release
 * and confirmed by exercising `_get_suitable_downloader` against it:
 *
 *     https               is_live=False  -> HttpFD          (native)
 *     m3u8_native         is_live=False  -> HlsFD           (native)
 *     m3u8_native         is_live=True   -> FFmpegFD        <-- forced
 *     http_dash_segments  is_live=False  -> DashSegmentsFD  (native)
 *     http_dash_segments  is_live=True   -> DashSegmentsFD  (native prevents FFmpegFD)
 *     dash_frag_urls      (the fragment delegate DashSegmentsFD looks up)
 *                                        -> none            (fragments fetched natively)
 *     rtmp_ffmpeg                        -> FFmpegFD        <-- forced
 *
 * GENERIC-SEGMENTED-DASH-EXECUTION-001 admitted `http_dash_segments` to the
 * generic source vocabulary on the strength of the two DASH rows; both are
 * re-proven against the pinned artifact by `verify-download-policy.py` and by
 * `ytdlp-dash-downloader-contract.server.test.ts`.
 */
export const YTDLP_FFMPEG_ACQUISITION_MODES = Object.freeze([
  // `if protocol in ('m3u8', 'm3u8_native'): if info_dict.get('is_live'): return FFmpegFD`
  // — this test runs BEFORE the `native` branch, so the downloader policy
  // cannot override it.
  "live HLS (m3u8 / m3u8_native with is_live)",
  // PROTOCOL_MAP maps this protocol directly to FFmpegFD; `native` is only
  // consulted for m3u8/m3u8_native and http_dash_segments.
  "rtmp_ffmpeg",
  // `if (section_start or section_end) and FFmpegFD.can_download(...)` is the
  // FIRST check in `_get_suitable_downloader`, ahead of any downloader
  // preference. We never pass `--download-sections`, so this is unreachable
  // today; it is listed so a future option addition cannot reintroduce it
  // silently.
  "section downloads (--download-sections)",
  // `if external_downloader is None and to_stdout and FFmpegFD.can_merge_formats(...)`.
  // Passing `--downloader=native` makes `external_downloader` non-None, which
  // already disables this branch; it stays listed because `-o -` plus a
  // multi-format selection is the shape that would reopen it.
  "stdout output with a merge-requiring format selection",
  // The top-level `get_suitable_downloader` returns FFmpegFD when every
  // protocol in a `+`-joined selection resolves to it and the formats can be
  // merged. A single-format selection cannot reach this.
  "multi-protocol format selections that resolve wholly to FFmpegFD",
] as const);

/** The outcome of a runtime probe. Never carries raw subprocess output. */
export type YtdlpRuntimeStatus = {
  /** True only when the pinned bytes are installed AND the exact pinned version answered. */
  readonly available: boolean;
  /** The reported version when it matched the pin, else null. */
  readonly version: string | null;
  /**
   * Stable, non-secret reason code. Safe for logs; never surfaced raw. A closed
   * vocabulary: LD-3e added `artifact_unreadable` (the file could not be opened
   * or read as a regular file) and `digest_mismatch` (it was read, and its size
   * or SHA-256 is not the pin). Neither carries a path, a byte or a digest.
   */
  readonly reason:
    | "ok"
    | "version_mismatch"
    | "malformed_output"
    | "process_error"
    | "timeout"
    | "artifact_unreadable"
    | "digest_mismatch";
};

const UNAVAILABLE = (reason: YtdlpRuntimeStatus["reason"]): YtdlpRuntimeStatus =>
  Object.freeze({ available: false, version: null, reason });

type ProcessRunner = typeof runProcess;
let processRunner: ProcessRunner = runProcess;

/** Test seam. Production always uses the hardened process runner. */
export function setYtdlpRuntimeProcessRunnerForTests(runner: ProcessRunner | null): void {
  processRunner = runner ?? runProcess;
}

/** The file the probe authenticates, and the size and digest it must have. */
export type YtdlpArtifactIdentity = {
  readonly path: string;
  readonly sha256: string;
  readonly sizeBytes: number;
};

const PINNED_ARTIFACT: YtdlpArtifactIdentity = Object.freeze({
  path: YTDLP_RUNTIME.artifactPath,
  sha256: YTDLP_RUNTIME.sha256,
  sizeBytes: YTDLP_RUNTIME.sizeBytes,
});

let artifactUnderTest: YtdlpArtifactIdentity | null = null;

/**
 * Test seam. Production always authenticates `YTDLP_RUNTIME.artifactPath`
 * against `YTDLP_RUNTIME.sha256`; a test substitutes a temporary file and its
 * own digest, because the pinned artifact is not on a developer machine. The
 * subprocess command line never changes: it always names the real artifact.
 */
export function setYtdlpRuntimeArtifactForTests(identity: YtdlpArtifactIdentity | null): void {
  artifactUnderTest = identity === null ? null : Object.freeze({ ...identity });
}

/** The digest read's buffer: the ~3 MB artifact is hashed in a dozen reads. */
const ARTIFACT_READ_CHUNK_BYTES = 256 * 1024;

/** The same error the hardened runner rejects with when its signal aborts. */
const cancelled = (): AppError => new AppError("PROCESSING_FAILED", "Download was cancelled.");

/**
 * Authenticates the complete artifact bytes: one bounded, read-only pass.
 *
 * The file is opened with `O_NOFOLLOW` (a symbolic link is refused, not
 * followed) and must be a regular file of exactly `sizeBytes`; it is then read
 * in fixed chunks, never more than `sizeBytes + 1` bytes in total, and its
 * SHA-256 must equal the pin. Any open, stat or read failure is
 * `artifact_unreadable`; any size or digest difference, including a file that
 * changes length while it is read, is `digest_mismatch`. The read honours the
 * caller's budget (`timeout`) and its signal (a cancellation is RE-THROWN as
 * the runner's own cancellation error, never reported as unavailability).
 * Nothing it returns names the path or carries a byte or a digest.
 */
async function authenticateArtifact(
  identity: YtdlpArtifactIdentity,
  signal: AbortSignal | undefined,
  deadline: number,
): Promise<"ok" | "artifact_unreadable" | "digest_mismatch" | "timeout"> {
  if (signal?.aborted) throw cancelled();
  let handle: FileHandle;
  try {
    handle = await openFile(identity.path, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
  } catch {
    if (signal?.aborted) throw cancelled();
    return "artifact_unreadable";
  }
  let outcome: "ok" | "artifact_unreadable" | "digest_mismatch" | "timeout" | "cancelled";
  try {
    outcome = await (async () => {
      const stat = await handle.stat();
      if (!stat.isFile()) return "artifact_unreadable";
      if (stat.size !== identity.sizeBytes) return "digest_mismatch";
      const hash = createHash("sha256");
      const buffer = Buffer.alloc(ARTIFACT_READ_CHUNK_BYTES);
      let total = 0;
      for (;;) {
        if (signal?.aborted) return "cancelled";
        if (Date.now() > deadline) return "timeout";
        const want = Math.min(buffer.length, identity.sizeBytes + 1 - total);
        if (want <= 0) return "digest_mismatch";
        const { bytesRead } = await handle.read(buffer, 0, want, total);
        if (bytesRead === 0) break;
        hash.update(buffer.subarray(0, bytesRead));
        total += bytesRead;
      }
      if (total !== identity.sizeBytes) return "digest_mismatch";
      return hash.digest("hex") === identity.sha256 ? "ok" : "digest_mismatch";
    })();
  } catch {
    outcome = "artifact_unreadable";
  } finally {
    await handle.close().catch(() => undefined);
  }
  if (outcome === "cancelled" || signal?.aborted) throw cancelled();
  return outcome;
}

/**
 * Extracts the version from `--version` output.
 *
 * yt-dlp prints the bare version and nothing else, so this is deliberately
 * strict: exactly one non-empty line matching the release-tag shape. The
 * legacy probe accepted any output containing `/20\d{2}/`, which would have
 * accepted an arbitrary different yt-dlp build — far too loose for a runtime
 * whose exact version is a reviewed, pinned deployment decision.
 */
export function parseYtdlpVersion(stdout: string): string | null {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length !== 1) return null;
  // A release tag (`2026.08.19`), an optional numeric revision, and an optional
  // PEP 440 local version label (`+videofetch.ld3e1`, lower case, dot-separated).
  return /^\d{4}\.\d{2}\.\d{2}(\.\d+)?(\+[a-z0-9]+(\.[a-z0-9]+)*)?$/.test(lines[0]) ? lines[0] : null;
}

/**
 * Options for a probe that participates in a caller's cancellation and budget.
 *
 * Both fields are OPTIONAL and the whole object may be omitted, which is what
 * keeps the Phase-10C1 diagnostics caller (`probeYtdlpRuntime()`) behaving
 * exactly as before.
 */
export type YtdlpProbeOptions = {
  /**
   * Propagated to the hardened runner, so a cancelled caller terminates the
   * probe's owned process group instead of leaking it.
   *
   * When this signal is aborted the probe RE-THROWS the cancellation rather
   * than reporting `available: false`. A cancelled probe says nothing about
   * whether the runtime is installed, and collapsing it into "unavailable"
   * would let a cancellation surface downstream as `EXTRACTOR_UNAVAILABLE` —
   * a runtime-installation problem the operator would then go looking for.
   */
  readonly signal?: AbortSignal;
  /**
   * Caller's remaining budget for this probe, in milliseconds.
   *
   * The probe never runs LONGER than `YTDLP_PROBE_TIMEOUT_MS`; this can only
   * shorten it. That ordering matters: a caller sharing one deadline across a
   * probe and a follow-on subprocess must not be able to hand the probe a
   * budget larger than the probe's own conservative maximum.
   */
  readonly timeoutMs?: number;
};

/**
 * Probes the pinned yt-dlp runtime.
 *
 * Two steps, in this order, and the second never runs unless the first passed:
 *
 *   1. INTEGRITY. The installed artifact is read once and its size and SHA-256
 *      must equal `YTDLP_RUNTIME.sizeBytes` / `.sha256` (`authenticateArtifact`).
 *      A missing, unreadable, linked, resized or modified file is refused
 *      HERE, so a wrong artifact is never executed merely to read its version.
 *   2. IDENTITY. The interpreter and the artifact are executed by ABSOLUTE
 *      path, under the closed environment and the full base argument policy,
 *      and asked only for the version, which must equal
 *      `YTDLP_RUNTIME.expectedVersion` exactly.
 *
 * It performs no network request, touches no user input, and returns
 * `available: true` only when BOTH the bytes and the reported version are the
 * pinned ones. Every failure mode — unreadable or modified artifact, missing
 * interpreter, wrong version, malformed output, spawn error, timeout — is
 * reported as unavailable with a bounded reason code. Raw stdout/stderr, file
 * contents, paths and digests never escape this function.
 *
 * LIFECYCLE. The digest is checked on EVERY probe: once per diagnostics call,
 * and once per analysis and per acquisition, each of which probes immediately
 * before it starts its own yt-dlp subprocess and refuses with
 * `EXTRACTOR_UNAVAILABLE` when the probe says unavailable. Nothing else hashes
 * the file (no progress path, no timer). The check authenticates the bytes at
 * the moment they are read; the interpreter opens the path again moments
 * later. That window is closed by the deployment, not by this code: the
 * artifact lives on the read-only root filesystem, root-owned and mode 0555,
 * and the Worker runs as a non-root user, so only a host- or root-level actor
 * could swap it in between — one that could equally replace the Worker's own
 * code. The probe does not claim protection against such an actor.
 *
 * Called with no arguments it behaves exactly as it did in Phase 10C1: the full
 * `YTDLP_PROBE_TIMEOUT_MS` budget, no signal, and no path that can throw
 * instead of returning a status.
 */
export async function probeYtdlpRuntime(
  opts: YtdlpProbeOptions = {},
): Promise<YtdlpRuntimeStatus> {
  const timeoutMs =
    opts.timeoutMs === undefined
      ? YTDLP_PROBE_TIMEOUT_MS
      : Math.min(YTDLP_PROBE_TIMEOUT_MS, opts.timeoutMs);

  // 1. Integrity, before anything is executed. The read shares the probe's
  //    budget; on the local read-only root it takes milliseconds.
  const integrity = await authenticateArtifact(
    artifactUnderTest ?? PINNED_ARTIFACT,
    opts.signal,
    Date.now() + timeoutMs,
  );
  if (integrity !== "ok") return UNAVAILABLE(integrity);

  // 2. Identity: the bounded, non-network version probe.
  let result: RunResult;
  try {
    result = await processRunner({
      command: YTDLP_RUNTIME.pythonPath,
      args: [YTDLP_RUNTIME.artifactPath, ...ytdlpPolicyArgs(), "--version"],
      timeoutMs,
      env: buildYtdlpEnvironment(),
      signal: opts.signal,
    });
  } catch (err: unknown) {
    // Cancellation is not a statement about the runtime. Propagate it verbatim
    // so the caller can tell "you cancelled" from "yt-dlp is not installed".
    if (opts.signal?.aborted) throw err;
    // The runner rejects with a TIMEOUT AppError when it killed the process
    // group, and with the spawn error otherwise.
    const code = (err as { code?: unknown } | null)?.code;
    return UNAVAILABLE(code === "TIMEOUT" ? "timeout" : "process_error");
  }

  if (result.code !== 0) return UNAVAILABLE("process_error");

  const version = parseYtdlpVersion(result.stdout);
  if (version === null) return UNAVAILABLE("malformed_output");
  if (version !== YTDLP_RUNTIME.expectedVersion) return UNAVAILABLE("version_mismatch");

  return Object.freeze({ available: true, version, reason: "ok" as const });
}
