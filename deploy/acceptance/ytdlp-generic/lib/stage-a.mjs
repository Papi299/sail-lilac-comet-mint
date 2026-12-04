// Stage A — "deployed, generic DISABLED" (§12-§20).
//
// Pure over an OBSERVATION BUNDLE. Every entry in the bundle is either
// `{ measured: true, value }` or `{ measured: false, reason }`, so "the harness
// could not look" is representable and lands as BLOCKED rather than being
// coerced into a boolean somewhere upstream.
//
// Stage A exists to answer one question: is it safe to enable generic
// execution? Every check below is a precondition for that, and there is no
// warn-and-continue path (§20).

import { OUTCOMES, check, measuredCheck, summarize } from "./verdict.mjs";
import { CONTAINER_ID_PATTERN, NET_NAMESPACE_PATTERN } from "./observers.mjs";

/**
 * The exact reviewed runtime contract (§13). Exact values, never ranges.
 *
 * `ytdlpVersion` is ONE identity: the LD-3e patched build, forward-ported to
 * upstream 2026.11.23 (`2026.11.23+videofetch.ld3e1`, VIDEOFETCH-YTDLP-
 * CONTROLLED-RUNTIME-UPGRADE-AND-COMPATIBILITY-ASSESSMENT-001; the identity
 * rule is VIDEOFETCH-LD3E-LINUX-ACCEPTANCE-KIT-IDENTITY-RECONCILIATION-001's),
 * which is what a Worker built from the current source reports, and reports
 * only after its own probe has matched the artifact's SHA-256. Stage A grades
 * the deployment under review; it never asserts what any other deployment
 * runs. A deployment of an image that ships the unpatched upstream
 * `2026.08.19` — every image built before LD-3e — or the previous patched
 * `2026.08.19+videofetch.ld3e1` fails this gate, truthfully. The bundled EJS
 * package is byte-identical in both upstream releases, so its pin is
 * unchanged. A Stage A record states
 * the version it measured (`runtime.ytdlpVersion`) and the one it required (the
 * check's detail), so a record sealed under the earlier pin keeps exactly that
 * meaning. A standalone copy, like the rest of this module;
 * `scripts/ytdlp-acceptance-kit-identity.test.mjs` asserts it equals
 * `YTDLP_RUNTIME.expectedVersion`.
 */
export const EXPECTED_RUNTIME = Object.freeze({
  ytdlpVersion: "2026.11.23+videofetch.ld3e1",
  bundledEjsVersion: "0.8.0",
  /** Bookworm's system interpreter. The minor may move within 3.11; the major/minor may not. */
  pythonSeries: "3.11",
  /** The reviewed Node family. The Worker image is node:22-bookworm-slim. */
  nodeMajor: "22",
  nodeExpected: "v22.23.2",
});

/**
 * Does this placement observation prove the Worker shares the media namespace?
 *
 * Every conjunct is required, and every one of them fails CLOSED:
 *
 *   - the Worker's network mode must be container-scoped at all, so `bridge`,
 *     `host`, `none` and any name-shaped value are rejected outright;
 *   - the targeted id and `videofetch-media-netns`'s own id must both be
 *     canonical 64-hex ids and must be EQUAL — a wrong container is not a
 *     shared namespace, however well-formed;
 *   - both containers must be running, so a stopped namespace holder cannot
 *     pass by leaving a PID unmeasured;
 *   - both `/proc/<pid>/ns/net` identities must be readable AND equal, so a
 *     pair of unreadable links can never coincidentally "agree".
 *
 * Docker's bookkeeping and the kernel's view are deliberately BOTH required.
 * Either alone is weaker: the first trusts a record, the second cannot tell the
 * intended namespace from any other one the Worker might have joined.
 */
export function sharesMediaNetworkNamespace(value) {
  if (typeof value !== "object" || value === null) return false;
  const {
    targetContainerId,
    mediaNetnsContainerId,
    workerPid,
    mediaNetnsPid,
    workerNetNamespace,
    mediaNetNamespace,
  } = value;

  if (!CONTAINER_ID_PATTERN.test(String(targetContainerId))) return false;
  if (!CONTAINER_ID_PATTERN.test(String(mediaNetnsContainerId))) return false;
  if (targetContainerId !== mediaNetnsContainerId) return false;

  if (!Number.isInteger(workerPid) || workerPid <= 0) return false;
  if (!Number.isInteger(mediaNetnsPid) || mediaNetnsPid <= 0) return false;

  if (!NET_NAMESPACE_PATTERN.test(String(workerNetNamespace))) return false;
  if (!NET_NAMESPACE_PATTERN.test(String(mediaNetNamespace))) return false;
  return workerNetNamespace === mediaNetNamespace;
}

/** The security units that must be healthy before the Worker may run (§15). */
export const REQUIRED_SERVICES = Object.freeze([
  "videofetch-media-dns",
  "videofetch-media-netns",
  "videofetch-egress-policy",
  "videofetch-egress-watchdog",
  "videofetch-r2-broker",
  "videofetch-worker",
  "vf-cloudflared",
]);

/**
 * Variables that must NOT be in the Worker's environment (§17).
 *
 * Names only. The audit asks whether the NAME is bound, never what it is bound
 * to, so running it cannot itself become a way to read a credential.
 */
export const FORBIDDEN_WORKER_ENVIRONMENT = Object.freeze([
  "YTDLP_NETWORK_ISOLATED",
  "YTDLP_PATH",
  "R2_WRITER_ACCESS_KEY_ID",
  "R2_WRITER_SECRET_ACCESS_KEY",
  "R2_BROKER_PARENT_ACCESS_KEY_ID",
  "R2_BROKER_PARENT_SECRET_ACCESS_KEY",
  "R2_SIGNER_ACCESS_KEY_ID",
  "R2_SIGNER_SECRET_ACCESS_KEY",
]);

/** Variables that must be PRESENT, reported as booleans only (§16). */
export const REQUIRED_WORKER_ENVIRONMENT = Object.freeze([
  "WORKER_CONTROL_KEY_ID",
  "WORKER_CONTROL_SECRET",
  "R2_ACCOUNT_ID",
  "R2_BUCKET",
]);

/** `YTDLP_ENABLED` values that mean "disabled" in Stage A (§5). */
function isDisabledValue(raw) {
  return raw === undefined || raw === null || raw === "false";
}

/**
 * Evaluates every Stage A gate.
 *
 * @param {object} obs observation bundle; see `observers.mjs` for the producer.
 * @returns {{checks: readonly object[], summary: object}}
 */
export function evaluateStageA(obs) {
  const checks = [];
  const stage = "A";
  const add = (entry) => checks.push(entry);

  // ── §14 exact image / source identity ──────────────────────────────────
  //
  // "Which image is running" is the question every other Stage A answer is
  // conditional on: a runtime fact measured against the wrong image proves
  // nothing about the image under review.
  add(
    measuredCheck(
      "image.identity",
      obs.runningImageId,
      (value) => typeof value === "string" && /^sha256:[0-9a-f]{64}$/.test(value),
      "the running container reports a resolvable image id",
      { stage },
    ),
  );
  add(
    measuredCheck(
      "image.matches-authorized-sha",
      obs.imageShaTag,
      (value) =>
        typeof value?.expectedSha === "string" &&
        typeof value?.taggedImageId === "string" &&
        typeof value?.runningImageId === "string" &&
        value.taggedImageId === value.runningImageId,
      "the image tagged with the authorized main SHA is the image actually running",
      { stage },
    ),
  );
  add(
    measuredCheck(
      "image.latest-alias-is-same-object",
      obs.imageLatestAlias,
      // The unit still consumes `videofetch-worker:latest` (§14), so `latest`
      // and the SHA tag must resolve to ONE image object. Two ids here means
      // the unit would start an image nobody reviewed.
      (value) => value?.latestImageId != null && value.latestImageId === value.taggedImageId,
      "videofetch-worker:latest resolves to the same image object as the SHA tag",
      { stage },
    ),
  );

  // ── §15 security-service preconditions ─────────────────────────────────
  for (const service of REQUIRED_SERVICES) {
    add(
      measuredCheck(
        `service.${service}`,
        obs.services?.[service],
        (value) => value?.activeState === "active",
        `${service} is active`,
        { stage },
      ),
    );
  }
  add(
    measuredCheck(
      "safe-egress.verifier",
      obs.egressVerifier,
      // The read-only verifier's own exit status. The harness NEVER repairs on
      // failure (§50) — it reports and stops.
      (value) => value?.exitCode === 0,
      "vf-egress-policy-verify reports the live boundary intact",
      { stage },
    ),
  );

  // ── §32 network placement ──────────────────────────────────────────────
  //
  // REMEDIATION-02: this was a name-literal comparison against
  // `container:videofetch-media-netns`, a string Docker does not emit for a
  // running container — it stores the resolved 64-hex target id. The first
  // authenticated Stage-A run failed a correctly placed Worker because of it.
  //
  // The replacement proves the PROPERTY rather than a rendering, from two
  // independently measured identities that must agree: the target Docker
  // records, and the namespace the kernel reports for both PIDs.
  add(
    measuredCheck(
      "worker.network-mode",
      obs.workerNetworkPlacement,
      (value) => sharesMediaNetworkNamespace(value),
      "the Worker shares the media network namespace (Docker target id and /proc netns agree)",
      { stage },
    ),
  );

  // ── §13 exact runtime identity ─────────────────────────────────────────
  add(
    measuredCheck(
      "runtime.ytdlp-version",
      obs.ytdlpVersion,
      // Exact string equality. A date-shaped "looks newer" value is a
      // DIFFERENT reviewed artifact and fails here on purpose.
      (value) => value === EXPECTED_RUNTIME.ytdlpVersion,
      `yt-dlp is exactly ${EXPECTED_RUNTIME.ytdlpVersion}`,
      { stage },
    ),
  );
  add(
    measuredCheck(
      "runtime.python-series",
      obs.pythonVersion,
      (value) => typeof value === "string" && value.startsWith(EXPECTED_RUNTIME.pythonSeries),
      `the interpreter is a ${EXPECTED_RUNTIME.pythonSeries} series build`,
      { stage },
    ),
  );
  add(
    measuredCheck(
      "runtime.node-family",
      obs.nodeVersion,
      (value) => typeof value === "string" && value.startsWith(`v${EXPECTED_RUNTIME.nodeMajor}.`),
      `Node is the reviewed v${EXPECTED_RUNTIME.nodeMajor} family`,
      { stage },
    ),
  );
  add(
    measuredCheck(
      "runtime.bundled-ejs",
      obs.bundledEjsVersion,
      (value) => value === EXPECTED_RUNTIME.bundledEjsVersion,
      `the bundled EJS artifact is exactly ${EXPECTED_RUNTIME.bundledEjsVersion}`,
      { stage },
    ),
  );

  // ── §12 generic DISABLED, and truthfully reported ──────────────────────
  //
  // Read from the structured diagnostics contract, never by grepping a
  // human-facing page: the API representation exists and is the reviewed one.
  add(
    measuredCheck(
      "capability.implemented",
      obs.capabilities,
      (value) => value?.ytdlpInstalled === true,
      "the pinned runtime answers its version probe (binaries.ytdlp)",
      { stage },
    ),
  );
  add(
    measuredCheck(
      "config.ytdlp-disabled",
      obs.ytdlpEnabledRaw,
      (value) => isDisabledValue(value),
      "YTDLP_ENABLED is absent or exactly 'false' in the deployed configuration",
      { stage },
    ),
  );
  add(
    measuredCheck(
      "capability.generic-not-usable",
      obs.capabilities,
      (value) => value?.ytdlp === false && value?.ytdlpEnabled === false,
      "/api/sites reports ytdlp:false while generic execution is disabled",
      { stage },
    ),
  );

  // ── §17 forbidden environment audit (names only) ───────────────────────
  add(
    measuredCheck(
      "worker-env.forbidden-absent",
      obs.workerEnvironmentNames,
      (names) =>
        Array.isArray(names) &&
        FORBIDDEN_WORKER_ENVIRONMENT.every((name) => !names.includes(name)),
      "no retired or persistent-credential variable is bound in the Worker",
      { stage },
    ),
  );
  add(
    measuredCheck(
      "worker-env.required-present",
      obs.workerEnvironmentNames,
      (names) =>
        Array.isArray(names) && REQUIRED_WORKER_ENVIRONMENT.every((name) => names.includes(name)),
      "the Worker's own required configuration is present (names only)",
      { stage },
    ),
  );

  // ── §18 direct-media regression ────────────────────────────────────────
  //
  // The last gate before enablement is permitted, and the one that proves the
  // deployment did not break what already worked.
  add(
    measuredCheck(
      "direct.regression-ready",
      obs.directRegression,
      (value) => value?.status === "ready" && value?.extractor === "direct",
      "a direct-media job reached ready through the real control plane",
      { stage },
    ),
  );
  add(
    measuredCheck(
      "direct.byte-integrity",
      obs.directRegression,
      (value) =>
        typeof value?.expectedDigest === "string" &&
        value.expectedDigest.length === 64 &&
        value.expectedDigest === value.deliveredDigest &&
        value.expectedBytes === value.deliveredBytes,
      "the bytes delivered through the signed GET match the source fixture exactly",
      { stage },
    ),
  );

  const summary = summarize(checks);
  return Object.freeze({
    stage,
    checks: Object.freeze(checks),
    summary,
    // The DEPLOYMENT BINDING (§29/§30 of CORRECTION-01). A Stage A PASS is an
    // authorization artifact for one source SHA and one image object, never a
    // permanent licence, so the identity it passed against travels with it.
    binding: Object.freeze({
      expectedSha: obs?.expectedSha ?? null,
      runningImageId: obs?.runningImageId?.measured === true ? obs.runningImageId.value : null,
      taggedImageId:
        obs?.imageShaTag?.measured === true ? obs.imageShaTag.value.taggedImageId : null,
    }),
  });
}

/**
 * §20 — the enablement authorization.
 *
 * Separate from the summary on purpose: the operator asks this question
 * explicitly, and the answer carries the reason it is negative.
 */
export function enablementAuthorized(stageAResult) {
  const ok = stageAResult?.summary?.verdict === OUTCOMES.PASS;
  return Object.freeze({
    authorized: ok,
    reason: ok
      ? "every Stage A precondition passed"
      : `STOP BEFORE GENERIC ENABLEMENT — ${stageAResult?.summary?.verdict ?? "NO RESULT"}: ${(
          stageAResult?.summary?.blocking ?? []
        ).join(", ")}`,
  });
}

/** Convenience for the CLI: a Stage A run that never got to measure anything. */
export function stageANotAttempted(reason) {
  const checks = [check("stage-a.attempted", OUTCOMES.BLOCKED, reason, { stage: "A" })];
  return Object.freeze({
    stage: "A",
    checks: Object.freeze(checks),
    summary: summarize(checks),
    binding: Object.freeze({ expectedSha: null, runningImageId: null, taggedImageId: null }),
  });
}

/** Exported for the CLI's stage-confusion guard (§11). */
export function rejectsStageBConfiguration(obs) {
  // Running Stage A assertions against an ENABLED deployment is a category
  // error: `config.ytdlp-disabled` would fail and be read as a deployment
  // defect rather than as the operator having selected the wrong stage.
  const raw = obs?.ytdlpEnabledRaw;
  if (raw?.measured !== true) return false;
  return raw.value === "true";
}
