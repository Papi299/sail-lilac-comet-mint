import type { HistoryItem, PolledJob } from "@/lib/client-api";
import { historyEntryForJob } from "@/lib/downloader-state";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001: the download history
 * kept in THIS browser (this profile's localStorage for this site), and the
 * two id lists that keep a job's outcome from being written into it again.
 *
 * Keys (localStorage):
 *
 *   videofetch:history              the entries, newest first, at most 8
 *                                   (unchanged format: `HistoryItem[]`)
 *   videofetch:history-removed:v1   {"v":1,"keys":[…]} — jobs the PERSON took
 *                                   out with Remove or Clear history. Written
 *                                   only by those two actions.
 *   videofetch:history-evicted:v1   {"v":1,"keys":[…]} — jobs pushed out by
 *                                   the 8-entry cap. Written only by recording.
 *
 * Each list keeps at most 200 keys, newest first; the oldest is dropped. A key
 * is `historyJobKey(jobId)`: an opaque 64-bit fingerprint of the id. Neither
 * list holds a job id, a title, a thumbnail, a URL, a status or a time.
 *
 * Why the lists exist. A job's outcome reaches the page again whenever a page
 * shows that job again: LD-4b keeps the tab's job id after the job ends, so a
 * reload, a duplicated or restored tab, leaving the page and coming back, a
 * Retry status, or React re-running effects all show the same ended job again,
 * for as long as the Worker still answers for it (at most 55 minutes after the
 * job ended: FILE_EXPIRATION_MINUTES). Recording checks the lists, so a job
 * whose entry was removed, cleared or pushed out is never written back.
 *
 * Why two lists, written by different code. localStorage writes are atomic per
 * key only, and nothing orders writes across tabs. Keeping the person's
 * removals in a key that recording never writes means an automatic write — a
 * tab recording a job from an older copy of the list — can never undo a
 * removal: every read hides removed jobs, and the next history write drops
 * them. What stays possible is only a race between two writes within the
 * browser's cross-tab propagation delay (milliseconds): two removals in two
 * tabs at the same instant can lose one of them, and a job recorded at the
 * same instant as another can be lost from the list (it is not blocked, so a
 * later reload of its tab records it). No transactional guarantee is claimed.
 *
 * Lifecycle of one job's outcome:
 *   1. first observed ending (any tab) -> written once, at the top;
 *   2. observed again (reload, reattachment, another tab, a repeated status,
 *      double effects) -> nothing is written;
 *   3. removed or cleared -> its key enters the removed list and its entry is
 *      deleted, so its details are gone from storage; pushed out by the cap ->
 *      its key enters the evicted list;
 *   4. observed again after 3 -> nothing is written, ever (while its key is
 *      among the 200 newest in that list — far beyond the Worker's retention
 *      for one person's downloads).
 * A job that was still running when history was cleared was never written, so
 * it is recorded when it ends. No browser or Worker time is compared anywhere.
 *
 * Every access is guarded: storage that is blocked, missing or throws means "no
 * history" for reading and a reported failure for a change, never an error of
 * the page. Reading never writes. Nothing here sends a request, and nothing
 * touches the tab's session storage — the tab's active-job record (LD-4b) is
 * left exactly as it is — or any other key.
 */

export const HISTORY_STORAGE_KEY = "videofetch:history";
export const HISTORY_REMOVED_STORAGE_KEY = "videofetch:history-removed:v1";
export const HISTORY_EVICTED_STORAGE_KEY = "videofetch:history-evicted:v1";

/** Entries shown and stored. */
export const HISTORY_LIMIT = 8;
/** Keys kept per id list. */
export const HISTORY_KEY_LIST_LIMIT = 200;

const KEY_LIST_VERSION = 1;
/** Longest id-list value this version could have written (200 keys ≈ 3.8 KB); anything longer is not ours. */
const MAX_KEY_LIST_LENGTH = 16_384;
const MAX_JOB_ID_LENGTH = 128;
const HISTORY_KEY_PATTERN = /^[0-9a-f]{16}$/;

const FNV64_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;

/**
 * The key a job is known by in the id lists: 64-bit FNV-1a over the id's UTF-8
 * bytes, as 16 lowercase hex digits (zero-padded). A Worker job id is 128
 * random bits, so about 2^64 ids share each key: the key cannot be turned back
 * into an id — and so not into a title or URL — although anyone who already
 * holds an id can check whether it is listed. Used only for equality; a
 * collision could only keep one new job out of the history.
 */
export function historyJobKey(jobId: string): string {
  let hash = FNV64_OFFSET_BASIS;
  for (const byte of new TextEncoder().encode(jobId)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * FNV64_PRIME);
  }
  return hash.toString(16).padStart(16, "0");
}

/** This site's localStorage, or null where it does not exist or refuses access. */
export function localStorageOrNull(): Storage | null {
  try {
    return typeof window === "undefined" ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

/** A history read: the entries, or nothing at all when storage cannot be read. */
export type HistoryRead = { kind: "ok"; items: HistoryItem[] } | { kind: "unavailable" };

/** The outcome of a change the person asked for. `ok` only when it was stored. */
export type HistoryChange = { ok: boolean };

export type RecordOutcome =
  /** Written at the top of the history. */
  | "recorded"
  /** Already in the history: left as it is. */
  | "present"
  /** Removed, cleared or pushed out before: never written again. */
  | "suppressed"
  /** A write failed: nothing was recorded, so a later observation can try again. */
  | "failed"
  /** Storage cannot be used at all. */
  | "unavailable";

type StoredState = { items: HistoryItem[]; removed: string[]; evicted: string[] };

function readRaw(storage: Storage, key: string): string | null {
  return storage.getItem(key);
}

/** One stored entry, or null when it cannot be shown safely. Older entries keep their meaning. */
function parseItem(value: unknown): HistoryItem | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const { jobId, status } = entry;
  if (typeof jobId !== "string" || jobId.length === 0 || jobId.length > MAX_JOB_ID_LENGTH) return null;
  if (typeof status !== "string" || status.length === 0) return null;
  const text = (field: unknown) => (typeof field === "string" ? field : null);
  const title = typeof entry.title === "string" && entry.title.trim() ? entry.title : "Video";
  const completedAt = typeof entry.completedAt === "number" && Number.isFinite(entry.completedAt) ? entry.completedAt : 0;
  return {
    jobId,
    title,
    thumbnail: text(entry.thumbnail),
    status,
    format: text(entry.format),
    quality: text(entry.quality),
    completedAt,
  };
}

/** Every well-formed stored entry, in order, one per job (the first wins). */
function parseItems(raw: string | null): HistoryItem[] {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const items: HistoryItem[] = [];
  for (const value of parsed) {
    const item = parseItem(value);
    if (item === null || seen.has(item.jobId)) continue;
    seen.add(item.jobId);
    items.push(item);
  }
  return items;
}

/**
 * An id list's keys. Each malformed element is dropped on its own, so one bad
 * element never empties the list (the next write would otherwise erase every
 * key in it); a value that is not a list at all reads as empty.
 */
function parseKeys(raw: string | null): string[] {
  if (raw === null || raw.length > MAX_KEY_LIST_LENGTH) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return [];
  const keys = (parsed as { keys?: unknown }).keys;
  if (!Array.isArray(keys)) return [];
  return unique(keys.filter((key): key is string => typeof key === "string" && HISTORY_KEY_PATTERN.test(key)));
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function serializeKeys(keys: string[]): string {
  return JSON.stringify({ v: KEY_LIST_VERSION, keys: unique(keys).slice(0, HISTORY_KEY_LIST_LIMIT) });
}

/** Reads everything once. Throws only when the storage itself throws. */
function readState(storage: Storage): StoredState {
  return {
    items: parseItems(readRaw(storage, HISTORY_STORAGE_KEY)),
    removed: parseKeys(readRaw(storage, HISTORY_REMOVED_STORAGE_KEY)),
    evicted: parseKeys(readRaw(storage, HISTORY_EVICTED_STORAGE_KEY)),
  };
}

/** The stored entries the person has not removed, newest first. */
function visibleItems(state: StoredState): HistoryItem[] {
  const removed = new Set(state.removed);
  return state.items.filter((item) => !removed.has(historyJobKey(item.jobId)));
}

function write(storage: Storage, key: string, value: string): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** The history to show. Never throws, never writes. */
export function readHistory(storage: Storage | null = localStorageOrNull()): HistoryRead {
  if (storage === null) return { kind: "unavailable" };
  try {
    return { kind: "ok", items: visibleItems(readState(storage)).slice(0, HISTORY_LIMIT) };
  } catch {
    return { kind: "unavailable" };
  }
}

/** The history to show, or none when it cannot be read. */
export function loadHistory(storage: Storage | null = localStorageOrNull()): HistoryItem[] {
  const read = readHistory(storage);
  return read.kind === "ok" ? read.items : [];
}

/**
 * Records how `job` ended — once. The page calls this whenever it shows an
 * ended job (see `finishedJobForHistory`), however many times that happens.
 */
export function recordFinishedJob(
  job: PolledJob,
  video: { title?: string | null; thumbnail?: string | null } | null,
  now: number,
  storage: Storage | null = localStorageOrNull(),
): RecordOutcome {
  if (storage === null) return "unavailable";
  let state: StoredState;
  try {
    state = readState(storage);
  } catch {
    return "unavailable";
  }
  const key = historyJobKey(job.jobId);
  if (state.removed.includes(key) || state.evicted.includes(key)) return "suppressed";
  const visible = visibleItems(state);
  if (visible.some((item) => item.jobId === job.jobId)) return "present";

  const next = [historyEntryForJob(job, video, now), ...visible];
  const kept = next.slice(0, HISTORY_LIMIT);
  const pushedOut = next.slice(HISTORY_LIMIT);
  // The pushed-out keys are listed BEFORE the entries change: if this write
  // fails nothing has changed, and if the next one fails the listed entries
  // are still stored (and shown) — a key in the list only stops recording.
  if (pushedOut.length > 0) {
    const evicted = serializeKeys([...pushedOut.map((item) => historyJobKey(item.jobId)), ...state.evicted]);
    if (!write(storage, HISTORY_EVICTED_STORAGE_KEY, evicted)) return "failed";
  }
  return write(storage, HISTORY_STORAGE_KEY, JSON.stringify(kept)) ? "recorded" : "failed";
}

/**
 * Removes one job's entry. The removal is committed by listing the job's key
 * (from then on no tab shows or records it); the entry's details are then
 * deleted from storage. If that second write fails, the entry is still hidden
 * everywhere and its details are deleted by the next history write. Removing a
 * job that is not there (again, or removed in another tab) is a success.
 */
export function removeHistoryItem(jobId: string, storage: Storage | null = localStorageOrNull()): HistoryChange {
  if (storage === null) return { ok: false };
  let state: StoredState;
  try {
    state = readState(storage);
  } catch {
    return { ok: false };
  }
  const key = historyJobKey(jobId);
  const removed = state.removed.includes(key) ? state.removed : [key, ...state.removed];
  if (removed !== state.removed && !write(storage, HISTORY_REMOVED_STORAGE_KEY, serializeKeys(removed))) {
    return { ok: false };
  }
  purgeRemoved(storage, state.items, removed);
  return { ok: true };
}

/**
 * Clears the whole history: every entry stored now, plus every entry the page
 * was showing (an older copy can show entries the cap has since pushed out).
 * Committed by listing their keys, like a removal; the entries are then
 * deleted. Only this module's history key is deleted — never another key,
 * never `localStorage.clear()`, never the tab's session storage, never anything
 * remote.
 */
export function clearHistory(
  shownJobIds: readonly string[] = [],
  storage: Storage | null = localStorageOrNull(),
): HistoryChange {
  if (storage === null) return { ok: false };
  let state: StoredState;
  try {
    state = readState(storage);
  } catch {
    return { ok: false };
  }
  const keys = unique([...state.items.map((item) => item.jobId), ...shownJobIds]).map(historyJobKey);
  const added = keys.filter((key) => !state.removed.includes(key));
  if (added.length > 0 && !write(storage, HISTORY_REMOVED_STORAGE_KEY, serializeKeys([...added, ...state.removed]))) {
    return { ok: false };
  }
  try {
    storage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Committed already: every entry is hidden and blocked; the next history
    // write deletes what is left.
  }
  return { ok: true };
}

/** Rewrites the stored entries without the removed ones, when any is still stored. */
function purgeRemoved(storage: Storage, items: HistoryItem[], removed: string[]): void {
  const listed = new Set(removed);
  const kept = items.filter((item) => !listed.has(historyJobKey(item.jobId)));
  if (kept.length !== items.length) write(storage, HISTORY_STORAGE_KEY, JSON.stringify(kept));
}

/**
 * Whether a `storage` event can change the history this page shows: a change
 * to the entries or to the removed list in this site's localStorage, or a
 * `clear()` of it, made in another tab or window.
 */
export function isHistoryStorageEvent(
  event: { key: string | null; storageArea: Storage | null },
  storage: Storage | null = localStorageOrNull(),
): boolean {
  if (storage === null || event.storageArea !== storage) return false;
  return event.key === null || event.key === HISTORY_STORAGE_KEY || event.key === HISTORY_REMOVED_STORAGE_KEY;
}
