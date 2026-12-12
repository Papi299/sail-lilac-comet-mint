import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { AddressInfo, Socket } from "node:net";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppError, ERROR_MESSAGES } from "../../lib/errors.ts";
import { acquisitionFailureCauseOf, type AcquisitionFailureCause } from "../../services/downloads/acquisition-failure-cause.ts";
import { runProcess, type RunResult } from "../../services/processing/process-runner.server.ts";
import { analyzeGenericMediaInternal } from "../analysis/ytdlp-analysis.server.ts";
import { deriveExecutionPlan, type GenericSingleSourceExecutionPlan } from "../execution/format-plan.ts";
import { classifyDownloadFailure, downloadGenericOriginal } from "../execution/ytdlp-download.server.ts";
import { YTDLP_RUNTIME, buildYtdlpEnvironment, ytdlpPolicyArgs, type YtdlpRuntimeStatus } from "./ytdlp-runtime.server.ts";

/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001 — the
 * PINNED-RUNTIME failure-diagnostic contract.
 *
 * The diagnosis unit tests read the pinned release's report STRUCTURES. This
 * file proves the EXACT pinned artifact — its digest is checked against
 * `YTDLP_RUNTIME.sha256` before anything executes — writes those structures for
 * controlled failures, through the Worker's REAL analysis, REAL acquisition argv
 * and REAL seam, and that the seam rejects with the canonical code its
 * classifier gives that report, the closed private cause beside it, and nothing
 * of the report in the error. Every origin is synthetic and on loopback.
 *
 * WHERE IT RUNS. As the retry contract (`ytdlp-retry-contract.server.test.ts`):
 * inside the Worker image with no configuration; elsewhere only when
 * `VIDEOFETCH_PINNED_YTDLP_ARTIFACT` (and `VIDEOFETCH_PINNED_YTDLP_PYTHON`) name
 * a copy whose digest equals the pin, or every test SKIPS and says why. A few
 * cases need more of the host, and otherwise SKIP, saying why:
 *   - the self-signed TLS case: `/usr/bin/openssl`, to mint a throwaway
 *     certificate (deleted before the origin starts);
 *   - the name-lookup case: a Linux host with no route off it (a network-less
 *     container), so no query can leave it;
 *   - local permission: a non-root user (root ignores directory modes);
 *   - disk exhaustion: a small filesystem named by
 *     `VIDEOFETCH_FAILURE_CONTRACT_SMALL_FS`.
 */

const ARTIFACT = process.env.VIDEOFETCH_PINNED_YTDLP_ARTIFACT || YTDLP_RUNTIME.artifactPath;
const PYTHON = process.env.VIDEOFETCH_PINNED_YTDLP_PYTHON || YTDLP_RUNTIME.pythonPath;

function pinnedArtifactStatus(): string | null {
  if (!existsSync(ARTIFACT)) return `pinned yt-dlp artifact not present at ${ARTIFACT}`;
  if (!existsSync(PYTHON)) return `interpreter not present at ${PYTHON}`;
  const digest = createHash("sha256").update(readFileSync(ARTIFACT)).digest("hex");
  if (digest !== YTDLP_RUNTIME.sha256) return `artifact digest ${digest} is not the pinned ${YTDLP_RUNTIME.sha256}`;
  return null;
}
const UNAVAILABLE = pinnedArtifactStatus();
const skip = UNAVAILABLE === null ? false : `SKIPPED — ${UNAVAILABLE}`;

const OPENSSL = "/usr/bin/openssl";
const TLS_SKIP = existsSync(OPENSSL) ? false : `SKIPPED — no ${OPENSSL} to mint a throwaway certificate`;
/**
 * True only on a Linux host with NO route off it: no IPv4 route at all, and
 * every IPv6 route on loopback (a network-less container). There a resolver
 * query cannot be sent anywhere, so a name lookup fails locally.
 */
function hasNoRouteOffHost(): boolean {
  if (process.platform !== "linux") return false;
  try {
    const rows = (file: string) => readFileSync(file, "utf8").split("\n").filter((line) => line.trim() !== "");
    if (rows("/proc/net/route").length !== 1) return false; // the header alone
    return rows("/proc/net/ipv6_route").every((line) => line.trim().split(/\s+/).at(-1) === "lo");
  } catch {
    return false;
  }
}
const DNS_SKIP = hasNoRouteOffHost() ? false : "SKIPPED — a name lookup runs only on a Linux host with no route off it";
const ROOT_SKIP = process.getuid?.() === 0 ? "SKIPPED — uid 0 ignores directory permissions" : false;
const SMALL_FS = process.env.VIDEOFETCH_FAILURE_CONTRACT_SMALL_FS ?? "";
const DISK_SKIP = SMALL_FS !== "" && existsSync(SMALL_FS) ? false : "SKIPPED — no small filesystem named by VIDEOFETCH_FAILURE_CONTRACT_SMALL_FS";

/** Every child this file ran, with its stderr, for the assertions on the pinned report lines. */
const runs: RunResult[] = [];

/** The hardened runner, with exactly two substitutions: the interpreter, and argv[0] when it is the pinned artifact path. */
const pinnedRunner: typeof runProcess = async (opts) => {
  assert.equal(opts.command, YTDLP_RUNTIME.pythonPath, "only yt-dlp is ever run through this adapter");
  assert.equal(opts.args[0], YTDLP_RUNTIME.artifactPath);
  const r = await runProcess({ ...opts, command: PYTHON, args: [ARTIFACT, ...opts.args.slice(1)] });
  runs.push(r);
  return r;
};

const pinnedProbe = async (): Promise<YtdlpRuntimeStatus> => {
  const r = await runProcess({ command: PYTHON, args: [ARTIFACT, ...ytdlpPolicyArgs(), "--version"], timeoutMs: 30_000, env: buildYtdlpEnvironment() });
  assert.equal(r.stdout.trim(), YTDLP_RUNTIME.expectedVersion);
  return { available: true, version: YTDLP_RUNTIME.expectedVersion, reason: "ok" };
};

const loopback = async (raw: string) => ({ url: raw, hostname: "127.0.0.1" });

// ── Synthetic origins ─────────────────────────────────────────────────────────

const MEDIA = (() => {
  const b = Buffer.alloc(512 * 1024);
  for (let i = 0; i < b.length; i += 32) createHash("sha256").update(`failure-contract-${i}`).digest().copy(b, i);
  return b;
})();
/** 12 MiB: more than the small filesystem holds. */
const BIG = Buffer.concat(Array.from({ length: 24 }, () => MEDIA));

type Handler = (req: IncomingMessage, res: ServerResponse) => void;
const status =
  (code: number): Handler =>
  (_req, res) => {
    res.writeHead(code, { "content-length": 0 });
    res.end();
  };
const serveBody =
  (body: Buffer): Handler =>
  (_req, res) => {
    res.writeHead(200, { "content-type": "video/mp4", "content-length": body.length });
    res.end(body);
  };

/** One page with one <video><source>, whose src the case decides, and one media route. */
class Origin {
  private server: Server | null = null;
  private readonly sockets = new Set<Socket>();
  base = "";
  private readonly mediaSrc: string;
  private readonly media: Handler | null;
  constructor(mediaSrc: string, media: Handler | null) {
    this.mediaSrc = mediaSrc;
    this.media = media;
  }
  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      const path = (req.url ?? "/").split("?")[0]!;
      if (path === "/watch") {
        const body = Buffer.from(
          `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>failure contract</title>\n</head>\n<body>\n<h1>failure contract</h1>\n<video controls preload="none">\n<source src="${this.mediaSrc}" type='video/mp4; codecs="avc1.42E01E, mp4a.40.2"'>\n</video>\n</body>\n</html>\n`,
        );
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": body.length });
        return void res.end(req.method === "HEAD" ? undefined : body);
      }
      if (path === "/media.mp4" && this.media) return this.media(req, res);
      res.writeHead(404, { "content-length": 0 });
      res.end();
    });
    this.server.on("connection", (s: Socket) => {
      this.sockets.add(s);
      s.on("close", () => this.sockets.delete(s));
    });
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  async stop(): Promise<void> {
    for (const s of this.sockets) s.destroy();
    await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }
}

/** A loopback port that was bound, read and released: nothing listens on it. */
async function closedPort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const port = (s.address() as AddressInfo).port;
  await new Promise<void>((resolve) => s.close(() => resolve()));
  return port;
}

/** A loopback HTTPS origin with a throwaway self-signed certificate, deleted before it starts. */
async function selfSignedHttps(handler: Handler): Promise<{ port: number; stop: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), "vf-failure-contract-tls-"));
  let key: Buffer;
  let cert: Buffer;
  try {
    execFileSync(OPENSSL, ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"), "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" });
    key = readFileSync(join(dir, "k.pem"));
    cert = readFileSync(join(dir, "c.pem"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const server = createHttpsServer({ key, cert }, handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

// ── One controlled failure, end to end ───────────────────────────────────────

type Outcome = { err: unknown; stderr: string; secrets: string[] };

/**
 * Serves the case's page, has the pinned runtime ANALYSE it into the Worker's
 * own plan, then acquires through the real seam. Returns what the seam threw
 * and the download's stderr (the analysis run is not part of it).
 */
async function failure(opts: {
  /** The page's <source src>: its own `/media.mp4` unless the case points elsewhere. */
  mediaSrc?: string;
  media: Handler | null;
  workRoot?: string;
  before?: (workDir: string) => void;
}): Promise<Outcome> {
  const page = new Origin(opts.mediaSrc ?? "/media.mp4", opts.media);
  await page.start();
  const workDir = mkdtempSync(join(opts.workRoot ?? tmpdir(), "vf-failure-contract-"));
  try {
    const analysis = await analyzeGenericMediaInternal(`${page.base}/watch`, {
      limits: { analysisTimeoutSeconds: 60, maxVideoDurationSeconds: 7200, maxFileSizeBytes: 4 * 1024 ** 3 },
      ffmpegAvailable: true,
      runner: pinnedRunner,
      probeRuntime: pinnedProbe,
      validateUrl: loopback,
    });
    const derived = deriveExecutionPlan({ strategy: "yt-dlp", ...analysis }, "preset:best");
    assert.ok(derived.strategy === "yt-dlp" && derived.generic.operation === "keep-original", "the Worker's own single-source plan");
    const plan = derived.generic as GenericSingleSourceExecutionPlan;
    opts.before?.(workDir);
    const first = runs.length;
    let err: unknown = null;
    try {
      await downloadGenericOriginal(`${page.base}/watch`, workDir, plan, {
        limits: { maxFileSizeBytes: 4 * 1024 ** 3, downloadTimeLimitMs: 180_000 },
        runner: pinnedRunner,
        probeRuntime: pinnedProbe,
        validateUrl: loopback,
        sizePollMs: 25,
      });
    } catch (e: unknown) {
      err = e;
    }
    const port = page.base.slice(page.base.lastIndexOf(":") + 1);
    return { err, stderr: runs.slice(first).map((r) => r.stderr).join("\n"), secrets: ["127.0.0.1", `:${port}`, "/media.mp4", "/watch", workDir, "Errno"] };
  } finally {
    try {
      chmodSync(workDir, 0o755);
    } catch {
      /* already gone */
    }
    rmSync(workDir, { recursive: true, force: true });
    await page.stop();
  }
}

/**
 * The contract for one case: the pinned report has the expected structure; the
 * seam rejected with the code its own classifier gives that report (and, where
 * this task fixes one, that exact code); the closed cause rides beside it; and
 * nothing of the report, the origin or the workspace is in the error.
 */
function assertDiagnosed(o: Outcome, expected: { line: RegExp; cause: AcquisitionFailureCause; code?: AppError["code"] }): void {
  assert.ok(o.err instanceof AppError, `an AppError, got ${String(o.err).slice(0, 120)}`);
  assert.match(o.stderr, expected.line, "the pinned report structure");
  assert.equal(o.err.code, classifyDownloadFailure(o.stderr), "the seam's code is its classifier's, for exactly this report");
  if (expected.code !== undefined) assert.equal(o.err.code, expected.code);
  assert.equal(acquisitionFailureCauseOf(o.err), expected.cause);
  assert.equal(o.err.message, ERROR_MESSAGES[o.err.code], "the canonical message, nothing of the report");
  const text = `${String(o.err)} ${JSON.stringify(o.err)} ${o.err.message}`;
  for (const secret of o.secrets) assert.equal(text.includes(secret), false, secret);
}

const transportLine = (error: string) => new RegExp(`^ERROR: unable to download video data: ${error}$`, "m");
const exhaustedLine = (error: string) => new RegExp(`^ERROR: \\r?\\[download\\] Got error: ${error}\\. Giving up after \\d+ retries$`, "m");

describe("pinned runtime: what each controlled acquisition failure is diagnosed as, through the Worker's own seam", { skip, timeout: 900_000 }, () => {
  for (const [code, reason, cause] of [
    [403, "Forbidden", "http_403"],
    [404, "Not Found", "http_404"],
    [410, "Gone", "http_410"],
    [429, "Too Many Requests", "http_429"],
    [451, "Unavailable For Legal Reasons", "http_4xx_other"],
  ] as const) {
    it(`HTTP ${code}: NETWORK_ERROR, exactly as before, with cause ${cause}`, async () => {
      const o = await failure({ media: status(code) });
      assertDiagnosed(o, { line: transportLine(`HTTP Error ${code}: ${reason}`), cause, code: "NETWORK_ERROR" });
    });
  }

  it("HTTP 408: the existing word rule keeps TIMEOUT (a public mapping not redesigned); its cause is the status", async () => {
    const o = await failure({ media: status(408) });
    assertDiagnosed(o, { line: transportLine("HTTP Error 408: Request Timeout"), cause: "http_4xx_other", code: "TIMEOUT" });
  });

  it("HTTP 503 until the budget is spent: NETWORK_ERROR (LD-3d), cause http_5xx", async () => {
    const o = await failure({ media: status(503) });
    assertDiagnosed(o, { line: exhaustedLine("HTTP Error 503: Service Unavailable"), cause: "http_5xx", code: "NETWORK_ERROR" });
  });

  it("HTTP 504 until the budget is spent: NETWORK_ERROR and http_5xx — never a socket timeout because of 'Gateway Timeout'", async () => {
    const o = await failure({ media: status(504) });
    assertDiagnosed(o, { line: exhaustedLine("HTTP Error 504: Gateway Timeout"), cause: "http_5xx", code: "NETWORK_ERROR" });
  });

  it("a refused connection: NETWORK_ERROR, cause connect", async () => {
    const port = await closedPort();
    const o = await failure({ mediaSrc: `http://127.0.0.1:${port}/media.mp4`, media: null });
    assertDiagnosed(o, { line: exhaustedLine("\\[Errno \\d+\\] Connection refused"), cause: "connect", code: "NETWORK_ERROR" });
  });

  it("a reset before any response: NETWORK_ERROR, cause reset", async () => {
    const o = await failure({ media: (req) => req.socket.resetAndDestroy() });
    assertDiagnosed(o, { line: exhaustedLine("\\[Errno \\d+\\] Connection reset by peer"), cause: "reset", code: "NETWORK_ERROR" });
  });

  it("a reset in the middle of the body: NETWORK_ERROR, cause reset", async () => {
    const o = await failure({
      media: (_req, res) => {
        res.writeHead(200, { "content-type": "video/mp4", "content-length": MEDIA.length });
        res.write(MEDIA.subarray(0, 100_000), () => setTimeout(() => res.socket?.resetAndDestroy(), 30));
      },
    });
    assertDiagnosed(o, { line: exhaustedLine("\\[Errno \\d+\\] Connection reset by peer"), cause: "reset", code: "NETWORK_ERROR" });
  });

  it("a connection closed without any response: the existing EXTRACTION_FAILED, cause reset", async () => {
    const o = await failure({ media: (req) => req.socket.destroy() });
    assertDiagnosed(o, { line: exhaustedLine("Remote end closed connection without response"), cause: "reset", code: "EXTRACTION_FAILED" });
  });

  it("a short read against a declared length, every attempt: NETWORK_ERROR (LD-3d), cause short_read", async () => {
    const o = await failure({
      media: (req, res) => {
        const start = Number(/^bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
        const headers: Record<string, string | number> = { "content-type": "video/mp4", "content-length": MEDIA.length - start };
        if (start > 0) headers["content-range"] = `bytes ${start}-${MEDIA.length - 1}/${MEDIA.length}`;
        res.writeHead(start > 0 ? 206 : 200, headers);
        res.write(MEDIA.subarray(start, Math.min(start + 50_000, MEDIA.length)), () => setTimeout(() => res.socket?.destroy(), 30));
      },
    });
    assertDiagnosed(o, { line: exhaustedLine("Downloaded \\d+ bytes, expected \\d+ bytes"), cause: "short_read", code: "NETWORK_ERROR" });
  });

  it("a chunked body cut short, every attempt: NETWORK_ERROR (LD-3d), cause short_read", async () => {
    const o = await failure({
      media: (_req, res) => {
        res.writeHead(200, { "content-type": "video/mp4" });
        res.write(MEDIA.subarray(0, 50_000), () => setTimeout(() => res.socket?.destroy(), 30));
      },
    });
    assertDiagnosed(o, { line: exhaustedLine("\\d+ bytes read(?:, \\d+ more expected)?"), cause: "short_read", code: "NETWORK_ERROR" });
  });

  it("a body that stops after the headers: TIMEOUT, cause socket_timeout", async () => {
    const o = await failure({
      media: (_req, res) => {
        res.writeHead(200, { "content-type": "video/mp4", "content-length": MEDIA.length });
        res.flushHeaders();
      },
    });
    assertDiagnosed(o, { line: exhaustedLine("(?:timed out|The read operation timed out)"), cause: "socket_timeout", code: "TIMEOUT" });
  });

  it("an origin that accepts and never answers: TIMEOUT, cause socket_timeout", async () => {
    const o = await failure({ media: () => undefined });
    assertDiagnosed(o, { line: exhaustedLine("(?:timed out|The read operation timed out)"), cause: "socket_timeout", code: "TIMEOUT" });
  });

  it("TLS to a plain-HTTP origin: cause tls, the code the existing classifier gives its report", async () => {
    const plain = new Origin("/media.mp4", serveBody(MEDIA));
    await plain.start();
    try {
      const o = await failure({ mediaSrc: `https://${plain.base.slice("http://".length)}/media.mp4`, media: null });
      assertDiagnosed(o, { line: /^ERROR: (?:\r?\[download\] Got error: |unable to download video data: )\[SSL(?:: [A-Z_]+)?\] [^\n]*\(_ssl\.c:\d+\)/m, cause: "tls" });
    } finally {
      await plain.stop();
    }
  });

  it("TLS to an origin whose certificate does not verify: NETWORK_ERROR, cause tls", { skip: TLS_SKIP }, async () => {
    const tls = await selfSignedHttps(serveBody(MEDIA));
    try {
      const o = await failure({ mediaSrc: `https://127.0.0.1:${tls.port}/media.mp4`, media: null });
      assertDiagnosed(o, {
        line: transportLine("\\[SSL: CERTIFICATE_VERIFY_FAILED\\] certificate verify failed: [^\\n]*\\(_ssl\\.c:\\d+\\)"),
        cause: "tls",
        code: "NETWORK_ERROR",
      });
    } finally {
      await tls.stop();
    }
  });

  it("a name that does not resolve, on a host that cannot reach any resolver: cause dns", { skip: DNS_SKIP }, async () => {
    const o = await failure({ mediaSrc: "http://videofetch-failure-contract.invalid/media.mp4", media: null });
    assertDiagnosed(o, {
      line: /^ERROR: (?:\r?\[download\] Got error: |unable to download video data: )\[Errno -?\d+\] (?:Name or service not known|Temporary failure in name resolution|No address associated with hostname)/m,
      cause: "dns",
    });
  });

  it("the job directory refuses the write: PROCESSING_FAILED (the §8 correction), cause local_io", { skip: ROOT_SKIP }, async () => {
    const o = await failure({ media: serveBody(MEDIA), before: (dir) => chmodSync(dir, 0o555) });
    assertDiagnosed(o, { line: /^ERROR: unable to open for writing: \[Errno 13\] Permission denied: /m, cause: "local_io", code: "PROCESSING_FAILED" });
  });

  it("the filesystem fills during the write: PROCESSING_FAILED (the §8 correction), cause local_io", { skip: DISK_SKIP }, async () => {
    const o = await failure({ media: serveBody(BIG), workRoot: SMALL_FS });
    assertDiagnosed(o, { line: /^ERROR: unable to write data: \[Errno 28\] No space left on device$/m, cause: "local_io", code: "PROCESSING_FAILED" });
  });
});
