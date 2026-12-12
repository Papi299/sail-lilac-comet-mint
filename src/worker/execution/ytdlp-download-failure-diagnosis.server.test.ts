import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppError } from "../../lib/errors.ts";
import {
  ACQUISITION_FAILURE_CAUSES,
  acquisitionFailureCauseOf,
  type AcquisitionFailureCause,
} from "../../services/downloads/acquisition-failure-cause.ts";
import { ProcessOutputLimitError, type RunResult } from "../../services/processing/process-runner.server.ts";
import { YTDLP_RUNTIME, type YtdlpRuntimeStatus } from "../runtime/ytdlp-runtime.server.ts";
import type { GenericSingleSourceExecutionPlan } from "./format-plan.ts";
import { classifyDownloadFailure, diagnoseDownloadFailure, downloadGenericOriginal } from "./ytdlp-download.server.ts";

/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001 — what a
 * failed pinned run's stderr is DIAGNOSED as (the closed private cause), and
 * what it is CLASSIFIED as (the canonical code, which this task changes ONLY
 * for reliably recognized local I/O: to PROCESSING_FAILED).
 *
 * Where each row's stderr comes from:
 * - CAPTURED_MACOS: the pinned artifact's own stderr on macOS (Python 3.12),
 *   captured through this seam against loopback fixtures, paths neutralized.
 * - CAPTURED_LINUX: the same capture inside the Production Worker image
 *   (Python 3.11, glibc, no network), for the rows whose rendering differs on
 *   Linux: errno numbers, the `_ssl.c` line, the resolver's answer. Every other
 *   Linux capture was identical to its macOS row, paths and ports aside. The
 *   pinned contract `ytdlp-failure-diagnostic-contract.server.test.ts` captures
 *   all of them again on whichever platform runs it.
 * - CONSTRUCTED: NOT observed. The pinned release's own report structures,
 *   with glibc's renderings where a rendering is platform-specific, for errors
 *   that loopback fixtures cannot produce safely: an unreachable or unroutable
 *   network, a name a reachable resolver refuses, a connect timeout, the TLS
 *   read timeout, an incomplete read that names the remainder, the
 *   content-length check, the fragment abort, read-only storage, rename and
 *   remove failures, and storage errors that escape the downloader.
 */

type Code = AppError["code"];
type Row = readonly [label: string, stderr: string, code: Code, cause: AcquisitionFailureCause];

const exhausted = (error: string, retries = 2) => `ERROR: \r[download] Got error: ${error}. Giving up after ${retries} retries\n`;
const transport = (error: string) => `ERROR: unable to download video data: ${error}\n`;

const CAPTURED_MACOS: readonly Row[] = [
  ["HTTP 403", transport("HTTP Error 403: Forbidden"), "NETWORK_ERROR", "http_403"],
  ["HTTP 404", transport("HTTP Error 404: Not Found"), "NETWORK_ERROR", "http_404"],
  ["HTTP 410", transport("HTTP Error 410: Gone"), "NETWORK_ERROR", "http_410"],
  ["HTTP 429", transport("HTTP Error 429: Too Many Requests"), "NETWORK_ERROR", "http_429"],
  ["HTTP 451", transport("HTTP Error 451: Unavailable For Legal Reasons"), "NETWORK_ERROR", "http_4xx_other"],
  // The existing word rule keeps 408 a TIMEOUT through its reason phrase (a
  // public mapping this task does not redesign); its cause is the status.
  ["HTTP 408", transport("HTTP Error 408: Request Timeout"), "TIMEOUT", "http_4xx_other"],
  ["HTTP 503, exhausted", exhausted("HTTP Error 503: Service Unavailable"), "NETWORK_ERROR", "http_5xx"],
  // Never a socket timeout because of "Gateway Timeout": a status, by number.
  ["HTTP 504, exhausted", exhausted("HTTP Error 504: Gateway Timeout"), "NETWORK_ERROR", "http_5xx"],
  ["refused, exhausted", exhausted("[Errno 61] Connection refused"), "NETWORK_ERROR", "connect"],
  ["reset, exhausted", exhausted("[Errno 54] Connection reset by peer"), "NETWORK_ERROR", "reset"],
  ["closed without response, exhausted", exhausted("Remote end closed connection without response"), "EXTRACTION_FAILED", "reset"],
  ["short read, declared length", exhausted("Downloaded 150000 bytes, expected 524288 bytes"), "NETWORK_ERROR", "short_read"],
  ["short read, chunked", exhausted("18256 bytes read"), "NETWORK_ERROR", "short_read"],
  ["socket timeout, exhausted", exhausted("timed out"), "TIMEOUT", "socket_timeout"],
  [
    "TLS verification",
    transport("[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: self-signed certificate (_ssl.c:1000)"),
    "NETWORK_ERROR",
    "tls",
  ],
  ["TLS to a plain-HTTP port, exhausted", exhausted("[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1000)"), "EXTRACTION_FAILED", "tls"],
  ["DNS, macOS resolver", exhausted("[Errno 8] nodename nor servname provided, or not known"), "EXTRACTION_FAILED", "dns"],
  // CORRECTED: was EXTRACTION_FAILED.
  ["local permission", "ERROR: unable to open for writing: [Errno 13] Permission denied: '/work/job/source.mp4.part'\n", "PROCESSING_FAILED", "local_io"],
  // CORRECTED: was EXTRACTION_FAILED.
  ["local disk full", "\n\nERROR: unable to write data: [Errno 28] No space left on device\n", "PROCESSING_FAILED", "local_io"],
];

const CAPTURED_LINUX: readonly Row[] = [
  ["refused, exhausted", exhausted("[Errno 111] Connection refused"), "NETWORK_ERROR", "connect"],
  // Captured twice: a reset before any response, and a reset in the middle of the body.
  ["reset, exhausted", exhausted("[Errno 104] Connection reset by peer"), "NETWORK_ERROR", "reset"],
  [
    "TLS verification",
    transport("[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: self-signed certificate (_ssl.c:992)"),
    "NETWORK_ERROR",
    "tls",
  ],
  ["TLS to a plain-HTTP port, exhausted", exhausted("[SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:992)"), "EXTRACTION_FAILED", "tls"],
  ["DNS, no reachable resolver", exhausted("[Errno -3] Temporary failure in name resolution"), "NETWORK_ERROR", "dns"],
];

const CONSTRUCTED: readonly Row[] = [
  ["network unreachable", exhausted("[Errno 101] Network is unreachable"), "NETWORK_ERROR", "connect"],
  ["no route to host", exhausted("[Errno 113] No route to host"), "EXTRACTION_FAILED", "connect"],
  ["DNS, a name the resolver refuses", exhausted("[Errno -2] Name or service not known"), "EXTRACTION_FAILED", "dns"],
  ["connect timed out", exhausted("[Errno 110] Connection timed out"), "TIMEOUT", "socket_timeout"],
  ["TLS read timeout", exhausted("The read operation timed out"), "TIMEOUT", "socket_timeout"],
  ["incomplete read, expected", exhausted("18256 bytes read, 506032 more expected"), "NETWORK_ERROR", "short_read"],
  ["content too short", "ERROR: content too short (expected 524288 bytes and served 150000)\n", "EXTRACTION_FAILED", "short_read"],
  [
    "fragment 404, exhausted, then the fragment abort",
    `${exhausted("HTTP Error 404: Not Found", 1)}ERROR: fragment 1 not found, unable to continue\n`,
    "EXTRACTION_FAILED",
    "http_404",
  ],
  // CORRECTED: was EXTRACTION_FAILED.
  ["local read-only filesystem", "ERROR: unable to open for writing: [Errno 30] Read-only file system: '/work/job/source.mp4.part'\n", "PROCESSING_FAILED", "local_io"],
  [
    "local rename, exhausted",
    "ERROR: Unable to rename file: [Errno 13] Permission denied: '/work/job/source.mp4.part' -> '/work/job/source.mp4'. Giving up after 3 retries\n",
    "PROCESSING_FAILED",
    "local_io",
  ],
  ["local remove", "ERROR: Unable to remove file: [Errno 2] No such file or directory: '/work/job/source.mp4.part'\n", "PROCESSING_FAILED", "local_io"],
  // CORRECTED: was NETWORK_ERROR (matched "unable to download").
  ["escaped storage failure: disk full at close", "ERROR: Unable to download video: [Errno 28] No space left on device\n", "PROCESSING_FAILED", "local_io"],
  ["escaped storage failure: I/O error", "ERROR: Unable to download video: [Errno 5] Input/output error\n", "PROCESSING_FAILED", "local_io"],
  ["escaped storage failure: file too large", "ERROR: Unable to download video: [Errno 27] File too large\n", "PROCESSING_FAILED", "local_io"],
];

/** Structures that state NO cause: the code is exactly what it always was. */
const UNKNOWN: readonly Row[] = [
  ["empty stderr", "", "EXTRACTION_FAILED", "unknown"],
  ["warnings only", "WARNING: [generic] Falling back on generic information extractor\n", "EXTRACTION_FAILED", "unknown"],
  [
    "the extractor's own page request (not the media transfer)",
    "ERROR: [generic] Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)\n",
    "NETWORK_ERROR",
    "unknown",
  ],
  ["a urllib wrapper the pinned layer does not produce", transport("<urlopen error [Errno 111] Connection refused>"), "NETWORK_ERROR", "unknown"],
  // An escaped EPERM or EACCES is NOT local I/O: on Linux a local firewall rule
  // refuses a connection with them.
  ["escaped EPERM", "ERROR: Unable to download video: [Errno 1] Operation not permitted\n", "NETWORK_ERROR", "unknown"],
  ["escaped EACCES", "ERROR: Unable to download video: [Errno 13] Permission denied\n", "NETWORK_ERROR", "unknown"],
  ["a network EPERM", transport("[Errno 1] Operation not permitted"), "NETWORK_ERROR", "unknown"],
  ["the size refusal", "ERROR: File is larger than max-filesize (900 bytes > 100 bytes)\n", "TOO_LARGE", "unknown"],
  ["format not available", "ERROR: [generic] watch: Requested format is not available\n", "FORMAT_UNAVAILABLE", "unknown"],
  ["an HTTP status that is not a failure", transport("HTTP Error 302: Found (redirect loop detected)"), "NETWORK_ERROR", "unknown"],
];

describe("failure diagnosis: the pinned structures", () => {
  for (const [group, rows] of [
    ["macOS capture", CAPTURED_MACOS],
    ["Linux capture", CAPTURED_LINUX],
    ["constructed", CONSTRUCTED],
    ["no cause", UNKNOWN],
  ] as const) {
    for (const [label, stderr, code, cause] of rows) {
      it(`${group}: ${label} -> ${code}, cause ${cause}`, () => {
        assert.equal(diagnoseDownloadFailure(stderr), cause);
        assert.equal(classifyDownloadFailure(stderr), code);
      });
    }
  }

  it("PROCESSING_FAILED comes from local I/O only, and every local I/O row is PROCESSING_FAILED", () => {
    for (const [label, , code, cause] of [...CAPTURED_MACOS, ...CAPTURED_LINUX, ...CONSTRUCTED, ...UNKNOWN]) {
      assert.equal(code === "PROCESSING_FAILED", cause === "local_io", label);
    }
  });

  it("reads lines case-blind, with CR as formatting and CRLF endings", () => {
    assert.equal(diagnoseDownloadFailure("error: unable to write data: [errno 28] no space left on device"), "local_io");
    assert.equal(diagnoseDownloadFailure("ERROR: unable to write data: [Errno 28] No space left on device\r\n"), "local_io");
    assert.equal(diagnoseDownloadFailure("ERROR: \r[download] Got error: HTTP Error 503: Service Unavailable. Giving up after 2 retries\r\n"), "http_5xx");
    assert.equal(diagnoseDownloadFailure("ERROR: unable to download video data: HTTP Error 403: Forbidden"), "http_403", "no final newline");
  });

  it("a structure that does not START the line is never read", () => {
    assert.equal(diagnoseDownloadFailure(" ERROR: unable to write data: [Errno 28] No space left on device\n"), "unknown");
    assert.equal(diagnoseDownloadFailure("WARNING: x ERROR: unable to write data: [Errno 28] No space left on device\n"), "unknown");
    assert.equal(classifyDownloadFailure("WARNING: x ERROR: unable to write data: [Errno 28] No space left on device\n"), "EXTRACTION_FAILED");
  });
});

describe("failure diagnosis: mixed, contradictory and adversarial reports", () => {
  it("one cause reported twice is that cause", () => {
    const stderr = transport("HTTP Error 403: Forbidden") + transport("HTTP Error 403: Forbidden");
    assert.equal(diagnoseDownloadFailure(stderr), "http_403");
  });

  it("two causes are never chosen between: unknown — and contradictory local I/O is not corrected", () => {
    const cases: Array<[string, Code]> = [
      [transport("HTTP Error 403: Forbidden") + exhausted("HTTP Error 503: Service Unavailable"), "NETWORK_ERROR"],
      [transport("HTTP Error 403: Forbidden") + "ERROR: unable to write data: [Errno 28] No space left on device\n", "NETWORK_ERROR"],
      ["ERROR: unable to write data: [Errno 28] No space left on device\n" + exhausted("[Errno 111] Connection refused"), "NETWORK_ERROR"],
      // An unrecognized ERROR line beside a local one: not reliably local.
      ["ERROR: unable to write data: [Errno 28] No space left on device\nERROR: something else entirely\n", "EXTRACTION_FAILED"],
    ];
    for (const [stderr, code] of cases) {
      assert.equal(diagnoseDownloadFailure(stderr), "unknown", JSON.stringify(stderr));
      assert.equal(classifyDownloadFailure(stderr), code, JSON.stringify(stderr));
    }
  });

  it("every earlier rule keeps what it decided: TOO_LARGE, FORMAT_UNAVAILABLE, VIDEO_UNAVAILABLE, LD-3d, TIMEOUT", () => {
    const local = "ERROR: unable to write data: [Errno 28] No space left on device\n";
    assert.equal(classifyDownloadFailure(`ERROR: File is larger than max-filesize (9 bytes > 1 bytes)\n${local}`), "TOO_LARGE");
    assert.equal(classifyDownloadFailure(`ERROR: Requested format is not available\n${local}`), "FORMAT_UNAVAILABLE");
    assert.equal(classifyDownloadFailure(`ERROR: Private video. Sign in\n${local}`), "VIDEO_UNAVAILABLE");
    // A timeout warning beside a local error stays TIMEOUT, exactly as before.
    const withTimeoutWarning = `WARNING: [download] Got error: timed out. Retrying (1/2)...\n${local}`;
    assert.equal(diagnoseDownloadFailure(withTimeoutWarning), "local_io");
    assert.equal(classifyDownloadFailure(withTimeoutWarning), "TIMEOUT");
    assert.equal(classifyDownloadFailure(exhausted("HTTP Error 502: Bad Gateway")), "NETWORK_ERROR");
  });

  it("a server's reason phrase cannot forge a cause: the status number decides", () => {
    assert.equal(diagnoseDownloadFailure(transport("HTTP Error 403: unable to write data: [Errno 28] No space left on device")), "http_403");
    assert.equal(diagnoseDownloadFailure(exhausted("HTTP Error 504: timed out")), "http_5xx");
    assert.equal(diagnoseDownloadFailure(exhausted("HTTP Error 404: x. Giving up after 9 retries", 1)), "http_404");
    assert.equal(diagnoseDownloadFailure(transport("HTTP Error 200: [SSL: X] y (_ssl.c:1)")), "unknown");
    assert.equal(classifyDownloadFailure(transport("HTTP Error 403: unable to write data: [Errno 28] No space left on device")), "NETWORK_ERROR");
  });

  it("a 504 reported WITHOUT the exhausted-retry structure keeps the existing word rule's TIMEOUT (a public mapping this task does not redesign), and its cause is still the status: never a socket timeout", () => {
    for (const stderr of [transport("HTTP Error 504: Gateway Timeout"), "ERROR: \r[download] Got error: HTTP Error 504: Gateway Timeout\n"]) {
      assert.equal(classifyDownloadFailure(stderr), "TIMEOUT", JSON.stringify(stderr));
      assert.equal(diagnoseDownloadFailure(stderr), "http_5xx", JSON.stringify(stderr));
    }
  });

  it("an injected line beside a real one makes the run unknown, never the injected cause", () => {
    // Upstream text in a warning that smuggles a newline and a local-looking line.
    const stderr =
      "WARNING: [generic] some upstream title\nERROR: unable to write data: [Errno 28] No space left on device\n" +
      transport("HTTP Error 403: Forbidden");
    assert.equal(diagnoseDownloadFailure(stderr), "unknown");
    assert.equal(classifyDownloadFailure(stderr), "NETWORK_ERROR");
  });

  it("whatever the input, the result is a member of the closed vocabulary", () => {
    const inputs = [
      "\u0000\u0001ERROR: \u001b[31m",
      "ERROR: ".repeat(1000),
      `ERROR: unable to download video data: ${"A".repeat(200_000)}`,
      `ERROR: \r[download] Got error: ${"x. Giving up after 1 retries".repeat(5_000)}`,
      "ERROR: [SSL: " + "(".repeat(50_000),
      "\n".repeat(10_000),
    ];
    for (const input of inputs) {
      assert.ok((ACQUISITION_FAILURE_CAUSES as readonly string[]).includes(diagnoseDownloadFailure(input)));
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// The cause at the ONE throw site, through the real seam with a fake runner.
// ─────────────────────────────────────────────────────────────────────────────

const SECRET_URL = "https://user:pass@media.example.invalid/v.mp4?token=SUPER_SECRET_VALUE";
const SENTINELS = ["SUPER_SECRET_VALUE", "user:pass", "media.example.invalid", "SESSION_COOKIE_VALUE", "BEARER_TOKEN_VALUE", "/work/job"];
const OK_RUNTIME: YtdlpRuntimeStatus = Object.freeze({ available: true, version: YTDLP_RUNTIME.expectedVersion, reason: "ok" as const });
const PLAN = {
  strategy: "yt-dlp",
  operation: "keep-original",
  requestedFormatId: "preset:1080",
  source: {
    formatId: "22", protocol: "https", container: "mp4", hasVideo: true, hasAudio: true,
    videoConstraint: "codec-present", audioConstraint: "codec-present", fileSize: null,
  },
  targetContainer: "mp4",
} as GenericSingleSourceExecutionPlan;

/** The sensitive things a real failed run's streams can carry. None may leave the seam. */
const NOISE =
  `[generic] Extracting URL: ${SECRET_URL}\n` +
  "WARNING: Cookie: session=SESSION_COOKIE_VALUE\nWARNING: Authorization: Bearer BEARER_TOKEN_VALUE\n";

describe("failure diagnosis at the throw site (the real seam, a fake runner)", () => {
  let workDir = "";
  let hold: ReturnType<typeof setTimeout> | null = null;
  beforeEach(() => {
    hold = setTimeout(() => {}, 30_000);
    workDir = mkdtempSync(join(tmpdir(), "vf-diagnosis-"));
  });
  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
    if (hold !== null) clearTimeout(hold);
  });

  const run = async (result: RunResult | Error) => {
    try {
      await downloadGenericOriginal(SECRET_URL, workDir, PLAN, {
        limits: { maxFileSizeBytes: 500 * 1024 * 1024, downloadTimeLimitMs: 600_000 },
        probeRuntime: async () => OK_RUNTIME,
        validateUrl: async (raw: string) => ({ url: raw, hostname: "media.example.invalid" }),
        runner: async () => {
          if (result instanceof Error) throw result;
          return result;
        },
        sizePollMs: 10,
      });
    } catch (err: unknown) {
      return err;
    }
    assert.fail("the run must fail");
  };

  const assertNothingSensitive = (err: unknown) => {
    const surfaces = [String(err), (err as Error).message, JSON.stringify(err), JSON.stringify(Object.keys(err as object))];
    for (const sentinel of SENTINELS) {
      for (const surface of surfaces) assert.equal(surface.includes(sentinel), false, sentinel);
    }
  };

  const rowOf = (rows: readonly Row[], label: string): Row => {
    const row = rows.find(([candidate]) => candidate === label);
    assert.ok(row, label);
    return row;
  };
  for (const [label, stderr, code, cause] of [
    rowOf(CAPTURED_MACOS, "HTTP 403"),
    rowOf(CAPTURED_MACOS, "HTTP 504, exhausted"),
    rowOf(CAPTURED_MACOS, "refused, exhausted"),
    rowOf(CAPTURED_MACOS, "TLS verification"),
    rowOf(CAPTURED_MACOS, "local permission"),
    rowOf(CAPTURED_MACOS, "local disk full"),
    rowOf(CAPTURED_LINUX, "DNS, no reachable resolver"),
    rowOf(CONSTRUCTED, "escaped storage failure: disk full at close"),
  ]) {
    it(`${label}: the AppError carries ${code}, and ${cause} rides beside it`, async () => {
      const err = await run({ code: 1, stdout: NOISE, stderr: `${NOISE}${stderr}` });
      assert.ok(err instanceof AppError);
      assert.equal(err.code, code);
      assert.equal(acquisitionFailureCauseOf(err), cause);
      assertNothingSensitive(err);
    });
  }

  it("stderr naming the URL, a cookie, a bearer token and a path yields only closed tokens", async () => {
    const stderr = `${NOISE}ERROR: unable to open for writing: [Errno 13] Permission denied: '/work/job/${"SUPER_SECRET_VALUE"}.part'\n`;
    assert.equal(diagnoseDownloadFailure(stderr), "local_io");
    const err = await run({ code: 1, stdout: NOISE, stderr });
    assert.ok(err instanceof AppError);
    assert.equal(err.code, "PROCESSING_FAILED");
    assert.equal(acquisitionFailureCauseOf(err), "local_io");
    assertNothingSensitive(err);
  });

  it("a run that never exited carries no cause: over-limit output, and a runner failure", async () => {
    const overLimit = await run(new ProcessOutputLimitError("stderr"));
    assert.ok(overLimit instanceof AppError);
    assert.equal(overLimit.code, "EXTRACTION_FAILED");
    assert.equal(acquisitionFailureCauseOf(overLimit), "unknown");
    const broken = await run(new Error(`spawn failed for ${SECRET_URL}`));
    assert.ok(broken instanceof AppError);
    assert.equal(broken.code, "EXTRACTOR_UNAVAILABLE");
    assert.equal(acquisitionFailureCauseOf(broken), "unknown");
    assertNothingSensitive(broken);
  });
});
