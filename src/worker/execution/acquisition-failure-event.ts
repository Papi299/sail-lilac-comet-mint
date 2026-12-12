import { WorkerErrorCodeSchema } from "@/shared/worker/errors";
import { isAcquisitionFailureCause } from "@/services/downloads/acquisition-failure-cause";
import type { ExecutionPlan } from "./format-plan.ts";

/**
 * VIDEOFETCH-GENERIC-SELECTION-CORRECTNESS-AND-FAILURE-DIAGNOSTICS-001: the ONE
 * private diagnostic line a terminal acquisition failure leaves in the Worker's
 * own journal.
 *
 * Every field is application-owned and validated against a closed vocabulary
 * before anything is formatted:
 *
 *   job     the first 8 hex characters of the 32-hex job id — enough to find
 *           the row in the Worker's private store, and never the identifier;
 *   family  the acquisition family the trusted plan selected;
 *   stage   how the acquisition ended, from the executor's own provenance;
 *   code    the canonical Worker error code the job terminated with;
 *   cause   the closed private cause (`acquisition-failure-cause`).
 *
 * Nothing else can reach the line: no URL, title, host, path, command line,
 * header, cookie, upstream text or upstream identifier, and no free-form value
 * of any kind. A field that fails validation yields NO line rather than a
 * partial one, so an adversarial value can never add a line, a key or a word.
 */

export const ACQUISITION_FAILURE_FAMILIES = [
  "direct",
  "generic",
  "generic-split",
  "clear-hls",
  "clear-hls-separate-audio",
] as const;

export type AcquisitionFailureFamily = (typeof ACQUISITION_FAILURE_FAMILIES)[number];

/**
 * How the acquisition ended:
 *
 *   acquisition       its seam rejected (the cause, if any, is the seam's);
 *   time-limit        its absolute acquisition deadline ended it first;
 *   inactivity        its watchdog stopped a phase that made no progress;
 *   lifetime          the execution-lifetime backstop aborted it;
 *   observation-lost  its watchdog could not observe the phase.
 *
 * Only `acquisition` carries a cause: every other stage is the Worker's own
 * stop, and whatever the interrupted seam rejected with says nothing about the
 * source.
 */
export const ACQUISITION_FAILURE_STAGES = [
  "acquisition",
  "time-limit",
  "inactivity",
  "lifetime",
  "observation-lost",
] as const;

export type AcquisitionFailureStage = (typeof ACQUISITION_FAILURE_STAGES)[number];

/** The line's fixed prefix, in the Worker's existing `[worker] …` journal form. */
export const ACQUISITION_FAILURE_EVENT_PREFIX = "[worker] acquisition failed";

const FAMILY_SET: ReadonlySet<string> = new Set(ACQUISITION_FAILURE_FAMILIES);
const STAGE_SET: ReadonlySet<string> = new Set(ACQUISITION_FAILURE_STAGES);
const JOB_ID = /^[0-9a-f]{32}$/;

/** The family of the seam `acquire()` dispatches the plan to — the same branches, in the same order. */
export function acquisitionFailureFamilyOf(plan: ExecutionPlan): AcquisitionFailureFamily {
  if (plan.strategy === "direct") return "direct";
  const operation = plan.generic.operation;
  if (operation === "clear-hls-separate-audio-remux") return "clear-hls-separate-audio";
  if (operation === "clear-hls-remux") return "clear-hls";
  if (operation === "merge-split") return "generic-split";
  return "generic";
}

export type AcquisitionFailureEvent = Readonly<{
  jobId: unknown;
  family: unknown;
  stage: unknown;
  code: unknown;
  cause: unknown;
}>;

/**
 * The one line, or `null` when ANY field is outside its vocabulary. Pure, and
 * bounded: every field has a fixed maximum length, so the line does too.
 */
export function formatAcquisitionFailureEvent(event: AcquisitionFailureEvent): string | null {
  const { jobId, family, stage, code, cause } = event;
  if (typeof jobId !== "string" || !JOB_ID.test(jobId)) return null;
  if (typeof family !== "string" || !FAMILY_SET.has(family)) return null;
  if (typeof stage !== "string" || !STAGE_SET.has(stage)) return null;
  if (!isAcquisitionFailureCause(cause)) return null;
  const parsedCode = WorkerErrorCodeSchema.safeParse(code);
  if (!parsedCode.success) return null;
  return (
    `${ACQUISITION_FAILURE_EVENT_PREFIX} job=${jobId.slice(0, 8)} family=${family} ` +
    `stage=${stage} code=${parsedCode.data} cause=${cause}`
  );
}
