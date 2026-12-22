import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { AppError } from "../../lib/errors.ts";
import { LocalProbeFault, type LocalMediaPacketProbe } from "../../services/processing/ffprobe.server.ts";
import { setSafeHttpTestHooks, type SafeRequestOnce } from "../../lib/security/safe-http.server.ts";
import { deriveExecutionPlan } from "../execution/format-plan.ts";
import { analyzeForExecution } from "./media-analyzer.server.ts";
import {
  candidateCapOutcome,
  conflictingResolutionClaimsOutcome,
  createProofScratchLedger,
  createProofSlotGate,
  proveMuxedHlsAudio,
  scratchCleanupFailureOutcome,
  type MuxedAudioProofCandidate,
  type MuxedAudioProofDeps,
  type MuxedAudioProofOutcome,
  type MuxedAudioProofResult,
  type ProofScratchLedger,
} from "../hls/hls-muxed-audio-proof.server.ts";
import { hasClearHlsPublicPresetFacts, NO_CLEAR_HLS_PROOF_REFUSALS } from "../hls/hls-source-selection.ts";
import {
  analyzeGenericFormats,
  analyzeGenericMedia,
  analyzeGenericMediaInternal,
  type GenericAnalysisDeps,
} from "./ytdlp-analysis.server.ts";

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * bounded first-resource proof inside generic analysis, and its transient-aware
 * refusals at execution planning (adjudication A1, "G1").
 *
 * yt-dlp is scripted (its `-J` document) and the proof is a recording stub, so
 * these tests pin the ANALYSIS side exactly: which rows are offered, how a
 * result is bound to the candidate it answers, what a proven rendition becomes,
 * what every other outcome leaves behind, and how the planner refuses. The
 * proof itself is exercised in `hls-muxed-audio-proof.server.test.ts`.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = "https://example.com/watch/proof";
const TOKEN = "SIGNED_SENTINEL";
const MASTER = `https://cdn.example.com/hls/master.m3u8?sig=${TOKEN}`;
const NO_COST = Object.freeze({
  logicalRequests: 2,
  receivedBytes: 1024,
  retainedBytes: 1024,
  scratchCreated: true,
  scratchRemoved: true,
});

/** A muxed clear-HLS row exactly as the pinned yt-dlp reports a variant WITHOUT `CODECS`. */
function unknownAudioRow(height: number | null, overrides: Record<string, unknown> = {}) {
  return {
    format_id: `hls-${height ?? "x"}`,
    protocol: "m3u8_native",
    ext: "mp4",
    vcodec: null,
    acodec: null,
    video_ext: "mp4",
    audio_ext: "none",
    width: height === null ? null : Math.round((height * 16) / 9),
    height,
    url: `https://cdn.example.com/hls/${height ?? "x"}/index.m3u8?sig=${TOKEN}`,
    manifest_url: MASTER,
    ...overrides,
  };
}

function progressiveRow(height: number) {
  return {
    format_id: `prog-${height}`,
    protocol: "https",
    ext: "mp4",
    vcodec: "avc1.64001f",
    acodec: "mp4a.40.2",
    video_ext: "mp4",
    audio_ext: "none",
    width: Math.round((height * 16) / 9),
    height,
    filesize: 4096,
    url: `https://cdn.example.com/p/${height}.mp4`,
  };
}

function declaredHlsRow(height: number) {
  return {
    format_id: `hls-declared-${height}`,
    protocol: "m3u8_native",
    ext: "mp4",
    vcodec: "avc1.64001f",
    acodec: "mp4a.40.2",
    video_ext: "mp4",
    audio_ext: "none",
    width: Math.round((height * 16) / 9),
    height,
    url: `https://cdn.example.com/declared/${height}.m3u8`,
    manifest_url: "https://cdn.example.com/declared/master.m3u8",
  };
}

function document(formats: unknown[], extra: Record<string, unknown> = {}) {
  return { _type: "video", title: "Proof clip", duration: 6, formats, ...extra };
}

// ── Outcomes ─────────────────────────────────────────────────────────────────

const proven = (codedHeight: number | null): MuxedAudioProofOutcome =>
  Object.freeze({
    status: "proven",
    evidence: Object.freeze({
      segmentType: "mpegts",
      wholeResource: false,
      videoStreams: 1,
      audioStreams: 1,
      videoPackets: 48,
      audioPackets: 94,
      codedHeight,
    }),
  }) as MuxedAudioProofOutcome;

const inconclusive = (
  reason: string,
  failureClass: "budget" | "access_denied" | "transient" | "deadline" | "local" | "cancelled",
): MuxedAudioProofOutcome => Object.freeze({ status: "inconclusive", reason, failureClass }) as MuxedAudioProofOutcome;

const NON_PROVEN: Record<string, MuxedAudioProofOutcome> = {
  refuted: Object.freeze({ status: "refuted", reason: "stream_shape_mismatch", evidence: null }) as MuxedAudioProofOutcome,
  ineligible: Object.freeze({
    status: "ineligible",
    reason: "preflight_playlist_rejected",
    playlistRejection: "encrypted",
  }) as MuxedAudioProofOutcome,
  conflicting: conflictingResolutionClaimsOutcome(),
  budget: candidateCapOutcome(),
  access_denied: inconclusive("first_resource_access_denied", "access_denied"),
  transient: inconclusive("first_resource_network_error", "transient"),
  deadline: inconclusive("candidate_deadline", "deadline"),
  local: inconclusive("proof_local_failure", "local"),
  cancelled: inconclusive("cancelled", "cancelled"),
};

type ProofCall = Parameters<typeof proveMuxedHlsAudio>[0];

/** A recording prover. `answer` maps each offered candidate to its result(s). */
function stubProver(
  answer: (candidate: MuxedAudioProofCandidate) => MuxedAudioProofOutcome | readonly MuxedAudioProofResult[],
) {
  const calls: ProofCall[] = [];
  const prove: typeof proveMuxedHlsAudio = async (request) => {
    calls.push(request);
    const results: MuxedAudioProofResult[] = [];
    for (const candidate of request.candidates) {
      const answered = answer(candidate);
      if (Array.isArray(answered)) results.push(...(answered as readonly MuxedAudioProofResult[]));
      else results.push(Object.freeze({ candidate, outcome: answered as MuxedAudioProofOutcome, accounting: NO_COST }));
    }
    return Object.freeze(results);
  };
  return { prove, calls };
}

const provenByClaim = stubProver((c) => proven(c.height));

function deps(
  formats: unknown[],
  prover: typeof proveMuxedHlsAudio | undefined,
  overrides: Partial<GenericAnalysisDeps> & { readonly doc?: Record<string, unknown> } = {},
): GenericAnalysisDeps {
  const { doc, ...rest } = overrides;
  return {
    limits: { analysisTimeoutSeconds: 45, maxVideoDurationSeconds: 7200, maxFileSizeBytes: 4 * 1024 ** 3 },
    ffmpegAvailable: true,
    runner: async () => ({ code: 0, stdout: JSON.stringify(document(formats, doc)), stderr: "" }),
    probeRuntime: async () => ({ available: true, version: "2026.08.19", reason: "ok" as const }),
    validateUrl: async (raw: string) => ({ url: raw, hostname: new URL(raw).hostname }),
    ...(prover === undefined ? {} : { proveMuxedHlsAudio: prover }),
    ...rest,
  };
}

const videoIds = (presets: readonly { id: string; hasVideo: boolean }[]) => presets.filter((p) => p.hasVideo).map((p) => p.id);

function planOf(internal: Awaited<ReturnType<typeof analyzeGenericMediaInternal>>, id: string) {
  return deriveExecutionPlan({ strategy: "yt-dlp", ...internal }, id);
}

function refusedWith(internal: Awaited<ReturnType<typeof analyzeGenericMediaInternal>>, id: string, code: string) {
  assert.throws(
    () => planOf(internal, id),
    (err: unknown) => {
      assert.ok(err instanceof AppError, `expected AppError for ${id}`);
      assert.equal(err.code, code, id);
      return true;
    },
  );
}

afterEach(() => setSafeHttpTestHooks(null));

// ── Admission ────────────────────────────────────────────────────────────────

describe("muxed-audio proof in analysis: a PROVEN rendition becomes an ordinary preset", () => {
  it("offers the unknown-audio rendition, and advertises it only once proven", async () => {
    const { prove, calls } = stubProver((c) => proven(c.height));
    const row = unknownAudioRow(1080);
    const result = await analyzeGenericMediaInternal(PAGE, deps([row], prove));

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0]!.candidates, [{ index: 0, playlistUrl: row.url, height: 1080, presetId: "preset:1080" }]);
    assert.ok(Object.isFrozen(calls[0]!.candidates[0]));
    assert.deepEqual(videoIds(result.video.presets), ["preset:best", "preset:1080"]);
    for (const preset of result.video.presets) {
      if (preset.hasVideo) assert.ok(hasClearHlsPublicPresetFacts(preset), preset.id);
    }
    const requirement = { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 };
    assert.deepEqual(JSON.parse(JSON.stringify(result.hlsSelections)), {
      "preset:best": { playlistUrl: row.url, height: 1080, outputRequirement: requirement },
      "preset:1080": { playlistUrl: row.url, height: 1080, outputRequirement: requirement },
    });
    assert.deepEqual(result.hlsProofRefusals, NO_CLEAR_HLS_PROOF_REFUSALS);
    assert.equal(result.video.sourceQuality?.deliverableMaxHeight, 1080);

    const plan = planOf(result, "preset:1080");
    assert.ok(plan.strategy === "yt-dlp" && plan.generic.operation === "clear-hls-remux");
    assert.deepEqual(JSON.parse(JSON.stringify(plan.generic.source)), {
      playlistUrl: row.url,
      height: 1080,
      outputRequirement: requirement,
    });
    assert.ok(Object.isFrozen((plan.generic.source as { outputRequirement: object }).outputRequirement));
  });

  it("puts nothing of the proof on the public result, and the browser path returns only that", async () => {
    const internal = await analyzeGenericMediaInternal(PAGE, deps([progressiveRow(720), unknownAudioRow(1080)], provenByClaim.prove));
    const browser = await analyzeGenericMedia(PAGE, deps([progressiveRow(720), unknownAudioRow(1080)], provenByClaim.prove));
    assert.deepEqual(browser, internal.video);
    const publicJson = JSON.stringify(browser);
    for (const needle of [TOKEN, "cdn.example.com", "m3u8", "outputRequirement", "Refusal", "packets", "inconclusive", "proven", "first_resource"]) {
      assert.equal(publicJson.includes(needle), false, needle);
    }
  });

  it("carries the EXISTING duration limit into the requirement, and admits an unknown duration", async () => {
    const result = await analyzeGenericMediaInternal(
      PAGE,
      deps([unknownAudioRow(720)], provenByClaim.prove, {
        limits: { analysisTimeoutSeconds: 45, maxVideoDurationSeconds: 300, maxFileSizeBytes: 4 * 1024 ** 3 },
        doc: { duration: null },
      }),
    );
    assert.deepEqual(JSON.parse(JSON.stringify(result.hlsSelections["preset:720"])).outputRequirement, {
      minHeight: 720,
      maxHeightExclusive: 1080,
      maxDurationSeconds: 300,
    });
  });

  it("refuses a KNOWN over-long duration at analysis, before any proof request", async () => {
    const { prove, calls } = stubProver((c) => proven(c.height));
    await assert.rejects(
      analyzeGenericMediaInternal(PAGE, deps([unknownAudioRow(1080)], prove, { doc: { duration: 7201 } })),
      (err: unknown) => err instanceof AppError && err.code === "TOO_LONG",
    );
    assert.equal(calls.length, 0);
  });

  it("gives the tallest rung no requirement ceiling", async () => {
    const result = await analyzeGenericMediaInternal(PAGE, deps([unknownAudioRow(2160)], provenByClaim.prove));
    assert.deepEqual(JSON.parse(JSON.stringify(result.hlsSelections["preset:2160"])).outputRequirement, {
      minHeight: 2160,
      maxHeightExclusive: null,
      maxDurationSeconds: 7200,
    });
  });

  it("keeps every declared-audio selection at exactly its two fields", async () => {
    const result = await analyzeGenericMediaInternal(
      PAGE,
      deps([declaredHlsRow(720), unknownAudioRow(1080)], provenByClaim.prove),
    );
    assert.deepEqual(Reflect.ownKeys(result.hlsSelections["preset:720"]!).sort(), ["height", "playlistUrl"]);
    assert.deepEqual(Reflect.ownKeys(result.hlsSelections["preset:1080"]!).sort(), ["height", "outputRequirement", "playlistUrl"]);
  });
});

// ── Which rows are offered ───────────────────────────────────────────────────

describe("muxed-audio proof in analysis: only the placement winner of an EMPTY rung is offered", () => {
  it("offers nothing for a rung progressive media already fulfils", async () => {
    const { prove, calls } = stubProver((c) => proven(c.height));
    const result = await analyzeGenericMediaInternal(
      PAGE,
      deps([progressiveRow(1080), unknownAudioRow(1080), unknownAudioRow(720)], prove),
    );
    assert.deepEqual(calls[0]!.candidates.map((c) => c.presetId), ["preset:720"]);
    assert.ok(Object.hasOwn(result.selections, "preset:1080"), "the progressive rung stays progressive");
    assert.ok(Object.hasOwn(result.hlsSelections, "preset:720"));
  });

  it("offers nothing for a rung declared-audio clear HLS already fulfils — and no request at all when every rung is served", async () => {
    const { prove, calls } = stubProver((c) => proven(c.height));
    await analyzeGenericMediaInternal(PAGE, deps([declaredHlsRow(720), unknownAudioRow(720)], prove));
    assert.equal(calls.length, 0, "the prover is never called");
  });

  it("offers nothing for a rung a master-proven separate-audio pair fulfils", async () => {
    const VIDEO = `https://cdn.example.com/hls/video/1080.m3u8?vtok=${TOKEN}`;
    const AUDIO = `https://cdn.example.com/hls/audio/main.m3u8?atok=${TOKEN}`;
    const master = [
      "#EXTM3U",
      "#EXT-X-VERSION:7",
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="g",NAME="n",DEFAULT=YES,AUTOSELECT=YES,URI="audio/main.m3u8?atok=SIGNED_SENTINEL"',
      '#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",AUDIO="g"',
      "video/1080.m3u8?vtok=SIGNED_SENTINEL",
      "",
    ].join("\n");
    const requests: string[] = [];
    setSafeHttpTestHooks({
      lookup: async () => [{ address: "8.8.8.8", family: 4 }],
      requestOnce: (async (args) => {
        requests.push(args.url.href);
        if (args.url.href !== MASTER) return { status: 404, headers: {}, body: null };
        return { status: 200, headers: {}, body: Readable.from([Buffer.from(master)]) };
      }) as SafeRequestOnce,
    });
    const videoOnly = {
      format_id: "hls-n-900",
      protocol: "m3u8_native",
      ext: "mp4",
      vcodec: "avc1.640028",
      acodec: "none",
      video_ext: "mp4",
      audio_ext: "none",
      width: 1920,
      height: 1080,
      url: VIDEO,
      manifest_url: MASTER,
    };
    const audioOnly = {
      format_id: "hls-g-n",
      protocol: "m3u8_native",
      ext: "mp4",
      vcodec: "none",
      acodec: null,
      video_ext: "none",
      audio_ext: "mp4",
      url: AUDIO,
      manifest_url: MASTER,
    };
    const { prove, calls } = stubProver((c) => proven(c.height));
    const result = await analyzeGenericMediaInternal(PAGE, deps([audioOnly, videoOnly, unknownAudioRow(1080), unknownAudioRow(720)], prove));
    assert.deepEqual(requests, [MASTER], "the master proof ran");
    assert.ok(Object.hasOwn(result.separateHlsSelections, "preset:1080"));
    assert.deepEqual(calls[0]!.candidates.map((c) => c.presetId), ["preset:720"]);
  });

  it("offers ONE candidate per rung — the highest upstream index (PR #133) — tallest rung first", async () => {
    const { prove, calls } = stubProver((c) => proven(c.height));
    const rows = [
      unknownAudioRow(360),
      unknownAudioRow(1080, { url: `https://cdn.example.com/hls/1080a/index.m3u8?sig=${TOKEN}` }),
      unknownAudioRow(2160),
      unknownAudioRow(1080, { url: `https://cdn.example.com/hls/1080b/index.m3u8?sig=${TOKEN}` }),
      unknownAudioRow(720),
    ];
    await analyzeGenericMediaInternal(PAGE, deps(rows, prove));
    assert.deepEqual(
      calls[0]!.candidates.map((c) => [c.presetId, c.index]),
      [["preset:2160", 2], ["preset:1080", 3], ["preset:720", 4], ["preset:360", 0]],
    );
  });

  it("offers no row without a rung claim, marked possibly protected, or without Worker FFmpeg", async () => {
    for (const [label, row, extra] of [
      ["unknown height", unknownAudioRow(null), {}],
      ["below the ladder", unknownAudioRow(100), {}],
      ["has_drm maybe", unknownAudioRow(1080, { has_drm: "maybe" }), {}],
      ["has_drm true", unknownAudioRow(1080, { has_drm: true }), {}],
      ["no ffmpeg", unknownAudioRow(1080), { ffmpegAvailable: false }],
      ["not m3u8_native", unknownAudioRow(1080, { protocol: "m3u8" }), {}],
      ["audio declared absent", unknownAudioRow(1080, { acodec: "none" }), {}],
    ] as const) {
      const { prove, calls } = stubProver((c) => proven(c.height));
      await analyzeGenericMediaInternal(PAGE, deps([row], prove, extra)).catch(() => null);
      assert.equal(calls.length, 0, label);
    }
  });

  it("never runs a proof on the synchronous, network-free reading", () => {
    const result = analyzeGenericFormats([unknownAudioRow(1080)], {
      maxFileSizeBytes: 4 * 1024 ** 3,
      ffmpegAvailable: true,
    } as Parameters<typeof analyzeGenericFormats>[1]);
    assert.deepEqual(Object.keys(result).sort(), ["build", "candidates", "hlsSelections", "inventory", "separateHlsSelections"]);
    assert.deepEqual(result.hlsSelections, {});
  });
});

// ── One URL, one claim ───────────────────────────────────────────────────────

describe("muxed-audio proof in analysis: one playlist cannot prove contradictory claims", () => {
  it("never offers — and never admits — a URL another row claims at a different rung", async () => {
    const shared = `https://cdn.example.com/hls/shared/index.m3u8?sig=${TOKEN}`;
    for (const [label, other] of [
      ["another rung", unknownAudioRow(720, { url: shared, format_id: "other" })],
      ["unknown height", unknownAudioRow(null, { url: shared, format_id: "other" })],
      [
        "no video at all",
        { format_id: "aud", protocol: "m3u8_native", ext: "mp4", vcodec: "none", acodec: null, video_ext: "none", audio_ext: "mp4", url: shared },
      ],
    ] as const) {
      const { prove, calls } = stubProver((c) => proven(c.height));
      const result = await analyzeGenericMediaInternal(PAGE, deps([other, unknownAudioRow(1080, { url: shared })], prove));
      const offered = calls.flatMap((call) => call.candidates);
      assert.equal(offered.some((c) => c.playlistUrl === shared && c.presetId === "preset:1080"), false, label);
      assert.equal(Object.hasOwn(result.hlsSelections, "preset:1080"), false, label);
      // A structural ineligibility refuses nothing: preset:1080 is simply absent.
      refusedWith(result, "preset:1080", "FORMAT_UNAVAILABLE");
    }
  });

  it("still proves a URL that two rows claim at the SAME rung", async () => {
    const shared = `https://cdn.example.com/hls/shared/index.m3u8?sig=${TOKEN}`;
    const { prove, calls } = stubProver((c) => proven(c.height));
    const result = await analyzeGenericMediaInternal(
      PAGE,
      deps([unknownAudioRow(1080, { url: shared, format_id: "a" }), unknownAudioRow(1088, { url: shared, format_id: "b" })], prove),
    );
    assert.equal(calls[0]!.candidates.length, 1);
    assert.ok(Object.hasOwn(result.hlsSelections, "preset:1080"));
  });
});

// ── Binding a result to its candidate ────────────────────────────────────────

describe("muxed-audio proof in analysis: a result counts only for the candidate it answers", () => {
  it("ignores a result whose candidate is an equal-looking COPY, and refuses as a local failure", async () => {
    const { prove } = stubProver((c) => [Object.freeze({ candidate: { ...c }, outcome: proven(c.height), accounting: NO_COST })]);
    const result = await analyzeGenericMediaInternal(PAGE, deps([progressiveRow(720), unknownAudioRow(1080)], prove));
    assert.equal(Object.hasOwn(result.hlsSelections, "preset:1080"), false);
    refusedWith(result, "preset:1080", "PROCESSING_FAILED");
    refusedWith(result, "preset:best", "PROCESSING_FAILED");
  });

  it("ignores a PROVEN result for a candidate never offered", async () => {
    const forged: MuxedAudioProofCandidate = Object.freeze({
      index: 0,
      playlistUrl: `https://cdn.example.com/hls/2160/index.m3u8?sig=${TOKEN}`,
      height: 2160,
      presetId: "preset:2160",
    });
    const { prove } = stubProver((c) => [
      Object.freeze({ candidate: c, outcome: NON_PROVEN.refuted!, accounting: NO_COST }),
      Object.freeze({ candidate: forged, outcome: proven(2160), accounting: NO_COST }),
    ]);
    const result = await analyzeGenericMediaInternal(PAGE, deps([unknownAudioRow(1080)], prove));
    assert.deepEqual(result.hlsSelections, {});
  });

  it("does not admit on two answers, or on none, for one candidate", async () => {
    for (const answers of [2, 0]) {
      const { prove } = stubProver((c) =>
        Array.from({ length: answers }, () => Object.freeze({ candidate: c, outcome: proven(c.height), accounting: NO_COST })),
      );
      const result = await analyzeGenericMediaInternal(PAGE, deps([progressiveRow(720), unknownAudioRow(1080)], prove));
      assert.equal(Object.hasOwn(result.hlsSelections, "preset:1080"), false, String(answers));
      refusedWith(result, "preset:1080", "PROCESSING_FAILED");
    }
  });

  it("re-checks the measured height against the claimed rung", async () => {
    for (const codedHeight of [720, 1440, null]) {
      const { prove } = stubProver(() => proven(codedHeight));
      const result = await analyzeGenericMediaInternal(PAGE, deps([unknownAudioRow(1080)], prove));
      assert.equal(Object.hasOwn(result.hlsSelections, "preset:1080"), false, String(codedHeight));
    }
  });
});

// ── Every outcome but PROVEN leaves the public result exactly as before ──────

describe("muxed-audio proof in analysis: the public contract is unchanged unless a proof succeeds", () => {
  const compat = JSON.parse(readFileSync(join(HERE, "testdata", "muxed-hls-proof-compat.json"), "utf8")) as {
    cases: Record<string, { document: { formats: unknown[]; duration: number }; basePublic: { ok: boolean; video: unknown } }>;
  };

  for (const [name, fixture] of Object.entries(compat.cases)) {
    it(`matches the unmodified analyzer byte for byte (${name})`, async () => {
      assert.equal(fixture.basePublic.ok, true);
      for (const [label, outcome] of Object.entries(NON_PROVEN)) {
        const { prove, calls } = stubProver(() => outcome);
        const result = await analyzeGenericMediaInternal(PAGE, deps(fixture.document.formats, prove));
        assert.equal(calls.length, 1, `${label}: the proof was offered`);
        assert.deepEqual(JSON.parse(JSON.stringify(result.video)), fixture.basePublic.video, `${name}/${label}`);
      }
    });
  }
});

// ── G1: transient-aware execution refusals ───────────────────────────────────

describe("muxed-audio proof at execution planning: transient-aware refusals (G1)", () => {
  const twoRungs = () => [progressiveRow(720), unknownAudioRow(1080)];

  it("refuses preset:best — before the lower Best may proceed — and the rung itself, by class", async () => {
    for (const [label, code] of [["transient", "NETWORK_ERROR"], ["deadline", "TIMEOUT"], ["local", "PROCESSING_FAILED"]] as const) {
      const { prove } = stubProver(() => NON_PROVEN[label]!);
      const result = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), prove));
      assert.deepEqual(videoIds(result.video.presets), ["preset:best", "preset:720"], "the analysis itself succeeds");
      refusedWith(result, "preset:best", code);
      refusedWith(result, "preset:1080", code);
      const lower = planOf(result, "preset:720");
      assert.ok(lower.strategy === "yt-dlp" && lower.generic.operation !== "clear-hls-remux", "a lower rung is unaffected");
    }
  });

  it("lets Best fall to the lower rung for every NON-refusing outcome (the documented downgrades)", async () => {
    // (A cancelled proof outcome with the analysis itself still live refuses
    // nothing either; a cancelled ANALYSIS is refused as cancelled, below.)
    for (const label of ["refuted", "ineligible", "conflicting", "budget", "access_denied", "cancelled"] as const) {
      const { prove } = stubProver(() => NON_PROVEN[label]!);
      const result = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), prove));
      const best = planOf(result, "preset:best");
      assert.ok(best.strategy === "yt-dlp", label);
      assert.equal(best.generic.requestedFormatId, "preset:best", label);
      refusedWith(result, "preset:1080", "FORMAT_UNAVAILABLE");
    }
  });

  it("does not refuse Best when the refusing rung is BELOW it", async () => {
    const { prove } = stubProver(() => NON_PROVEN.transient!);
    const result = await analyzeGenericMediaInternal(PAGE, deps([progressiveRow(1080), unknownAudioRow(720)], prove));
    assert.ok(planOf(result, "preset:best").strategy === "yt-dlp");
    refusedWith(result, "preset:720", "NETWORK_ERROR");
  });

  it("refuses Best with the TALLEST refusing rung's code, whatever the order of evaluation", async () => {
    const { prove } = stubProver((c) => (c.presetId === "preset:2160" ? NON_PROVEN.deadline! : NON_PROVEN.transient!));
    const result = await analyzeGenericMediaInternal(
      PAGE,
      deps([unknownAudioRow(1440), progressiveRow(720), unknownAudioRow(2160)], prove),
    );
    refusedWith(result, "preset:best", "TIMEOUT");
    refusedWith(result, "preset:2160", "TIMEOUT");
    refusedWith(result, "preset:1440", "NETWORK_ERROR");
  });

  it("refuses Best when a taller rung is transient even though a lower PROVEN rung would serve", async () => {
    const { prove } = stubProver((c) => (c.presetId === "preset:2160" ? NON_PROVEN.transient! : proven(c.height)));
    const result = await analyzeGenericMediaInternal(PAGE, deps([unknownAudioRow(1080), unknownAudioRow(2160)], prove));
    assert.deepEqual(videoIds(result.video.presets), ["preset:best", "preset:1080"]);
    refusedWith(result, "preset:best", "NETWORK_ERROR");
    const plan = planOf(result, "preset:1080");
    assert.ok(plan.strategy === "yt-dlp" && plan.generic.operation === "clear-hls-remux");
  });

  it("refuses Best when the final ladder has no named rung at all", async () => {
    const { prove } = stubProver(() => NON_PROVEN.transient!);
    const result = await analyzeGenericMediaInternal(PAGE, deps([unknownAudioRow(720)], prove));
    refusedWith(result, "preset:best", "NETWORK_ERROR");
    refusedWith(result, "preset:720", "NETWORK_ERROR");
  });

  it("cancels the analysis when its signal aborted during the proof", async () => {
    const controller = new AbortController();
    const { prove, calls } = stubProver(() => {
      controller.abort();
      return NON_PROVEN.cancelled!;
    });
    await assert.rejects(
      analyzeGenericMediaInternal(PAGE, deps(twoRungs(), prove, { signal: controller.signal })),
      (err: unknown) => err instanceof AppError && err.code === "PROCESSING_FAILED",
    );
    assert.equal(calls[0]!.signal, controller.signal, "the analysis's own signal reaches the proof");
  });

  it("shares the analysis's own deadline and clock with the proof", async () => {
    let now = 1_000_000;
    const clock = () => now;
    const { prove, calls } = stubProver((c) => {
      now += 5;
      return proven(c.height);
    });
    await analyzeGenericMediaInternal(PAGE, deps([unknownAudioRow(1080)], prove, { clock }));
    assert.equal(calls[0]!.clock, clock);
    assert.ok(calls[0]!.analysisDeadlineMs <= 1_000_000 + 45_000, "never past the analysis budget");
  });

  it("evaluates no record at all for the direct strategy, or when no proof ran", async () => {
    const result = await analyzeGenericMediaInternal(PAGE, deps([progressiveRow(720)], provenByClaim.prove));
    assert.deepEqual(result.hlsProofRefusals, NO_CLEAR_HLS_PROOF_REFUSALS);
    const { hlsProofRefusals: _ignored, ...withoutRecord } = result;
    void _ignored;
    assert.ok(planOf(withoutRecord as typeof result, "preset:best").strategy === "yt-dlp");
  });

  it("refuses a malformed refusal record as a local failure rather than reading past it", async () => {
    const result = await analyzeGenericMediaInternal(PAGE, deps([progressiveRow(720)], provenByClaim.prove));
    for (const bad of [null, "x", {}, { best: "OOPS", presets: {} }, { best: null }, { best: null, presets: { "preset:720": "NOPE" } }]) {
      assert.throws(
        () => deriveExecutionPlan({ strategy: "yt-dlp", ...result, hlsProofRefusals: bad }, "preset:720"),
        (err: unknown) => err instanceof AppError && err.code === "PROCESSING_FAILED",
        JSON.stringify(bad),
      );
    }
  });
});

describe("muxed-audio proof at execution analysis: the router carries the record", () => {
  it("passes the generic analysis's refusal record through, and only when present", async () => {
    const record = Object.freeze({ best: "NETWORK_ERROR" as const, presets: Object.freeze({ "preset:1080": "NETWORK_ERROR" as const }) });
    const base = {
      video: (await analyzeGenericMediaInternal(PAGE, deps([progressiveRow(720)], undefined))).video,
      selections: {},
      hlsSelections: {},
      separateHlsSelections: {},
    };
    const options = (generic: object) =>
      ({
        limits: { analysisTimeoutSeconds: 45, maxVideoDurationSeconds: 7200, maxFileSizeBytes: 4 * 1024 ** 3 },
        ffmpegAvailable: true,
        ytdlpEnabled: true,
        analyzeGeneric: async () => generic,
        // Direct declines with the one code that permits the generic branch.
        analyzeDirect: async () => {
          throw new AppError("EXTRACTOR_UNAVAILABLE");
        },
      }) as unknown as Parameters<typeof analyzeForExecution>[1];
    const withRecord = await analyzeForExecution(PAGE, options({ ...base, hlsProofRefusals: record }));
    assert.equal(withRecord.strategy, "yt-dlp");
    assert.equal(withRecord.hlsProofRefusals, record);
    const without = await analyzeForExecution(PAGE, options(base));
    assert.equal(Object.hasOwn(without, "hlsProofRefusals"), false);
  });
});

// ── Failure paths (VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001) ─────

/**
 * F1 and F2 at the boundary that matters: a local failure on the tallest rung
 * must REFUSE Best (G1), never let it fall silently to a lower rung, while a
 * genuine media refutation keeps the documented downgrade.
 *
 * The first tests drive the analysis with the recording stub; the rest run the
 * REAL prover inside the REAL analysis and planner, with only its network,
 * probe and removal seams injected (no network, no ffprobe).
 */
describe("muxed-audio proof failure paths at execution planning (F1, F2)", () => {
  const twoRungs = () => [progressiveRow(720), unknownAudioRow(1080)];
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  function assertBestFallsToLowerRung(result: Awaited<ReturnType<typeof analyzeGenericMediaInternal>>, label: string): void {
    const best = planOf(result, "preset:best");
    assert.ok(best.strategy === "yt-dlp", label);
    assert.equal(best.generic.requestedFormatId, "preset:best", label);
    assert.notEqual(best.generic.operation, "clear-hls-remux", `${label}: Best is the lower progressive rung`);
    refusedWith(result, "preset:1080", "FORMAT_UNAVAILABLE");
  }

  function assertBestRefusedLocally(result: Awaited<ReturnType<typeof analyzeGenericMediaInternal>>): void {
    assert.deepEqual(videoIds(result.video.presets), ["preset:best", "preset:720"], "the analysis itself succeeds");
    refusedWith(result, "preset:best", "PROCESSING_FAILED");
    refusedWith(result, "preset:1080", "PROCESSING_FAILED");
    const lower = planOf(result, "preset:720");
    assert.ok(lower.strategy === "yt-dlp" && lower.generic.operation !== "clear-hls-remux", "a lower rung is unaffected");
  }

  it("STUB: both new LOCAL reasons refuse Best and the rung as PROCESSING_FAILED", async () => {
    for (const outcome of [inconclusive("probe_local_failure", "local"), scratchCleanupFailureOutcome()]) {
      const { prove } = stubProver(() => outcome);
      assertBestRefusedLocally(await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), prove)));
    }
  });

  it("STUB: a PROVEN result whose scratch was not removed is never admitted, and refuses Best (CLEAN)", async () => {
    const { prove, calls } = stubProver((candidate) => [
      Object.freeze({ candidate, outcome: proven(candidate.height), accounting: Object.freeze({ ...NO_COST, scratchRemoved: false }) }),
    ]);
    const result = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), prove));
    assert.equal(calls.length, 1);
    assertBestRefusedLocally(result);
    assert.equal(Object.hasOwn(result.hlsSelections, "preset:1080"), false, "nothing of the proven rendition is selectable");
  });

  type RealProof = {
    readonly prove: typeof proveMuxedHlsAudio;
    readonly requests: string[];
    readonly ledger: ProofScratchLedger;
    readonly root: string;
  };

  /** The REAL prover behind the analysis, with only its outward seams injected. */
  function realProof(seams: {
    readonly probe: () => Promise<LocalMediaPacketProbe>;
    readonly removeScratch?: (dir: string) => Promise<void>;
    readonly ledger?: ProofScratchLedger;
    readonly root?: string;
  }): RealProof {
    const root = seams.root ?? mkdtempSync(join(tmpdir(), "vf-proof-analysis-"));
    if (seams.root === undefined) roots.push(root);
    const ledger = seams.ledger ?? createProofScratchLedger();
    const requests: string[] = [];
    const proofDeps: MuxedAudioProofDeps = {
      preflight: async ({ playlistUrl }) =>
        Object.freeze({
          segmentType: "mpegts",
          fragments: Object.freeze([Object.freeze({ url: playlistUrl.replace("index.m3u8", "seg0.ts") })]),
          fragmentCount: 1,
        }),
      request: async (url) => {
        requests.push(url);
        return { url, status: 200, headers: { "content-length": "4096" }, body: Readable.from([Buffer.alloc(4096, 0x47)]) };
      },
      probe: seams.probe,
      scratchRoot: async () => root,
      gate: createProofSlotGate(1),
      scratchLedger: ledger,
      ...(seams.removeScratch === undefined ? {} : { removeScratch: seams.removeScratch }),
    };
    return { prove: (request) => proveMuxedHlsAudio({ ...request, deps: proofDeps }), requests, ledger, root };
  }

  const muxed1080 = async (): Promise<LocalMediaPacketProbe> => ({
    family: "mpegts",
    streams: [
      { kind: "video", packets: 48, height: 1080 },
      { kind: "audio", packets: 94, height: null },
    ],
  });

  it("REAL prover, F2: a probe that never ran refuses Best — it does not silently permit the lower Best", async () => {
    for (const kind of ["executable", "spawn", "filesystem", "terminated", "internal"] as const) {
      const real = realProof({
        probe: async () => {
          throw new LocalProbeFault(kind);
        },
      });
      const result = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), real.prove));
      assert.equal(real.requests.length, 1, `${kind}: the first resource was read`);
      assertBestRefusedLocally(result);
      assert.deepEqual(readdirSync(real.root), [], `${kind}: no scratch left`);
    }
  });

  it("REAL prover, F2 control: a probe that RAN and refused the media keeps the documented downgrade", async () => {
    const real = realProof({
      probe: async () => {
        throw new AppError("PROCESSING_FAILED");
      },
    });
    const result = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), real.prove));
    assert.equal(real.requests.length, 1);
    assertBestFallsToLowerRung(result, "refuted");
  });

  it("REAL prover, F1: a removal failure refuses Best, blocks the next analysis's proof with no request, and recovers once removal succeeds", async () => {
    const removal = { failing: true, attempts: 0 };
    const removeScratch = async (dir: string) => {
      removal.attempts += 1;
      if (removal.failing) throw Object.assign(new Error("EBUSY: synthetic removal failure"), { code: "EBUSY" });
      rmSync(dir, { recursive: true, force: true });
    };
    const first = realProof({ probe: muxed1080, removeScratch });
    const refused = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), first.prove));
    assertBestRefusedLocally(refused);
    assert.equal(first.requests.length, 1, "the proof ran and decided");
    assert.equal(first.ledger.outstanding(), 1);
    assert.equal(readdirSync(first.root).length, 1, "one proof's residue");

    // The next analysis on the same Worker (same ledger and root): no request.
    const second = realProof({ probe: muxed1080, removeScratch, ledger: first.ledger, root: first.root });
    const blocked = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), second.prove));
    assertBestRefusedLocally(blocked);
    assert.equal(second.requests.length, 0, "no request while residue remains");
    assert.equal(readdirSync(first.root).length, 1, "and no new scratch");

    // Bounded recovery: removal succeeds, the residue is gone, the rung is admitted again.
    removal.failing = false;
    const third = realProof({ probe: muxed1080, removeScratch, ledger: first.ledger, root: first.root });
    const recovered = await analyzeGenericMediaInternal(PAGE, deps(twoRungs(), third.prove));
    assert.deepEqual(videoIds(recovered.video.presets), ["preset:best", "preset:1080", "preset:720"]);
    const plan = planOf(recovered, "preset:best");
    assert.ok(plan.strategy === "yt-dlp" && plan.generic.operation === "clear-hls-remux", "Best is the proven 1080 again");
    assert.equal(first.ledger.outstanding(), 0);
    assert.deepEqual(readdirSync(first.root), []);
  });
});
