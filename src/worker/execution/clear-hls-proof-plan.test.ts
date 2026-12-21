import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AppError } from "@/lib/errors";
import { VideoMetadataSchema, type WorkerVideoMetadata } from "@/shared/worker/contracts";
import {
  CLEAR_HLS_PROOF_REFUSAL_CODES,
  NO_CLEAR_HLS_PROOF_REFUSALS,
  buildClearHlsMediaPlaylistSelections,
  clearHlsHeightMeetsRequirement,
  clearHlsProofRefusalFor,
  deriveClearHlsProofRefusals,
  placeClearHlsShadowCandidates,
  sameClearHlsOutputRequirement,
  snapshotClearHlsOutputRequirement,
  type ClearHlsMediaPlaylistSelection,
  type ClearHlsMediaPlaylistSelections,
  type ClearHlsOutputRequirement,
  type ClearHlsProofRefusalEntry,
  type ClearHlsShadowCandidate,
  type ClearHlsShadowRung,
} from "../hls/hls-source-selection.ts";
import { GenericPresetSourceSchema, type GenericSourceSelections } from "./generic-source.ts";
import { deriveClearHlsExecutionPlan, deriveExecutionPlan, snapshotClearHlsSelection } from "./format-plan.ts";

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * PURE half of the proof-admitted clear-HLS class.
 *
 *   A  the output requirement a proof-admitted selection carries, parsed by the
 *      same discipline the planner applies to the selection itself;
 *   B  placement and projection carry it unchanged — and a declared-audio
 *      selection keeps exactly its two historical fields;
 *   C  the transient-aware refusal record (G1): derivation and lookup;
 *   D  the planner: the three-field selection snapshot, the schema's rung
 *      binding, and the precedence of a refusal over every family decision.
 *
 * No network, no filesystem, no subprocess. The analysis-side cases live in
 * `analysis/muxed-hls-proof-analysis.server.test.ts`; HLS-4's enforcement of
 * the requirement on the produced output in
 * `hls/hls-processing-output-requirement.server.test.ts`.
 */

const TOKEN = "VERY_PRIVATE_HLS_TOKEN";
const URL_1080 = `https://media.example.invalid/hls/1080/media.m3u8?sig=${TOKEN}`;
const URL_720 = `https://media.example.invalid/hls/720/media.m3u8?sig=${TOKEN}`;

/** The application ladder's shape (the analyzer injects its own RESOLUTION_STEPS). */
const RUNGS: readonly ClearHlsShadowRung[] = Object.freeze([
  { minHeight: 2160, id: "preset:2160" },
  { minHeight: 1440, id: "preset:1440" },
  { minHeight: 1080, id: "preset:1080" },
  { minHeight: 720, id: "preset:720" },
  { minHeight: 480, id: "preset:480" },
  { minHeight: 360, id: "preset:360" },
  { minHeight: 240, id: "preset:240" },
  { minHeight: 144, id: "preset:144" },
]);

const requirement = (
  minHeight = 1080,
  maxHeightExclusive: number | null = 1440,
  maxDurationSeconds = 7200,
): ClearHlsOutputRequirement => Object.freeze({ minHeight, maxHeightExclusive, maxDurationSeconds });

/** What the analyzer builds for a proof-admitted rendition: a frozen three-field literal. */
const admitted = (
  playlistUrl = URL_1080,
  height: number | null = 1080,
  outputRequirement: unknown = requirement(),
): ClearHlsMediaPlaylistSelection =>
  Object.freeze({ playlistUrl, height, outputRequirement }) as ClearHlsMediaPlaylistSelection;

const declared = (playlistUrl = URL_1080, height: number | null = 1080): ClearHlsMediaPlaylistSelection =>
  Object.freeze({ playlistUrl, height });

function trappedGetter(): { readonly trap: { calls: number }; readonly get: () => number } {
  const trap = { calls: 0 };
  return {
    trap,
    get: () => {
      trap.calls += 1;
      return 1080;
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// A. The output requirement
// ─────────────────────────────────────────────────────────────────────────────

describe("output requirement: parsed, never trusted", () => {
  it("captures a well-formed requirement into a frozen copy of its own", () => {
    const original = requirement(1080, 1440, 7200);
    const captured = snapshotClearHlsOutputRequirement(original);
    assert.deepEqual(captured, { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 });
    assert.ok(Object.isFrozen(captured));
    assert.notEqual(captured, original, "a copy, never the supplied object");
    assert.deepEqual(Reflect.ownKeys(captured!), ["minHeight", "maxHeightExclusive", "maxDurationSeconds"]);
  });

  it("accepts the tallest rung's open ceiling and the ladder's extremes", () => {
    assert.deepEqual(snapshotClearHlsOutputRequirement(requirement(2160, null)), requirement(2160, null));
    assert.deepEqual(snapshotClearHlsOutputRequirement(requirement(1, 16_384)), requirement(1, 16_384));
    assert.deepEqual(snapshotClearHlsOutputRequirement(requirement(16_384, null)), requirement(16_384, null));
    assert.deepEqual(snapshotClearHlsOutputRequirement(requirement(144, 240, 0.5)), requirement(144, 240, 0.5));
  });

  it("refuses every non-object, an unfrozen object and an exotic prototype", () => {
    for (const bad of [undefined, null, 0, "x", true, Symbol("r"), [] as unknown]) {
      assert.equal(snapshotClearHlsOutputRequirement(bad), null, String(bad));
    }
    assert.equal(snapshotClearHlsOutputRequirement({ minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 }), null);
    const nullProto = Object.freeze(Object.assign(Object.create(null), { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 }));
    assert.equal(snapshotClearHlsOutputRequirement(nullProto), null);
    class Requirement {
      minHeight = 1080;
      maxHeightExclusive = 1440;
      maxDurationSeconds = 7200;
    }
    assert.equal(snapshotClearHlsOutputRequirement(Object.freeze(new Requirement())), null);
  });

  it("refuses a missing, extra, symbol-keyed or non-enumerable field", () => {
    assert.equal(snapshotClearHlsOutputRequirement(Object.freeze({ minHeight: 1080, maxHeightExclusive: 1440 })), null);
    assert.equal(snapshotClearHlsOutputRequirement(Object.freeze({ ...requirement(), extra: 1 })), null);
    assert.equal(snapshotClearHlsOutputRequirement(Object.freeze({ ...requirement(), [Symbol("x")]: 1 })), null);
    const hidden = { ...requirement() };
    Object.defineProperty(hidden, "hidden", { value: 1, enumerable: false });
    assert.equal(snapshotClearHlsOutputRequirement(Object.freeze(hidden)), null);
    // Three keys, but not the three fields.
    assert.equal(snapshotClearHlsOutputRequirement(Object.freeze({ minHeight: 1080, maxHeight: 1440, maxDurationSeconds: 7200 })), null);
  });

  it("refuses an accessor-backed field WITHOUT invoking it", () => {
    const { trap, get } = trappedGetter();
    const value = {} as Record<string, unknown>;
    Object.defineProperty(value, "minHeight", { get, enumerable: true });
    Object.defineProperty(value, "maxHeightExclusive", { value: 1440, enumerable: true });
    Object.defineProperty(value, "maxDurationSeconds", { value: 7200, enumerable: true });
    assert.equal(snapshotClearHlsOutputRequirement(Object.freeze(value)), null);
    assert.equal(trap.calls, 0);
  });

  it("refuses heights outside the observed-height contract, a ceiling at or below the floor", () => {
    for (const [min, max] of [
      [0, 1440],
      [-1, 1440],
      [1080.5, 1440],
      [16_385, null],
      [1080, 1080],
      [1080, 720],
      [1080, 16_385],
      [1080, 1440.5],
    ] as const) {
      assert.equal(snapshotClearHlsOutputRequirement(requirement(min, max)), null, `${min}/${max}`);
    }
    for (const [min, max] of [["1080", 1440], [1080, "1440"], [null, 1440], [1080, undefined]] as const) {
      const value = Object.freeze({ minHeight: min, maxHeightExclusive: max, maxDurationSeconds: 7200 });
      assert.equal(snapshotClearHlsOutputRequirement(value), null, `${String(min)}/${String(max)}`);
    }
  });

  it("refuses a duration limit that is not a finite positive number", () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "7200", null]) {
      const value = Object.freeze({ minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: bad });
      assert.equal(snapshotClearHlsOutputRequirement(value), null, String(bad));
    }
  });

  it("places a height on the requirement's rung by the half-open interval", () => {
    const r = requirement(1080, 1440);
    assert.equal(clearHlsHeightMeetsRequirement(1079, r), false);
    assert.equal(clearHlsHeightMeetsRequirement(1080, r), true);
    assert.equal(clearHlsHeightMeetsRequirement(1439, r), true);
    assert.equal(clearHlsHeightMeetsRequirement(1440, r), false);
    const top = requirement(2160, null);
    assert.equal(clearHlsHeightMeetsRequirement(2159, top), false);
    assert.equal(clearHlsHeightMeetsRequirement(16_384, top), true);
  });

  it("compares two optional requirements field by field", () => {
    assert.equal(sameClearHlsOutputRequirement(undefined, undefined), true);
    assert.equal(sameClearHlsOutputRequirement(requirement(), undefined), false);
    assert.equal(sameClearHlsOutputRequirement(undefined, requirement()), false);
    assert.equal(sameClearHlsOutputRequirement(requirement(), requirement()), true);
    assert.equal(sameClearHlsOutputRequirement(requirement(1080), requirement(720, 1440)), false);
    assert.equal(sameClearHlsOutputRequirement(requirement(1080, 1440), requirement(1080, null)), false);
    assert.equal(sameClearHlsOutputRequirement(requirement(1080, 1440, 7200), requirement(1080, 1440, 300)), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// B. Placement and projection carry it
// ─────────────────────────────────────────────────────────────────────────────

describe("placement and projection: the requirement travels, and only where it was given", () => {
  const candidate = (
    playlistUrl: string,
    height: number,
    index: number,
    outputRequirement?: ClearHlsOutputRequirement,
  ): ClearHlsShadowCandidate =>
    Object.freeze(
      outputRequirement === undefined
        ? { playlistUrl, height, index }
        : { playlistUrl, height, index, outputRequirement },
    );

  it("keeps a declared-audio selection to EXACTLY its two historical fields", () => {
    const map = buildClearHlsMediaPlaylistSelections([candidate(URL_720, 720, 0)], RUNGS);
    for (const id of ["preset:best", "preset:720"]) {
      assert.deepEqual(Reflect.ownKeys(map[id]!), ["playlistUrl", "height"], id);
      assert.equal(Object.hasOwn(map[id]!, "outputRequirement"), false);
    }
  });

  it("carries a proof-admitted candidate's requirement as a frozen COPY, on Best and on its rung", () => {
    const r = requirement(1080, 1440);
    const map = buildClearHlsMediaPlaylistSelections(
      [candidate(URL_720, 720, 0), candidate(URL_1080, 1080, 1, r)],
      RUNGS,
    );
    for (const id of ["preset:best", "preset:1080"]) {
      const s = map[id]!;
      assert.deepEqual(Reflect.ownKeys(s), ["playlistUrl", "height", "outputRequirement"], id);
      assert.deepEqual(s.outputRequirement, r);
      assert.notEqual(s.outputRequirement, r, "detached from the candidate");
      assert.ok(Object.isFrozen(s) && Object.isFrozen(s.outputRequirement));
    }
    assert.deepEqual(Reflect.ownKeys(map["preset:720"]!), ["playlistUrl", "height"]);
  });

  it("places proof-admitted candidates by exactly the same rules as declared ones", () => {
    const r = requirement(1080, 1440);
    const withReq = placeClearHlsShadowCandidates(
      [candidate(URL_1080, 1080, 0, r), candidate(URL_720, 720, 1)],
      RUNGS,
    );
    const without = placeClearHlsShadowCandidates([candidate(URL_1080, 1080, 0), candidate(URL_720, 720, 1)], RUNGS);
    assert.deepEqual(Object.keys(withReq), Object.keys(without));
    for (const id of Object.keys(without)) {
      assert.equal(withReq[id]!.playlistUrl, without[id]!.playlistUrl, id);
      assert.equal(withReq[id]!.index, without[id]!.index, id);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// C. The refusal record (G1)
// ─────────────────────────────────────────────────────────────────────────────

describe("G1 refusal record: derivation", () => {
  const entry = (
    rungMinHeight: number,
    refusal: ClearHlsProofRefusalEntry["refusal"],
  ): ClearHlsProofRefusalEntry => Object.freeze({ presetId: `preset:${rungMinHeight}`, rungMinHeight, refusal });

  it("is the shared empty record when nothing refuses", () => {
    assert.equal(deriveClearHlsProofRefusals([], 1080), NO_CLEAR_HLS_PROOF_REFUSALS);
    assert.equal(deriveClearHlsProofRefusals([entry(2160, null), entry(1440, null)], 720), NO_CLEAR_HLS_PROOF_REFUSALS);
    assert.equal(deriveClearHlsProofRefusals([entry(2160, null)], null), NO_CLEAR_HLS_PROOF_REFUSALS);
    assert.deepEqual(NO_CLEAR_HLS_PROOF_REFUSALS, { best: null, presets: {} });
    assert.ok(Object.isFrozen(NO_CLEAR_HLS_PROOF_REFUSALS) && Object.isFrozen(NO_CLEAR_HLS_PROOF_REFUSALS.presets));
  });

  it("records every refusing rung for its own explicit preset", () => {
    const record = deriveClearHlsProofRefusals(
      [entry(2160, "TIMEOUT"), entry(1440, null), entry(1080, "NETWORK_ERROR")],
      720,
    );
    assert.deepEqual(record.presets, { "preset:2160": "TIMEOUT", "preset:1080": "NETWORK_ERROR" });
    assert.ok(Object.isFrozen(record) && Object.isFrozen(record.presets));
  });

  it("refuses Best only for a refusing rung TALLER than the final Best, with the tallest one's code", () => {
    assert.equal(deriveClearHlsProofRefusals([entry(1080, "NETWORK_ERROR")], 720).best, "NETWORK_ERROR");
    assert.equal(deriveClearHlsProofRefusals([entry(1080, "NETWORK_ERROR")], 1080).best, null, "the same rung is not taller");
    assert.equal(deriveClearHlsProofRefusals([entry(720, "NETWORK_ERROR")], 1080).best, null, "a lower rung never refuses Best");
    assert.equal(
      deriveClearHlsProofRefusals([entry(1440, "NETWORK_ERROR"), entry(2160, "TIMEOUT"), entry(1080, "PROCESSING_FAILED")], 720).best,
      "TIMEOUT",
    );
  });

  it("counts every refusing rung as taller when the final Best has no named rung", () => {
    assert.equal(deriveClearHlsProofRefusals([entry(144, "PROCESSING_FAILED")], null).best, "PROCESSING_FAILED");
    assert.equal(deriveClearHlsProofRefusals([entry(144, "NETWORK_ERROR"), entry(480, "TIMEOUT")], null).best, "TIMEOUT");
  });

  it("does not depend on the order of the entries", () => {
    const entries = [entry(2160, "TIMEOUT"), entry(1440, "NETWORK_ERROR"), entry(1080, null), entry(720, "PROCESSING_FAILED")];
    const permutations = (xs: ClearHlsProofRefusalEntry[]): ClearHlsProofRefusalEntry[][] =>
      xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
    // Compared as maps (key order is not part of the record's meaning).
    for (const best of [null, 480, 1080, 2160]) {
      const reference = deriveClearHlsProofRefusals(entries, best);
      for (const order of permutations(entries)) {
        assert.deepEqual(deriveClearHlsProofRefusals(order, best), reference, `best=${best}`);
      }
    }
  });

  it("is the closed set of three EXISTING public codes", () => {
    assert.deepEqual([...CLEAR_HLS_PROOF_REFUSAL_CODES], ["TIMEOUT", "NETWORK_ERROR", "PROCESSING_FAILED"]);
    assert.ok(Object.isFrozen(CLEAR_HLS_PROOF_REFUSAL_CODES));
    for (const code of CLEAR_HLS_PROOF_REFUSAL_CODES) assert.ok(new AppError(code).code === code);
  });
});

describe("G1 refusal record: lookup", () => {
  const record = Object.freeze({
    best: "TIMEOUT" as const,
    presets: Object.freeze({ "preset:2160": "TIMEOUT" as const, "preset:1440": "NETWORK_ERROR" as const }),
  });

  it("refuses nothing when no proof ran", () => {
    for (const id of ["preset:best", "preset:1080", "preset:audio", "preset:mp3", "direct-original"]) {
      assert.equal(clearHlsProofRefusalFor(undefined, id), null, id);
    }
  });

  it("answers Best from `best`, a rung from its own entry, and anything else with nothing", () => {
    assert.equal(clearHlsProofRefusalFor(record, "preset:best"), "TIMEOUT");
    assert.equal(clearHlsProofRefusalFor(record, "preset:2160"), "TIMEOUT");
    assert.equal(clearHlsProofRefusalFor(record, "preset:1440"), "NETWORK_ERROR");
    for (const id of ["preset:1080", "preset:720", "preset:audio", "preset:mp3", "direct-original", "toString", "__proto__"]) {
      assert.equal(clearHlsProofRefusalFor(record, id), null, id);
    }
    assert.equal(clearHlsProofRefusalFor(NO_CLEAR_HLS_PROOF_REFUSALS, "preset:best"), null);
  });

  it("refuses a malformed record as a local failure instead of reading past it", () => {
    const malformed: unknown[] = [
      null,
      "TIMEOUT",
      7,
      {},
      { best: null },
      { presets: {} },
      { best: "OOPS", presets: {} },
      { best: undefined, presets: {} },
      { best: null, presets: null },
      { best: null, presets: "x" },
    ];
    for (const bad of malformed) {
      for (const id of ["preset:best", "preset:1080", "preset:audio"]) {
        assert.equal(clearHlsProofRefusalFor(bad, id), "PROCESSING_FAILED", `${JSON.stringify(bad)} / ${id}`);
      }
    }
    assert.equal(clearHlsProofRefusalFor({ best: null, presets: { "preset:1080": "NOPE" } }, "preset:1080"), "PROCESSING_FAILED");
    assert.equal(clearHlsProofRefusalFor({ best: null, presets: { "preset:1080": null } }, "preset:1080"), "PROCESSING_FAILED");
  });

  it("reads own data properties only, and never invokes an accessor", () => {
    let calls = 0;
    const getter = () => {
      calls += 1;
      return "TIMEOUT";
    };
    const accessorBest = { presets: {} } as Record<string, unknown>;
    Object.defineProperty(accessorBest, "best", { get: getter, enumerable: true });
    assert.equal(clearHlsProofRefusalFor(accessorBest, "preset:best"), "PROCESSING_FAILED");
    const accessorPreset = {} as Record<string, unknown>;
    Object.defineProperty(accessorPreset, "preset:1080", { get: getter, enumerable: true });
    assert.equal(clearHlsProofRefusalFor({ best: null, presets: accessorPreset }, "preset:1080"), "PROCESSING_FAILED");
    const inheritedBest = Object.create({ best: "TIMEOUT" }) as Record<string, unknown>;
    inheritedBest.presets = {};
    assert.equal(clearHlsProofRefusalFor(inheritedBest, "preset:best"), "PROCESSING_FAILED", "an inherited best is no best");
    const inheritedPreset = Object.create({ "preset:1080": "TIMEOUT" }) as Record<string, unknown>;
    assert.equal(clearHlsProofRefusalFor({ best: null, presets: inheritedPreset }, "preset:1080"), null);
    assert.equal(calls, 0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D. The planner
// ─────────────────────────────────────────────────────────────────────────────

describe("planner snapshot: a proof-admitted selection has exactly one optional third field", () => {
  it("captures the selection and a frozen copy of its requirement", () => {
    const r = requirement(1080, 1440, 7200);
    const source = snapshotClearHlsSelection(admitted(URL_1080, 1080, r));
    assert.deepEqual(source, { playlistUrl: URL_1080, height: 1080, outputRequirement: r });
    assert.ok(Object.isFrozen(source) && Object.isFrozen(source!.outputRequirement));
    assert.notEqual(source!.outputRequirement, r);
  });

  it("keeps a declared selection's snapshot at two fields", () => {
    const source = snapshotClearHlsSelection(declared());
    assert.deepEqual(Reflect.ownKeys(source!), ["playlistUrl", "height"]);
  });

  it("binds the requirement to the selection's own claimed height", () => {
    for (const height of [null, 720, 1079, 1440, 2160]) {
      assert.equal(snapshotClearHlsSelection(admitted(URL_1080, height)), null, String(height));
    }
    assert.ok(snapshotClearHlsSelection(admitted(URL_1080, 1439)));
    assert.ok(snapshotClearHlsSelection(admitted(URL_1080, 4320, requirement(2160, null))));
  });

  it("refuses a malformed requirement, a fourth field, and an accessor in either place", () => {
    assert.equal(snapshotClearHlsSelection(admitted(URL_1080, 1080, { minHeight: 1080, maxHeightExclusive: 1440, maxDurationSeconds: 7200 })), null, "unfrozen");
    assert.equal(snapshotClearHlsSelection(admitted(URL_1080, 1080, null)), null);
    assert.equal(
      snapshotClearHlsSelection(Object.freeze({ playlistUrl: URL_1080, height: 1080, outputRequirement: undefined })),
      null,
      "the key present with no value",
    );
    assert.equal(snapshotClearHlsSelection(admitted(URL_1080, 1080, requirement(1080, 720))), null);
    assert.equal(
      snapshotClearHlsSelection(Object.freeze({ playlistUrl: URL_1080, height: 1080, outputRequirement: requirement(), extra: 1 })),
      null,
    );
    assert.equal(snapshotClearHlsSelection(Object.freeze({ playlistUrl: URL_1080, height: 1080, other: requirement() })), null);

    let calls = 0;
    const outer = { playlistUrl: URL_1080, height: 1080 } as Record<string, unknown>;
    Object.defineProperty(outer, "outputRequirement", {
      get: () => {
        calls += 1;
        return requirement();
      },
      enumerable: true,
    });
    assert.equal(snapshotClearHlsSelection(Object.freeze(outer)), null);
    const inner = { maxHeightExclusive: 1440, maxDurationSeconds: 7200 } as Record<string, unknown>;
    Object.defineProperty(inner, "minHeight", {
      get: () => {
        calls += 1;
        return 1080;
      },
      enumerable: true,
    });
    assert.equal(snapshotClearHlsSelection(admitted(URL_1080, 1080, Object.freeze(inner))), null);
    assert.equal(calls, 0, "no accessor was invoked");
  });

  it("carries the requirement into the frozen HLS-6 plan, detached from the analysis map", () => {
    const r = requirement(1080, 1440, 7200);
    const map: ClearHlsMediaPlaylistSelections = Object.freeze({ "preset:1080": admitted(URL_1080, 1080, r) });
    const plan = deriveClearHlsExecutionPlan(map, "preset:1080");
    assert.deepEqual(plan.source, { playlistUrl: URL_1080, height: 1080, outputRequirement: r });
    assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.source) && Object.isFrozen(plan.source.outputRequirement));
    assert.notEqual(plan.source.outputRequirement, r);
    const declaredPlan = deriveClearHlsExecutionPlan(Object.freeze({ "preset:1080": declared() }), "preset:1080");
    assert.equal(Object.hasOwn(declaredPlan.source, "outputRequirement"), false, "a declared plan is what it always was");
  });

  it("refuses — with no substitution — a selection whose requirement does not contain its height", () => {
    const map: ClearHlsMediaPlaylistSelections = Object.freeze({ "preset:1080": admitted(URL_1080, 720) });
    assert.throws(
      () => deriveClearHlsExecutionPlan(map, "preset:1080"),
      (err: unknown) => err instanceof AppError && err.code === "FORMAT_UNAVAILABLE" && !err.message.includes(TOKEN),
    );
  });
});

describe("planner precedence (G1): a refusal is evaluated before ANY family may fulfil the request", () => {
  type PresetShape = { id: string; hls: boolean };
  const meta = (presets: PresetShape[]): WorkerVideoMetadata =>
    VideoMetadataSchema.parse({
      title: "A Clip",
      thumbnail: null,
      duration: 60,
      source: "example.invalid",
      extractor: "yt-dlp",
      webpageUrl: "https://example.invalid/watch/abc",
      formats: [],
      presets: presets.map((p) => ({
        id: p.id,
        label: p.id,
        resolution: "720p",
        container: "mp4",
        fileSize: null,
        hasVideo: true,
        hasAudio: true,
        formatId: p.id,
        videoCodec: p.hls ? null : "h264",
        audioCodec: p.hls ? null : "aac",
        fps: null,
      })),
      capabilities: { mp3: true, merge: false },
    });
  const progressive720: GenericSourceSelections = {
    "preset:best": GenericPresetSourceSchema.parse({
      kind: "single",
      source: {
        formatId: "22",
        protocol: "https",
        container: "mp4",
        hasVideo: true,
        hasAudio: true,
        videoConstraint: "codec-present",
        audioConstraint: "codec-present",
        fileSize: null,
      },
    }),
    "preset:720": GenericPresetSourceSchema.parse({
      kind: "single",
      source: {
        formatId: "22",
        protocol: "https",
        container: "mp4",
        hasVideo: true,
        hasAudio: true,
        videoConstraint: "codec-present",
        audioConstraint: "codec-present",
        fileSize: null,
      },
    }),
  };
  const analysis = (hlsProofRefusals?: unknown) => ({
    strategy: "yt-dlp" as const,
    video: meta([
      { id: "preset:best", hls: false },
      { id: "preset:720", hls: false },
    ]),
    selections: progressive720,
    hlsSelections: Object.freeze({}),
    separateHlsSelections: {},
    ...(hlsProofRefusals === undefined ? {} : { hlsProofRefusals }),
  });
  const refusedWith = (run: () => unknown, code: string) =>
    assert.throws(run, (err: unknown) => err instanceof AppError && err.code === code);

  it("without a record, the progressive Best proceeds exactly as before", () => {
    const plan = deriveExecutionPlan(analysis(), "preset:best");
    assert.ok(plan.strategy === "yt-dlp" && plan.generic.operation === "keep-original");
    const empty = deriveExecutionPlan(analysis(NO_CLEAR_HLS_PROOF_REFUSALS), "preset:best");
    assert.deepEqual(empty, plan);
  });

  it("refuses the otherwise-available lower Best, and the refusing rung itself, with the recorded code", () => {
    for (const code of CLEAR_HLS_PROOF_REFUSAL_CODES) {
      const record = Object.freeze({ best: code, presets: Object.freeze({ "preset:1080": code }) });
      refusedWith(() => deriveExecutionPlan(analysis(record), "preset:best"), code);
      refusedWith(() => deriveExecutionPlan(analysis(record), "preset:1080"), code);
      const lower = deriveExecutionPlan(analysis(record), "preset:720");
      assert.ok(lower.strategy === "yt-dlp" && lower.generic.operation === "keep-original", "an unrefused rung proceeds");
    }
  });

  it("precedes even an advertised clear-HLS owner of the same rung", () => {
    const owned = {
      strategy: "yt-dlp" as const,
      video: meta([
        { id: "preset:best", hls: true },
        { id: "preset:1080", hls: true },
      ]),
      selections: {},
      hlsSelections: Object.freeze({ "preset:best": declared(), "preset:1080": declared() }),
      separateHlsSelections: {},
    };
    assert.equal(deriveExecutionPlan(owned, "preset:1080").strategy, "yt-dlp", "the control derives a plan");
    const record = Object.freeze({ best: "NETWORK_ERROR" as const, presets: Object.freeze({ "preset:1080": "NETWORK_ERROR" as const }) });
    refusedWith(() => deriveExecutionPlan({ ...owned, hlsProofRefusals: record }, "preset:1080"), "NETWORK_ERROR");
    refusedWith(() => deriveExecutionPlan({ ...owned, hlsProofRefusals: record }, "preset:best"), "NETWORK_ERROR");
  });

  /** A plan, or the refusing code: comparable whichever way the planner answers. */
  const outcome = (run: () => unknown): unknown => {
    try {
      return { plan: run() };
    } catch (err) {
      return { refused: err instanceof AppError ? err.code : `non-AppError: ${String(err)}` };
    }
  };

  it("changes nothing for an audio product, whose rung no proof can name", () => {
    const record = Object.freeze({ best: "TIMEOUT" as const, presets: Object.freeze({ "preset:1080": "TIMEOUT" as const }) });
    const audioSelections: GenericSourceSelections = {
      ...progressive720,
      "preset:audio": GenericPresetSourceSchema.parse({
        kind: "single",
        source: {
          formatId: "140",
          protocol: "https",
          container: "m4a",
          hasVideo: false,
          hasAudio: true,
          videoConstraint: "absent",
          audioConstraint: "codec-present",
          fileSize: null,
        },
      }),
    };
    for (const id of ["preset:audio", "preset:mp3"]) {
      const without = outcome(() => deriveExecutionPlan({ ...analysis(), selections: audioSelections }, id));
      const withRecord = outcome(() => deriveExecutionPlan({ ...analysis(record), selections: audioSelections }, id));
      assert.deepEqual(withRecord, without, id);
    }
  });

  it("is never read on the direct strategy, even when it is not a record at all", () => {
    const direct = (hlsProofRefusals?: unknown) => ({
      strategy: "direct" as const,
      video: meta([{ id: "preset:best", hls: false }]),
      selections: {},
      hlsSelections: {},
      separateHlsSelections: {},
      ...(hlsProofRefusals === undefined ? {} : { hlsProofRefusals }),
    });
    for (const id of ["direct-original", "preset:best"]) {
      assert.deepEqual(outcome(() => deriveExecutionPlan(direct("not even a record"), id)), outcome(() => deriveExecutionPlan(direct(), id)), id);
    }
  });
});
