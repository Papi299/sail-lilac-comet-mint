import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { AppError } from "../../lib/errors.ts";
import { setPinnedRequestFactoryForTests, setSafeHttpTestHooks } from "../../lib/security/safe-http.server.ts";
import { resolveFfprobePath, type LocalMediaOutputProbe } from "../../services/processing/ffprobe.server.ts";
import { setProcessRunnerTestHooks, type SpawnImpl } from "../../services/processing/process-runner.server.ts";
import { deriveExecutionPlan } from "../execution/format-plan.ts";
import {
  createProofSlotGate,
  proveMuxedHlsAudio,
  type MuxedAudioProofPolicy,
  type MuxedAudioProofResult,
  type ProofSlotGate,
} from "../hls/hls-muxed-audio-proof.server.ts";
import { assertClearHlsOutputRequirement } from "../hls/hls-processing.server.ts";
import { analyzeGenericMediaInternal, type GenericAnalysisDeps } from "./ytdlp-analysis.server.ts";

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * design record's 36 feasibility cases (C01–C35 and C08b) and its
 * proof-lifetime scenarios (S1–S8), PORTED from its laboratory to the
 * implementation. The design record is
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-DESIGN-001 (its
 * `kit/make-site.mjs`, `kit/lab-matrix.mjs`, `kit/lab-scenarios.mjs` and its
 * `evidence/`).
 *
 * REAL here: generic analysis, ownership and placement, the planner with its
 * transient-aware refusals (G1), the bounded proof, HLS-2's preflight and
 * HLS-1's parser, the safe-HTTP client — its URL policy, DNS-answer check,
 * redirect ceiling and SOCKET timeouts — over a real loopback HTTP origin
 * reached through the pinned-request seam, and the packet probe's containment,
 * argv, bounded output and parser.
 *
 * SCRIPTED here, and only here:
 *   - yt-dlp's `-J` document. Its rows have exactly the fields and values the
 *     pinned runtime produced for these masters in the design laboratory (its
 *     `evidence/F-failbefore/failbefore.json` records them);
 *   - the ffprobe BINARY. The model below replays, for each synthetic file and
 *     each byte length the proof reads, the read-packet counts the accepted
 *     image's ffprobe REPORTED for the real synthetic media at that length
 *     (`evidence/P-prefix/prefix.json`, sha256 ea69995e0f379dcf…, and
 *     `evidence/P-prefix/emptyaudio.json`, sha256 f4b616042f386c11…, both
 *     listed in that record's SHA256SUMS), prints them the way that ffprobe
 *     does — a stream it read no packet of carries NO `nb_read_packets` — and
 *     exits 1 where it exited 1. A length between two observations reads as
 *     the lower one, which can only hide packets, never invent them.
 *
 * The laboratory half — the real yt-dlp, the real ffprobe and the real
 * HLS-2/3/4 chain on the real synthetic media inside the accepted image — is
 * the implementation record's `kit/lab/`; this file is the part that lives in
 * the repository. Timings the design ran at full scale (a 12 s stall against
 * the 10 s candidate bound) run here against a NARROWED bound (the policy seam
 * only narrows), with the same ordering.
 */

const MIB = 1024 * 1024;
const HOST = "media.example";
const PUBLIC_ADDRESS = "8.8.8.8";
const PRIVATE_HOST = "private.example";
const PAGE = "https://example.com/watch/feasibility";
const LIMITS = Object.freeze({ analysisTimeoutSeconds: 45, maxVideoDurationSeconds: 7200, maxFileSizeBytes: 4 * 1024 ** 3 });

// ── The synthetic media and what the accepted image's ffprobe reported ───────

type Kind = "video" | "audio";
type Observation = readonly [bytesRead: number, packets: readonly number[]];
type MediaSpec = {
  readonly family: "mpegts" | "iso-bmff" | "webm";
  readonly bytes: number;
  readonly kinds: readonly Kind[];
  readonly height: number | null;
  /** [bytes read, read packets per stream], ascending, as ffprobe reported them. */
  readonly observed: readonly Observation[];
  /** MPEG-TS: no PAT/PMT within the first this-many bytes (ffprobe exited 1 below it). */
  readonly tablesAfter?: number;
  /** fMP4 initialization map: the counts belong to `init + fragment`, keyed by fragment length. */
  readonly fragment?: { readonly bytes: number; readonly observed: readonly Observation[] };
  /** An entry derived from a captured one rather than captured itself (named in the README of the record). */
  readonly derived?: string;
};

const MEDIA: Readonly<Record<string, MediaSpec>> = {
  "media/ts-av/1080/seg0.ts": {
    family: "mpegts", bytes: 1_388_568, kinds: ["video", "audio"], height: 1080,
    observed: [[65_536, [2, 0]], [131_072, [5, 0]], [262_144, [10, 17]], [524_288, [20, 33]], [1_048_576, [39, 65]], [1_388_568, [50, 95]]],
  },
  "media/ts-av/1080b/seg0.ts": {
    family: "mpegts", bytes: 2_564_508, kinds: ["video", "audio"], height: 1080,
    observed: [[131_072, [3, 0]], [262_144, [6, 0]], [524_288, [11, 17]], [1_048_576, [22, 33]], [2_097_152, [42, 65]], [2_564_508, [50, 95]]],
  },
  "media/big/1080/seg0.ts": {
    family: "mpegts", bytes: 2_371_244, kinds: ["video", "audio"], height: 1080,
    observed: [[262_144, [6, 0]], [524_288, [11, 17]], [1_048_576, [23, 33]], [2_097_152, [45, 81]], [2_371_244, [50, 95]]],
  },
  "media/ts-av/720/seg0.ts": {
    family: "mpegts", bytes: 669_280, kinds: ["video", "audio"], height: 720,
    observed: [[32_768, [2, 0]], [65_536, [5, 0]], [131_072, [10, 17]], [262_144, [20, 33]], [524_288, [40, 65]], [669_280, [50, 95]]],
  },
  "media/ts-av/480/seg0.ts": {
    family: "mpegts", bytes: 340_656, kinds: ["video", "audio"], height: 480,
    observed: [[32_768, [5, 0]], [65_536, [10, 17]], [131_072, [20, 33]], [262_144, [39, 65]], [340_656, [50, 95]]],
  },
  "media/ts-av/360/seg0.ts": {
    family: "mpegts", bytes: 205_108, kinds: ["video", "audio"], height: 360,
    observed: [[32_768, [9, 0]], [65_536, [17, 17]], [131_072, [33, 49]], [205_108, [50, 95]]],
  },
  "media/ts-v/1080/seg0.ts": {
    family: "mpegts", bytes: 1_371_084, kinds: ["video"], height: 1080,
    observed: [[524_288, [21]], [1_048_576, [40]], [1_371_084, [50]]],
  },
  "media/ts-a/1080/seg0.ts": {
    family: "mpegts", bytes: 17_860, kinds: ["audio"], height: null,
    observed: [[16_384, [87]], [17_860, [94]]],
  },
  "media/ts-a2/1080/seg0.ts": {
    family: "mpegts", bytes: 1_406_052, kinds: ["video", "audio", "audio"], height: 1080,
    observed: [[524_288, [20, 33, 33]], [1_048_576, [39, 65, 65]], [1_406_052, [50, 95, 95]]],
  },
  // Audio declared in the PMT, every audio packet removed (design `kit/make-emptyaudio.mjs`).
  "media/ts-emptyaudio/1080/seg0.ts": {
    family: "mpegts", bytes: 1_388_568, kinds: ["video", "audio"], height: 1080,
    observed: [[1_048_576, [39, 0]], [1_388_568, [50, 0]]],
    derived: "the whole-segment row: video as ts-av/1080's whole segment, audio as the captured 1 MiB row",
  },
  "media/ts-emptyaudio/480/seg0.ts": {
    family: "mpegts", bytes: 340_656, kinds: ["video", "audio"], height: 480,
    observed: [[340_656, [50, 0]]],
    derived: "video as ts-av/480's whole segment, audio absent as captured for the 1080p emptied segment",
  },
  // 1,100 KiB of MPEG-TS null packets ahead of ts-av/1080's first segment.
  "site/neg/nopmt.ts": {
    family: "mpegts", bytes: 2_515_064, kinds: ["video", "audio"], height: 1080, observed: [], tablesAfter: 1_126_496,
  },
  "media/webm/1080/seg0.webm": { family: "webm", bytes: 261_095, kinds: ["video", "audio"], height: 1080, observed: [] },
  "media/p/low.mp4": { family: "iso-bmff", bytes: 409_264, kinds: ["video", "audio"], height: 360, observed: [] },
  "media/fmp4-av/1080/init.mp4": {
    family: "iso-bmff", bytes: 1_337, kinds: ["video", "audio"], height: 1080, observed: [],
    fragment: { bytes: 1_352_111, observed: [[1_048_576, [26, 0]], [1_352_111, [50, 95]]] },
  },
  "media/fmp4-v/1080/init.mp4": {
    family: "iso-bmff", bytes: 810, kinds: ["video"], height: 1080, observed: [],
    fragment: { bytes: 1_335_545, observed: [[1_048_576, [41]], [1_335_545, [50]]] },
  },
  "media/fmp4-a/aud/init.mp4": {
    family: "iso-bmff", bytes: 765, kinds: ["audio"], height: null, observed: [],
    fragment: { bytes: 16_439, observed: [[16_384, [94]], [16_439, [94]]] },
  },
};

/** Second media files, which the proof must never request. */
const NEVER_REQUESTED_BYTES = 4096;
const FRAGMENTS: Readonly<Record<string, string>> = {
  "media/fmp4-av/1080/seg0.m4s": "media/fmp4-av/1080/init.mp4",
  "media/fmp4-v/1080/seg0.m4s": "media/fmp4-v/1080/init.mp4",
  "media/fmp4-a/aud/seg0.m4s": "media/fmp4-a/aud/init.mp4",
};

const MARK = "VFMEDIA ";

/** A synthetic file: a marker naming its MEDIA key, then filler, at the real size. */
function syntheticFile(key: string, bytes: number): Buffer {
  const out = Buffer.alloc(bytes, 0);
  out.write(`${MARK}${key}\n`, 0, "latin1");
  return out;
}

const fileCache = new Map<string, Buffer>();
function mediaFile(path: string): Buffer | null {
  const cached = fileCache.get(path);
  if (cached !== undefined) return cached;
  let made: Buffer | null = null;
  if (MEDIA[path] !== undefined) made = syntheticFile(path, MEDIA[path]!.bytes);
  else if (FRAGMENTS[path] !== undefined) made = syntheticFile(path, MEDIA[FRAGMENTS[path]!]!.fragment!.bytes);
  else if (/^media\/.+\/seg1\.(ts|m4s|webm)$/.test(path)) made = syntheticFile(path, NEVER_REQUESTED_BYTES);
  if (made !== null) fileCache.set(path, made);
  return made;
}

/** The counts at the largest observed length not above `n`; zero below every observation. */
function countsAt(observed: readonly Observation[], kinds: readonly Kind[], n: number): readonly number[] {
  let counts: readonly number[] = kinds.map(() => 0);
  for (const [bytes, packets] of observed) if (bytes <= n) counts = packets;
  return counts;
}

const DEMUXER_FAMILY: Readonly<Record<string, string>> = { mpegts: "mpegts", mov: "iso-bmff", matroska: "webm" };
const FORMAT_NAME: Readonly<Record<string, string>> = { mpegts: "mpegts", "iso-bmff": "mov,mp4,m4a,3gp,3g2,mj2" };
const REFUSED = { code: 1, stdout: "", stderr: "Invalid data found when processing input\n" } as const;

/**
 * The ffprobe model: one execution of the packet argv on one scratch file.
 * Throws (a test failure) on anything the real binary was never observed on.
 */
function ffprobeModel(args: readonly string[], cwd: string): { code: number; stdout: string; stderr: string } {
  assert.ok(args.includes("-count_packets"), "the proof probes with -count_packets");
  assert.equal(args[args.indexOf("-show_entries") + 1], "format=format_name:stream=codec_type,nb_read_packets,height");
  assert.equal(args[args.indexOf("-protocol_whitelist") + 1], "file");
  const demuxer = args[args.indexOf("-f") + 1]!;
  const input = resolve(cwd, args[args.indexOf("-i") + 1]!);
  const data = readFileSync(input);
  const head = data.subarray(0, 256).toString("latin1");
  assert.ok(head.startsWith(MARK), "the scratch file starts with a synthetic file the origin served");
  const key = head.slice(MARK.length, head.indexOf("\n"));
  const spec = MEDIA[key];
  assert.ok(spec !== undefined, `no observation for ${key}`);
  if (DEMUXER_FAMILY[demuxer] !== spec.family) return REFUSED;
  if (spec.tablesAfter !== undefined && data.length <= spec.tablesAfter) return REFUSED;

  let counts: readonly number[];
  if (spec.fragment !== undefined) {
    const fragmentBytes = data.length - spec.bytes;
    assert.ok(fragmentBytes > 0, "an fMP4 proof probes the map AND the first fragment");
    const fragmentHead = data.subarray(spec.bytes, spec.bytes + 256).toString("latin1");
    assert.ok(fragmentHead.startsWith(MARK), "the fragment follows the map in the same scratch file");
    counts = countsAt(spec.fragment.observed, spec.kinds, fragmentBytes);
  } else {
    assert.ok(data.length <= spec.bytes, "never more than the resource");
    counts = countsAt(spec.observed, spec.kinds, data.length);
  }
  const streams = spec.kinds.map((kind, i) => {
    const stream: Record<string, unknown> = { codec_type: kind };
    if (kind === "video" && spec.height !== null) stream.height = spec.height;
    if (counts[i]! > 0) stream.nb_read_packets = String(counts[i]);
    return stream;
  });
  const doc = {
    programs: spec.family === "mpegts" ? [{ streams }] : [],
    streams,
    format: { format_name: FORMAT_NAME[spec.family] },
  };
  return { code: 0, stdout: JSON.stringify(doc), stderr: "" };
}

// ── The synthetic origin ─────────────────────────────────────────────────────

let server: http.Server;
let port = 0;
const origin = () => `http://${HOST}:${port}`;
const mutable = new Map<string, string>();
type Served = { path: string; status: number; bytes: number; closedEarly: boolean };
let served: Served[] = [];
const timers = new Set<NodeJS.Timeout>();

const lines = (...l: string[]) => `${l.join("\n")}\n`;
const TS_HEAD = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:2", "#EXT-X-MEDIA-SEQUENCE:0"];
const seg = (uri: string) => ["#EXTINF:2.000000,", uri];
const VOD = (...segments: string[][]) => lines(...TS_HEAD, "#EXT-X-PLAYLIST-TYPE:VOD", ...segments.flat(), "#EXT-X-ENDLIST");
const S0 = "/media/ts-av/1080/seg0.ts";
const S1 = "/media/ts-av/1080/seg1.ts";

/** The media playlists and the design's negative playlists (`kit/make-site.mjs`), on this origin. */
function playlists(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const dir of ["ts-av/1080", "ts-av/1080b", "ts-av/720", "ts-av/480", "ts-av/360", "ts-v/1080", "ts-a/1080", "ts-a2/1080", "ts-emptyaudio/1080", "ts-emptyaudio/480", "big/1080"]) {
    out[`media/${dir}/index.m3u8`] = VOD(seg("seg0.ts"), seg("seg1.ts"));
  }
  for (const dir of ["fmp4-av/1080", "fmp4-v/1080", "fmp4-a/aud"]) {
    out[`media/${dir}/index.m3u8`] = lines(
      "#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-TARGETDURATION:2", "#EXT-X-MEDIA-SEQUENCE:0", "#EXT-X-PLAYLIST-TYPE:VOD",
      "#EXT-X-INDEPENDENT-SEGMENTS", '#EXT-X-MAP:URI="init.mp4"', ...seg("seg0.m4s"), ...seg("seg1.m4s"), "#EXT-X-ENDLIST",
    );
  }
  const neg: Record<string, string> = {
    byterange: lines(...TS_HEAD, "#EXT-X-PLAYLIST-TYPE:VOD", "#EXTINF:2.000000,", "#EXT-X-BYTERANGE:1000000@0", S0, "#EXT-X-ENDLIST"),
    discontinuity: lines(...TS_HEAD, "#EXT-X-PLAYLIST-TYPE:VOD", ...seg(S0), "#EXT-X-DISCONTINUITY", ...seg(S1), "#EXT-X-ENDLIST"),
    encrypted: lines(...TS_HEAD, "#EXT-X-PLAYLIST-TYPE:VOD", '#EXT-X-KEY:METHOD=AES-128,URI="/site/neg/key.bin"', ...seg(S0), "#EXT-X-ENDLIST"),
    "sample-aes": lines(...TS_HEAD, "#EXT-X-PLAYLIST-TYPE:VOD", '#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://synthetic",KEYFORMAT="com.apple.streamingkeydelivery"', ...seg(S0), "#EXT-X-ENDLIST"),
    event: lines(...TS_HEAD, "#EXT-X-PLAYLIST-TYPE:EVENT", ...seg(S0), ...seg(S1)),
    live: lines(...TS_HEAD, ...seg(S0), ...seg(S1)),
    malformed: lines("#EXTM3U", "#EXT-X-TARGETDURATION:two", "#EXTINF:abc,", S0, "#EXT-X-ENDLIST"),
    "unsafe-private": VOD(seg("http://10.0.0.1/seg0.ts")),
    "unsafe-loopback": VOD(seg(`http://127.0.0.1:${port}/media/ts-av/1080/seg0.ts`)),
    "unsafe-file": VOD(seg("file:///etc/passwd")),
    "unsafe-credentials": VOD(seg(`http://user:secret@${HOST}:${port}/media/ts-av/1080/seg0.ts`)),
    "unsafe-rebinding": VOD(seg(`http://${PRIVATE_HOST}:${port}/media/ts-av/1080/seg0.ts`)),
    "mp4-unfragmented": VOD(seg("/media/p/low.mp4")),
    "webm-segments": VOD(seg("/media/webm/1080/seg0.webm"), seg("/media/webm/1080/seg1.webm")),
    "big-first-segment": VOD(seg("/media/big/1080/seg0.ts"), seg("/media/big/1080/seg1.ts")),
    "no-pmt-prefix": VOD(seg("/site/neg/nopmt.ts")),
    "status-404-first": VOD(seg("/status/404/media/ts-av/1080/seg0.ts"), seg(S1)),
    "slow-segment": VOD(seg(`/slow/${STALL_MS}/media/ts-av/1080/seg0.ts`)),
    "trickle-segment": VOD(seg("/trickle/100/media/ts-av/1080/seg0.ts")),
  };
  {
    const comment = `# synthetic padding ${"x".repeat(1000)}`;
    const pad: string[] = [];
    while (pad.length * (comment.length + 1) < 2 * MIB + 4096) pad.push(comment);
    neg.oversized = lines(...TS_HEAD, "#EXT-X-PLAYLIST-TYPE:VOD", ...pad, ...seg(S0), "#EXT-X-ENDLIST");
  }
  for (const [name, text] of Object.entries(neg)) out[`site/neg/${name}.m3u8`] = text;

  const AV = 'CODECS="avc1.640028,mp4a.40.2"';
  const V_ONLY = 'CODECS="avc1.640028"';
  const master = (...variants: [string, string][]) =>
    lines("#EXTM3U", "#EXT-X-VERSION:3", ...variants.flatMap(([attrs, uri]) => [`#EXT-X-STREAM-INF:${attrs}`, uri]));
  out["site/m/contradictory-absent.m3u8"] = master([`BANDWIDTH=4500000,RESOLUTION=1920x1080,${V_ONLY}`, "/media/ts-av/1080/index.m3u8"]);
  out["site/m/separate.m3u8"] = lines(
    "#EXTM3U", "#EXT-X-VERSION:7",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="main",DEFAULT=YES,AUTOSELECT=YES,URI="/media/fmp4-a/aud/index.m3u8"',
    `#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080,${AV},AUDIO="aud"`, "/media/fmp4-v/1080/index.m3u8",
  );
  out["site/m/ambiguous.m3u8"] = lines(
    "#EXTM3U", "#EXT-X-VERSION:7",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="one",DEFAULT=YES,AUTOSELECT=YES,URI="/media/fmp4-a/aud/index.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="two",DEFAULT=NO,AUTOSELECT=YES,URI="/mutable/amb2/index.m3u8"',
    `#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080,${AV},AUDIO="aud"`, "/media/fmp4-v/1080/index.m3u8",
  );
  out["site/m/group-nocodecs.m3u8"] = lines(
    "#EXTM3U", "#EXT-X-VERSION:7",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="main",DEFAULT=YES,AUTOSELECT=YES,URI="/media/fmp4-a/aud/index.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080,AUDIO="aud"', "/media/fmp4-v/1080/index.m3u8",
  );
  return out;
}

/** The narrowed stall: longer than the narrowed candidate bound, as 12 s is longer than 10 s. */
const STALL_MS = 4_000;
const NARROW: Partial<MuxedAudioProofPolicy> = Object.freeze({ perCandidateTimeoutMs: 1_500 });

let PLAYLISTS: Record<string, string> = {};

function track(fn: () => void, ms: number): NodeJS.Timeout {
  const t = setTimeout(() => {
    timers.delete(t);
    fn();
  }, ms);
  timers.add(t);
  return t;
}

function serveStatic(path: string, res: ServerResponse, rec: Served): void {
  const text = PLAYLISTS[path];
  const body = text !== undefined ? Buffer.from(text) : path === "site/neg/key.bin" ? Buffer.alloc(16, 7) : mediaFile(path);
  if (body === null) {
    rec.status = 404;
    res.writeHead(404, { "content-length": "0" }).end();
    return;
  }
  rec.status = 200;
  rec.bytes = body.length;
  res.writeHead(200, { "content-type": text !== undefined ? "application/vnd.apple.mpegurl" : "application/octet-stream", "content-length": String(body.length) });
  res.end(body);
}

function route(path: string, res: ServerResponse, rec: Served): void {
  let m: RegExpMatchArray | null;
  if ((m = path.match(/^slow\/(\d+)\/(.+)$/)) !== null) {
    const rest = m[2]!;
    track(() => {
      if (!res.destroyed) route(rest, res, rec);
    }, Number(m[1]));
    return;
  }
  if ((m = path.match(/^trickle\/(\d+)\/(.+)$/)) !== null) {
    const body = mediaFile(m[2]!)!;
    const every = Number(m[1]);
    rec.status = 200;
    res.writeHead(200, { "content-type": "application/octet-stream", "content-length": String(body.length) });
    let offset = 0;
    const tick = () => {
      if (res.destroyed) return;
      const next = Math.min(offset + 1024, body.length);
      res.write(body.subarray(offset, next));
      rec.bytes += next - offset;
      offset = next;
      if (offset >= body.length) res.end();
      else track(tick, every);
    };
    tick();
    return;
  }
  if ((m = path.match(/^status\/(\d+)\/(.+)$/)) !== null) {
    rec.status = Number(m[1]);
    res.writeHead(rec.status, { "content-length": "2" }).end("no");
    return;
  }
  if ((m = path.match(/^redirect\/(\d+)\/(.+)$/)) !== null) {
    const n = Number(m[1]);
    rec.status = 302;
    res.writeHead(302, { location: n > 1 ? `/redirect/${n - 1}/${m[2]}` : `/${m[2]}`, "content-length": "0" }).end();
    return;
  }
  if ((m = path.match(/^mutable\/(\w+)\/(.+)$/)) !== null) {
    serveStatic(`media/${mutable.get(m[1]!)}/${m[2]}`, res, rec);
    return;
  }
  serveStatic(path, res, rec);
}

function handle(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://origin.invalid");
  const rec: Served = { path: `${url.pathname}${url.search}`, status: 0, bytes: 0, closedEarly: false };
  served.push(rec);
  res.on("close", () => {
    if (!res.writableFinished) rec.closedEarly = true;
  });
  route(url.pathname.slice(1), res, rec);
}

// ── Transport, subprocesses and scratch ──────────────────────────────────────

const loopbackLookup = (_host: string, options: unknown, callback?: unknown) => {
  const cb = (typeof options === "function" ? options : callback) as (...args: unknown[]) => void;
  if (typeof options === "object" && options !== null && (options as { all?: boolean }).all === true) {
    cb(null, [{ address: "127.0.0.1", family: 4 }]);
  } else {
    cb(null, "127.0.0.1", 4);
  }
};

let lookups: string[] = [];
let refusedConnections = 0;
let probeRuns: { args: string[]; code: number }[] = [];
let modelFailures: string[] = [];
const FFPROBE = resolveFfprobePath();

function installTransport(): void {
  setSafeHttpTestHooks({
    lookup: async (hostname) => {
      lookups.push(hostname);
      if (hostname === HOST) return [{ address: PUBLIC_ADDRESS, family: 4 }];
      if (hostname === PRIVATE_HOST) return [{ address: "10.0.0.5", family: 4 }];
      throw new Error("synthetic resolution failure");
    },
  });
  setPinnedRequestFactoryForTests({
    http: (options, callback) => {
      // Only a request the REAL policy pinned to the synthetic public answer for
      // the one origin may proceed, and then only to the loopback origin.
      let pinned: unknown = null;
      options.lookup(options.hostname as string, {}, ((err: unknown, address: unknown) => {
        if (!err) pinned = address;
      }) as never);
      if (options.hostname !== HOST || Number(options.port) !== port || pinned !== PUBLIC_ADDRESS) {
        refusedConnections += 1;
        throw new Error("the port's transport refused a request not pinned to the synthetic origin");
      }
      return http.request({ ...options, lookup: loopbackLookup as never, family: 4 }, callback);
    },
  });
  const spawnImpl: SpawnImpl = (command, args, options) => {
    const child = new EventEmitter() as EventEmitter & {
      pid?: number;
      stdout: PassThrough;
      stderr: PassThrough;
      kill: () => boolean;
    };
    child.pid = 81_000 + probeRuns.length;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    queueMicrotask(() => {
      let out: { code: number; stdout: string; stderr: string };
      try {
        if (command !== FFPROBE) throw new Error(`unexpected subprocess ${command}`);
        out = ffprobeModel(args, String(options.cwd ?? process.cwd()));
      } catch (err) {
        modelFailures.push(err instanceof Error ? err.message : String(err));
        out = { code: 98, stdout: "", stderr: "model failure\n" };
      }
      probeRuns.push({ args: [...args], code: out.code });
      child.stdout.write(out.stdout);
      child.stderr.write(out.stderr);
      setImmediate(() => child.emit("close", out.code));
    });
    return child as unknown as ChildProcess;
  };
  setProcessRunnerTestHooks({ platform: "linux", spawn: spawnImpl, processKill: () => true });
}

let scratch = "";

/** Across the whole file: every analysis, every proof, and every scratch directory a proof created and removed. */
const tally = { analyses: 0, proofs: 0, scratchCreated: 0, scratchRemoved: 0 };
/** Every per-test scratch root THIS process created (another process's, e.g. a killed run's, is not this file's). */
const roots: string[] = [];

/**
 * Every console line written while any analysis of this file ran. Console
 * capture only — the test runner itself speaks on this child's stdout — with
 * one capture for overlapping analyses (S6, S7), restored when the last ends.
 */
const logged: string[] = [];
let captureDepth = 0;
let savedConsole: Pick<Console, "log" | "info" | "warn" | "error" | "debug"> | null = null;
function startConsoleCapture(): void {
  if (captureDepth++ > 0) return;
  savedConsole = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
  const capture = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
  Object.assign(console, { log: capture, info: capture, warn: capture, error: capture, debug: capture });
}
function stopConsoleCapture(): void {
  if (--captureDepth > 0 || savedConsole === null) return;
  Object.assign(console, savedConsole);
  savedConsole = null;
}

before(async () => {
  server = http.createServer(handle);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  port = (server.address() as AddressInfo).port;
  PLAYLISTS = playlists();
});

after(async () => {
  for (const t of timers) clearTimeout(t);
  server.closeAllConnections();
  await new Promise<void>((done) => server.close(() => done()));
});

beforeEach(() => {
  served = [];
  lookups = [];
  refusedConnections = 0;
  probeRuns = [];
  modelFailures = [];
  mutable.clear();
  mutable.set("m1", "ts-av/1080");
  mutable.set("amb2", "fmp4-a/aud");
  scratch = mkdtempSync(join(tmpdir(), "vf-feasibility-port-"));
  roots.push(scratch);
  installTransport();
});

afterEach(() => {
  setSafeHttpTestHooks(null);
  setPinnedRequestFactoryForTests(null);
  setProcessRunnerTestHooks(null);
  rmSync(scratch, { recursive: true, force: true });
});

// ── yt-dlp rows, as the pinned runtime reported these masters ────────────────

type Codecs = "none" | "av" | "v";
const width = (height: number) => Math.round((height * 16) / 9 / 2) * 2;

function hls(bandwidthK: number, height: number, path: string, codecs: Codecs, master: string, id?: string) {
  return {
    format_id: id ?? `hls-${bandwidthK}`,
    protocol: "m3u8_native",
    ext: "mp4",
    width: width(height),
    height,
    vcodec: codecs === "none" ? null : "avc1.640028",
    acodec: codecs === "none" ? null : codecs === "av" ? "mp4a.40.2" : "none",
    video_ext: "mp4",
    audio_ext: "none",
    url: `${origin()}${path}`,
    manifest_url: `${origin()}${master}`,
  };
}

function audioRendition(name: string, path: string, master: string) {
  return {
    format_id: `hls-aud-${name}`,
    protocol: "m3u8_native",
    ext: "mp4",
    vcodec: "none",
    acodec: null,
    video_ext: "none",
    audio_ext: "mp4",
    url: `${origin()}${path}`,
    manifest_url: `${origin()}${master}`,
  };
}

function progressive(id: "low" | "high", height: number | null) {
  return {
    format_id: id,
    protocol: "http",
    ext: "mp4",
    width: null,
    height,
    vcodec: null,
    acodec: null,
    video_ext: "mp4",
    audio_ext: "none",
    url: `${origin()}/media/p/${id}.mp4`,
  };
}

const LADDER: [number, number, string][] = [
  [800, 360, "/media/ts-av/360/index.m3u8"],
  [1200, 480, "/media/ts-av/480/index.m3u8"],
  [2500, 720, "/media/ts-av/720/index.m3u8"],
  [4500, 1080, "/media/ts-av/1080/index.m3u8"],
  [6500, 1080, "/media/ts-av/1080b/index.m3u8"],
];
const ladder = (codecs: Codecs, master: string) => LADDER.map(([bw, h, p]) => hls(bw, h, p, codecs, master));
const one1080 = (path: string, master = "/site/m/x.m3u8", codecs: Codecs = "none") => [hls(4500, 1080, path, codecs, master)];

function manyVariants() {
  const heights = [2160, 1440, 1080, 720, 480, 360, 240, 144];
  return Array.from({ length: 64 }, (_, i) =>
    hls(100 + i, heights[i % heights.length]!, `/media/ts-av/480/index.m3u8?v=${i}`, "none", "/site/m/many-nocodecs.m3u8", `hls-${100 + i}`),
  );
}

// ── Running one analysis the way the Worker does ─────────────────────────────

type Run = {
  readonly internal: Awaited<ReturnType<typeof analyzeGenericMediaInternal>>;
  readonly proofs: readonly MuxedAudioProofResult[];
  readonly proofCalls: number;
};

async function analyze(
  rows: readonly unknown[],
  opts: {
    readonly policy?: Partial<MuxedAudioProofPolicy>;
    readonly gate?: ProofSlotGate;
    readonly signal?: AbortSignal;
    readonly clock?: () => number;
    readonly onYtdlp?: () => void;
    readonly onProofStart?: () => void;
  } = {},
): Promise<Run> {
  const gate = opts.gate ?? createProofSlotGate(1);
  const proofs: MuxedAudioProofResult[] = [];
  let proofCalls = 0;
  const prover: typeof proveMuxedHlsAudio = async (request) => {
    proofCalls += 1;
    opts.onProofStart?.();
    // Production's own composition: the real preflight, the real safe-HTTP GET
    // and the real packet probe. Only the scratch root and the slot gate are
    // this test's, and the policy may only narrow.
    const results = await proveMuxedHlsAudio({
      ...request,
      deps: { scratchRoot: async () => scratch, gate, ...(opts.policy === undefined ? {} : { policy: opts.policy }) },
    });
    proofs.push(...results);
    return results;
  };
  const deps: GenericAnalysisDeps = {
    limits: LIMITS,
    ffmpegAvailable: true,
    runner: async () => {
      opts.onYtdlp?.();
      return { code: 0, stdout: JSON.stringify({ _type: "video", title: "Synthetic test pattern", duration: 4, formats: rows }), stderr: "" };
    },
    probeRuntime: async () => ({ available: true, version: "2026.08.19", reason: "ok" as const }),
    validateUrl: async (raw: string) => ({ url: raw, hostname: new URL(raw).hostname }),
    proveMuxedHlsAudio: prover,
    ...(opts.signal === undefined ? {} : { signal: opts.signal }),
    ...(opts.clock === undefined ? {} : { clock: opts.clock }),
  };
  let internal: Run["internal"];
  startConsoleCapture();
  try {
    internal = await analyzeGenericMediaInternal(PAGE, deps);
  } finally {
    stopConsoleCapture();
    tally.analyses += 1;
    for (const r of proofs) {
      tally.proofs += 1;
      if (r.accounting.scratchCreated) tally.scratchCreated += 1;
      if (r.accounting.scratchCreated && r.accounting.scratchRemoved) tally.scratchRemoved += 1;
    }
  }
  return { internal, proofs, proofCalls };
}

const pathOf = (url: unknown) => (typeof url === "string" ? `${new URL(url).pathname}${new URL(url).search}` : String(url));

function outcomeOf(result: MuxedAudioProofResult): string {
  const o = result.outcome;
  if (o.status === "proven") return "PROVEN";
  if (o.status === "ineligible") return `INELIGIBLE:${o.reason}${o.playlistRejection === null ? "" : `:${o.playlistRejection}`}`;
  return `${o.status.toUpperCase()}:${o.reason}`;
}

const presetsOf = (run: Run) => run.internal.video.presets.map((p) => `${p.id}=${p.resolution ?? "?"}`);

function planOf(run: Run, id: string): string {
  try {
    const plan = deriveExecutionPlan({ strategy: "yt-dlp", ...run.internal }, id);
    const g = (plan as unknown as { generic: { operation: string; source: Record<string, unknown> } }).generic;
    const s = g.source;
    const source =
      typeof s.playlistUrl === "string"
        ? pathOf(s.playlistUrl)
        : typeof s.videoPlaylistUrl === "string"
          ? `${pathOf(s.videoPlaylistUrl)}+${pathOf(s.audioPlaylistUrl)}`
          : String(s.formatId ?? (s.video as { formatId?: string } | undefined)?.formatId ?? "?");
    return `${g.operation} ${source}`;
  } catch (err) {
    if (err instanceof AppError) return `refused ${err.code}`;
    throw err;
  }
}

function requirementOf(run: Run, id: string): unknown {
  const plan = deriveExecutionPlan({ strategy: "yt-dlp", ...run.internal }, id);
  return (plan as unknown as { generic: { source: { outputRequirement?: unknown } } }).generic.source.outputRequirement;
}

const requested = () => served.map((s) => `${s.status} ${s.path}`);

/** Nothing of any proof outlives it, and the model saw only what the real binary was observed on. */
function assertClean(gate?: ProofSlotGate): void {
  assert.deepEqual(readdirSync(scratch), [], "no proof scratch outlives the analysis");
  if (gate !== undefined) assert.deepEqual(gate.stats(), { active: 0, waiting: 0 }, "the proof slot is free");
  assert.deepEqual(modelFailures, [], "every probe ran on an observed file and length");
  assert.equal(refusedConnections, 0, "no request escaped the pinned origin");
}

// ── The 36 feasibility cases ─────────────────────────────────────────────────

type Case = {
  readonly id: string;
  readonly label: string;
  readonly rows: () => readonly unknown[];
  readonly focus: string;
  /** The proof outcomes, in the offered order; `null` = the proof is never offered. */
  readonly outcomes: readonly string[] | null;
  /** The public presets the design's proposed analysis advertised (`evidence/M-matrix/matrix.json`). */
  readonly presets: readonly string[];
  readonly focusPlan: string;
  readonly bestPlan: string;
  /** Every request the origin served, in order. */
  readonly requests: readonly string[];
  readonly policy?: Partial<MuxedAudioProofPolicy>;
};

const ONLY_1080 = ["preset:best=1080p", "preset:1080=1080p"];
const UNAVAILABLE = "refused FORMAT_UNAVAILABLE";
const ladderRequests = (dirs: string[]) => dirs.flatMap((d) => [`200 /media/${d}/index.m3u8`, `200 /media/${d}/seg0.ts`]);
const negRequests = (name: string, segment?: string) => [`200 /site/neg/${name}.m3u8`, ...(segment === undefined ? [] : [segment])];

const CASES: readonly Case[] = [
  {
    id: "C01", label: "muxed, complete CODECS", rows: () => ladder("av", "/site/m/codecs.m3u8"), focus: "preset:1080",
    outcomes: null, presets: ["preset:best=1080p", "preset:1080=1080p", "preset:720=720p", "preset:480=480p", "preset:360=360p"],
    focusPlan: "clear-hls-remux /media/ts-av/1080b/index.m3u8", bestPlan: "clear-hls-remux /media/ts-av/1080b/index.m3u8", requests: [],
  },
  {
    id: "C02", label: "muxed, audio metadata missing (TS)", rows: () => ladder("none", "/site/m/nocodecs.m3u8"), focus: "preset:1080",
    outcomes: ["PROVEN", "PROVEN", "PROVEN", "PROVEN"],
    presets: ["preset:best=1080p", "preset:1080=1080p", "preset:720=720p", "preset:480=480p", "preset:360=360p"],
    focusPlan: "clear-hls-remux /media/ts-av/1080b/index.m3u8", bestPlan: "clear-hls-remux /media/ts-av/1080b/index.m3u8",
    requests: ladderRequests(["ts-av/1080b", "ts-av/720", "ts-av/480", "ts-av/360"]),
  },
  {
    id: "C03", label: "muxed, audio metadata missing (fMP4)", rows: () => one1080("/media/fmp4-av/1080/index.m3u8"), focus: "preset:1080",
    outcomes: ["PROVEN"], presets: ONLY_1080,
    focusPlan: "clear-hls-remux /media/fmp4-av/1080/index.m3u8", bestPlan: "clear-hls-remux /media/fmp4-av/1080/index.m3u8",
    requests: ["200 /media/fmp4-av/1080/index.m3u8", "200 /media/fmp4-av/1080/init.mp4", "200 /media/fmp4-av/1080/seg0.m4s"],
  },
  {
    id: "C04", label: "video-only media, no CODECS (mixed ladder)",
    rows: () => [hls(2500, 720, "/media/ts-av/720/index.m3u8", "none", "/site/m/v.m3u8"), hls(4500, 1080, "/media/ts-v/1080/index.m3u8", "none", "/site/m/v.m3u8")],
    focus: "preset:1080", outcomes: ["REFUTED:stream_shape_mismatch", "PROVEN"], presets: ["preset:best=720p", "preset:720=720p"],
    focusPlan: UNAVAILABLE, bestPlan: "clear-hls-remux /media/ts-av/720/index.m3u8",
    requests: ladderRequests(["ts-v/1080", "ts-av/720"]),
  },
  {
    id: "C05", label: "audio-only media behind a video variant", rows: () => one1080("/media/ts-a/1080/index.m3u8"), focus: "preset:1080",
    outcomes: ["REFUTED:stream_shape_mismatch"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: ladderRequests(["ts-a/1080"]),
  },
  {
    id: "C06", label: "contradictory: CODECS declare audio, media video-only",
    rows: () => one1080("/media/ts-v/1080/index.m3u8", "/site/m/contradictory-present.m3u8", "av"), focus: "preset:1080",
    outcomes: null, presets: ONLY_1080, focusPlan: "clear-hls-remux /media/ts-v/1080/index.m3u8",
    bestPlan: "clear-hls-remux /media/ts-v/1080/index.m3u8", requests: [],
  },
  {
    id: "C07", label: "contradictory: CODECS declare video-only, media muxed",
    rows: () => one1080("/media/ts-av/1080/index.m3u8", "/site/m/contradictory-absent.m3u8", "v"), focus: "preset:1080",
    outcomes: null, presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: ["200 /site/m/contradictory-absent.m3u8"],
  },
  {
    id: "C08", label: "container declares audio, no audio packets (segment larger than the prefix)",
    rows: () => one1080("/media/ts-emptyaudio/1080/index.m3u8"), focus: "preset:1080",
    outcomes: ["INCONCLUSIVE:packets_not_within_prefix_cap"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: ladderRequests(["ts-emptyaudio/1080"]),
  },
  {
    id: "C08b", label: "container declares audio, no audio packets (whole segment within the prefix)",
    rows: () => [hls(1200, 480, "/media/ts-emptyaudio/480/index.m3u8", "none", "/site/m/e.m3u8")], focus: "preset:480",
    outcomes: ["REFUTED:declared_stream_without_packets"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: ladderRequests(["ts-emptyaudio/480"]),
  },
  {
    id: "C09", label: "one video + two audio streams", rows: () => one1080("/media/ts-a2/1080/index.m3u8"), focus: "preset:1080",
    outcomes: ["REFUTED:stream_shape_mismatch"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: ladderRequests(["ts-a2/1080"]),
  },
  {
    id: "C10", label: "separate audio (valid group, CODECS)",
    rows: () => [
      hls(4500, 1080, "/media/fmp4-v/1080/index.m3u8", "v", "/site/m/separate.m3u8"),
      audioRendition("main", "/media/fmp4-a/aud/index.m3u8", "/site/m/separate.m3u8"),
    ],
    focus: "preset:1080", outcomes: null, presets: ONLY_1080,
    focusPlan: "clear-hls-separate-audio-remux /media/fmp4-v/1080/index.m3u8+/media/fmp4-a/aud/index.m3u8",
    bestPlan: "clear-hls-separate-audio-remux /media/fmp4-v/1080/index.m3u8+/media/fmp4-a/aud/index.m3u8",
    requests: ["200 /site/m/separate.m3u8"],
  },
  {
    id: "C11", label: "audio group without CODECS (separate media)",
    rows: () => [
      hls(4500, 1080, "/media/fmp4-v/1080/index.m3u8", "none", "/site/m/group-nocodecs.m3u8"),
      audioRendition("main", "/media/fmp4-a/aud/index.m3u8", "/site/m/group-nocodecs.m3u8"),
    ],
    focus: "preset:1080", outcomes: ["REFUTED:stream_shape_mismatch"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: ["200 /media/fmp4-v/1080/index.m3u8", "200 /media/fmp4-v/1080/init.mp4", "200 /media/fmp4-v/1080/seg0.m4s"],
  },
  {
    id: "C12", label: "ambiguous audio group (two URI renditions)",
    rows: () => [
      hls(4500, 1080, "/media/fmp4-v/1080/index.m3u8", "v", "/site/m/ambiguous.m3u8"),
      audioRendition("one", "/media/fmp4-a/aud/index.m3u8", "/site/m/ambiguous.m3u8"),
      audioRendition("two", "/mutable/amb2/index.m3u8", "/site/m/ambiguous.m3u8"),
    ],
    focus: "preset:1080", outcomes: null, presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: ["200 /site/m/ambiguous.m3u8"],
  },
  ...(
    [
      ["C13", "byte-range media playlist", "byterange", "byte_range"],
      ["C14", "discontinuity", "discontinuity", "discontinuity"],
      ["C15", "encrypted (AES-128)", "encrypted", "encrypted"],
      ["C16", "encrypted (SAMPLE-AES, key format)", "sample-aes", "encrypted"],
      ["C17", "EVENT playlist", "event", "live_or_event"],
      ["C18", "live playlist (no ENDLIST)", "live", "missing_endlist"],
      ["C19", "malformed media playlist", "malformed", "malformed_tag_value"],
    ] as const
  ).map(([id, label, name, rejection]): Case => ({
    id, label, rows: () => one1080(`/site/neg/${name}.m3u8`), focus: "preset:1080",
    outcomes: [`INELIGIBLE:preflight_playlist_rejected:${rejection}`], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: negRequests(name),
  })),
  {
    id: "C20", label: "oversized media playlist (> 2 MiB)", rows: () => one1080("/site/neg/oversized.m3u8"), focus: "preset:1080",
    outcomes: ["INELIGIBLE:preflight_playlist_too_large"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: negRequests("oversized"),
  },
  {
    id: "C21", label: "slow media playlist (stalls past the candidate bound before headers)",
    rows: () => one1080(`/slow/${STALL_MS}/media/ts-av/1080/index.m3u8`), focus: "preset:1080", policy: NARROW,
    outcomes: ["DEADLINE"], presets: [], focusPlan: "refused TIMEOUT", bestPlan: "refused TIMEOUT",
    requests: [`0 /slow/${STALL_MS}/media/ts-av/1080/index.m3u8`],
  },
  {
    id: "C22", label: "slow first segment (stalls past the candidate bound before headers)",
    rows: () => one1080("/site/neg/slow-segment.m3u8"), focus: "preset:1080", policy: NARROW,
    outcomes: ["DEADLINE"], presets: [], focusPlan: "refused TIMEOUT", bestPlan: "refused TIMEOUT",
    requests: negRequests("slow-segment", `0 /slow/${STALL_MS}/media/ts-av/1080/seg0.ts`),
  },
  {
    id: "C23", label: "trickled first segment (1 KiB / 100 ms)",
    rows: () => one1080("/site/neg/trickle-segment.m3u8"), focus: "preset:1080", policy: NARROW,
    outcomes: ["DEADLINE"], presets: [], focusPlan: "refused TIMEOUT", bestPlan: "refused TIMEOUT",
    requests: negRequests("trickle-segment", "200 /trickle/100/media/ts-av/1080/seg0.ts"),
  },
  {
    id: "C24", label: "first segment HTTP 404", rows: () => one1080("/site/neg/status-404-first.m3u8"), focus: "preset:1080",
    outcomes: ["INCONCLUSIVE:first_resource_http_status"], presets: [], focusPlan: "refused NETWORK_ERROR", bestPlan: "refused NETWORK_ERROR",
    requests: negRequests("status-404-first", "404 /status/404/media/ts-av/1080/seg0.ts"),
  },
  {
    id: "C25", label: "WebM segments behind a TS-style playlist", rows: () => one1080("/site/neg/webm-segments.m3u8"), focus: "preset:1080",
    outcomes: ["REFUTED:probe_refused"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: negRequests("webm-segments", "200 /media/webm/1080/seg0.webm"),
  },
  {
    id: "C26", label: "unfragmented MP4 as a segment", rows: () => one1080("/site/neg/mp4-unfragmented.m3u8"), focus: "preset:1080",
    outcomes: ["REFUTED:probe_refused"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: negRequests("mp4-unfragmented", "200 /media/p/low.mp4"),
  },
  {
    id: "C27", label: "no PAT/PMT within the 1 MiB prefix", rows: () => one1080("/site/neg/no-pmt-prefix.m3u8"), focus: "preset:1080",
    outcomes: ["INCONCLUSIVE:probe_refused_on_truncated_prefix"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: negRequests("no-pmt-prefix", "200 /site/neg/nopmt.ts"),
  },
  {
    id: "C28", label: "large first segment (prefix stop)", rows: () => one1080("/site/neg/big-first-segment.m3u8"), focus: "preset:1080",
    outcomes: ["PROVEN"], presets: ONLY_1080,
    focusPlan: "clear-hls-remux /site/neg/big-first-segment.m3u8", bestPlan: "clear-hls-remux /site/neg/big-first-segment.m3u8",
    requests: negRequests("big-first-segment", "200 /media/big/1080/seg0.ts"),
  },
  ...(
    [
      ["C29", "unsafe segment: private literal address", "unsafe-private"],
      ["C30", "unsafe segment: loopback literal address", "unsafe-loopback"],
      ["C31", "unsafe segment: file: scheme", "unsafe-file"],
      ["C32", "unsafe segment: embedded credentials", "unsafe-credentials"],
    ] as const
  ).map(([id, label, name]): Case => ({
    id, label, rows: () => one1080(`/site/neg/${name}.m3u8`), focus: "preset:1080",
    outcomes: ["INELIGIBLE:preflight_fragment_url_invalid"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: negRequests(name),
  })),
  {
    id: "C33", label: "unsafe segment: public name, private DNS answer", rows: () => one1080("/site/neg/unsafe-rebinding.m3u8"),
    focus: "preset:1080", outcomes: ["INELIGIBLE:first_resource_destination_rejected"], presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: negRequests("unsafe-rebinding"),
  },
  {
    id: "C34", label: "media playlist behind 2 redirects (within ceiling)",
    rows: () => one1080("/redirect/2/media/ts-av/1080/index.m3u8"), focus: "preset:1080", outcomes: ["PROVEN"], presets: ONLY_1080,
    focusPlan: "clear-hls-remux /redirect/2/media/ts-av/1080/index.m3u8", bestPlan: "clear-hls-remux /redirect/2/media/ts-av/1080/index.m3u8",
    requests: ["302 /redirect/2/media/ts-av/1080/index.m3u8", "302 /redirect/1/media/ts-av/1080/index.m3u8", "200 /media/ts-av/1080/index.m3u8", "200 /media/ts-av/1080/seg0.ts"],
  },
  {
    id: "C35", label: "64 variants, false RESOLUTION claims, K cap", rows: manyVariants, focus: "preset:2160",
    outcomes: [...Array(4).fill("REFUTED:declared_height_rung_mismatch"), ...Array(4).fill("INCONCLUSIVE:candidate_cap")],
    presets: [], focusPlan: UNAVAILABLE, bestPlan: UNAVAILABLE,
    requests: [56, 57, 58, 59].flatMap((v) => [`200 /media/ts-av/480/index.m3u8?v=${v}`, "200 /media/ts-av/480/seg0.ts"]),
  },
];

const DEADLINE_REASONS = new Set(["candidate_deadline", "preflight_timeout", "first_resource_timeout"]);

describe("feasibility port: the design's 36 cases against the implementation", () => {
  it("ports every case exactly once", () => {
    const ids = CASES.map((c) => c.id);
    assert.equal(ids.length, 36);
    assert.equal(new Set(ids).size, 36);
    const expected = [...Array.from({ length: 35 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`), "C08b"].sort();
    assert.deepEqual([...ids].sort(), expected);
  });

  for (const c of CASES) {
    it(`${c.id}: ${c.label}`, async (t) => {
      const gate = createProofSlotGate(1);
      const run = await analyze(c.rows(), { gate, ...(c.policy === undefined ? {} : { policy: c.policy }) });
      // A request the client abandoned is logged by the origin once its socket closes.
      if (c.policy !== undefined) await new Promise((done) => setTimeout(done, 50));
      // What this case OBSERVED, recorded before any assertion can stop it.
      t.diagnostic(
        `observed ${JSON.stringify({
          offered: run.proofCalls > 0,
          outcomes: run.proofs.map(outcomeOf),
          accounting: run.proofs.map((r) => [r.accounting.logicalRequests, r.accounting.receivedBytes, r.accounting.retainedBytes]),
          presets: presetsOf(run),
          [c.focus]: planOf(run, c.focus),
          "preset:best": planOf(run, "preset:best"),
          requests: requested(),
          probeExitCodes: probeRuns.map((p) => p.code),
          lookups,
        })}`,
      );

      // The proof: offered or not, and each outcome, in the offered order.
      if (c.outcomes === null) {
        assert.equal(run.proofCalls, 0, "a row whose audio is DECLARED is never offered for proof");
        assert.equal(probeRuns.length, 0);
      } else {
        const seen = run.proofs.map(outcomeOf);
        if (c.outcomes[0] === "DEADLINE") {
          assert.equal(run.proofs.length, 1);
          const o = run.proofs[0]!.outcome;
          assert.equal(o.status, "inconclusive", seen.join());
          assert.ok(DEADLINE_REASONS.has((o as { reason: string }).reason), seen.join());
          assert.equal((o as { failureClass: string }).failureClass, "deadline");
        } else {
          assert.deepEqual(seen, c.outcomes);
        }
      }

      // What the browser sees, and what the ordinary planner does with it.
      assert.deepEqual(presetsOf(run), c.presets, "public presets");
      assert.equal(planOf(run, c.focus), c.focusPlan, `plan ${c.focus}`);
      assert.equal(planOf(run, "preset:best"), c.bestPlan, "plan preset:best");

      // The negative control EXECUTED: exactly these requests reached the origin.
      // A request the client abandoned is recorded with status 0.
      assert.deepEqual(requested(), c.requests, "requests the origin served");
      // A request still stalled or trickling when the proof stopped was ABANDONED,
      // not awaited. (Whether a completed prefix read ends before the origin has
      // flushed the rest depends on socket buffering, so it is not asserted.)
      for (const s of served) {
        if (s.status === 0 || s.path.startsWith("/trickle/")) assert.equal(s.closedEarly, true, `${s.path} was abandoned`);
      }
      if (c.id === "C33") {
        assert.ok(lookups.includes(PRIVATE_HOST), "the private DNS answer was actually given");
      } else {
        assert.equal(lookups.includes(PRIVATE_HOST), false);
      }
      assertClean(gate);
    });
  }

  it("C02: a proven rendition's plan carries the output requirement of its rung (§6.1)", async () => {
    const run = await analyze(ladder("none", "/site/m/nocodecs.m3u8"));
    assert.deepEqual(requirementOf(run, "preset:1080"), { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 });
    assert.deepEqual(requirementOf(run, "preset:720"), { minHeight: 720, maxHeightExclusive: 1080, maxDurationSeconds: 7200 });
    assert.deepEqual(requirementOf(run, "preset:best"), { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 });
    const declared = await analyze(ladder("av", "/site/m/codecs.m3u8"));
    assert.equal(requirementOf(declared, "preset:1080"), undefined, "a declared-audio rendition carries none");
    assertClean();
  });

  it("C02: the proof read exactly the 1 MiB prefix of a larger first segment, and the whole of a smaller one", async () => {
    const run = await analyze(ladder("none", "/site/m/nocodecs.m3u8"));
    const retained = run.proofs.map((r) => r.accounting.retainedBytes);
    assert.deepEqual(retained, [MIB, 669_280, 340_656, 205_108]);
    for (const r of run.proofs) {
      assert.ok(r.accounting.receivedBytes >= r.accounting.retainedBytes);
      assert.equal(r.accounting.scratchCreated, true);
      assert.equal(r.accounting.scratchRemoved, true);
    }
    assert.equal(probeRuns.length, 4);
    assertClean();
  });
});

// ── The design's proof-lifetime scenarios ────────────────────────────────────

describe("feasibility port: the design's scenarios S1–S8", () => {
  const MUTABLE = () => one1080("/mutable/m1/index.m3u8", "/site/m/mutable.m3u8");

  it("S1: the media changes between the browser analysis and the execution analysis — the proof is re-established, never reused", async () => {
    const browser = await analyze(MUTABLE());
    assert.deepEqual(browser.proofs.map(outcomeOf), ["PROVEN"]);
    assert.equal(planOf(browser, "preset:1080"), "clear-hls-remux /mutable/m1/index.m3u8");

    mutable.set("m1", "ts-v/1080");
    const execution = await analyze(MUTABLE());
    assert.deepEqual(execution.proofs.map(outcomeOf), ["REFUTED:stream_shape_mismatch"]);
    assert.equal(planOf(execution, "preset:1080"), UNAVAILABLE);
    assert.equal(planOf(execution, "preset:best"), UNAVAILABLE);
    assert.deepEqual(requested(), [
      "200 /mutable/m1/index.m3u8", "200 /mutable/m1/seg0.ts",
      "200 /mutable/m1/index.m3u8", "200 /mutable/m1/seg0.ts",
    ], "the execution analysis inspected the media again");
    assertClean();
  });

  it("S2: the media changes after the execution analysis — the acquired output is reassessed against the rung (§6.1)", async () => {
    const execution = await analyze(MUTABLE());
    const requirement = requirementOf(execution, "preset:1080") as Parameters<typeof assertClearHlsOutputRequirement>[1];
    assert.deepEqual(requirement, { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 });
    const output = (videoHeight: number | null, durationUs: number | null): LocalMediaOutputProbe =>
      Object.freeze({ family: "iso-bmff" as const, streams: ["video", "audio"] as const, videoHeight, durationUs });
    const code = (probe: LocalMediaOutputProbe) => {
      try {
        assertClearHlsOutputRequirement(probe, requirement);
        return "delivered";
      } catch (err) {
        return err instanceof AppError ? err.code : "thrown";
      }
    };
    assert.equal(code(output(1080, 4_000_000)), "delivered");
    assert.equal(code(output(720, 4_000_000)), "PROCESSING_FAILED", "a lower resolution is never delivered under the 1080p label");
    assert.equal(code(output(1440, 4_000_000)), "PROCESSING_FAILED", "nor a taller one");
    assert.equal(code(output(1080, null)), "PROCESSING_FAILED", "missing duration evidence is refused");
    assert.equal(code(output(1080, 7_200_000_001)), "TOO_LONG", "the existing maximum, unchanged");
    assertClean();
  });

  it("S3: cancellation one second into a proof whose first segment stalls — request abandoned, scratch removed, analysis cancelled", async () => {
    const controller = new AbortController();
    const gate = createProofSlotGate(1);
    let rejected: unknown = null;
    try {
      await analyze(one1080("/site/neg/slow-segment.m3u8"), {
        gate,
        signal: controller.signal,
        onProofStart: () => void track(() => controller.abort(), 1_000),
      });
    } catch (err) {
      rejected = err;
    }
    assert.ok(rejected instanceof AppError, "the analysis reports the cancellation");
    assert.equal(rejected.code, "PROCESSING_FAILED");
    await new Promise((done) => setTimeout(done, 50));
    assert.deepEqual(requested(), ["200 /site/neg/slow-segment.m3u8", `0 /slow/${STALL_MS}/media/ts-av/1080/seg0.ts`]);
    assert.equal(served[1]!.closedEarly, true, "the stalled request was abandoned, not awaited");
    assert.equal(probeRuns.length, 0);
    assertClean(gate);
  });

  it("S4: a narrowed per-analysis byte budget stops spending once it is gone", async () => {
    const budget = 1.5 * MIB;
    const run = await analyze(ladder("none", "/site/m/nocodecs.m3u8"), { policy: { aggregateBytesPerAnalysis: budget } });
    assert.deepEqual(run.proofs.map(outcomeOf), [
      "PROVEN", "PROVEN", "INCONCLUSIVE:analysis_byte_budget", "INCONCLUSIVE:analysis_byte_budget",
    ]);
    const [first, second, third, fourth] = run.proofs.map((r) => r.accounting);
    assert.equal(first!.retainedBytes, MIB);
    assert.ok(second!.retainedBytes < 669_280, "the second read was cut short by what was left");
    assert.equal(second!.retainedBytes, budget - first!.receivedBytes, "it kept exactly what was left");
    assert.ok(first!.receivedBytes + second!.receivedBytes >= budget, "the budget is spent");
    for (const a of [third!, fourth!]) {
      assert.equal(a.receivedBytes, 0);
      assert.equal(a.retainedBytes, 0);
    }
    assert.equal(requested().filter((r) => r.endsWith("/seg0.ts")).length, 2, "no media byte was requested after the budget was gone");
    assert.deepEqual(presetsOf(run), ["preset:best=1080p", "preset:1080=1080p", "preset:720=720p"]);
    assertClean();
  });

  it("S5: an analysis deadline that leaves too little time — no proof starts, and Best is refused rather than downgraded (G1)", async () => {
    let skew = 0;
    const clock = () => Date.now() + skew;
    const rows = [progressive("high", null), progressive("low", 360), ...ladder("none", "/site/m/nocodecs.m3u8")];
    const run = await analyze(rows, {
      clock,
      // yt-dlp returns with 1.5 s of the analysis left — under the 2 s a proof needs to start.
      onYtdlp: () => void (skew = LIMITS.analysisTimeoutSeconds * 1000 - 1_500),
    });
    assert.deepEqual(run.proofs.map(outcomeOf), [
      "INCONCLUSIVE:analysis_deadline", "INCONCLUSIVE:analysis_deadline", "INCONCLUSIVE:analysis_deadline",
    ]);
    assert.deepEqual(presetsOf(run), ["preset:best=360p", "preset:360=360p"]);
    assert.equal(planOf(run, "preset:best"), "refused TIMEOUT", "a taller rung was not re-established for a deadline");
    assert.equal(planOf(run, "preset:1080"), "refused TIMEOUT");
    assert.equal(planOf(run, "preset:360"), "keep-original low");
    assert.deepEqual(requested(), [], "no proof request was made");
    assertClean();
  });

  it("S6: the one Worker-wide proof slot is held by a stalled proof — the waiter's candidates time out waiting (G1)", async () => {
    const gate = createProofSlotGate(1);
    const holder = analyze(one1080("/site/neg/slow-segment.m3u8"), { gate });
    // Bounded: a holder that never takes the slot fails the test, never hangs it.
    for (let waited = 0; gate.stats().active === 0; waited += 10) {
      assert.ok(waited < 3_000, "the holder took the one proof slot");
      await new Promise((done) => setTimeout(done, 10));
    }
    const rows = [progressive("high", null), progressive("low", 360), ...ladder("none", "/site/m/nocodecs.m3u8")];
    const waiter = await analyze(rows, { gate, policy: { perCandidateTimeoutMs: 600 } });
    assert.equal(waiter.proofs.length, 3);
    for (const r of waiter.proofs) {
      // The slot wait is bounded by the candidate's own deadline, so the two
      // expire together and either may be latched first; both are the DEADLINE
      // class (the design's S6 called it NETWORK_ERROR — a recorded deviation).
      const o = r.outcome as { status: string; reason: string; failureClass: string };
      assert.equal(o.status, "inconclusive");
      assert.ok(["worker_proof_slot_wait", "candidate_deadline"].includes(o.reason), o.reason);
      assert.equal(o.failureClass, "deadline");
      assert.equal(r.accounting.logicalRequests, 0, "a waiter that never got the slot requested nothing");
      assert.equal(r.accounting.scratchCreated, false);
    }
    assert.equal(probeRuns.length, 0, "the holder has not reached its probe yet, and the waiter never probed");
    assert.equal(planOf(waiter, "preset:best"), "refused TIMEOUT");
    assert.equal(planOf(waiter, "preset:360"), "keep-original low");
    const held = await holder;
    assert.deepEqual(held.proofs.map(outcomeOf), ["PROVEN"], "the holder finished its own proof");
    assertClean(gate);
  });

  it("S7: three concurrent analyses — their proofs serialize through the one slot, and all succeed", async () => {
    const inner = createProofSlotGate(1);
    let held = 0;
    let maxHeld = 0;
    let acquisitions = 0;
    const gate: ProofSlotGate = {
      acquire: async (o) => {
        const r = await inner.acquire(o);
        if (r === "acquired") {
          held += 1;
          acquisitions += 1;
          maxHeld = Math.max(maxHeld, held);
        }
        return r;
      },
      release: () => {
        held -= 1;
        inner.release();
      },
      stats: inner.stats,
    };
    const runs = await Promise.all([0, 1, 2].map(() => analyze(ladder("none", "/site/m/nocodecs.m3u8"), { gate })));
    for (const run of runs) assert.deepEqual(run.proofs.map(outcomeOf), ["PROVEN", "PROVEN", "PROVEN", "PROVEN"]);
    assert.equal(acquisitions, 12);
    assert.equal(maxHeld, 1, "never two proofs at once");
    assertClean(gate);
  });

  it("S8: no workspace residue — every scratch directory any proof of this file created was removed", (t) => {
    // Runs after every case and scenario above, each of which also asserted its
    // own scratch root empty when it ended.
    t.diagnostic(`tally ${JSON.stringify(tally)}`);
    assert.ok(tally.analyses >= 45, JSON.stringify(tally));
    assert.ok(tally.scratchCreated >= 30, JSON.stringify(tally));
    assert.equal(tally.scratchRemoved, tally.scratchCreated, JSON.stringify(tally));
    // One root per test so far, this one included: the case-count check, the 36
    // cases, the two C02 checks, S1–S7 and S8 — so S8 really runs after them all.
    assert.equal(roots.length, 47);
    const leftovers = roots.filter((root) => root !== scratch && existsSync(root));
    assert.deepEqual(leftovers, [], "no scratch root of this file outlives its test");
  });

  it("no analysis of this file wrote a source URL, an address, a credential or a media byte to the console", (t) => {
    t.diagnostic(`console lines captured: ${logged.length}`);
    for (const line of logged) {
      for (const banned of [HOST, PRIVATE_HOST, PUBLIC_ADDRESS, "127.0.0.1", "10.0.0", "secret", "user:", "/media/", "/site/", MARK.trim()]) {
        assert.equal(line.includes(banned), false, `a console line carries ${banned}`);
      }
    }
    assert.deepEqual(logged, [], "the analyses wrote no console line at all");
  });
});
