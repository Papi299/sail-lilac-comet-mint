import type { Server } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import {
  JobExecutor,
  type AcquisitionInactivityEnforcement,
  type ExecutionBackstopTimers,
  type JobExecutorDeps,
} from "../execution/job-executor.server.ts";
import { QueuePump } from "../execution/queue-pump.server.ts";
import { QueueRunner } from "../execution/queue-runner.server.ts";
import type { AnalyzeFn } from "../http/business-service.server.ts";
import { WorkerService } from "../http/business-service.server.ts";
import type { WorkerBinaryProbe } from "../http/binaries.server.ts";
import { createMediaAnalysisPolicy } from "../analysis/media-analyzer.server.ts";
import { ffmpegAvailable } from "../../services/processing/ffmpeg.server.ts";
import { createWorkerServer } from "../http/server.server.ts";
import { SQLiteWorkerReplayStore } from "../security/sqlite-replay-store.server.ts";
import { openWorkerDatabase } from "../state/database.server.ts";
import { applyMigrations } from "../state/migrations.server.ts";
import { SQLiteJobStore } from "../state/sqlite-job-store.server.ts";
import type { CloudflareR2Config } from "../storage/cloudflare-r2-writer.server.ts";
import { BrokerR2CredentialProvider } from "../storage/broker-credential-client.server.ts";
import type { R2CredentialProvider } from "../storage/credential-provider.ts";
import { DelegatedR2ObjectStoreWriter } from "../storage/delegated-r2-writer.server.ts";
import type { ObjectStoreWriter } from "../storage/writer.ts";
import type { WorkerRuntimeConfig } from "./config.server.ts";
import { buildWorkerTimeLimits, type WorkerTimeLimits } from "./time-limits.ts";
import {
  WorkerMaintenance,
  type WorkerMaintenanceCategory,
  type WorkerMaintenanceDeps,
} from "./maintenance.server.ts";
import { prepareWorkerStateDirectory } from "./state-directory.server.ts";

/**
 * Production Worker composition root (Phase 8A §14).
 *
 * Importing this module does NOTHING. It defines a factory; the executable
 * layer (`main.server.ts`) is the only place allowed to run it, listen, install
 * signal handlers or touch the process. There is no service locator, no global
 * mutable state, and no test-only fallback behaviour — every seam is an
 * explicit dependency-injection parameter on the factory.
 */

/** Bounded shutdown grace before lingering connections are forced closed. */
export const WORKER_SHUTDOWN_GRACE_MS = 10_000;

/**
 * A `QueueRunner` that stops claiming new work once shutdown begins.
 *
 * This is NOT a second queue implementation: it delegates to the single
 * authoritative `QueueRunner` and only adds a one-way gate. Returning `idle`
 * lets the existing single-flight pump loop wind itself down naturally, which
 * is exactly what "do not start additional queued jobs" requires (§22).
 */
class ShutdownAwareQueueRunner extends QueueRunner {
  private claiming = true;

  public stopClaiming(): void {
    this.claiming = false;
  }

  public override async runNext(): Promise<
    { type: "idle" } | { type: "executed"; jobId: string }
  > {
    if (!this.claiming) return { type: "idle" };
    return super.runNext();
  }
}

export type WorkerRuntimeOverrides = {
  /**
   * Replaces the production R2 writer entirely. Tests inject a fake here so no
   * live object-store request and no broker connection can occur.
   */
  objectStoreWriter?: ObjectStoreWriter;
  /**
   * Replaces the broker credential provider. Tests inject a deterministic
   * minter so no Unix socket is opened.
   */
  r2Credentials?: R2CredentialProvider;
  /**
   * Replaces the per-operation writer factory used by the delegated writer, so
   * a test can observe the credential each operation is actually handed.
   */
  r2CreateWriter?: (config: CloudflareR2Config) => ObjectStoreWriter;
  clock?: () => number;
  analyze?: AnalyzeFn;
  probeBinaries?: WorkerBinaryProbe;
  /**
   * Executor seams for tests. It cannot carry `timeLimits` or
   * `acquisitionInactivity`: the strict configuration is the one owner of every
   * stage time limit and of the inactivity window, so a test that needs
   * different limits configures them, exactly as an operator would. (A
   * JavaScript caller passing either anyway is overridden: both are composed
   * AFTER these seams.)
   */
  executorDeps?: Omit<JobExecutorDeps, "timeLimits" | "acquisitionInactivity">;
  /**
   * VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001, tests only: the acquisition
   * watchdog's MONOTONIC clock and timer hooks, so a test can drive the
   * configured window in virtual time. It carries no policy: the window is
   * `DOWNLOAD_INACTIVITY_TIMEOUT`, and the tick, suspension gap and observation
   * allowance are the watchdog's reviewed constants. The executable entry
   * (`main.server.ts`) passes no overrides at all. Default: `performance.now`
   * and the executor's backstop timers.
   */
  acquisitionInactivityTime?: {
    readonly clock: () => number;
    readonly timers: ExecutionBackstopTimers;
  };
  maintenanceIntervalMs?: number;
  maintenanceBatchSize?: number;
  maintenanceTimers?: Pick<WorkerMaintenanceDeps, "setIntervalFn" | "clearIntervalFn">;
  shutdownGraceMs?: number;
  /** Category label only — never an error object. */
  onMaintenanceError?: (category: WorkerMaintenanceCategory) => void;
  /** Called when the queue pump stops on a store failure. No raw error is passed. */
  onQueueError?: () => void;
};

export type WorkerRuntime = {
  readonly config: WorkerRuntimeConfig;
  /**
   * The time-limit model, built once from `config`: its stage limits go to the
   * executor, its job lifetimes (`L`, `R`) to the durable store.
   */
  readonly timeLimits: WorkerTimeLimits;
  readonly stateDirectory: string;
  readonly databasePath: string;
  readonly db: DatabaseSync;
  readonly store: SQLiteJobStore;
  readonly replayStore: SQLiteWorkerReplayStore;
  readonly writer: ObjectStoreWriter;
  readonly executor: JobExecutor;
  readonly runner: QueueRunner;
  readonly pump: QueuePump;
  readonly service: WorkerService;
  readonly server: Server;
  readonly maintenance: WorkerMaintenance;
  /** Binds the HTTP listener. Only legal after construction succeeded. */
  listen(): Promise<{ host: string; port: number }>;
  /** Resumes durable queued work that survived a restart. */
  wakeQueue(): void;
  /** Ordered, bounded graceful shutdown. Safe to call more than once. */
  shutdown(): Promise<void>;
};

/**
 * Builds the full Worker runtime.
 *
 * Mandatory initialization order (§11) — every step must succeed before the
 * next begins, and the caller must not `listen()` until this resolves:
 *
 *   validated config → time limits and job lifetimes → persistent directory →
 *   openWorkerDatabase → applyMigrations → SQLiteJobStore → store.recover() →
 *   SQLiteWorkerReplayStore → writer → executor → runner → pump →
 *   service → server → maintenance
 *
 * An unsupported future schema, a corrupt V1 schema, or a failed recovery all
 * reject here. Nothing recreates or discards an existing incompatible database.
 */
export async function createWorkerRuntime(
  config: WorkerRuntimeConfig,
  overrides: WorkerRuntimeOverrides = {},
): Promise<WorkerRuntime> {
  // ── The time limits (VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001) and job
  //    lifetimes (VIDEOFETCH-LD2A-JOB-LIFETIME-AND-RETENTION-001) ─────────────
  //
  // Built ONCE, here, from the strict loader's validated values: the single
  // source of every acquisition deadline and processing budget handed to the
  // executor, and of the derived execution lifetime `L` and the retention `R`
  // handed to the durable store. Built first, so a malformed configuration
  // fails before any directory or database is touched. The builder re-checks
  // the ranges.
  const timeLimits = buildWorkerTimeLimits({
    analysisTimeoutSeconds: config.media.analysisTimeoutSeconds,
    downloadTimeLimitSeconds: config.media.downloadTimeLimitSeconds,
    downloadInactivityTimeoutSeconds: config.media.downloadInactivityTimeoutSeconds,
    processingTimeoutSeconds: config.media.processingTimeoutSeconds,
    uploadTimeoutSeconds: config.media.uploadTimeoutSeconds,
    fileExpirationMinutes: config.media.fileExpirationMinutes,
  });

  const prepared = await prepareWorkerStateDirectory(config.dataDirectory);

  const db = openWorkerDatabase({ path: prepared.databasePath });

  // From here on any failure must close the database before propagating,
  // otherwise a failed startup would leak the file handle and its WAL.
  try {
    applyMigrations(db);

    // The model's lifetimes are authoritative for durable job rows
    // (VIDEOFETCH-LD2A-JOB-LIFETIME-AND-RETENTION-001): the store assigns
    // `expiresAt` from them — `created + L` queued, `claimed + L` running,
    // `finished + R` once terminal (at ready, capped at the stored object's
    // `Last-Modified` + 55 min, LD-5b) — and Vercel refuses to sign a download URL
    // past that instant. There is no test override: the configuration is the
    // one owner, exactly as for the stage limits.
    const store = new SQLiteJobStore({
      db,
      executionLifetimeMs: timeLimits.executionLifetimeMs,
      retentionMs: timeLimits.retentionMs,
      ...(overrides.clock ? { clock: overrides.clock } : {}),
    });

    // Conservative startup recovery, BEFORE anything can listen or execute:
    // queued stays queued, interrupted active work fails deterministically,
    // ready and terminal rows are left exactly as they are.
    //
    // This call is the ONLY writer of the worker-restart outcome. The previous
    // process aborts its in-flight executions for hygiene but intentionally
    // leaves their active rows alone (see `abortActiveForShutdown`), so an
    // operator restart always lands here and always produces the same durable
    // result — never an ordinary `PROCESSING_FAILED` row written by the dying
    // process's error classifier.
    store.recover();

    const replayStore = new SQLiteWorkerReplayStore(
      db,
      overrides.clock
        ? () => Math.floor(overrides.clock!() / 1000)
        : undefined,
    );

    // Object storage is reached through DELEGATED, per-operation credentials
    // (WORKER-R2-TEMP-CREDENTIAL-DELEGATION-001). This process holds no R2
    // parent credential and no persistent writer credential: it holds a socket
    // path. Constructing this performs no request and opens no connection —
    // the first broker call happens at the first real R2 operation.
    //
    // The TTL of every minted credential is shortened to the remaining job
    // lifetime where that is known, which is why the durable store is consulted
    // here. An unknown deadline falls back to the action's conservative
    // ceiling, and an EXPIRED job still yields the floor so maintenance can
    // mint a fresh DeleteObject-only credential. Since LD-2a a running job's
    // deadline is `claimed + L`, so a PutObject credential is normally the
    // action's 900 s ceiling: a longer job lifetime never lengthens a
    // credential.
    const credentials =
      overrides.r2Credentials ??
      new BrokerR2CredentialProvider({
        socketPath: config.r2.brokerSocketPath,
        bucket: config.r2.bucket,
        ...(overrides.clock ? { clock: overrides.clock } : {}),
      });

    const writer: ObjectStoreWriter =
      overrides.objectStoreWriter ??
      new DelegatedR2ObjectStoreWriter({
        location: {
          accountId: config.r2.accountId,
          bucket: config.r2.bucket,
          jurisdiction: config.r2.jurisdiction,
        },
        credentials,
        jobDeadlineAt: (jobId) => store.getJob(jobId)?.expiresAt ?? null,
        ...(overrides.clock ? { clock: overrides.clock } : {}),
        ...(overrides.r2CreateWriter ? { createWriter: overrides.r2CreateWriter } : {}),
      });

    // ── The canonical media-analysis policy (§43) ────────────────────────
    //
    // ONE policy object, built from validated configuration, injected into BOTH
    // the HTTP analyze endpoint and durable job execution. Building it twice —
    // or letting either side default — is exactly how `/analyze` and the
    // executor would drift onto different direct-vs-generic behaviour, so a
    // browser could be offered a preset the Worker would then refuse.
    //
    // `config.media.ytdlp.enabled` is the operator's validated intent and is
    // fail-closed at the configuration boundary; nothing below this line reads
    // the environment.
    const analysisPolicy = createMediaAnalysisPolicy({
      ytdlpEnabled: config.media.ytdlp.enabled,
      limits: {
        analysisTimeoutSeconds: config.media.analysisTimeoutSeconds,
        maxVideoDurationSeconds: config.media.maxVideoDurationSeconds,
        maxFileSizeBytes: config.media.maxFileSizeBytes,
      },
      // A real probe, memoized for the process lifetime: FFmpeg is installed at
      // image build time and cannot appear or vanish while the Worker runs, so
      // re-probing per request would spend a subprocess to learn a constant.
      // Generic AUDIO presets from a muxed source depend on the answer, so a
      // wrong `true` here would advertise a preset the Worker could not produce.
      ffmpegAvailable: memoizeOnce(ffmpegAvailable),
    });

    const executorDeps = overrides.executorDeps ?? {};
    // An injected analysis seam — strategy-aware OR direct-only — must WIN over
    // the composed policy. Spreading the overrides last is not enough: they
    // would not contain the `analyzeForExecution` key, so the composed policy
    // would survive and a test that injected `analyze` would silently perform
    // real network analysis instead.
    const injectsOwnAnalysis =
      executorDeps.analyzeForExecution !== undefined || executorDeps.analyze !== undefined;

    // ── Acquisition-inactivity enforcement (VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001)
    //
    // ALWAYS supplied: there is no configuration, flag or environment value that
    // disconnects it. ONE window, `DOWNLOAD_INACTIVITY_TIMEOUT` from the strict
    // loader through the one time-limit model (already proven shorter than the
    // acquisition limit); the tick, suspension gap and observation allowance
    // are the watchdog's reviewed defaults. The filesystem-observed plans (every
    // yt-dlp single source and split pair, segmented halves included) are opted
    // in, so every acquisition family gets exactly one watchdog per acquisition
    // — and the yt-dlp seams receive both stops, which alone selects their
    // `watched` retry policy. Only a test can replace the clock and timers.
    const acquisitionInactivity: AcquisitionInactivityEnforcement = Object.freeze({
      policy: Object.freeze({ windowMs: timeLimits.inactivityMs }),
      watchFilesystemObservedPlans: true,
      ...(overrides.acquisitionInactivityTime
        ? {
            clock: overrides.acquisitionInactivityTime.clock,
            timers: overrides.acquisitionInactivityTime.timers,
          }
        : {}),
    });

    const executor = new JobExecutor(
      store,
      writer,
      overrides.clock,
      new Map(),
      {
        // Durable execution re-analyzes its own URL under the SAME policy as
        // `/analyze`, and derives the strategy itself (§17/§42).
        ...(injectsOwnAnalysis
          ? {}
          : { analyzeForExecution: analysisPolicy.analyzeForExecution }),
        // Every acquisition and processing seam is held to the same validated
        // byte ceiling.
        genericLimits: { maxFileSizeBytes: config.media.maxFileSizeBytes },
        // VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001:
        // the one private line of each terminal acquisition failure goes to the
        // Worker's own journal, in its existing `[worker] …` form, exactly as
        // the executable entry's other lines do. The executor validates and
        // closes every field before calling it. A test seam may capture it.
        reportAcquisitionFailure: (line: string) => console.log(line),
        ...executorDeps,
        // AFTER the test seams: the strict configuration is the one owner of
        // every stage time limit — direct, generic, split, clear-HLS and
        // separate-audio acquisition, every processing stage, and (LD-2b) the
        // upload stage. The executor keeps only those three; the lifetimes went
        // to the store above, and it reads its execution deadline back from the
        // job it claims. The inactivity enforcement is composed here too, for
        // the same reason: no test seam can replace or weaken it.
        acquisitionInactivity,
        timeLimits,
      },
    );

    const runner = new ShutdownAwareQueueRunner(store, executor);
    const pump = new QueuePump(runner, () => overrides.onQueueError?.());

    const service = new WorkerService({
      store,
      executor,
      pump,
      // The validated application feature state travels from the configuration
      // boundary to diagnostics explicitly. Nothing below this layer reads the
      // environment for it.
      ytdlpEnabled: config.media.ytdlp.enabled,
      // VIDEOFETCH-LD4B-ACTIVITY-CONTRACT-PROGRESS-AND-REATTACHMENT-001: the
      // validated `JOB_STATUS_ACTIVITY_ENABLED`, and nothing else. No override
      // can supply it: a status gains the `activity` field only when the
      // operator's configuration says so.
      publishJobActivity: config.jobStatus?.activityEnabled === true,
      analysisLimits: {
        analysisTimeoutSeconds: config.media.analysisTimeoutSeconds,
        maxVideoDurationSeconds: config.media.maxVideoDurationSeconds,
        maxFileSizeBytes: config.media.maxFileSizeBytes,
      },
      analyze: overrides.analyze ?? analysisPolicy.analyze,
      ...(overrides.probeBinaries ? { probeBinaries: overrides.probeBinaries } : {}),
      ...(overrides.clock ? { clock: overrides.clock } : {}),
    });

    const server = createWorkerServer(
      {
        currentKeyId: config.control.currentKeyId,
        currentSecret: config.control.currentSecret,
        ...(config.control.previousKeyId !== undefined &&
        config.control.previousSecret !== undefined
          ? {
              previousKeyId: config.control.previousKeyId,
              previousSecret: config.control.previousSecret,
            }
          : {}),
        replayStore,
        ...(overrides.clock
          ? { clock: () => Math.floor(overrides.clock!() / 1000) }
          : {}),
      },
      service,
    );

    const maintenance = new WorkerMaintenance({
      store,
      replayStore,
      writer,
      ...(overrides.maintenanceIntervalMs !== undefined
        ? { intervalMs: overrides.maintenanceIntervalMs }
        : {}),
      ...(overrides.maintenanceBatchSize !== undefined
        ? { batchSize: overrides.maintenanceBatchSize }
        : {}),
      ...(overrides.onMaintenanceError ? { onError: overrides.onMaintenanceError } : {}),
      ...(overrides.maintenanceTimers ?? {}),
    });

    const graceMs = overrides.shutdownGraceMs ?? WORKER_SHUTDOWN_GRACE_MS;
    let shutdownPromise: Promise<void> | null = null;

    const runtime: WorkerRuntime = {
      config,
      timeLimits,
      stateDirectory: prepared.directory,
      databasePath: prepared.databasePath,
      db,
      store,
      replayStore,
      writer,
      executor,
      runner,
      pump,
      service,
      server,
      maintenance,

      listen(): Promise<{ host: string; port: number }> {
        return new Promise((resolve, reject) => {
          const onError = (err: unknown) => {
            server.removeListener("listening", onListening);
            reject(err);
          };
          const onListening = () => {
            server.removeListener("error", onError);
            const address = server.address();
            resolve(
              address && typeof address === "object"
                ? { host: address.address, port: address.port }
                : { host: config.bindHost, port: config.port },
            );
          };
          server.once("error", onError);
          server.once("listening", onListening);
          server.listen(config.port, config.bindHost);
        });
      },

      wakeQueue(): void {
        pump.wake();
      },

      shutdown(): Promise<void> {
        shutdownPromise ??= performShutdown();
        return shutdownPromise;
      },
    };

    async function performShutdown(): Promise<void> {
      // ONE overall deadline for the whole shutdown. Every wait below shares
      // it, so a slow component cannot multiply the total shutdown duration.
      const deadline = Date.now() + graceMs;

      // ── Phase 1: non-blocking state changes ONLY ─────────────────────────
      // Nothing here awaits. An in-flight maintenance pass, a lingering
      // connection or a running job must never delay these.

      // Refuse to claim further queued work. Already-durable queued rows stay
      // queued for the next boot — they are NOT cancelled.
      runner.stopClaiming();

      // Disarm the maintenance timer and latch the permanent stop. An
      // already-running pass is waited for later, under the shared deadline.
      maintenance.requestStop();

      // Stop accepting new HTTP connections.
      const closed = new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      server.closeIdleConnections?.();

      // Abort in-flight media so no FFmpeg descendant outlives the process.
      //
      // This is process hygiene ONLY. It never writes a `cancelled` state — a
      // restart is not a user cancellation — and it never commits an ordinary
      // `failed` row either. An execution interrupted here unwinds and cleans
      // up its work directory while deliberately LEAVING its durable row in
      // the active state it had reached, inside the grace period below. The
      // next process's `store.recover()` — which runs during
      // `createWorkerRuntime()`, before `listen()` and before any job can be
      // claimed — is the single owner of the restart transition, so the
      // durable outcome of an operator restart is deterministic:
      // `failed` / `PROCESSING_FAILED` /
      // "Worker restarted before the job completed." / stage `Worker restarted`.
      executor.abortActiveForShutdown();

      // ── Phase 2: one bounded wait covering every drain ───────────────────
      await awaitUntilDeadline(
        [closed, pump.whenDrained(), maintenance.whenSettled()],
        deadline,
      );

      // At (or before) the deadline, force-close anything still held open. This
      // is idempotent and harmless when everything already closed cleanly.
      server.closeAllConnections?.();

      // ── Phase 3: SQLite closes LAST ──────────────────────────────────────
      // Strictly after new HTTP work has stopped and no further job can start.
      try {
        db.close();
      } catch {
        /* an already-closed database must not turn shutdown into a failure */
      }
    }

    return runtime;
  } catch (err) {
    try {
      db.close();
    } catch {
      /* the original startup failure is the one that matters */
    }
    throw err;
  }
}

/**
 * Waits for every promise to settle, or for the SHARED deadline to pass —
 * whichever comes first. Never rejects, and never extends past the deadline no
 * matter how many promises are supplied.
 */
async function awaitUntilDeadline(
  promises: readonly Promise<unknown>[],
  deadlineMs: number,
): Promise<void> {
  const remaining = deadlineMs - Date.now();
  if (remaining <= 0) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const bound = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, remaining);
    timer.unref?.();
  });

  const settled = Promise.allSettled(promises).then(() => {});

  try {
    await Promise.race([settled, bound]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Runs `fn` at most once and reuses its answer for the process lifetime.
 *
 * Used for the FFmpeg availability probe: the binary is installed at image
 * build time on a read-only root filesystem, so the answer cannot change while
 * the Worker runs. A rejection is NOT cached — a transient probe failure should
 * not permanently disable generic audio presets.
 */
function memoizeOnce<T>(fn: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= fn().catch((err: unknown) => {
      pending = null;
      throw err;
    });
    return pending;
  };
}
