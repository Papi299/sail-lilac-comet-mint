import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcess, SpawnOptions } from "node:child_process";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { config } from "../../lib/config.ts";
import { AppError, ERROR_MESSAGES } from "../../lib/errors.ts";
import { ProcessOutputLimitError, setProcessRunnerTestHooks, type SpawnImpl } from "./process-runner.server.ts";
import {
  LocalProbeFault,
  MAX_PROBE_STREAM_HEIGHT,
  buildOutputProbeArgs,
  buildPacketProbeArgs,
  buildProbeArgs,
  hasLocalMediaOutputFacts,
  parseOutputProbeDocument,
  parsePacketProbeDocument,
  parseProbeDocument,
  parseProbeDurationUs,
  probeLocalMedia,
  probeLocalMediaWithPacketCounts,
  probeLocalMediaWithStartTime,
  resolveFfprobePath,
  type LocalMediaProbe,
  type LocalProbeFaultKind,
  type LocalProbeOptions,
} from "./ffprobe.server.ts";

/**
 * VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-COMPATIBILITY-IMPLEMENTATION-001: the
 * two opt-in probe projections — the PACKET-COUNTED probe of the analysis-time
 * first-resource proof, and the OUTPUT-FACTS projection of HLS-4's existing
 * output probe — and proof that every other probe is unchanged.
 *
 * Nothing here starts a real process: every spawn is scripted.
 */

const ISO = "mov,mp4,m4a,3gp,3g2,mj2";

function assertProcessingFailed(fn: () => unknown | Promise<unknown>, label?: string): Promise<void> {
  return assert.rejects(
    async () => await fn(),
    (err: unknown) => {
      assert.ok(err instanceof AppError, `expected AppError, got ${String(err)}`);
      assert.equal(err.code, "PROCESSING_FAILED", label);
      return true;
    },
    label,
  );
}

function counted(streams: readonly Record<string, unknown>[], formatName = "mpegts"): string {
  return JSON.stringify({ programs: [{ streams }], streams, format: { format_name: formatName } });
}

// ── argv ─────────────────────────────────────────────────────────────────────

describe("packet-counted probe argv", () => {
  it("is the shape probe's security prefix plus -count_packets and two more entries, nothing else", () => {
    for (const [family, demuxer] of [["mpegts", "mpegts"], ["iso-bmff", "mov"], ["webm", "matroska"]] as const) {
      assert.deepEqual(buildPacketProbeArgs({ family, inputPath: "/w/first.ts" }), [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-f",
        demuxer,
        "-count_packets",
        "-print_format",
        "json",
        "-show_entries",
        "format=format_name:stream=codec_type,nb_read_packets,height",
        "-i",
        "/w/first.ts",
      ]);
    }
  });

  it("requests no tag, title, codec name, duration or file name", () => {
    const args = buildPacketProbeArgs({ family: "mpegts", inputPath: "/w/x" });
    const entries = args[args.indexOf("-show_entries") + 1]!;
    for (const forbidden of ["tags", "title", "comment", "codec_name", "duration", "filename", "frame"]) {
      assert.equal(entries.includes(forbidden), false, forbidden);
    }
    assert.equal(args[args.indexOf("-protocol_whitelist") + 1], "file");
  });
});

describe("output-facts probe argv", () => {
  it("is the shape probe's argv with exactly format.duration and stream height added", () => {
    assert.deepEqual(buildOutputProbeArgs({ family: "iso-bmff", inputPath: "/w/hls-output.mp4" }), [
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-f",
      "mov",
      "-print_format",
      "json",
      "-show_entries",
      "format=format_name,duration:stream=codec_type,height",
      "-i",
      "/w/hls-output.mp4",
    ]);
    const args = buildOutputProbeArgs({ family: "iso-bmff", inputPath: "/w/x" });
    assert.equal(args.includes("-count_packets"), false);
    const entries = args[args.indexOf("-show_entries") + 1]!;
    for (const forbidden of ["tags", "title", "comment", "codec_name", "filename", "packet", "frame"]) {
      assert.equal(entries.includes(forbidden), false, forbidden);
    }
  });

  it("leaves the default shape argv token for token as it was", () => {
    assert.deepEqual(buildProbeArgs({ family: "iso-bmff", inputPath: "/w/x" }), [
      "-v", "error", "-protocol_whitelist", "file", "-f", "mov", "-print_format", "json",
      "-show_entries", "format=format_name:stream=codec_type", "-i", "/w/x",
    ]);
  });
});

// ── Parsers ──────────────────────────────────────────────────────────────────

describe("packet-counted document parser", () => {
  it("returns family, kind, read-packet count and video height — nothing else", () => {
    const probe = parsePacketProbeDocument(
      counted([
        { codec_type: "video", nb_read_packets: "48", height: 1080, codec_name: "h264", tags: { title: "x" } },
        { codec_type: "audio", nb_read_packets: "94", height: 1080 },
      ]),
    );
    assert.deepEqual(probe, {
      family: "mpegts",
      streams: [
        { kind: "video", packets: 48, height: 1080 },
        { kind: "audio", packets: 94, height: null },
      ],
    });
    assert.ok(Object.isFrozen(probe) && Object.isFrozen(probe.streams) && Object.isFrozen(probe.streams[0]));
  });

  it("reads the top-level streams only (MPEG-TS repeats them inside programs)", () => {
    const probe = parsePacketProbeDocument(counted([{ codec_type: "video", nb_read_packets: "1", height: 720 }]));
    assert.equal(probe.streams.length, 1);
  });

  it("accepts a zero count — the evidence the proof needs to REFUTE", () => {
    const probe = parsePacketProbeDocument(
      counted([
        { codec_type: "video", nb_read_packets: "50", height: 480 },
        { codec_type: "audio", nb_read_packets: "0" },
      ]),
    );
    assert.equal(probe.streams[1]!.packets, 0);
  });

  it("reads an ABSENT count as zero read packets — how the accepted image's ffprobe prints zero", () => {
    // The `streams` array below is VERBATIM what `/usr/bin/ffprobe` of the
    // accepted Worker image printed with `-count_packets` for the first 1 MiB
    // of a synthetic TS segment whose audio stream is declared but carries no
    // packet: design record VIDEOFETCH-CLEAR-HLS-INCOMPLETE-METADATA-
    // COMPATIBILITY-DESIGN-001, `evidence/P-prefix/emptyaudio.json`
    // (`tierP_packetsOn1MiBPrefix`; file sha256 f4b616042f386c11…, listed in
    // that record's SHA256SUMS). That run asked for `stream=codec_type,
    // nb_read_packets` only and kept the `streams` array alone, so the
    // `programs` and `format` wrapper `counted()` adds is not part of it. The
    // same record's prefix table never shows a printed "0" in 76 zero-packet
    // observations: the key is simply absent.
    const captured = [{ codec_type: "video", nb_read_packets: "39" }, { codec_type: "audio" }];
    const probe = parsePacketProbeDocument(counted(captured));
    assert.deepEqual(probe, {
      family: "mpegts",
      streams: [
        { kind: "video", packets: 39, height: null },
        { kind: "audio", packets: 0, height: null },
      ],
    });
  });

  it("fails the whole probe when any stream's count is PRESENT but malformed", async () => {
    for (const value of [48, "-1", "01", "1e3", " 1", "1.0", "12345678901", "", null, "N/A"]) {
      const stream: Record<string, unknown> = { codec_type: "video", height: 1080, nb_read_packets: value };
      await assertProcessingFailed(
        () => parsePacketProbeDocument(counted([stream, { codec_type: "audio", nb_read_packets: "3" }])),
        String(value),
      );
    }
  });

  it("carries a video height only when it is a whole height within the contract", () => {
    const heightOf = (height: unknown) =>
      parsePacketProbeDocument(counted([{ codec_type: "video", nb_read_packets: "1", ...(height === undefined ? {} : { height }) }]))
        .streams[0]!.height;
    assert.equal(heightOf(1080), 1080);
    assert.equal(heightOf(1), 1);
    assert.equal(heightOf(MAX_PROBE_STREAM_HEIGHT), MAX_PROBE_STREAM_HEIGHT);
    for (const bad of [undefined, 0, -1, 1080.5, "1080", MAX_PROBE_STREAM_HEIGHT + 1, null]) {
      assert.equal(heightOf(bad), null, String(bad));
    }
  });

  it("keeps the shape parser's refusals: family, stream kinds, empty, too many, not JSON", async () => {
    await assertProcessingFailed(() => parsePacketProbeDocument(counted([{ codec_type: "video", nb_read_packets: "1" }], "hls")));
    await assertProcessingFailed(() =>
      parsePacketProbeDocument(counted([{ codec_type: "subtitle", nb_read_packets: "1" }])),
    );
    await assertProcessingFailed(() => parsePacketProbeDocument(counted([{ codec_type: "data", nb_read_packets: "1" }])));
    await assertProcessingFailed(() => parsePacketProbeDocument(counted([])));
    await assertProcessingFailed(() =>
      parsePacketProbeDocument(counted(Array.from({ length: 17 }, () => ({ codec_type: "audio", nb_read_packets: "1" })))),
    );
    await assertProcessingFailed(() => parsePacketProbeDocument("{not json"));
  });
});

describe("output-facts document parser", () => {
  const doc = (format: Record<string, unknown>, streams: readonly Record<string, unknown>[]) =>
    JSON.stringify({ programs: [], streams, format: { format_name: ISO, ...format } });

  it("returns the shape plus video height and duration in microseconds", () => {
    const probe = parseOutputProbeDocument(
      doc({ duration: "12.480000" }, [{ codec_type: "video", height: 720 }, { codec_type: "audio" }]),
    );
    assert.deepEqual(probe, { family: "iso-bmff", streams: ["video", "audio"], videoHeight: 720, durationUs: 12_480_000 });
    assert.ok(Object.isFrozen(probe));
    assert.equal(hasLocalMediaOutputFacts(probe), true);
  });

  it("reports a missing or malformed fact as null, never as a failure of the shape", () => {
    const shape = [{ codec_type: "video" }, { codec_type: "audio" }];
    for (const duration of [undefined, "N/A", "-1.000000", "1e3", 12, "12.48", "2147483648.000000"]) {
      const probe = parseOutputProbeDocument(doc(duration === undefined ? {} : { duration }, shape));
      assert.equal(probe.durationUs, null, String(duration));
      assert.equal(probe.videoHeight, null);
      assert.equal(hasLocalMediaOutputFacts(probe), true);
    }
  });

  it("reads the height only for exactly one video stream", () => {
    const two = parseOutputProbeDocument(
      doc({ duration: "1.000000" }, [{ codec_type: "video", height: 720 }, { codec_type: "video", height: 1080 }, { codec_type: "audio" }]),
    );
    assert.equal(two.videoHeight, null);
  });

  it("fails in exactly the cases the shape parser fails", async () => {
    for (const bad of [
      doc({}, [{ codec_type: "subtitle" }]),
      doc({}, []),
      JSON.stringify({ streams: [{ codec_type: "video" }], format: { format_name: "hls" } }),
      "nope",
    ]) {
      await assertProcessingFailed(() => parseOutputProbeDocument(bad));
      await assertProcessingFailed(() => parseProbeDocument(bad));
    }
  });
});

describe("duration parsing", () => {
  it("accepts ffprobe's exact %f text only, as integer microseconds", () => {
    assert.equal(parseProbeDurationUs("0.000000"), 0);
    assert.equal(parseProbeDurationUs("1.000001"), 1_000_001);
    assert.equal(parseProbeDurationUs("7200.000000"), 7_200_000_000);
    assert.equal(parseProbeDurationUs("2147483647.999999"), 2_147_483_647_999_999);
    for (const bad of ["2147483648.000000", "-0.000000", "-1.000000", "01.000000", " 1.000000", "1.000000 ", "1", "1.0", "1e3", "N/A", "", "0x10.000000"]) {
      assert.equal(parseProbeDurationUs(bad), null, bad);
    }
    for (const bad of [null, undefined, 1, {}, []]) assert.equal(parseProbeDurationUs(bad), null);
  });
});

describe("output-facts guard", () => {
  it("accepts only own data properties holding null or a safe non-negative integer", () => {
    const base = { family: "iso-bmff" as const, streams: ["video", "audio"] as const };
    assert.equal(hasLocalMediaOutputFacts({ ...base, videoHeight: 1080, durationUs: 5 } as LocalMediaProbe), true);
    assert.equal(hasLocalMediaOutputFacts({ ...base, videoHeight: null, durationUs: null } as LocalMediaProbe), true);
    assert.equal(hasLocalMediaOutputFacts(base as LocalMediaProbe), false, "a plain shape probe has no facts");
    for (const [videoHeight, durationUs] of [[-1, 0], [1.5, 0], ["1080", 0], [1080, Number.NaN], [1080, 2 ** 53]] as const) {
      assert.equal(hasLocalMediaOutputFacts({ ...base, videoHeight, durationUs } as unknown as LocalMediaProbe), false);
    }
    const accessor = { ...base, durationUs: 0 };
    let invoked = false;
    Object.defineProperty(accessor, "videoHeight", {
      get: () => {
        invoked = true;
        return 1080;
      },
    });
    assert.equal(hasLocalMediaOutputFacts(accessor as unknown as LocalMediaProbe), false);
    assert.equal(invoked, false, "the accessor is never invoked");
    const inherited = Object.assign(Object.create({ videoHeight: 1080, durationUs: 1 }) as object, base);
    assert.equal(hasLocalMediaOutputFacts(inherited as LocalMediaProbe), false);
  });
});

// ── Entry points, through the one bounded execution path ────────────────────

type SpawnCall = { command: string; args: readonly string[]; options: SpawnOptions };

function captureSpawn(stdout: string) {
  const calls: SpawnCall[] = [];
  const spawnImpl: SpawnImpl = (command, args, options) => {
    calls.push({ command, args, options });
    const child = new EventEmitter() as EventEmitter & { pid: number; stdout: PassThrough; stderr: PassThrough; kill: () => boolean };
    child.pid = 72_000 + calls.length;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    queueMicrotask(() => {
      child.stdout.write(stdout);
      child.emit("close", 0);
    });
    return child as unknown as ChildProcess;
  };
  setProcessRunnerTestHooks({ spawn: spawnImpl, platform: "linux", processKill: () => true });
  return calls;
}

describe("probe entry points", () => {
  let workDir: string;
  let file: string;

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), "vf-proof-facts-"));
    file = join(workDir, "first.ts");
    await writeFile(file, "x");
  });

  afterEach(async () => {
    setProcessRunnerTestHooks(null);
    await rm(workDir, { recursive: true, force: true });
  });

  it("probeLocalMediaWithPacketCounts runs ONE bounded, shell-less probe with the packet argv", async () => {
    const calls = captureSpawn(
      counted([
        { codec_type: "video", nb_read_packets: "25", height: 360 },
        { codec_type: "audio", nb_read_packets: "47" },
      ]),
    );
    const probe = await probeLocalMediaWithPacketCounts({ inputPath: file, workDir, family: "mpegts", timeoutMs: 5_000 });
    assert.deepEqual(probe.streams.map((s) => [s.kind, s.packets, s.height]), [["video", 25, 360], ["audio", 47, null]]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.command, resolveFfprobePath());
    assert.equal(calls[0]!.options.shell, false);
    assert.ok(calls[0]!.args.includes("-count_packets"));
    assert.equal(calls[0]!.args[calls[0]!.args.indexOf("-protocol_whitelist") + 1], "file");
  });

  it("probeLocalMedia opts into the output facts only when asked", async () => {
    const document = JSON.stringify({
      streams: [{ codec_type: "video", height: 1080 }, { codec_type: "audio" }],
      format: { format_name: ISO, duration: "3.000000" },
    });
    let calls = captureSpawn(document);
    const withFacts = await probeLocalMedia({ inputPath: file, workDir, family: "iso-bmff", timeoutMs: 5_000, outputFacts: true });
    assert.deepEqual(withFacts, { family: "iso-bmff", streams: ["video", "audio"], videoHeight: 1080, durationUs: 3_000_000 });
    assert.equal(calls[0]!.args[calls[0]!.args.indexOf("-show_entries") + 1], "format=format_name,duration:stream=codec_type,height");
    setProcessRunnerTestHooks(null);

    for (const outputFacts of [undefined, false]) {
      calls = captureSpawn(document);
      const plain = await probeLocalMedia({
        inputPath: file,
        workDir,
        family: "iso-bmff",
        timeoutMs: 5_000,
        ...(outputFacts === undefined ? {} : { outputFacts }),
      });
      assert.deepEqual(plain, { family: "iso-bmff", streams: ["video", "audio"] });
      assert.equal(hasLocalMediaOutputFacts(plain), false);
      assert.equal(calls[0]!.args[calls[0]!.args.indexOf("-show_entries") + 1], "format=format_name:stream=codec_type");
      setProcessRunnerTestHooks(null);
    }
  });

  it("keeps containment and cancellation: a remote, escaping or cancelled input never spawns", async () => {
    const calls = captureSpawn("{}");
    const escape = join(workDir, "escape.ts");
    await symlink("/etc/hosts", escape);
    for (const inputPath of ["http://example.com/v.ts", "//cdn.example/v.ts", escape]) {
      await assertProcessingFailed(() =>
        probeLocalMediaWithPacketCounts({ inputPath, workDir, family: "mpegts", timeoutMs: 5_000 }),
      );
      await assertProcessingFailed(() =>
        probeLocalMedia({ inputPath, workDir, family: "iso-bmff", timeoutMs: 5_000, outputFacts: true }),
      );
    }
    const cancelled = new AbortController();
    cancelled.abort();
    await assertProcessingFailed(() =>
      probeLocalMediaWithPacketCounts({ inputPath: file, workDir, family: "mpegts", timeoutMs: 5_000, signal: cancelled.signal }),
    );
    assert.equal(calls.length, 0);
  });
});

// ── Local faults (VIDEOFETCH-PR134-PROOF-FAILURE-PATH-REMEDIATION-001, F2) ───

/**
 * The packet probe CLASSIFIES a failure that produced no verdict about the
 * media as a `LocalProbeFault` with a closed `kind`; ffprobe's own refusal, an
 * output ceiling, the timeout and cancellation are unchanged. Every other entry
 * point throws exactly what it threw before. Every spawn here is scripted.
 */
describe("local probe faults: classified by the packet probe only (F2)", () => {
  let workDir: string;
  let file: string;
  const configuredFfmpegPath = config.ffmpegPath;

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), "vf-probe-faults-"));
    file = join(workDir, "first.ts");
    await writeFile(file, "x");
  });

  afterEach(async () => {
    config.ffmpegPath = configuredFfmpegPath;
    setProcessRunnerTestHooks(null);
    await rm(workDir, { recursive: true, force: true });
  });

  type Script =
    | { readonly emitError: Error }
    | { readonly throwOnSpawn: Error }
    | { readonly unpiped: true }
    | { readonly close: number | null; readonly stdout?: string }
    | { readonly hang: true };

  /**
   * Scripts every ffprobe start. A `hang` child closes only when the runner
   * signals it (timeout or cancellation), as a killed process would.
   */
  function scriptSpawn(script: Script): { readonly starts: number } {
    const record = { starts: 0 };
    const children = new Map<number, EventEmitter>();
    const spawnImpl: SpawnImpl = () => {
      record.starts += 1;
      if ("throwOnSpawn" in script) throw script.throwOnSpawn;
      const child = new EventEmitter() as EventEmitter & {
        pid: number;
        stdout: PassThrough | null;
        stderr: PassThrough | null;
        kill: () => boolean;
      };
      child.pid = 74_000 + record.starts;
      child.stdout = "unpiped" in script ? null : new PassThrough();
      child.stderr = "unpiped" in script ? null : new PassThrough();
      child.kill = () => true;
      children.set(child.pid, child);
      queueMicrotask(() => {
        if ("emitError" in script) child.emit("error", script.emitError);
        else if ("close" in script) {
          if (script.stdout !== undefined) child.stdout!.write(script.stdout);
          child.emit("close", script.close);
        }
      });
      return child as unknown as ChildProcess;
    };
    setProcessRunnerTestHooks({
      spawn: spawnImpl,
      platform: "linux",
      processKill: (pid) => {
        const child = children.get(Math.abs(pid));
        queueMicrotask(() => child?.emit("close", null));
        return true;
      },
    });
    return record;
  }

  function options(overrides: Partial<LocalProbeOptions> = {}): LocalProbeOptions {
    return { inputPath: file, workDir, family: "mpegts", timeoutMs: 5_000, ...overrides };
  }

  async function failureOf(run: () => Promise<unknown>): Promise<unknown> {
    try {
      await run();
    } catch (err) {
      return err;
    }
    assert.fail("the probe resolved");
  }

  function assertFault(err: unknown, kind: LocalProbeFaultKind): void {
    assert.ok(err instanceof LocalProbeFault, `expected LocalProbeFault(${kind}), got ${String(err)}`);
    assert.ok(err instanceof AppError, "callers that read only the code see PROCESSING_FAILED");
    assert.equal(err.code, "PROCESSING_FAILED");
    assert.equal(err.kind, kind);
    assert.equal(err.name, "LocalProbeFault");
    assert.equal(err.message, ERROR_MESSAGES.PROCESSING_FAILED, "the fallback message, nothing else");
    assert.deepEqual(Object.keys(err).sort(), ["code", "kind", "name", "status"], "no cause, path or output");
    const rendered = JSON.stringify(err) + String(err);
    for (const secret of [workDir, file, "ffprobe", "ENOENT", "EACCES", "synthetic"]) {
      assert.equal(rendered.includes(secret), false, `the fault carries no ${secret}`);
    }
  }

  /** A media verdict or a stop: an AppError that is NOT a local fault. */
  function assertNotFault(err: unknown, code: "PROCESSING_FAILED" | "TIMEOUT"): void {
    assert.ok(err instanceof AppError, `expected AppError, got ${String(err)}`);
    assert.equal(err instanceof LocalProbeFault, false, String(err));
    assert.equal(err.code, code);
  }

  it("executable: an FFmpeg path that cannot name an ffprobe is LocalProbeFault(executable), with no start", async () => {
    const spawned = scriptSpawn({ close: 0, stdout: "{}" });
    for (const ffmpegPath of ["ffmpeg", "", "   ", "./bin/ffmpeg"]) {
      config.ffmpegPath = ffmpegPath;
      assertFault(await failureOf(() => probeLocalMediaWithPacketCounts(options())), "executable");
    }
    assert.equal(spawned.starts, 0);
  });

  it("spawn: a start failure is LocalProbeFault(spawn) — the error event, a throwing spawn, unpiped stdio", async () => {
    const scripts: readonly Script[] = [
      { emitError: Object.assign(new Error("spawn /x/ffprobe ENOENT (synthetic)"), { code: "ENOENT", syscall: "spawn" }) },
      { emitError: Object.assign(new Error("spawn EACCES (synthetic)"), { code: "EACCES", syscall: "spawn" }) },
      { throwOnSpawn: new TypeError("synthetic invalid spawn argument") },
      { unpiped: true },
    ];
    for (const script of scripts) {
      const spawned = scriptSpawn(script);
      assertFault(await failureOf(() => probeLocalMediaWithPacketCounts(options())), "spawn");
      assert.equal(spawned.starts, 1, "the start was attempted");
      setProcessRunnerTestHooks(null);
    }
  });

  it("filesystem: an input that is not a contained regular file is LocalProbeFault(filesystem), with no start", async () => {
    const spawned = scriptSpawn({ close: 0, stdout: "{}" });
    const escape = join(workDir, "escape.ts");
    await symlink("/etc/hosts", escape);
    for (const inputPath of [join(workDir, "missing.ts"), workDir, escape, "http://example.com/v.ts"]) {
      assertFault(await failureOf(() => probeLocalMediaWithPacketCounts(options({ inputPath }))), "filesystem");
    }
    assert.equal(spawned.starts, 0);
  });

  it("terminated: an exit on a signal the runner did not send is LocalProbeFault(terminated)", async () => {
    const spawned = scriptSpawn({ close: null });
    assertFault(await failureOf(() => probeLocalMediaWithPacketCounts(options())), "terminated");
    assert.equal(spawned.starts, 1);
  });

  it("internal: an invalid timeout or family is LocalProbeFault(internal), with no start", async () => {
    const spawned = scriptSpawn({ close: 0, stdout: "{}" });
    for (const overrides of [{ timeoutMs: 0 }, { timeoutMs: Number.NaN }, { timeoutMs: 1.5 }, { family: "bogus" as LocalProbeOptions["family"] }]) {
      assertFault(await failureOf(() => probeLocalMediaWithPacketCounts(options(overrides))), "internal");
    }
    assert.equal(spawned.starts, 0);
  });

  it("keeps every media verdict and every stop: refusal, ceiling, unreadable document, timeout, cancellation", async () => {
    // ffprobe RAN and refused the input.
    scriptSpawn({ close: 1, stdout: "{}" });
    assertNotFault(await failureOf(() => probeLocalMediaWithPacketCounts(options())), "PROCESSING_FAILED");
    // ffprobe ran and printed something the parser refuses.
    scriptSpawn({ close: 0, stdout: "not json" });
    assertNotFault(await failureOf(() => probeLocalMediaWithPacketCounts(options())), "PROCESSING_FAILED");
    // ffprobe ran and overflowed its output ceiling.
    scriptSpawn({ close: 0, stdout: "x".repeat(70_000) });
    const ceiling = await failureOf(() => probeLocalMediaWithPacketCounts(options()));
    assert.ok(ceiling instanceof ProcessOutputLimitError, String(ceiling));
    assertNotFault(ceiling, "PROCESSING_FAILED");
    // The probe's own deadline.
    scriptSpawn({ hang: true });
    assertNotFault(await failureOf(() => probeLocalMediaWithPacketCounts(options({ timeoutMs: 30 }))), "TIMEOUT");
    // Cancellation, before and during the run.
    const before = new AbortController();
    before.abort();
    const early = await failureOf(() => probeLocalMediaWithPacketCounts(options({ signal: before.signal })));
    assertNotFault(early, "PROCESSING_FAILED");
    assert.equal((early as AppError).message, "Download was cancelled.");
    scriptSpawn({ hang: true });
    const during = new AbortController();
    const running = failureOf(() => probeLocalMediaWithPacketCounts(options({ signal: during.signal })));
    setTimeout(() => during.abort(), 10);
    const late = await running;
    assertNotFault(late, "PROCESSING_FAILED");
    assert.equal((late as AppError).message, "Download was cancelled.");
  });

  it("every other entry point throws exactly what it threw before: never a LocalProbeFault", async () => {
    const shape = (o: LocalProbeOptions) => probeLocalMedia({ ...o, family: "iso-bmff" });
    const facts = (o: LocalProbeOptions) => probeLocalMedia({ ...o, family: "iso-bmff", outputFacts: true });
    const timed = (o: LocalProbeOptions) => probeLocalMediaWithStartTime({ ...o, family: "iso-bmff" });
    for (const [label, entry] of [["shape", shape], ["output facts", facts], ["start time", timed]] as const) {
      // A start failure passes through BY IDENTITY, as it always did.
      const startFailure = Object.assign(new Error("spawn ENOENT (synthetic)"), { code: "ENOENT", syscall: "spawn" });
      scriptSpawn({ emitError: startFailure });
      assert.equal(await failureOf(() => entry(options())), startFailure, `${label}: the raw start error`);
      const thrown = new TypeError("synthetic invalid spawn argument");
      scriptSpawn({ throwOnSpawn: thrown });
      assert.equal(await failureOf(() => entry(options())), thrown, `${label}: the raw spawn exception`);
      scriptSpawn({ unpiped: true });
      const unpiped = await failureOf(() => entry(options()));
      assert.equal(unpiped instanceof AppError, false, `${label}: the runner's own unpiped error`);
      assert.equal((unpiped as Error).message, "subprocess stdio was not piped");
      // The others stay the plain PROCESSING_FAILED they always were.
      scriptSpawn({ close: null });
      assertNotFault(await failureOf(() => entry(options())), "PROCESSING_FAILED");
      assertNotFault(await failureOf(() => entry(options({ timeoutMs: 0 }))), "PROCESSING_FAILED");
      assertNotFault(await failureOf(() => entry(options({ inputPath: join(workDir, "missing.ts") }))), "PROCESSING_FAILED");
      config.ffmpegPath = "ffmpeg";
      assertNotFault(await failureOf(() => entry(options())), "PROCESSING_FAILED");
      config.ffmpegPath = configuredFfmpegPath;
      setProcessRunnerTestHooks(null);
    }
  });
});
