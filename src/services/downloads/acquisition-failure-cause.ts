/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001: the
 * PRIVATE cause of a terminal acquisition failure, as a closed vocabulary.
 *
 * A cause is an operator diagnostic and nothing else. It never changes an
 * outcome: the canonical public error code is decided exactly where it always
 * was, and a cause rides beside it. It is never persisted, never part of a job
 * view, a status response or any other public contract, and never derived from
 * anything but evidence an acquisition path already holds — a status number it
 * received, a closed failure reason of its own, or the pinned downloader's own
 * fixed report structures. Text that does not match one of those is `unknown`;
 * so is evidence that points two ways. A cause is never inferred.
 *
 *   http_403 / http_404 / http_410 / http_429
 *                   the source answered with exactly that status;
 *   http_4xx_other  any other 4xx status;
 *   http_5xx        a 5xx status — whatever its reason phrase says, so a 504
 *                   "Gateway Timeout" is a status, never a socket timeout;
 *   dns             the source's name did not resolve;
 *   connect         no connection could be established (refused, network or
 *                   host unreachable);
 *   reset           an established connection was reset or closed by the peer;
 *   tls             the TLS layer failed (verification, protocol);
 *   short_read      the body ended before its declared or framed length;
 *   socket_timeout  a socket operation waited longer than its own timeout;
 *   local_io        the Worker's own local file work failed (open, write,
 *                   rename, remove, flush) — never the source;
 *   unknown         anything else, and every ambiguous or contradictory case.
 */
export const ACQUISITION_FAILURE_CAUSES = [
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
] as const;

export type AcquisitionFailureCause = (typeof ACQUISITION_FAILURE_CAUSES)[number];

const CAUSE_SET: ReadonlySet<string> = new Set(ACQUISITION_FAILURE_CAUSES);

export function isAcquisitionFailureCause(value: unknown): value is AcquisitionFailureCause {
  return typeof value === "string" && CAUSE_SET.has(value);
}

/**
 * The cause an HTTP status states on its own: a safe integer in [400, 599],
 * by number alone. Anything else — a success, a redirect, a non-integer, a
 * string — states no failure cause and is `unknown`.
 */
export function httpStatusCause(status: unknown): AcquisitionFailureCause {
  if (typeof status !== "number" || !Number.isSafeInteger(status)) return "unknown";
  switch (status) {
    case 403:
      return "http_403";
    case 404:
      return "http_404";
    case 410:
      return "http_410";
    case 429:
      return "http_429";
  }
  if (status >= 400 && status <= 499) return "http_4xx_other";
  if (status >= 500 && status <= 599) return "http_5xx";
  return "unknown";
}

/**
 * The side channel that carries a cause from the throw site to the executor
 * without changing the thrown error in any observable way: no property is
 * added, nothing is serialized with it, and the error's identity, code and
 * message are untouched. It holds no strong reference, so an error dropped
 * anywhere takes its cause with it.
 */
const CAUSES = new WeakMap<object, AcquisitionFailureCause>();

/**
 * Records `cause` for `err` and returns `err` itself, for `throw`. A value
 * that is not an object, or a cause outside the closed vocabulary, records
 * nothing: the error then reads as `unknown`, exactly as an unmarked one.
 */
export function withAcquisitionFailureCause<E>(err: E, cause: AcquisitionFailureCause): E {
  if (typeof err === "object" && err !== null && isAcquisitionFailureCause(cause)) {
    CAUSES.set(err, cause);
  }
  return err;
}

/** The cause recorded for `err`, or `unknown`. Never throws. */
export function acquisitionFailureCauseOf(err: unknown): AcquisitionFailureCause {
  if (typeof err !== "object" || err === null) return "unknown";
  return CAUSES.get(err) ?? "unknown";
}
