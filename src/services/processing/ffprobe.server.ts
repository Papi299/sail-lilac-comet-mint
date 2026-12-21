import { lstat, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { runProcess, type RunResult } from "@/services/processing/process-runner.server";

/**
 * SPLIT-02: the LOCAL media probing primitive.
 *
 * This module knows nothing about yt-dlp, about the Worker's private split
 * pair schema, or about how a plan decided that two files belong together. It
 * is handed already-downloaded LOCAL paths and answers exactly two questions:
 *
 *   1. which approved container FAMILY is this, and
 *   2. which media stream KINDS does it contain?
 *
 * That deliberate narrowness is what keeps `services/processing` free of an
 * import edge into `worker/execution` (SPLIT-02 §46). SPLIT-01 remains the
 * authority on whether a PAIR is allowed; this module is the authority on
 * whether a FILE is safe to hand to FFmpeg.
 */

/**
 * The approved container families.
 *
 * These are APPLICATION-owned names, not FFmpeg's. FFmpeg reports a demuxer's
 * whole alias group rather than the specific subtype, so an upstream string is
 * never carried forward — it is normalized into one of these values or
 * rejected outright. See `FFPROBE_FORMAT_TOKENS` for why that matters.
 *
 * `mpegts` was added by HLS-4 so the clear-HLS processing primitive can
 * validate the raw MPEG-TS artifact HLS-3 acquires before remuxing it. Adding a
 * family here widens exactly one thing — which explicit demuxer this probe is
 * able to select — and nothing else:
 *
 *   - the split merge targets (`SPLIT_MERGE_TARGETS`) are a separate closed
 *     union that still maps only onto `iso-bmff` and `webm`, so no split plan
 *     can ask for an MPEG-TS probe;
 *   - `hasExactStreamShape()` compares the family for EQUALITY, so a file that
 *     normalizes to `mpegts` can never satisfy an ISO-BMFF or WebM expectation;
 *   - since HLS-7 Product execution reaches it for an HLS-owned preset, and
 *     only through the HLS processing primitive, strictly after
 *     `beginProcessing()` — never from the split, convert or extract paths.
 */
export const LOCAL_MEDIA_FAMILIES = ["iso-bmff", "webm", "mpegts"] as const;
export type LocalMediaFamily = (typeof LOCAL_MEDIA_FAMILIES)[number];

/** The only stream kinds this v1 validator will accept in a probed file. */
export type LocalMediaStreamKind = "video" | "audio";

/**
 * The closed result of a probe. Nothing else from ffprobe survives: no tags,
 * no titles, no comments, no source URLs, no codec strings, no durations.
 * SPLIT-02 needs the family and the stream shape, and taking more would mean
 * carrying attacker-influenced text further into execution for no purpose.
 */
export type LocalMediaProbe = {
  readonly family: LocalMediaFamily;
  readonly streams: readonly LocalMediaStreamKind[];
};

/**
 * SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001: a probe result that also
 * carries the file's container start time, for the split merge's cross-input
 * synchronization decision ONLY.
 *
 * A separate, opt-in projection of the SAME single ffprobe execution, rather
 * than a field every probe now carries: the clear-HLS processing primitive and
 * the merge's output check do not need timing, so their argv, their parse and
 * their failure modes are exactly what they were. The value is an
 * application-owned integer (microseconds); the raw ffprobe text never
 * survives the parse.
 */
export type LocalMediaTimedProbe = LocalMediaProbe & {
  /** ffprobe `format.start_time` — the demuxer's `start_time` — in integer microseconds. */
  readonly startTimeUs: number;
};

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: one
 * stream of a PACKET-COUNTED probe.
 *
 * `packets` is ffprobe's `nb_read_packets` under `-count_packets`: how many
 * packets of this stream the demuxer actually READ from the bytes it was given.
 * A stream table entry alone (a PMT or `moov` declaration) is not evidence that
 * the stream carries media; a non-zero packet count is. `height` is the decoded
 * stream height ffprobe reports for a video stream, or `null` when none was
 * established; it is always `null` for audio.
 */
export type LocalMediaCountedStream = {
  readonly kind: LocalMediaStreamKind;
  readonly packets: number;
  readonly height: number | null;
};

/**
 * The closed result of a packet-counted probe: the family and, per stream, its
 * kind, its read-packet count and (video only) its height. Like every other
 * probe here, nothing else from ffprobe survives — no tags, codec names,
 * titles, URLs or durations.
 *
 * A separate, opt-in projection with its own argv, used ONLY by the
 * analysis-time muxed-audio proof of the Worker's clear-HLS family, on a
 * bounded local scratch copy of a media playlist's first resource. Every other
 * probe's argv, parse and failure modes are unchanged.
 */
export type LocalMediaPacketProbe = {
  readonly family: LocalMediaFamily;
  readonly streams: readonly LocalMediaCountedStream[];
};

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * shape probe of a produced MP4 plus the two OUTPUT facts the newly admitted
 * clear-HLS class must satisfy before delivery — its video height and its
 * container duration.
 *
 * Another opt-in projection of the SAME single ffprobe execution the HLS-4
 * output checks already run (`probeLocalMedia` with `outputFacts: true`): the
 * processing primitive opts in ONLY when its request carries an output
 * requirement, so a declared-audio clear-HLS job's argv, parse and failure
 * modes are exactly what they were.
 *
 *   videoHeight  the one video stream's reported height, or `null` when the
 *                stream table carries none (zero, absent or malformed);
 *   durationUs   `format.duration` in integer microseconds, or `null` when the
 *                key is absent or not a valid non-negative `%f` value.
 */
export type LocalMediaOutputProbe = LocalMediaProbe & {
  readonly videoHeight: number | null;
  readonly durationUs: number | null;
};

/**
 * Whether one probe result carries the two output facts — exactly what
 * `probeLocalMedia({ ..., outputFacts: true })` returns. Each fact must be an
 * own DATA property holding `null` or a safe non-negative integer; read without
 * invoking any accessor.
 */
export function hasLocalMediaOutputFacts(probe: LocalMediaProbe): probe is LocalMediaOutputProbe {
  for (const field of ["videoHeight", "durationUs"] as const) {
    const descriptor = Object.getOwnPropertyDescriptor(probe, field);
    if (descriptor === undefined || !("value" in descriptor)) return false;
    const value: unknown = descriptor.value;
    if (value !== null && !(typeof value === "number" && Number.isSafeInteger(value) && value >= 0)) return false;
  }
  return true;
}

/**
 * The EXACT `-f` input format name used for each family, proven against the
 * accepted Worker image (ffmpeg/ffprobe 5.1.9-0+deb12u1, Debian Bookworm).
 *
 * Explicit demuxer selection is a security control, not a nicety: it stops
 * FFmpeg probing an attacker-shaped local file into some unrelated demuxer.
 * The pinned runtime accepts `mov`, `mp4`, `matroska` and `webm` as aliases
 * for the two relevant demuxers; the canonical FIRST token of each registered
 * alias group is used here so the name is stable and unambiguous.
 *
 * Verified in the pinned image: `-f mov` on a WebM file fails with "moov atom
 * not found", so the explicit demuxer really does refuse cross-family input
 * rather than silently re-detecting.
 *
 * MPEG-TS (HLS-4) has no alias group at all: its demuxer is registered under
 * the single name `mpegts`. Re-verified offline against the pinned FFmpeg
 * build, 5.1.9-0+deb12u1, in both directions — `-f mov` on a real MPEG-TS file
 * fails with "moov atom not found", and `-f mpegts` on a real MP4 fails with
 * "End of file". See `testdata/README.md` for exactly which image that capture
 * came from. The separate `mpegtsraw` demuxer is deliberately NOT used: it
 * exposes raw transport packets rather than the elementary streams this
 * validator has to count.
 */
const FFPROBE_INPUT_FORMAT: Record<LocalMediaFamily, string> = {
  "iso-bmff": "mov",
  webm: "matroska",
  mpegts: "mpegts",
};

/**
 * The EXACT `format_name` alias token sequences the pinned runtime emits.
 *
 * This is the load-bearing correction from design review (SPLIT-02 §28). The
 * accepted Worker image reports, verbatim:
 *
 *   MP4 video-only   -> "mov,mp4,m4a,3gp,3g2,mj2"
 *   M4A audio-only   -> "mov,mp4,m4a,3gp,3g2,mj2"
 *   merged MP4       -> "mov,mp4,m4a,3gp,3g2,mj2"
 *   WebM video-only  -> "matroska,webm"
 *   WebM audio-only  -> "matroska,webm"
 *   merged WebM      -> "matroska,webm"
 *   MPEG-TS          -> "mpegts"
 *
 * MPEG-TS is the one family whose reported name is a SINGLE token, because its
 * demuxer registers no aliases. That is not an exception to the exact-sequence
 * rule, it is the same rule applied to a one-element sequence: `"mpegts"`
 * matches, and `"mpegts,evil"`, `"evil,mpegts"` and `"mpegtsraw"` do not.
 *
 * So `format_name === "mp4"` is simply never true, and a substring test for
 * "mp4" would also accept "3gp" media and anything else sharing the group.
 * The alias string is therefore parsed as EXACT comma-delimited tokens and the
 * whole sequence must equal one of these approved sequences.
 *
 * Note what this consequently does NOT prove: because MP4 and M4A share one
 * alias group, `format_name` cannot distinguish them. It proves the FAMILY.
 * The subtype is supplied by the fixed-path acquisition policy and the SPLIT-01
 * pair table, and the stream SHAPE check below is what actually establishes
 * that a file is usable as the video half or the audio half.
 */
const FFPROBE_FORMAT_TOKENS: Record<LocalMediaFamily, readonly string[]> = {
  "iso-bmff": ["mov", "mp4", "m4a", "3gp", "3g2", "mj2"],
  webm: ["matroska", "webm"],
  mpegts: ["mpegts"],
};

/**
 * HARD ceilings for the probe subprocess.
 *
 * A successful probe of the pinned runtime's own output is ~169 bytes, so
 * these are several orders of magnitude of headroom and still bound a
 * security-sensitive parser tightly. They are deliberately NOT the runner's
 * historical multi-megabyte lenient retention: on overflow `runProcess` kills
 * the owned process group and rejects, so a truncated document is never
 * parsed.
 */
const PROBE_MAX_STDOUT_BYTES = 64_000;
const PROBE_MAX_STDERR_BYTES = 16_000;

/**
 * Upper bound on stream entries accepted from one probe. The shapes SPLIT-02
 * allows have one or two streams; this only stops a pathological file from
 * turning into a large in-memory array before the shape check rejects it. It is
 * a leading `.max()` on the schema, so on Zod >= 4.6.6 an oversized list fails
 * before any element is read, for the timed and untimed parsers alike.
 */
const MAX_PROBE_STREAMS = 16;

/**
 * Shape of the ffprobe document, validated at runtime rather than trusted.
 *
 * Not `.strict()`: the pinned runtime also emits a `programs` array, and
 * demanding an exact key set would make an FFmpeg point release a Worker
 * outage. Only the two fields below are ever READ, so extra keys are inert.
 */
const FfprobeDocumentSchema = z.object({
  format: z.object({ format_name: z.string(), start_time: z.unknown().optional() }),
  streams: z.array(z.object({ codec_type: z.string() })).max(MAX_PROBE_STREAMS),
});

/**
 * The exclusive bound on a probed start time, in microseconds: 2^31 seconds.
 * Kept equal to the merge policy's own bound (see `merge-sync.ts`).
 */
const MAX_ABS_PROBE_START_TIME_US = 2_147_483_648_000_000n;

/**
 * Parse ffprobe's `format.start_time` text into integer microseconds, or
 * `null` when it is not a usable start time.
 *
 * The pinned ffprobe prints this field with C `%f` — an optional minus sign,
 * a decimal integer part with no padding, a point, and EXACTLY six fractional
 * digits (`"0.000000"`, `"-0.007000"`, `"10.100000"`) — and omits the key
 * entirely when the start is unknown (`"N/A"` appears only under
 * `-show_optional_fields always`). Only that form is accepted: no exponent,
 * no `NaN`/`inf`, no `+`, no padding, no fewer or more fractional digits, no
 * partial match. The digits are converted exactly with BigInt, so no
 * floating-point parse can round or truncate them, and the result is bounded.
 */
export function parseProbeStartTimeUs(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(-?)(0|[1-9][0-9]{0,9})\.([0-9]{6})$/.exec(value);
  if (match === null) return null;
  const magnitude = BigInt(match[2]) * 1_000_000n + BigInt(match[3]);
  if (magnitude >= MAX_ABS_PROBE_START_TIME_US) return null;
  if (magnitude === 0n) return 0;
  return Number(match[1] === "-" ? -magnitude : magnitude);
}

/**
 * Parse ffprobe's `format.duration` text into integer microseconds, or `null`.
 *
 * The same exact `%f` grammar and BigInt conversion as `parseProbeStartTimeUs`,
 * except that a duration is never negative: a leading minus sign is refused.
 * Absent, `N/A`, an exponent, padding, a wrong number of fractional digits and
 * anything at or beyond 2^31 seconds are all `null` — "no usable duration".
 */
export function parseProbeDurationUs(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(0|[1-9][0-9]{0,9})\.([0-9]{6})$/.exec(value);
  if (match === null) return null;
  const magnitude = BigInt(match[1]) * 1_000_000n + BigInt(match[2]);
  if (magnitude >= MAX_ABS_PROBE_START_TIME_US) return null;
  return Number(magnitude);
}

/**
 * The upper bound on a reported stream height this module will carry: the
 * application's observed-height contract (`SOURCE_QUALITY_MAX_HEIGHT`, 16,384),
 * restated as a literal so this processing module keeps importing nothing from
 * the Worker; a test pins the two equal. A larger, zero, negative or fractional
 * value is "no height".
 */
export const MAX_PROBE_STREAM_HEIGHT = 16_384;

/** A reported stream height, or `null` when it is not a usable one. */
function probeStreamHeight(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return null;
  return value >= 1 && value <= MAX_PROBE_STREAM_HEIGHT ? value : null;
}

/**
 * ffprobe prints `nb_read_packets` as a decimal STRING. Only a plain
 * non-negative decimal of at most ten digits is accepted — no sign, no padding,
 * no exponent — and any other PRESENT value fails the whole probe.
 *
 * An ABSENT key is zero read packets. With `-count_packets`, the accepted
 * image's ffprobe prints the key only for a stream it read at least one packet
 * of: in every zero-packet observation of the design record (an fMP4
 * initialization map alone, the first kilobytes of a TS segment before its
 * first audio packet, a TS stream whose every packet was removed) it OMITTED
 * the key and never printed "0". Zero packets can never prove a stream, so
 * reading the omission as zero only lets the proof name the real reason.
 */
function parseReadPacketCount(value: unknown): number | null {
  if (value === undefined) return 0;
  if (typeof value !== "string") return null;
  if (!/^(0|[1-9][0-9]{0,9})$/.test(value)) return null;
  return Number(value);
}

/**
 * The absolute, operator-controlled ffprobe binary.
 *
 * ffprobe is NEVER resolved through `PATH`: a Worker whose `PATH` can be
 * influenced must not thereby choose which program parses untrusted media.
 * It is derived as the SIBLING of the configured absolute FFmpeg binary,
 * which is exactly how the accepted Worker image is laid out —
 * `FFMPEG_PATH=/usr/bin/ffmpeg` and Debian's `ffmpeg` package ships
 * `/usr/bin/ffprobe` next to it (both verified present in the accepted image).
 *
 * Deriving rather than adding a second setting keeps the operator with ONE
 * knob: there is no way to configure an FFmpeg from one place and an ffprobe
 * from another, and no browser, source or job input participates at all.
 *
 * A non-absolute `FFMPEG_PATH` fails closed here. The Worker's own config
 * loader validates the string but does not require absoluteness, so this is
 * the layer that refuses to turn a relative FFmpeg into a `PATH`-relative
 * probe.
 */
export function resolveFfprobePath(ffmpegPath: string = config.ffmpegPath): string {
  const value = ffmpegPath.trim();
  if (!value || !isAbsolute(value)) {
    throw new AppError("PROCESSING_FAILED");
  }
  const directory = dirname(value);
  if (!isAbsolute(directory)) {
    throw new AppError("PROCESSING_FAILED");
  }
  return resolve(directory, "ffprobe");
}

/**
 * Reject anything that is not a plain local filesystem path BEFORE any
 * filesystem work and long before any spawn.
 *
 * Deliberately separate from — and stricter than — `assertLocalMediaPath()` in
 * `ffmpeg.server.ts`, whose semantics existing callers depend on and which is
 * left untouched. This one additionally requires an absolute path, because the
 * split primitive is always given resolved job paths and a relative path there
 * would mean a caller lost track of the work directory.
 */
function assertPlainAbsoluteLocalPath(candidate: string): void {
  const value = candidate.trim();
  if (!value) throw new AppError("PROCESSING_FAILED");
  // A URI scheme ("http:", "file:", "data:", anything) or a protocol-relative
  // "//host/..." reference is not a local path, whatever the filesystem would
  // make of it.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) || value.startsWith("//")) {
    throw new AppError("PROCESSING_FAILED");
  }
  if (value.includes("\0")) throw new AppError("PROCESSING_FAILED");
  if (!isAbsolute(value)) throw new AppError("PROCESSING_FAILED");
}

/**
 * PHYSICAL containment: is `candidate` really inside `workDir` on disk?
 *
 * String-prefix containment is not enough and is the classic way this check is
 * got wrong. Two concrete failures it must survive:
 *
 *   - a sibling directory that merely shares a prefix. With workDir `/tmp/job`,
 *     the path `/tmp/job2/x.mp4` starts with `/tmp/job` as a STRING but is a
 *     different directory. Comparing `path.relative()` segments rejects it.
 *   - a symlink inside the workDir pointing at `/etc/...`. The path text is
 *     impeccable; only resolving the link reveals the escape. Both sides are
 *     therefore `realpath`-resolved before comparison, so the comparison is
 *     between real locations rather than between spellings.
 *
 * `realpath` of the workDir matters independently: on macOS `/tmp` is itself a
 * symlink to `/private/tmp`, so resolving only one side would reject perfectly
 * legitimate paths.
 */
async function resolveContainedRealPath(workDir: string, candidate: string): Promise<string> {
  assertPlainAbsoluteLocalPath(workDir);
  assertPlainAbsoluteLocalPath(candidate);

  let workDirReal: string;
  let candidateReal: string;
  try {
    workDirReal = await realpath(resolve(workDir));
    candidateReal = await realpath(resolve(candidate));
  } catch {
    // A path that cannot be resolved cannot be proven contained.
    throw new AppError("PROCESSING_FAILED");
  }

  const rel = relative(workDirReal, candidateReal);
  // "" means the candidate IS the work directory; a ".." segment or an
  // absolute result means it lies outside it.
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new AppError("PROCESSING_FAILED");
  }
  return candidateReal;
}

/**
 * A local media file this primitive is willing to touch: physically inside the
 * work directory, and a REGULAR file.
 *
 * `lstat` (not `stat`) is used for the file-type check so the check describes
 * the entry that was named rather than whatever it points at. A symlink is
 * refused outright — stricter than merely refusing an ESCAPING symlink, and
 * cheaper to reason about: every path this primitive handles is one the job
 * itself wrote. Directories, FIFOs, devices and sockets are refused for the
 * same reason: FFmpeg would happily block forever on a FIFO.
 */
export async function assertContainedRegularFile(
  workDir: string,
  candidate: string,
): Promise<string> {
  const real = await resolveContainedRealPath(workDir, candidate);
  let entry;
  try {
    // The NAMED entry, not its resolution: `lstat(real)` would describe the
    // symlink's TARGET and wave every in-directory symlink through. Ancestor
    // symlinks are deliberately not refused here (macOS `/tmp` is one); the
    // realpath comparison above is what keeps those physically contained.
    entry = await lstat(resolve(candidate));
  } catch {
    throw new AppError("PROCESSING_FAILED");
  }
  if (!entry.isFile()) throw new AppError("PROCESSING_FAILED");
  return real;
}

/**
 * The REAL path of the work directory, which must exist and be a directory.
 *
 * Resolved once by the merge primitive so the fixed output name is joined onto
 * the same real location every containment check compares against. Without
 * this, a workDir reached through a symlink (macOS `/tmp`) would produce an
 * output path that its own containment check then rejects.
 */
export async function assertWorkDirRealPath(workDir: string): Promise<string> {
  assertPlainAbsoluteLocalPath(workDir);
  let real: string;
  try {
    real = await realpath(resolve(workDir));
  } catch {
    throw new AppError("PROCESSING_FAILED");
  }
  let entry;
  try {
    entry = await lstat(real);
  } catch {
    throw new AppError("PROCESSING_FAILED");
  }
  if (!entry.isDirectory()) throw new AppError("PROCESSING_FAILED");
  return real;
}

/** Byte size of an already-validated regular file. */
export async function regularFileSize(path: string): Promise<number> {
  try {
    const info = await stat(path);
    if (!info.isFile()) throw new AppError("PROCESSING_FAILED");
    return info.size;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("PROCESSING_FAILED");
  }
}

/**
 * Normalize an ffprobe `format_name` into an approved family, or `null`.
 *
 * Exact token parsing, never substring matching: `"mp4"` alone, `"webm"`
 * alone, `"matroska,webm,evil"` and `"mov,,mp4"` are all rejected, because
 * none of them is a sequence the pinned runtime actually produces. Accepting a
 * string merely for CONTAINING a convenient token would let an unrelated
 * demuxer's alias group through.
 */
export function normalizeProbeFormatFamily(formatName: string): LocalMediaFamily | null {
  const tokens = formatName.split(",");
  if (tokens.length === 0) return null;
  // Every token must be a bare lowercase alphanumeric name. This rejects empty
  // tokens from a malformed list, padding whitespace, and anything exotic.
  if (!tokens.every((token) => /^[a-z0-9]+$/.test(token))) return null;

  for (const family of LOCAL_MEDIA_FAMILIES) {
    const approved = FFPROBE_FORMAT_TOKENS[family];
    if (tokens.length !== approved.length) continue;
    if (tokens.every((token, index) => token === approved[index])) return family;
  }
  return null;
}

/**
 * Parse one ffprobe JSON document into the closed probe result.
 *
 * Exported for direct testing: this is the parser that sees attacker-shaped
 * input, so it is pinned against captured runtime output rather than only
 * exercised through a subprocess.
 */
export function parseProbeDocument(raw: string): LocalMediaProbe {
  return parseProbeDocumentWithFormat(raw).probe;
}

/**
 * The timed variant: the same closed result, plus the container start time,
 * which must be present and valid. Missing, `N/A`, malformed or out-of-bound
 * is `PROCESSING_FAILED` — the split merge cannot synchronize what it cannot
 * time.
 */
export function parseTimedProbeDocument(raw: string): LocalMediaTimedProbe {
  const { probe, startTime } = parseProbeDocumentWithFormat(raw);
  const startTimeUs = parseProbeStartTimeUs(startTime);
  if (startTimeUs === null) throw new AppError("PROCESSING_FAILED");
  return { ...probe, startTimeUs };
}

function parseProbeDocumentWithFormat(raw: string): {
  probe: LocalMediaProbe;
  startTime: unknown;
} {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError("PROCESSING_FAILED");
  }

  const parsed = FfprobeDocumentSchema.safeParse(json);
  if (!parsed.success) throw new AppError("PROCESSING_FAILED");

  const family = normalizeProbeFormatFamily(parsed.data.format.format_name);
  if (family === null) throw new AppError("PROCESSING_FAILED");

  const entries = parsed.data.streams;
  if (entries.length === 0) throw new AppError("PROCESSING_FAILED");

  const streams: LocalMediaStreamKind[] = [];
  for (const entry of entries) {
    // Anything that is not plain video or audio — subtitle, data, attachment,
    // an unknown future kind — makes the file unsupported rather than merely
    // uninteresting. Dropping such a stream silently would let a file claim a
    // shape it does not have.
    if (entry.codec_type !== "video" && entry.codec_type !== "audio") {
      throw new AppError("PROCESSING_FAILED");
    }
    streams.push(entry.codec_type);
  }
  return { probe: { family, streams }, startTime: parsed.data.format.start_time };
}

/**
 * The packet-counted document: the shape fields plus `nb_read_packets` and
 * `height` per stream. Not `.strict()`, for the reason given on
 * `FfprobeDocumentSchema`; only these fields are ever read.
 */
const FfprobeCountedDocumentSchema = z.object({
  format: z.object({ format_name: z.string() }),
  streams: z
    .array(
      z.object({
        codec_type: z.string(),
        nb_read_packets: z.unknown().optional(),
        height: z.unknown().optional(),
      }),
    )
    .max(MAX_PROBE_STREAMS),
});

/**
 * Parse one packet-counted ffprobe document into the closed result.
 *
 * Exported for direct testing, like `parseProbeDocument`: it sees
 * attacker-shaped input. The family and stream-kind rules are exactly the
 * shape parser's — an unapproved family, no streams, or any stream that is not
 * plain video or audio fails the whole probe — and a stream's read-packet
 * count, when present, must be valid. An absent count is how ffprobe prints
 * zero (see `parseReadPacketCount`), and zero packets prove nothing about a
 * stream.
 */
export function parsePacketProbeDocument(raw: string): LocalMediaPacketProbe {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError("PROCESSING_FAILED");
  }
  const parsed = FfprobeCountedDocumentSchema.safeParse(json);
  if (!parsed.success) throw new AppError("PROCESSING_FAILED");

  const family = normalizeProbeFormatFamily(parsed.data.format.format_name);
  if (family === null) throw new AppError("PROCESSING_FAILED");

  const entries = parsed.data.streams;
  if (entries.length === 0) throw new AppError("PROCESSING_FAILED");

  const streams: LocalMediaCountedStream[] = [];
  for (const entry of entries) {
    if (entry.codec_type !== "video" && entry.codec_type !== "audio") {
      throw new AppError("PROCESSING_FAILED");
    }
    const packets = parseReadPacketCount(entry.nb_read_packets);
    if (packets === null) throw new AppError("PROCESSING_FAILED");
    streams.push(
      Object.freeze({
        kind: entry.codec_type,
        packets,
        height: entry.codec_type === "video" ? probeStreamHeight(entry.height) : null,
      }),
    );
  }
  return Object.freeze({ family, streams: Object.freeze(streams) });
}

/** The output-facts document: the shape fields plus `format.duration` and stream `height`. */
const FfprobeOutputDocumentSchema = z.object({
  format: z.object({ format_name: z.string(), duration: z.unknown().optional() }),
  streams: z
    .array(z.object({ codec_type: z.string(), height: z.unknown().optional() }))
    .max(MAX_PROBE_STREAMS),
});

/**
 * Parse one output-facts document. The shape half is exactly
 * `parseProbeDocument`'s, so it fails in exactly the same cases; the two facts
 * are then read, and each is `null` rather than a failure when it is missing or
 * malformed — the caller decides what an unestablished fact means.
 *
 * `videoHeight` is read only when there is exactly ONE video stream. With any
 * other count it is `null`; the shape check refuses such a file anyway.
 */
export function parseOutputProbeDocument(raw: string): LocalMediaOutputProbe {
  const probe = parseProbeDocument(raw);
  // `parseProbeDocument` already proved `raw` is JSON of an accepted shape.
  const parsed = FfprobeOutputDocumentSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new AppError("PROCESSING_FAILED");
  const video = parsed.data.streams.filter((s) => s.codec_type === "video");
  return Object.freeze({
    ...probe,
    videoHeight: video.length === 1 ? probeStreamHeight(video[0]!.height) : null,
    durationUs: parseProbeDurationUs(parsed.data.format.duration),
  });
}

/**
 * The exact ffprobe argv. Pure and exported so an argv-policy test can pin
 * every security-relevant flag independently of any subprocess.
 */
export function buildProbeArgs(opts: {
  family: LocalMediaFamily;
  inputPath: string;
  /**
   * SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001: also request
   * `format.start_time`, for the split merge's timed input probes only. Every
   * other probe's argv is unchanged, token for token.
   */
  startTime?: boolean;
}): string[] {
  return [
    // Diagnostics only; a successful probe prints nothing on stderr.
    "-v",
    "error",
    // Local file access ONLY. Verified in the pinned runtime: an http input
    // under this whitelist fails with "Protocol 'http' not on whitelist
    // 'file'!" before any DNS or TCP work, whereas the same input WITHOUT it
    // proceeds to hostname resolution. Path validation alone would not stop a
    // crafted container from referencing a remote resource.
    "-protocol_whitelist",
    "file",
    // Explicit demuxer: never auto-detect an arbitrary format here.
    "-f",
    FFPROBE_INPUT_FORMAT[opts.family],
    "-print_format",
    "json",
    // EXACTLY the fields this primitive needs: the two shape fields, plus the
    // container start time when the caller is the split merge's timed probe.
    // No tags, no titles, no comments, no source URLs, no codec names, no
    // durations.
    "-show_entries",
    opts.startTime === true
      ? "format=format_name,start_time:stream=codec_type"
      : "format=format_name:stream=codec_type",
    "-i",
    opts.inputPath,
  ];
}

/**
 * `probeLocalMedia`'s options: the shared local-probe options, plus
 * (VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001)
 * `outputFacts`, which opts THIS one execution into the output-facts
 * projection (`buildOutputProbeArgs` / `parseOutputProbeDocument`). Absent or
 * `false`, the probe is exactly the shape probe it always was — the same argv,
 * the same parse, the same failure modes.
 */
export type LocalShapeProbeOptions = LocalProbeOptions & { readonly outputFacts?: boolean };

/**
 * Probe ONE already-local file.
 *
 * The caller states which family it expects, because the expected family
 * chooses the explicit demuxer. The returned family is checked again by the
 * caller: the demuxer refuses cross-family input at the FFmpeg layer, and the
 * normalized `format_name` refuses it again at the application layer.
 *
 * With `outputFacts: true` the same single execution also reports the video
 * height and container duration (`LocalMediaOutputProbe`); see
 * `LocalShapeProbeOptions`.
 */
export function probeLocalMedia(
  opts: LocalProbeOptions & { readonly outputFacts: true },
): Promise<LocalMediaOutputProbe>;
export function probeLocalMedia(opts: LocalShapeProbeOptions): Promise<LocalMediaProbe>;
export async function probeLocalMedia(opts: LocalShapeProbeOptions): Promise<LocalMediaProbe> {
  if (opts.outputFacts === true) {
    return parseOutputProbeDocument(
      await runLocalProbe(opts, (inputPath) => buildOutputProbeArgs({ family: opts.family, inputPath })),
    );
  }
  return parseProbeDocument(
    await runLocalProbe(opts, (inputPath) =>
      buildProbeArgs({ family: opts.family, inputPath, startTime: false }),
    ),
  );
}

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * packet-counted argv. The security-relevant prefix is token for token the
 * shape probe's — `-v error`, `-protocol_whitelist file`, the explicit demuxer —
 * with `-count_packets` added and the entries widened by exactly
 * `nb_read_packets` and `height`. Pure and exported so it can be pinned.
 *
 * `-count_packets` makes ffprobe READ the input's packets rather than stop at
 * the stream table, which is the whole point: it is the read count, not a
 * declaration, that this probe reports.
 */
export function buildPacketProbeArgs(opts: { family: LocalMediaFamily; inputPath: string }): string[] {
  return [
    "-v",
    "error",
    "-protocol_whitelist",
    "file",
    "-f",
    FFPROBE_INPUT_FORMAT[opts.family],
    "-count_packets",
    "-print_format",
    "json",
    "-show_entries",
    "format=format_name:stream=codec_type,nb_read_packets,height",
    "-i",
    opts.inputPath,
  ];
}

/**
 * The output-facts argv: the shape probe's, with the entries widened by exactly
 * `format.duration` and stream `height`. Pure and exported so it can be pinned.
 */
export function buildOutputProbeArgs(opts: { family: LocalMediaFamily; inputPath: string }): string[] {
  return [
    "-v",
    "error",
    "-protocol_whitelist",
    "file",
    "-f",
    FFPROBE_INPUT_FORMAT[opts.family],
    "-print_format",
    "json",
    "-show_entries",
    "format=format_name,duration:stream=codec_type,height",
    "-i",
    opts.inputPath,
  ];
}

/**
 * Probe ONE already-local file with `-count_packets` (see
 * `buildPacketProbeArgs`). The same containment, regular-file, timeout,
 * cancellation and bounded-output rules as `probeLocalMedia`, because it is the
 * same single execution path.
 *
 * Unlike the other entry points it CLASSIFIES its local faults
 * (VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001, F2): a failure that
 * produced no verdict about the media is thrown as a `LocalProbeFault`, so its
 * one caller — the first-resource proof — can never read a missing executable,
 * a failed start or an unusable scratch file as media that refused to probe.
 * Its other failures are unchanged: the cancellation and timeout errors, and a
 * plain `PROCESSING_FAILED` when ffprobe ran and refused the input, when its
 * output overflowed a ceiling, or when the document it printed is refused.
 */
export async function probeLocalMediaWithPacketCounts(
  opts: LocalProbeOptions,
): Promise<LocalMediaPacketProbe> {
  return parsePacketProbeDocument(
    await runLocalProbe(
      opts,
      (inputPath) => buildPacketProbeArgs({ family: opts.family, inputPath }),
      "classified",
    ),
  );
}

/**
 * Probe ONE already-local split-merge input: the same single, bounded,
 * whitelisted, explicit-demuxer ffprobe execution as `probeLocalMedia`, with
 * `format.start_time` added to the requested entries.
 *
 * Fails closed with `PROCESSING_FAILED` when the start time is missing or not
 * a valid value. Used by the split merge for its two INPUTS only.
 */
export async function probeLocalMediaWithStartTime(
  opts: LocalProbeOptions,
): Promise<LocalMediaTimedProbe> {
  return parseTimedProbeDocument(
    await runLocalProbe(opts, (inputPath) =>
      buildProbeArgs({ family: opts.family, inputPath, startTime: true }),
    ),
  );
}

export type LocalProbeOptions = {
  inputPath: string;
  workDir: string;
  family: LocalMediaFamily;
  timeoutMs: number;
  signal?: AbortSignal;
};

/**
 * Why a local probe produced NO VERDICT about the media
 * (VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001, F2). A closed
 * vocabulary:
 *
 *   executable  the ffprobe executable could not be resolved from the
 *               configured FFmpeg path;
 *   spawn       the process could not be started (the executable is missing
 *               or not executable, a process or descriptor limit, unpiped
 *               stdio);
 *   filesystem  the input could not be confirmed as a regular file inside the
 *               work directory;
 *   terminated  the process ended on a signal this Worker did not send;
 *   internal    the probe was asked for something invalid.
 */
export type LocalProbeFaultKind = "executable" | "spawn" | "filesystem" | "terminated" | "internal";

/**
 * A local probe fault: `PROCESSING_FAILED` with the fallback message, so any
 * caller that only reads the code sees exactly the error it always saw. It
 * carries the closed `kind` and nothing else — no path, no subprocess output,
 * no operating-system message. Only `probeLocalMediaWithPacketCounts` throws
 * it; every other entry point keeps throwing what it always threw.
 */
export class LocalProbeFault extends AppError {
  readonly kind: LocalProbeFaultKind;

  constructor(kind: LocalProbeFaultKind) {
    super("PROCESSING_FAILED");
    this.name = "LocalProbeFault";
    this.kind = kind;
  }
}

/**
 * The one ffprobe execution every probe entry point shares. Returns its stdout.
 *
 * `argsFor` receives the CONTAINED, real input path — never the caller's
 * spelling — and returns the entry point's own fixed argv.
 *
 * `faults` is `"plain"` for every entry point but the packet probe, and then
 * each failure is thrown exactly as before this option existed — the same
 * error objects, in the same cases. With `"classified"`, a failure that
 * produced no verdict about the media is thrown as a `LocalProbeFault` instead
 * (see `LocalProbeFaultKind`); cancellation, the timeout, an output ceiling and
 * ffprobe's own refusal of the input are unchanged.
 */
async function runLocalProbe(
  opts: LocalProbeOptions,
  argsFor: (inputPath: string) => string[],
  faults: "plain" | "classified" = "plain",
): Promise<string> {
  const classified = faults === "classified";
  // An already-cancelled caller gets no subprocess at all.
  if (opts.signal?.aborted) {
    throw new AppError("PROCESSING_FAILED", "Download was cancelled.");
  }
  if (!Number.isSafeInteger(opts.timeoutMs) || opts.timeoutMs <= 0) {
    throw classified ? new LocalProbeFault("internal") : new AppError("PROCESSING_FAILED");
  }
  // Closed at compile time, re-checked at runtime: the family chooses the
  // demuxer, and an unmapped value must never become an `undefined` argv slot.
  if (!(LOCAL_MEDIA_FAMILIES as readonly string[]).includes(opts.family)) {
    throw classified ? new LocalProbeFault("internal") : new AppError("PROCESSING_FAILED");
  }

  let ffprobePath: string;
  try {
    ffprobePath = resolveFfprobePath();
  } catch (err) {
    if (classified) throw new LocalProbeFault("executable");
    throw err;
  }
  let inputPath: string;
  try {
    inputPath = await assertContainedRegularFile(opts.workDir, opts.inputPath);
  } catch (err) {
    if (classified) throw new LocalProbeFault("filesystem");
    throw err;
  }

  let result: RunResult;
  try {
    result = await runProcess({
      command: ffprobePath,
      args: argsFor(inputPath),
      timeoutMs: opts.timeoutMs,
      cwd: opts.workDir,
      signal: opts.signal,
      maxStdoutBytes: PROBE_MAX_STDOUT_BYTES,
      maxStderrBytes: PROBE_MAX_STDERR_BYTES,
    });
  } catch (err) {
    // The runner's own rejections are AppErrors and keep their meaning: the
    // timeout, cancellation, and an output ceiling. Anything else is the
    // process failing to start — the runner's `error` event, or an exception
    // from the spawn itself — so the probe never ran.
    if (classified && !(err instanceof AppError)) throw new LocalProbeFault("spawn");
    throw err;
  }

  // Verified in the pinned runtime: ffprobe exits 1 both for a blocked
  // protocol and for a file the explicit demuxer refuses, while still printing
  // an empty `{}` document on stdout. Gating on the exit code first means that
  // empty document is never even offered to the parser.
  //
  // A `null` code is an exit on a signal. The runner's own kills (timeout,
  // cancellation, ceilings) reject above, so this signal came from elsewhere —
  // the kernel or an operator — and the probe reached no verdict.
  if (result.code !== 0) {
    if (classified && result.code === null) throw new LocalProbeFault("terminated");
    throw new AppError("PROCESSING_FAILED");
  }

  return result.stdout;
}

/**
 * Does a probe result have EXACTLY the expected shape?
 *
 * Ambiguity is rejected rather than resolved. A file with two video streams,
 * or a "video-only" half that turns out to be muxed, is not merely awkward to
 * map — it means the file is not what the plan said it was, and picking the
 * first convenient stream would substitute media the user never asked for.
 */
export function hasExactStreamShape(
  probe: LocalMediaProbe,
  expected: { family: LocalMediaFamily; video: number; audio: number },
): boolean {
  if (probe.family !== expected.family) return false;
  const video = probe.streams.filter((kind) => kind === "video").length;
  const audio = probe.streams.filter((kind) => kind === "audio").length;
  return (
    video === expected.video &&
    audio === expected.audio &&
    probe.streams.length === expected.video + expected.audio
  );
}
