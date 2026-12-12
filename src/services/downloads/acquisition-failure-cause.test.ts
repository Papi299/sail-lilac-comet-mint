import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AppError } from "../../lib/errors.ts";
import {
  ACQUISITION_FAILURE_CAUSES,
  acquisitionFailureCauseOf,
  httpStatusCause,
  isAcquisitionFailureCause,
  withAcquisitionFailureCause,
} from "./acquisition-failure-cause.ts";

/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001: the
 * closed private cause vocabulary, the status table, and the side channel that
 * carries a cause beside an error without changing the error.
 */

describe("acquisition failure cause: the closed vocabulary", () => {
  it("is exactly the reviewed tokens, in order", () => {
    assert.deepEqual(
      [...ACQUISITION_FAILURE_CAUSES],
      [
        "http_403",
        "http_404",
        "http_410",
        "http_429",
        "http_4xx_other",
        "http_5xx",
        "dns",
        "connect",
        "reset",
        "tls",
        "short_read",
        "socket_timeout",
        "local_io",
        "unknown",
      ],
    );
  });

  it("every token is a short lower-case word that cannot split a log line or a key", () => {
    for (const cause of ACQUISITION_FAILURE_CAUSES) assert.match(cause, /^[a-z0-9_]{1,16}$/);
  });

  it("accepts members only — never a near miss, a prototype key or a non-string", () => {
    for (const cause of ACQUISITION_FAILURE_CAUSES) assert.equal(isAcquisitionFailureCause(cause), true, cause);
    for (const value of [
      "HTTP_403",
      "http_403 ",
      " unknown",
      "unknown\n",
      "local_io cause=dns",
      "http_418",
      "",
      "__proto__",
      "toString",
      "constructor",
      "hasOwnProperty",
      null,
      undefined,
      403,
      {},
      ["unknown"],
    ]) {
      assert.equal(isAcquisitionFailureCause(value), false, JSON.stringify(value));
    }
  });
});

describe("httpStatusCause: the status number alone", () => {
  it("names the four reviewed statuses", () => {
    assert.equal(httpStatusCause(403), "http_403");
    assert.equal(httpStatusCause(404), "http_404");
    assert.equal(httpStatusCause(410), "http_410");
    assert.equal(httpStatusCause(429), "http_429");
  });

  it("groups every other 4xx, and every 5xx — a 504 is a status, never a socket timeout", () => {
    for (const status of [400, 401, 402, 405, 406, 408, 409, 411, 413, 416, 418, 451, 499]) {
      assert.equal(httpStatusCause(status), "http_4xx_other", String(status));
    }
    for (const status of [500, 501, 502, 503, 504, 507, 520, 599]) {
      assert.equal(httpStatusCause(status), "http_5xx", String(status));
    }
  });

  it("states no cause for anything that is not a 4xx or 5xx safe integer", () => {
    for (const status of [
      0, 100, 101, 200, 204, 206, 301, 302, 304, 399, 600, 999, -403, 403.5, Number.NaN,
      Number.POSITIVE_INFINITY, 2 ** 53, "403", "404 Not Found", null, undefined, {}, [403],
    ]) {
      assert.equal(httpStatusCause(status), "unknown", JSON.stringify(status));
    }
  });
});

describe("the side channel", () => {
  it("an error nobody marked reads unknown, and so does any non-object", () => {
    assert.equal(acquisitionFailureCauseOf(new AppError("NETWORK_ERROR")), "unknown");
    for (const value of [null, undefined, "http_403", 403, true, Symbol("x")]) {
      assert.equal(acquisitionFailureCauseOf(value), "unknown");
    }
  });

  it("records a cause without changing the error in any observable way", () => {
    const err = new AppError("NETWORK_ERROR");
    const before = {
      keys: Reflect.ownKeys(err),
      json: JSON.stringify(err),
      text: String(err),
      message: err.message,
      code: err.code,
    };
    assert.equal(withAcquisitionFailureCause(err, "http_403"), err, "the same object comes back, for `throw`");
    assert.equal(acquisitionFailureCauseOf(err), "http_403");
    assert.deepEqual(
      { keys: Reflect.ownKeys(err), json: JSON.stringify(err), text: String(err), message: err.message, code: err.code },
      before,
    );
  });

  it("a value outside the vocabulary records nothing", () => {
    const err = new AppError("NETWORK_ERROR");
    withAcquisitionFailureCause(err, "http_403\nforged" as never);
    assert.equal(acquisitionFailureCauseOf(err), "unknown");
  });

  it("a non-object passes through unchanged and records nothing", () => {
    assert.equal(withAcquisitionFailureCause("raw", "local_io"), "raw");
    assert.equal(withAcquisitionFailureCause(null, "local_io"), null);
    assert.equal(acquisitionFailureCauseOf("raw"), "unknown");
  });

  it("works for a frozen error, and per object: another error is never marked", () => {
    const frozen = Object.freeze(new AppError("PROCESSING_FAILED"));
    withAcquisitionFailureCause(frozen, "local_io");
    assert.equal(acquisitionFailureCauseOf(frozen), "local_io");
    assert.equal(acquisitionFailureCauseOf(new AppError("PROCESSING_FAILED")), "unknown");
  });
});

describe("acquisition failure cause: the module is pure", () => {
  const code = readFileSync(new URL("./acquisition-failure-cause.ts", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("imports nothing, and names no I/O, logging or persistence primitive", () => {
    assert.equal(/^\s*import\b/m.test(code), false);
    for (const token of ["console.", "process.", "require(", "fs.", "writeFile", "fetch(", "sqlite"]) {
      assert.equal(code.includes(token), false, token);
    }
  });
});
