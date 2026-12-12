import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACQUISITION_FAILURE_CAUSES } from "../../services/downloads/acquisition-failure-cause.ts";
import { WORKER_ERROR_CODES } from "../../shared/worker/errors.ts";
import {
  ACQUISITION_FAILURE_EVENT_PREFIX,
  ACQUISITION_FAILURE_FAMILIES,
  ACQUISITION_FAILURE_STAGES,
  acquisitionFailureFamilyOf,
  formatAcquisitionFailureEvent,
} from "./acquisition-failure-event.ts";
import type { ExecutionPlan } from "./format-plan.ts";

/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001: the one
 * private diagnostic line — its exact shape, its closed fields, and its refusal
 * to format anything it cannot validate.
 */

const JOB = "0123456789abcdef0123456789abcdef";
const VALID = { jobId: JOB, family: "generic", stage: "acquisition", code: "NETWORK_ERROR", cause: "http_403" } as const;

/** The whole line, every field closed. Nothing else can match. */
const LINE =
  /^\[worker\] acquisition failed job=[0-9a-f]{8} family=(?:direct|generic|generic-split|clear-hls|clear-hls-separate-audio) stage=(?:acquisition|time-limit|inactivity|lifetime|observation-lost) code=[A-Z_]{1,32} cause=[a-z0-9_]{1,16}$/;

describe("the acquisition failure line", () => {
  it("has exactly this shape", () => {
    assert.equal(
      formatAcquisitionFailureEvent(VALID),
      "[worker] acquisition failed job=01234567 family=generic stage=acquisition code=NETWORK_ERROR cause=http_403",
    );
    assert.equal(ACQUISITION_FAILURE_EVENT_PREFIX, "[worker] acquisition failed");
  });

  it("formats every closed combination as one bounded line that never holds the full job id", () => {
    let lines = 0;
    for (const family of ACQUISITION_FAILURE_FAMILIES) {
      for (const stage of ACQUISITION_FAILURE_STAGES) {
        for (const code of WORKER_ERROR_CODES) {
          for (const cause of ACQUISITION_FAILURE_CAUSES) {
            const line = formatAcquisitionFailureEvent({ jobId: JOB, family, stage, code, cause });
            assert.ok(line !== null);
            assert.match(line, LINE);
            assert.equal(line.includes(JOB), false);
            assert.ok(line.length <= 160, `${line.length}`);
            lines += 1;
          }
        }
      }
    }
    assert.equal(lines, 5 * 5 * WORKER_ERROR_CODES.length * ACQUISITION_FAILURE_CAUSES.length);
  });

  it("refuses an invalid job id: no line at all", () => {
    for (const jobId of [
      JOB.toUpperCase(),
      JOB.slice(1),
      `${JOB}0`,
      `${JOB.slice(0, 31)}g`,
      `${JOB}\n`,
      `0123456\n[worker] forged`,
      "https://media.example.invalid/v.mp4?sig=SECRET",
      "",
      null,
      undefined,
      123,
      {},
    ]) {
      assert.equal(formatAcquisitionFailureEvent({ ...VALID, jobId }), null, JSON.stringify(jobId));
    }
  });

  it("refuses any family, stage, code or cause outside its vocabulary", () => {
    const bad = (field: keyof typeof VALID, values: unknown[]) => {
      for (const value of values) {
        assert.equal(formatAcquisitionFailureEvent({ ...VALID, [field]: value }), null, `${field}=${JSON.stringify(value)}`);
      }
    };
    bad("family", ["GENERIC", "generic ", "generic\n", "hls", "", null, 1, "__proto__"]);
    bad("stage", ["download", "acquisition\n", "time limit", "", null, "constructor"]);
    bad("code", ["network_error", "NETWORK_ERROR ", "NETWORK_ERROR\n[worker] forged", "FORBIDDEN", "NOT_A_CODE", "", null, 502]);
    bad("cause", ["HTTP_403", "http_403 cause=local_io", "unknown\n[worker] acquisition failed", "http_418", "", null, 403]);
  });

  it("an adversarial value never adds a line, a key or a word — the result is null, never partial", () => {
    for (const field of ["jobId", "family", "stage", "code", "cause"] as const) {
      for (const evil of [
        "x\n[worker] acquisition failed job=deadbeef family=direct stage=acquisition code=TOO_LARGE cause=dns",
        "x cause=local_io",
        "x\r\ny",
        "x y",
        "https://user:pass@cdn.example.invalid/a.mp4?token=SECRET",
        "Cookie: session=SECRET",
        "/var/lib/videofetch/jobs/x/source.mp4.part",
      ]) {
        assert.equal(formatAcquisitionFailureEvent({ ...VALID, [field]: evil }), null, `${field}`);
      }
    }
  });
});

describe("the acquisition family of a trusted plan", () => {
  const generic = (operation: string) => ({ strategy: "yt-dlp", generic: { operation } }) as unknown as ExecutionPlan;

  it("is the family of the seam `acquire()` dispatches to", () => {
    assert.equal(acquisitionFailureFamilyOf({ strategy: "direct", direct: {} } as unknown as ExecutionPlan), "direct");
    for (const operation of ["keep-original", "convert", "extract-m4a", "extract-mp3"]) {
      assert.equal(acquisitionFailureFamilyOf(generic(operation)), "generic", operation);
    }
    assert.equal(acquisitionFailureFamilyOf(generic("merge-split")), "generic-split");
    assert.equal(acquisitionFailureFamilyOf(generic("clear-hls-remux")), "clear-hls");
    assert.equal(acquisitionFailureFamilyOf(generic("clear-hls-separate-audio-remux")), "clear-hls-separate-audio");
  });

  it("every family it can return is in the closed vocabulary", () => {
    assert.deepEqual([...ACQUISITION_FAILURE_FAMILIES], ["direct", "generic", "generic-split", "clear-hls", "clear-hls-separate-audio"]);
    assert.deepEqual([...ACQUISITION_FAILURE_STAGES], ["acquisition", "time-limit", "inactivity", "lifetime", "observation-lost"]);
  });
});

describe("the acquisition failure line: the module is pure", () => {
  const code = readFileSync(new URL("./acquisition-failure-event.ts", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("imports only the code vocabulary, the cause vocabulary and the plan type", () => {
    const imports = [...code.matchAll(/^import[^;]*?from\s+"([^"]+)"/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ["@/shared/worker/errors", "@/services/downloads/acquisition-failure-cause", "./format-plan.ts"]);
  });

  it("writes nothing itself: the executor's injected sink is the only writer", () => {
    for (const token of ["console.", "process.", "writeFile", "appendFile"]) {
      assert.equal(code.includes(token), false, token);
    }
  });
});
