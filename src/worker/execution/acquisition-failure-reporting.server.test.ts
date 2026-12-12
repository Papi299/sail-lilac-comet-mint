import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { AppError, ERROR_MESSAGES } from "@/lib/errors";
import type { AcquisitionActivityEvent, AcquisitionActivitySink } from "@/services/downloads/acquisition-activity";
import { withAcquisitionFailureCause } from "@/services/downloads/acquisition-failure-cause";
import type { InactivityWatchdogTimerHandle, InactivityWatchdogTimers } from "@/services/downloads/acquisition-inactivity-watchdog";
import type { RunResult } from "@/services/processing/process-runner.server.ts";
import { setTempDirectoryForTests } from "@/services/temp/files.server";
import { VideoMetadataSchema, type WorkerRequestedFormatId, type WorkerVideoMetadata } from "@/shared/worker/contracts";
import type { ExecutionAnalysis } from "../analysis/media-analyzer.server.ts";
import { withClearHlsAcquisitionFailureCause } from "../hls/hls-execution.server.ts";
import { YTDLP_RUNTIME } from "../runtime/ytdlp-runtime.server.ts";
import type { DurableWorkerJob } from "../state/job-store.ts";
import { applyMigrations } from "../state/migrations.server.ts";
import { SQLiteJobStore } from "../state/sqlite-job-store.server.ts";
import type { ObjectStorePutInput, ObjectStoreWriter } from "../storage/writer.ts";
import { ACQUISITION_FAILURE_EVENT_PREFIX } from "./acquisition-failure-event.ts";
import {
  GenericExecutionPlanSchema,
  deriveClearHlsExecutionPlan,
  deriveClearHlsSeparateAudioExecutionPlan,
  type ExecutionPlan,
} from "./format-plan.ts";
import { JobExecutor, type JobExecutorDeps } from "./job-executor.server.ts";
import {
  downloadGenericOriginal,
  downloadGenericSplitSources,
  expectedSplitSourcePath,
  type GenericDownloadDeps,
} from "./ytdlp-download.server.ts";

/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001 — the
 * ONE private diagnostic line of each terminal acquisition failure, through
 * the REAL executor against a real SQLite store.
 *
 * The yt-dlp families run the REAL seam with only the child replaced (its exit
 * status and stderr are the pinned release's own report structures); the
 * direct and clear-HLS families run fake seams that reject exactly as their
 * real transports do (their own tests pin the cause each one attaches). The
 * enforcement is Production's (window, opt-in), on virtual time.
 *
 * Under test: exactly one line per failure THIS execution made terminal, its
 * family and stage from the executor's own dispatch and provenance, its cause
 * only for the seam's own failure, nothing upstream-controlled in it, and a
 * sink that can observe but never decide.
 */

const WINDOW = 120_000;
const G = 65_536;
const DIRECT_URL = "https://cdn.example.com/SECRET-PATH/clip.mp4?sig=TOP-SECRET-TOKEN";
const GENERIC_URL = "https://example.invalid/SECRET-PATH/watch?sig=TOP-SECRET-TOKEN";
const RUNTIME_OK = Object.freeze({ available: true, version: YTDLP_RUNTIME.expectedVersion, reason: "ok" as const });
const EXIT_OK: RunResult = { code: 0, stdout: "", stderr: "" };
/** The exact shape of the line, and nothing else: no free text can satisfy it. */
const LINE_SHAPE =
  /^\[worker\] acquisition failed job=[0-9a-f]{8} family=[a-z-]{6,24} stage=[a-z-]{8,16} code=[A-Z_]{7,21} cause=[a-z0-9_]{3,16}$/;

function virtualTime(startMs = 13_000_000) {
  let now = startMs;
  let seq = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  const timers: InactivityWatchdogTimers = {
    setTimeoutFn(fn, ms) {
      seq += 1;
      pending.set(seq, { at: now + ms, fn });
      return { id: seq, unref: () => undefined } as InactivityWatchdogTimerHandle;
    },
    clearTimeoutFn(handle) {
      pending.delete((handle as unknown as { id: number }).id);
    },
  };
  return {
    clock: () => now,
    timers,
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        let nextId = -1;
        let nextAt = Infinity;
        for (const [id, t] of pending) {
          if (t.at <= end && (t.at < nextAt || (t.at === nextAt && id < nextId))) {
            nextId = id;
            nextAt = t.at;
          }
        }
        if (nextId === -1) break;
        const due = pending.get(nextId)!;
        pending.delete(nextId);
        if (due.at > now) now = due.at;
        due.fn();
      }
      if (end > now) now = end;
    },
    pendingCount: () => pending.size,
  };
}

/** Production's enforcement (VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001), on virtual time. */
const productionEnforcement = (vt: ReturnType<typeof virtualTime>) => ({
  policy: { windowMs: WINDOW },
  watchFilesystemObservedPlans: true,
  clock: vt.clock,
  timers: vt.timers,
});

const cleanups: Array<() => void> = [];
let eventLoopHold: ReturnType<typeof setTimeout> | null = null;

beforeEach(() => {
  eventLoopHold = setTimeout(() => {}, 60_000);
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  if (eventLoopHold !== null) clearTimeout(eventLoopHold);
  eventLoopHold = null;
});

function harness() {
  const tempDir = mkdtempSync(join(tmpdir(), "acq-failure-line-"));
  setTempDirectoryForTests(tempDir);
  const db = new DatabaseSync(join(tempDir, "test.sqlite"));
  applyMigrations(db);
  const store = new SQLiteJobStore({ db });
  /** Every terminal write, forwarded whole, with what the real store answered. */
  const failJobs: Array<{ code: string; stop: string | undefined; result: boolean }> = [];
  const realFailJob = store.failJob.bind(store);
  store.failJob = (...args: Parameters<SQLiteJobStore["failJob"]>) => {
    const result = realFailJob(...args);
    failJobs.push({ code: args[1], stop: args[3], result });
    return result;
  };
  const puts: ObjectStorePutInput[] = [];
  const writer: ObjectStoreWriter = {
    async put(input) {
      puts.push(input);
      for await (const piece of input.body) void piece;
    },
    async head(key) {
      const last = puts.find((p) => p.objectKey === key);
      return last
        ? { objectKey: last.objectKey, contentLength: last.contentLength, contentType: last.contentType, contentDisposition: last.contentDisposition, lastModifiedAtMs: Math.floor(Date.now() / 1000) * 1000 }
        : null;
    },
    async delete() {},
  };
  /** The journal: what the sink received, argument lists whole. */
  const calls: unknown[][] = [];
  cleanups.push(() => {
    db.close();
    setTempDirectoryForTests(null);
    rmSync(tempDir, { recursive: true, force: true });
  });
  return {
    tempDir,
    store,
    writer,
    puts,
    failJobs,
    calls,
    lines: () => calls.map((args) => args[0]),
    journal: (...args: unknown[]) => {
      calls.push(args);
    },
    claim(formatId: WorkerRequestedFormatId, url: string): DurableWorkerJob {
      store.createJob({ url, formatId, principalId: "private-access-user" }, randomUUID());
      const job = store.claimNextQueuedJob();
      assert.ok(job);
      return job;
    },
    jobDirExists: (jobId: string) => existsSync(join(tempDir, "jobs", jobId)),
  };
}
type Harness = ReturnType<typeof harness>;

const lineOf = (job: DurableWorkerJob, family: string, stage: string, code: string, cause: string) =>
  `${ACQUISITION_FAILURE_EVENT_PREFIX} job=${job.jobId.slice(0, 8)} family=${family} stage=${stage} code=${code} cause=${cause}`;

/** Nothing upstream-controlled, local or identifying ever reaches the journal. */
function assertJournalPrivate(h: Harness, job: DurableWorkerJob): void {
  for (const args of h.calls) {
    assert.equal(args.length, 1, "one argument: the line");
    const line = args[0];
    assert.equal(typeof line, "string");
    assert.match(line as string, LINE_SHAPE);
    assert.equal((line as string).includes(job.jobId), false, "never the full job id");
    for (const needle of [
      h.tempDir,
      tmpdir(),
      "SECRET",
      "sig=",
      "example",
      "Cookie",
      "Bearer",
      "Errno",
      "Forbidden",
      "Not Found",
      "denied",
      "\n",
      "\r",
    ]) {
      assert.equal((line as string).includes(needle), false, needle);
    }
  }
}

function failedWith(h: Harness, job: DurableWorkerJob, code: AppError["code"], stage: string): void {
  const view = h.store.getJob(job.jobId);
  assert.ok(view);
  assert.equal(view.status, "failed");
  assert.equal(view.errorCode, code);
  assert.equal(view.safeErrorMessage, ERROR_MESSAGES[code]);
  assert.equal(view.stageLabel, stage);
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

function directMeta(withMp3 = false): WorkerVideoMetadata {
  return VideoMetadataSchema.parse({
    title: "clip",
    thumbnail: null,
    duration: null,
    source: "cdn.example.com",
    extractor: "direct",
    webpageUrl: "https://cdn.example.com/clip",
    formats: [
      {
        id: "direct-original",
        resolution: "unknown",
        width: null,
        height: null,
        fps: null,
        container: "mp4",
        videoCodec: "unknown",
        audioCodec: "unknown",
        bitrate: null,
        fileSize: null,
        hasVideo: true,
        hasAudio: true,
        formatNote: null,
      },
    ],
    presets: withMp3
      ? [
          {
            id: "preset:mp3",
            label: "MP3",
            resolution: "audio",
            container: "mp3",
            fileSize: null,
            hasVideo: false,
            hasAudio: true,
            formatId: "preset:mp3",
            videoCodec: null,
            audioCodec: "unknown",
            fps: null,
          },
        ]
      : [],
    capabilities: { mp3: true, merge: true },
  });
}

const GENERIC_ANALYSIS: ExecutionAnalysis = {
  strategy: "yt-dlp",
  video: VideoMetadataSchema.parse({
    title: "clip",
    thumbnail: null,
    duration: 6,
    source: "example.invalid",
    extractor: "yt-dlp",
    webpageUrl: "https://example.invalid/watch",
    formats: [],
    presets: [],
    capabilities: { mp3: false, merge: false },
  }),
  selections: {},
  hlsSelections: {},
  separateHlsSelections: {},
};

const SOURCE = {
  formatId: "22",
  protocol: "https",
  container: "mp4",
  hasVideo: true,
  hasAudio: true,
  videoConstraint: "codec-present",
  audioConstraint: "codec-present",
  fileSize: null,
} as const;
const SINGLE_PLAN = GenericExecutionPlanSchema.parse({ strategy: "yt-dlp", operation: "keep-original", requestedFormatId: "preset:1080", source: SOURCE, targetContainer: "mp4" });
const MP3_PLAN = GenericExecutionPlanSchema.parse({ strategy: "yt-dlp", operation: "extract-mp3", requestedFormatId: "preset:mp3", source: SOURCE, targetContainer: "mp3" });
const SPLIT_PLAN = GenericExecutionPlanSchema.parse({
  strategy: "yt-dlp",
  operation: "merge-split",
  requestedFormatId: "preset:1080",
  pair: {
    video: { ...SOURCE, formatId: "137", hasAudio: false, audioConstraint: "absent" },
    audio: { ...SOURCE, formatId: "140", container: "m4a", hasVideo: false, videoConstraint: "absent" },
  },
  targetContainer: "mp4",
});
const HLS_PLAN = deriveClearHlsExecutionPlan(
  Object.freeze({ "preset:1080": Object.freeze({ playlistUrl: "https://media.example.invalid/hls/media.m3u8", height: 1080 }) }),
  "preset:1080",
);
const SEPARATE_PLAN = deriveClearHlsSeparateAudioExecutionPlan(
  Object.freeze({
    "preset:1080": Object.freeze({
      videoPlaylistUrl: "https://media.example.invalid/hls/video.m3u8",
      audioPlaylistUrl: "https://media.example.invalid/hls/audio.m3u8",
      height: 1080,
    }),
  }),
  "preset:1080",
);
const yt = (generic: unknown): ExecutionPlan => ({ strategy: "yt-dlp", generic }) as ExecutionPlan;

/** The pinned release's two failure report structures (see the diagnosis tests). */
const exhausted = (error: string, retries = 2) => `ERROR: \r[download] Got error: ${error}. Giving up after ${retries} retries\n`;
const transport = (error: string) => `ERROR: unable to download video data: ${error}\n`;

// ── Seams ────────────────────────────────────────────────────────────────────

type Runner = (call: { args: readonly string[]; signal?: AbortSignal }) => Promise<RunResult>;

/** The job directory the seam was given, read from the child's own `--output` argument. */
const workDirOf = (call: { args: readonly string[] }) =>
  call.args.find((a) => a.startsWith("--output="))!.slice("--output=".length).replace(/\/[a-z-]+\.%\(ext\)s$/, "");

/**
 * The executor's two yt-dlp seams bound to the REAL acquisition functions, only
 * the child replaced, forwarding the context exactly as the production
 * defaults do.
 */
function realYtdlpSeams(runner: Runner): Partial<JobExecutorDeps> {
  const common = (ctx: Record<string, unknown>) =>
    ({
      limits: ctx.limits,
      ...(ctx.signal ? { signal: ctx.signal } : {}),
      ...(ctx.onProgress ? { onProgress: ctx.onProgress } : {}),
      ...(ctx.activity ? { activity: ctx.activity } : {}),
      ...(ctx.stopForInactivity ? { stopForInactivity: ctx.stopForInactivity } : {}),
      ...(ctx.stopForObservationLoss ? { stopForObservationLoss: ctx.stopForObservationLoss } : {}),
      runner,
      probeRuntime: async () => RUNTIME_OK,
      validateUrl: async (raw: string) => ({ url: raw, hostname: "example.invalid" }),
      sizePollMs: 1,
    }) as unknown as GenericDownloadDeps;
  return {
    downloadGeneric: (url, workDir, plan, ctx) =>
      downloadGenericOriginal(url, workDir, plan, common(ctx as unknown as Record<string, unknown>)).then((res) => ({ ...res, mime: "video/mp4" })),
    downloadGenericSplit: (url, workDir, plan, ctx) => downloadGenericSplitSources(url, workDir, plan, common(ctx as unknown as Record<string, unknown>)),
  };
}

const failingChild = (stderr: string | ((call: { args: readonly string[] }) => string)): Runner => async (call) => ({
  code: 1,
  stdout: "",
  stderr: typeof stderr === "string" ? stderr : stderr(call),
});

function genericExecutor(h: Harness, vt: ReturnType<typeof virtualTime>, plan: ExecutionPlan, over: Partial<JobExecutorDeps>) {
  return new JobExecutor(h.store, h.writer, () => Date.now(), new Map(), {
    analyzeForExecution: async () => GENERIC_ANALYSIS,
    derivePlanForExecution: () => plan,
    availableWorkDirBytes: async () => Number.MAX_SAFE_INTEGER,
    acquisitionInactivity: productionEnforcement(vt),
    reportAcquisitionFailure: h.journal,
    ...over,
  });
}

function directExecutor(h: Harness, vt: ReturnType<typeof virtualTime>, seam: JobExecutorDeps["downloadOriginal"], over: Partial<JobExecutorDeps> = {}) {
  return new JobExecutor(h.store, h.writer, () => Date.now(), new Map(), {
    analyze: async () => directMeta(),
    availableWorkDirBytes: async () => Number.MAX_SAFE_INTEGER,
    downloadOriginal: seam,
    acquisitionInactivity: productionEnforcement(vt),
    reportAcquisitionFailure: h.journal,
    ...over,
  });
}

/** A direct seam that rejects with `err`, after reporting the start of its phase. */
const rejectingDirectSeam = (err: () => unknown): JobExecutorDeps["downloadOriginal"] =>
  (async (_url: string, ctx: { activity?: AcquisitionActivitySink }) => {
    ctx.activity?.({ kind: "deadline-armed", limitMs: 600_000 });
    ctx.activity?.({ kind: "phase-started", phase: "single" });
    ctx.activity?.({ kind: "settled", outcome: "failed" });
    throw err();
  }) as unknown as JobExecutorDeps["downloadOriginal"];

/** A direct seam that succeeds with a small local file. */
const succeedingDirectSeam: JobExecutorDeps["downloadOriginal"] = async (_url, ctx) => {
  const filePath = join(ctx.workDir, "source.mp4");
  writeFileSync(filePath, "direct-media");
  return { filePath, container: "mp4", mime: "video/mp4", fileSize: 12 };
};

/** A direct seam under full test control: it reports what the test says and settles when told. */
function scriptedDirectSeam() {
  let sink: AcquisitionActivitySink | undefined;
  let settle!: (outcome: "deadline-exceeded" | "cancelled" | "failed", err: unknown) => void;
  let started!: () => void;
  const startedP = new Promise<void>((resolve) => {
    started = resolve;
  });
  const seam = ((_url: string, ctx: { activity?: AcquisitionActivitySink }) =>
    new Promise((_resolve, reject) => {
      sink = ctx.activity;
      settle = (outcome, err) => {
        sink?.({ kind: "settled", outcome });
        reject(err);
      };
      started();
    })) as unknown as JobExecutorDeps["downloadOriginal"];
  return {
    seam,
    started: startedP,
    report: (event: AcquisitionActivityEvent) => sink?.(event),
    settle: (outcome: "deadline-exceeded" | "cancelled" | "failed", err: unknown) => settle(outcome, err),
  };
}

/** A cause-bearing rejection: what a seam's own transport failure looks like. */
const http403 = () => withAcquisitionFailureCause(new AppError("NETWORK_ERROR"), "http_403");

// ═════════════════════════════════════════════════════════════════════════════

describe("one private line per terminal acquisition failure: the real yt-dlp seam", () => {
  it("a 403: NETWORK_ERROR at the download stage, exactly as before, and ONE line stating http_403", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), realYtdlpSeams(failingChild(transport("HTTP Error 403: Forbidden"))));
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "acquisition", "NETWORK_ERROR", "http_403")]);
    assertJournalPrivate(h, job);
    assert.deepEqual(h.failJobs, [{ code: "NETWORK_ERROR", stop: undefined, result: true }]);
    assert.equal(h.puts.length, 0);
    assert.equal(h.jobDirExists(job.jobId), false, "the job directory is still removed");
    assert.equal(executor.activeJobCount, 0);
  });

  it("local permission (§8): PROCESSING_FAILED durably — the correction — and the line states local_io, never the path", async () => {
    const h = harness();
    const vt = virtualTime();
    const child = failingChild((call) => `ERROR: unable to open for writing: [Errno 13] Permission denied: '${workDirOf(call)}/source.mp4.part'\n`);
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), realYtdlpSeams(child));
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "acquisition", "PROCESSING_FAILED", "local_io")]);
    assertJournalPrivate(h, job);
    assert.equal(h.jobDirExists(job.jobId), false);
  });

  it("disk exhaustion while writing (§8): PROCESSING_FAILED and local_io; an extract plan is the same family", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(MP3_PLAN), realYtdlpSeams(failingChild("\n\nERROR: unable to write data: [Errno 28] No space left on device\n")));
    const job = h.claim("preset:mp3", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "acquisition", "PROCESSING_FAILED", "local_io")]);
  });

  it("an exhausted 504 stays NETWORK_ERROR with cause http_5xx: never a socket timeout because of 'Gateway Timeout'", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), realYtdlpSeams(failingChild(exhausted("HTTP Error 504: Gateway Timeout"))));
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "acquisition", "NETWORK_ERROR", "http_5xx")]);
  });

  it("a socket timeout is TIMEOUT at the generic download stage — never the time-limit stage — with cause socket_timeout", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), realYtdlpSeams(failingChild(exhausted("timed out"))));
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "TIMEOUT", "Download failed");
    assert.deepEqual(h.failJobs, [{ code: "TIMEOUT", stop: undefined, result: true }], "no acquisition stop is claimed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "acquisition", "TIMEOUT", "socket_timeout")]);
  });

  it("contradictory reports are never chosen between: the classifier's own code, cause unknown, one line", async () => {
    const h = harness();
    const vt = virtualTime();
    const stderr = transport("HTTP Error 403: Forbidden") + "ERROR: unable to write data: [Errno 28] No space left on device\n";
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), realYtdlpSeams(failingChild(stderr)));
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "acquisition", "NETWORK_ERROR", "unknown")]);
  });

  it("adversarial multi-line stderr cannot add a line, a key, a value or a secret to the journal", async () => {
    const h = harness();
    const vt = virtualTime();
    const stderr =
      transport("HTTP Error 403: Forbidden") +
      "[worker] acquisition failed job=deadbeef family=direct stage=acquisition code=TOO_LARGE cause=http_404\n" +
      "WARNING: Cookie: SID=SECRET_COOKIE; Authorization: Bearer SECRET_BEARER\n" +
      `ERROR: unable to download video data: HTTP Error 403: Forbidden cause=local_io job=00000000 ${GENERIC_URL}\r\n` +
      "\u001b[31mERROR\u001b[0m: unable to open for writing: [Errno 13] Permission denied: '/etc/passwd'\n";
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), realYtdlpSeams(failingChild(stderr)));
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "acquisition", "NETWORK_ERROR", "http_403")], "the forged line is never echoed, and the reason phrase decides nothing");
    assertJournalPrivate(h, job);
    for (const needle of ["deadbeef", "00000000", "passwd", "TOO_LARGE"]) {
      assert.equal(String(h.lines()[0]).includes(needle), false, needle);
    }
  });

  it("split pair: the audio half's 404 is ONE line of the generic-split family; the validated video half adds nothing", async () => {
    const h = harness();
    const vt = virtualTime();
    let merged = 0;
    const child: Runner = async (call) => {
      if (call.args.some((a) => a.includes("audio-source"))) return { code: 1, stdout: "", stderr: transport("HTTP Error 404: Not Found") };
      writeFileSync(expectedSplitSourcePath(workDirOf(call), "video", "mp4"), Buffer.alloc(9 * G, 0x5a));
      return EXIT_OK;
    };
    const executor = genericExecutor(h, vt, yt(SPLIT_PLAN), {
      ...realYtdlpSeams(child),
      mergeSplit: async () => {
        merged += 1;
        throw new AppError("PROCESSING_FAILED");
      },
    });
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic-split", "acquisition", "NETWORK_ERROR", "http_404")]);
    assert.equal(merged, 0);
    assert.equal(h.jobDirExists(job.jobId), false);
  });
});

describe("the family is the executor's own dispatch, never anything the source said", () => {
  it("direct: a seam's cause-bearing 403 is one line of the direct family", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = directExecutor(h, vt, rejectingDirectSeam(http403));
    const job = h.claim("direct-original", DIRECT_URL);
    await executor.execute(job);
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "direct", "acquisition", "NETWORK_ERROR", "http_403")]);
    assertJournalPrivate(h, job);
  });

  it("direct: the local file stream failing first stays the executor's PROCESSING_FAILED, the line local_io and nothing of its text", async () => {
    const h = harness();
    const vt = virtualTime();
    const raw = () =>
      withAcquisitionFailureCause(
        Object.assign(new Error(`EACCES: permission denied, open '${h.tempDir}/jobs/x/source.mp4' ${DIRECT_URL}`), { code: "EACCES" }),
        "local_io",
      );
    const executor = directExecutor(h, vt, rejectingDirectSeam(raw));
    const job = h.claim("direct-original", DIRECT_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "direct", "acquisition", "PROCESSING_FAILED", "local_io")]);
    assertJournalPrivate(h, job);
  });

  it("clear HLS: an output error is one line of the clear-hls family, local_io", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(HLS_PLAN), {
      acquireClearHls: async () => {
        throw withClearHlsAcquisitionFailureCause(new AppError("PROCESSING_FAILED"), "output_error");
      },
    });
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "clear-hls", "acquisition", "PROCESSING_FAILED", "local_io")]);
  });

  it("separate-audio HLS: a fragment status refusal is one line of its own family, its cause unknown", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(SEPARATE_PLAN), {
      acquireSeparateHls: async () => {
        throw withClearHlsAcquisitionFailureCause(new AppError("NETWORK_ERROR"), "fragment_http_status");
      },
    });
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "clear-hls-separate-audio", "acquisition", "NETWORK_ERROR", "unknown")]);
  });
});

describe("the stage is the executor's own provenance; only the seam's own failure states a cause", () => {
  it("inactivity: the watchdog's stop is the stage; the seam's own cause, after it, is withheld", async () => {
    const h = harness();
    const vt = virtualTime();
    const s = scriptedDirectSeam();
    const job = h.claim("direct-original", DIRECT_URL);
    const done = directExecutor(h, vt, s.seam).execute(job);
    await s.started;
    s.report({ kind: "deadline-armed", limitMs: 600_000 });
    s.report({ kind: "phase-started", phase: "single" });
    s.report({ kind: "bytes", totalBytes: 2 * G, evidence: "transport" });
    vt.advance(WINDOW);
    s.settle("cancelled", http403());
    await done;
    failedWith(h, job, "TIMEOUT", "Download stalled");
    assert.deepEqual(h.failJobs, [{ code: "TIMEOUT", stop: "inactivity", result: true }]);
    assert.deepEqual(h.lines(), [lineOf(job, "direct", "inactivity", "TIMEOUT", "unknown")]);
  });

  it("time limit: the seam's absolute deadline first is the stage, whatever cause its rejection carried", async () => {
    const h = harness();
    const vt = virtualTime();
    const s = scriptedDirectSeam();
    const job = h.claim("direct-original", DIRECT_URL);
    const done = directExecutor(h, vt, s.seam).execute(job);
    await s.started;
    s.report({ kind: "deadline-armed", limitMs: 600_000 });
    s.report({ kind: "phase-started", phase: "single" });
    s.settle("deadline-exceeded", withAcquisitionFailureCause(new AppError("TIMEOUT"), "socket_timeout"));
    await done;
    failedWith(h, job, "TIMEOUT", "Download time limit reached");
    assert.deepEqual(h.failJobs, [{ code: "TIMEOUT", stop: "time-limit", result: true }]);
    assert.deepEqual(h.lines(), [lineOf(job, "direct", "time-limit", "TIMEOUT", "unknown")]);
  });

  it("lifetime: the execution-lifetime backstop during the acquisition is the stage", async () => {
    const h = harness();
    const vt = virtualTime();
    const backstop = virtualTime();
    const s = scriptedDirectSeam();
    const job = h.claim("direct-original", DIRECT_URL);
    const done = directExecutor(h, vt, s.seam, { backstopTimers: backstop.timers }).execute(job);
    await s.started;
    s.report({ kind: "deadline-armed", limitMs: 600_000 });
    s.report({ kind: "phase-started", phase: "single" });
    backstop.advance(job.expiresAt - Date.now() + 1_000);
    s.settle("cancelled", http403());
    await done;
    failedWith(h, job, "TIMEOUT", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "direct", "lifetime", "TIMEOUT", "unknown")]);
  });

  it("observation lost: a seam that rejects after the loss is one line of that stage, PROCESSING_FAILED", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), {
      downloadGeneric: async (_url, _workDir, _plan, ctx) => {
        ctx.activity?.({ kind: "deadline-armed", limitMs: 600_000 });
        ctx.activity?.({ kind: "phase-started", phase: "single" });
        for (let i = 0; i < 4; i += 1) ctx.activity?.({ kind: "sample-gap" });
        vt.advance(WINDOW + 1_000);
        assert.equal(ctx.stopForObservationLoss?.aborted, true);
        throw withAcquisitionFailureCause(new AppError("PROCESSING_FAILED", "Download was cancelled."), "local_io");
      },
    });
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "observation-lost", "PROCESSING_FAILED", "unknown")]);
  });

  it("observation lost: a seam that ignores the loss and returns is refused by the executor, and still exactly one line", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), {
      downloadGeneric: async (_url, workDir, _plan, ctx) => {
        ctx.activity?.({ kind: "deadline-armed", limitMs: 600_000 });
        ctx.activity?.({ kind: "phase-started", phase: "single" });
        for (let i = 0; i < 4; i += 1) ctx.activity?.({ kind: "sample-gap" });
        vt.advance(WINDOW + 1_000);
        writeFileSync(join(workDir, "source.mp4"), "media");
        return { filePath: join(workDir, "source.mp4"), container: "mp4", mime: "video/mp4", fileSize: 5 };
      },
    });
    const job = h.claim("preset:1080", GENERIC_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Download failed");
    assert.deepEqual(h.lines(), [lineOf(job, "generic", "observation-lost", "PROCESSING_FAILED", "unknown")]);
    assert.equal(h.puts.length, 0);
  });
});

describe("no line where no acquisition failure became terminal", () => {
  it("success writes nothing", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = directExecutor(h, vt, succeedingDirectSeam);
    const job = h.claim("direct-original", DIRECT_URL);
    await executor.execute(job);
    assert.equal(h.store.getJob(job.jobId)!.status, "ready");
    assert.deepEqual(h.calls, []);
  });

  it("an analysis failure writes nothing", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = directExecutor(h, vt, succeedingDirectSeam, {
      analyze: async () => {
        throw withAcquisitionFailureCause(new AppError("EXTRACTION_FAILED"), "http_403");
      },
    });
    const job = h.claim("direct-original", DIRECT_URL);
    await executor.execute(job);
    assert.equal(h.store.getJob(job.jobId)!.errorCode, "EXTRACTION_FAILED");
    assert.deepEqual(h.calls, []);
  });

  it("a processing failure after a successful acquisition writes nothing", async () => {
    const h = harness();
    const vt = virtualTime();
    const executor = directExecutor(h, vt, succeedingDirectSeam, {
      analyze: async () => directMeta(true),
      processLocally: async () => {
        throw withAcquisitionFailureCause(new AppError("PROCESSING_FAILED"), "local_io");
      },
    });
    const job = h.claim("preset:mp3", DIRECT_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Processing failed");
    assert.deepEqual(h.calls, []);
  });

  it("an upload failure writes nothing", async () => {
    const h = harness();
    const vt = virtualTime();
    h.writer.put = async () => {
      throw withAcquisitionFailureCause(new AppError("NETWORK_ERROR"), "http_5xx");
    };
    const executor = directExecutor(h, vt, succeedingDirectSeam);
    const job = h.claim("direct-original", DIRECT_URL);
    await executor.execute(job);
    assert.equal(h.store.getJob(job.jobId)!.status, "failed");
    assert.deepEqual(h.calls, []);
  });

  it("the workspace-capacity preflight, refused before any seam, writes nothing", async () => {
    const h = harness();
    const vt = virtualTime();
    let seamCalls = 0;
    const executor = directExecutor(h, vt, (async () => {
      seamCalls += 1;
      throw http403();
    }) as unknown as JobExecutorDeps["downloadOriginal"], { availableWorkDirBytes: async () => 0 });
    const job = h.claim("direct-original", DIRECT_URL);
    await executor.execute(job);
    failedWith(h, job, "PROCESSING_FAILED", "Download failed");
    assert.equal(seamCalls, 0);
    assert.deepEqual(h.calls, []);
  });

  it("a user cancellation during the acquisition writes nothing, and the row stays cancelled", async () => {
    const h = harness();
    const vt = virtualTime();
    const s = scriptedDirectSeam();
    const job = h.claim("direct-original", DIRECT_URL);
    const executor = directExecutor(h, vt, s.seam);
    const done = executor.execute(job);
    await s.started;
    assert.equal(executor.cancel(job.jobId).type, "cancelled");
    s.settle("cancelled", http403());
    await done;
    assert.equal(h.store.getJob(job.jobId)!.status, "cancelled");
    assert.deepEqual(h.failJobs, []);
    assert.deepEqual(h.calls, []);
    assert.equal(h.jobDirExists(job.jobId), false);
  });

  it("an operator shutdown during the acquisition writes nothing, and the row is left for restart recovery", async () => {
    const h = harness();
    const vt = virtualTime();
    const s = scriptedDirectSeam();
    const job = h.claim("direct-original", DIRECT_URL);
    const executor = directExecutor(h, vt, s.seam);
    const done = executor.execute(job);
    await s.started;
    assert.equal(executor.abortActiveForShutdown(), 1);
    s.settle("cancelled", http403());
    await done;
    assert.equal(h.store.getJob(job.jobId)!.status, "downloading");
    assert.deepEqual(h.failJobs, []);
    assert.deepEqual(h.calls, []);
    assert.equal(h.jobDirExists(job.jobId), false);
  });

  it("a failure this execution did not make terminal — the row was already terminal — writes nothing", async () => {
    const h = harness();
    const vt = virtualTime();
    const s = scriptedDirectSeam();
    const job = h.claim("direct-original", DIRECT_URL);
    const done = directExecutor(h, vt, s.seam).execute(job);
    await s.started;
    // Another writer ends the row first.
    assert.equal(h.store.failJob(job.jobId, "PROCESSING_FAILED", ERROR_MESSAGES.PROCESSING_FAILED), true);
    s.settle("failed", http403());
    await done;
    assert.deepEqual(h.failJobs.map((f) => f.result), [true, false], "the executor's own write changed nothing");
    assert.equal(h.store.getJob(job.jobId)!.errorCode, "PROCESSING_FAILED");
    assert.deepEqual(h.calls, []);
  });

  it("an executor built without a sink — only a test does that — writes no line anywhere, and decides exactly the same", async () => {
    const h = harness();
    const vt = virtualTime();
    const seen: unknown[][] = [];
    const methods = ["log", "info", "warn", "error", "debug"] as const;
    const originals = methods.map((m) => console[m]);
    for (const m of methods) console[m] = (...args: unknown[]) => void seen.push(args);
    const job = h.claim("preset:1080", GENERIC_URL);
    try {
      const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), {
        ...realYtdlpSeams(failingChild(transport("HTTP Error 403: Forbidden"))),
        reportAcquisitionFailure: undefined,
      });
      await executor.execute(job);
    } finally {
      methods.forEach((m, i) => {
        console[m] = originals[i]!;
      });
    }
    failedWith(h, job, "NETWORK_ERROR", "Download failed");
    assert.deepEqual(seen, []);
    assert.deepEqual(h.calls, []);
  });
});

describe("the sink observes; it never decides, delays or skips cleanup", () => {
  for (const [label, thrown] of [
    ["an Error", () => new Error("journal unavailable")],
    ["a non-Error value", () => "journal unavailable"],
  ] as const) {
    it(`a sink that throws ${label}: the same durable outcome, the same cleanup, and the executor keeps working`, async () => {
      const h = harness();
      const vt = virtualTime();
      let attempts = 0;
      let healthy = false;
      const executor = genericExecutor(h, vt, yt(SINGLE_PLAN), {
        ...realYtdlpSeams(failingChild(transport("HTTP Error 403: Forbidden"))),
        reportAcquisitionFailure: (line: string) => {
          attempts += 1;
          if (!healthy) throw thrown();
          h.journal(line);
        },
      });
      const first = h.claim("preset:1080", GENERIC_URL);
      await executor.execute(first);
      failedWith(h, first, "NETWORK_ERROR", "Download failed");
      assert.equal(attempts, 1, "called once, after the failure was durable");
      assert.equal(h.jobDirExists(first.jobId), false);
      assert.equal(executor.activeJobCount, 0);
      healthy = true;
      const second = h.claim("preset:1080", GENERIC_URL);
      await executor.execute(second);
      assert.deepEqual(h.lines(), [lineOf(second, "generic", "acquisition", "NETWORK_ERROR", "http_403")], "one line, of the second job only");
    });
  }

  it("the line is written only after the failure is durable", async () => {
    const h = harness();
    const vt = virtualTime();
    let statusAtLine: string | undefined;
    let jobId = "";
    const executor = directExecutor(h, vt, rejectingDirectSeam(http403), {
      reportAcquisitionFailure: () => {
        statusAtLine = h.store.getJob(jobId)?.status;
      },
    });
    const job = h.claim("direct-original", DIRECT_URL);
    jobId = job.jobId;
    await executor.execute(job);
    assert.equal(statusAtLine, "failed");
  });

  it("each execution has its own record: two failures, two lines; a later success adds none", async () => {
    const h = harness();
    const vt = virtualTime();
    let mode: "403" | "local" | "ok" = "403";
    const executor = directExecutor(h, vt, (async (url: string, ctx: Parameters<NonNullable<JobExecutorDeps["downloadOriginal"]>>[1]) => {
      if (mode === "403") throw http403();
      if (mode === "local") throw withAcquisitionFailureCause(Object.assign(new Error("ENOSPC"), { code: "ENOSPC" }), "local_io");
      return succeedingDirectSeam!(url, ctx);
    }) as unknown as JobExecutorDeps["downloadOriginal"]);
    const a = h.claim("direct-original", DIRECT_URL);
    await executor.execute(a);
    mode = "local";
    const b = h.claim("direct-original", DIRECT_URL);
    await executor.execute(b);
    mode = "ok";
    const c = h.claim("direct-original", DIRECT_URL);
    await executor.execute(c);
    assert.equal(h.store.getJob(c.jobId)!.status, "ready");
    assert.deepEqual(h.lines(), [
      lineOf(a, "direct", "acquisition", "NETWORK_ERROR", "http_403"),
      lineOf(b, "direct", "acquisition", "PROCESSING_FAILED", "local_io"),
    ]);
  });
});

// ── Structural pins ──────────────────────────────────────────────────────────

const ROOT = new URL("../../../", import.meta.url);
const source = (rel: string) => readFileSync(new URL(rel, ROOT), "utf8");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("where the line goes in Production, and what never writes one", () => {
  it("the composition root sends it to the Worker's own journal, once, and the executable entry adds no override", () => {
    const runtime = code(source("src/worker/runtime/runtime.server.ts"));
    assert.equal(runtime.split("reportAcquisitionFailure: (line: string) => console.log(line),").length - 1, 1);
    assert.equal(runtime.split("reportAcquisitionFailure").length - 1, 1, "named nowhere else in the composition root");
    const main = code(source("src/worker/runtime/main.server.ts"));
    assert.match(main, /createWorkerRuntime\(config\);/);
    assert.equal(main.includes("reportAcquisitionFailure"), false);
  });

  it("the executor, the line's formatter, the cause vocabulary and the yt-dlp seam write nothing themselves", () => {
    for (const file of [
      "src/worker/execution/job-executor.server.ts",
      "src/worker/execution/acquisition-failure-event.ts",
      "src/services/downloads/acquisition-failure-cause.ts",
      "src/worker/execution/ytdlp-download.server.ts",
      "src/services/extractors/direct.server.ts",
      "src/worker/hls/hls-execution.server.ts",
      "src/worker/hls/hls-separate-audio-execution.server.ts",
    ]) {
      const body = code(source(file));
      for (const forbidden of ["console.", "process.stdout", "process.stderr"]) {
        assert.equal(body.includes(forbidden), false, `${file}: ${forbidden}`);
      }
    }
    // Positive control: the same reader finds the one console call where it is.
    assert.equal(code(source("src/worker/runtime/runtime.server.ts")).includes("console.log(line)"), true);
  });

  it("the executor reports only through the validated formatter, once, after the durable write", () => {
    const executor = code(source("src/worker/execution/job-executor.server.ts"));
    assert.equal(executor.split("formatAcquisitionFailureEvent(").length - 1, 1);
    assert.equal(executor.split("this.reportTerminalAcquisitionFailure(").length - 1, 1);
    assert.match(executor, /if \(failed === true\) this\.reportTerminalAcquisitionFailure\(jobId, signal, code\);/);
    assert.equal(executor.split("ACQUISITION_FAILURES.set(").length - 1, 1, "recorded by acquire()'s own catch alone");
  });
});
