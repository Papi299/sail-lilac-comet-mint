import type { HistoryItem, PolledJob } from "@/lib/client-api";
import { historyEntryForJob } from "@/lib/downloader-state";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 (B): the download history
 * kept in THIS browser, and the record of jobs that may not be written into it
 * again.
 *
 * Where it lives. One IndexedDB record, shared by every tab of this site in
 * this browser profile:
 *
 *   database "videofetch-history" (version 1), object store "state", key "history"
 *   { format: 1,
 *     items:          HistoryItem[]  the entries shown, newest first, at most 8
 *     retired:        string[]       fingerprints of jobs that LEFT the list —
 *                                    removed, cleared or pushed out by the
 *                                    8-entry limit — newest first (this generation)
 *     retiredEarlier: string[]       the previous generation's fingerprints
 *     retiredSince:   number | null  when this generation began (browser clock) }
 *
 * Why IndexedDB, and why one record. Every change — recording a finished job,
 * Remove, Clear, importing what an older build stored — is ONE readwrite
 * transaction that reads the record and writes the new one if it differs.
 * IndexedDB runs
 * readwrite transactions on the same store one at a time, across every tab and
 * window of the origin, and each one reads what the previous one committed; a
 * transaction either commits completely or not at all. So the changes of all
 * tabs happen in one order (their commits), none is computed from an outdated
 * copy, and deleting an entry's details and recording that its job may not
 * return are the same single write. localStorage cannot do this: its writes are
 * atomic per key only, and a Web Lock around a localStorage read-modify-write
 * still lost updates across tabs in Firefox and WebKit, because a tab can read
 * a value another tab has not yet propagated (see the design record).
 *
 * The fingerprint (`historyJobKey`) is 64-bit FNV-1a of the job id: an
 * equality check, NOT a cryptographic hash and not anonymisation. It holds no
 * title, thumbnail, URL, status or time, and — unlike the id, which is what the
 * Worker answers to — it cannot be used to look the job up. Anyone who already
 * knows an id can test whether it is listed, and the list's length tells how
 * many entries have left the history.
 *
 * Lifecycle of one job's outcome:
 *   1. first observed ending (any tab) -> written once, at the top;
 *   2. observed again (reload, reattachment, another tab, a repeated status,
 *      double effects) -> not recorded again (the same change may still write
 *      a rotation of the fingerprint generations or an import);
 *   3. removed, cleared or pushed out -> in the same write its entry is deleted
 *      and its fingerprint retired;
 *   4. observed again after 3 -> not recorded again while its fingerprint is
 *      kept (see "How long a fingerprint is kept" below).
 * A job still running when the history is cleared has no entry and no
 * fingerprint, so it is recorded when it ends — after the clear.
 *
 * How long a fingerprint is kept. It is needed while a tab can still be told
 * that its job ended, and while an older build's copy still holds the job's
 * details (it keeps that copy from listing the job again: see the end of this
 * paragraph). The Worker answers a job's final status for at most 55 minutes
 * after it ended (FILE_EXPIRATION_MINUTES, on the Worker's own clock), then
 * EXPIRED or NOT_FOUND, which is never recorded; a fingerprint is retired only
 * after its job was recorded, so the first need lasts about an hour at most.
 * Fingerprints are kept in two generations: a change made when the current
 * generation is RETIRED_GENERATION_MS (24 hours) old by this browser's clock
 * makes it the earlier one and drops the one before. So a rotation drops a
 * fingerprint only at a change whose browser time is 24 hours or more after
 * that of a change made after it was retired (the one that moved it into the
 * earlier generation): with a clock that is not changed, 24 hours after it was
 * retired at the earliest — 24 times that hour. Only this browser's clock
 * is read, and only against itself: never against the Worker's. A clock that
 * went back (a generation starting in the future) merges the two generations
 * into one starting now, which drops nothing beyond the count limit. Each
 * generation keeps at most RETIRED_GENERATION_LIMIT fingerprints (the oldest go
 * first), so storage stays bounded whatever happens. Nothing rotates while the
 * older builds' key cannot be read, or where localStorage does not exist (a job
 * whose details it holds would need its fingerprint): fingerprints then leave
 * by that count only. Within the hour after it was retired, a fingerprint can
 * therefore be dropped only if RETIRED_GENERATION_LIMIT or more other
 * fingerprints are placed after it (retired; or kept, by a rotation or by a
 * merge after the clock went back, because an older build's copy still holds
 * their details), or two changes made within that hour read browser times 24
 * hours or more apart — the clock gaining more than 23 hours on real time
 * within the hour, in one jump or several (correcting a clock that was behind
 * counts). The design record derives both conditions from the code. For a job
 * whose details an older build's copy still holds, the count limit applies
 * whenever its fingerprint is in the current generation, at any age: a
 * rotation moves it to the earlier one, and the rotation after that places it
 * in the current one again, as the newest. Pushed out, the job can be imported
 * from that copy again (it is listed again if it is among the 8 newest by
 * completion time).
 *
 * Older builds. They read and write `videofetch:history` in localStorage (a
 * plain `HistoryItem[]`). Every change made here first imports that key (its
 * jobs that are neither listed nor retired, within the limit). The key itself
 * is left alone — an older tab keeps its own list — until it holds details of a
 * job that has left the list (removed, cleared or pushed out): then, once the
 * change has committed, it is deleted if it still holds what the change read.
 * An older tab can still write a job the person removed back into that key (it
 * knows nothing of this record); while the job's fingerprint is kept, the next
 * change or refresh in any current tab drops it again and deletes the key, and
 * the page offers to delete such left-over details while they exist (`residue`).
 *
 * Failures. IndexedDB missing, refusing to open, or failing a transaction means
 * the change did not happen and is reported as such; nothing falls back to a
 * weaker store. A Remove or Clear is also refused while localStorage exists
 * but cannot be read (an older build's copy could not be checked). The list is
 * still shown and recorded then, but whether that copy holds details of jobs
 * that left the list is unknown (`residue` null): the page keeps its notice as
 * it was. Nothing here sends a request, touches the tab's session storage (the
 * LD-4b active-job record), or any key but `videofetch:history`.
 *
 * Not atomic: deleting the older builds' key is a compare-and-remove in
 * localStorage, which has no cross-tab transactions. It happens only when a
 * job in that key has left the list, and an older tab's write that lands within
 * the browser's cross-tab propagation delay of that deletion can be deleted
 * before it is imported (that older tab's newest entry is then lost from the
 * list; nothing removed comes back).
 *
 * "Done" means: the change committed, its write left no copy of the details
 * in this record, and the last read of the older builds' key after the commit
 * found none there either (an older tab can write that key again later: see
 * "Older builds"). That is the history's storage in this browser; the tab's
 * reattachment record (session storage, the job id only) is not touched. Where
 * localStorage does not exist at all (it is disabled), there is no older copy
 * any page of the site could read, write or check.
 */

export const HISTORY_DB_NAME = "videofetch-history";
export const HISTORY_DB_VERSION = 1;
export const HISTORY_STORE_NAME = "state";
export const HISTORY_RECORD_KEY = "history";
const RECORD_FORMAT = 1;

/** Where builds before this one keep the history (localStorage, `HistoryItem[]`). */
export const LEGACY_HISTORY_STORAGE_KEY = "videofetch:history";

/** Tells the other tabs that the record changed (no contents: they read it themselves). */
export const HISTORY_CHANNEL_NAME = "videofetch:history";

/** Entries shown and stored. */
export const HISTORY_LIMIT = 8;

/** The age (browser clock) at which a generation of fingerprints becomes the earlier one; see the module comment. */
export const RETIRED_GENERATION_MS = 24 * 60 * 60 * 1000;

/**
 * Fingerprints kept per generation (at most twice this are stored, about
 * 200 KB). The control plane accepts max(8, floor(RATE_LIMIT / 2)) new jobs a
 * minute per instance — 10 (600 an hour) at the default, with no upper bound on
 * RATE_LIMIT — and every entry that leaves the list is a job this browser
 * recorded; see the design record for the bound and its conditions.
 */
export const RETIRED_GENERATION_LIMIT = 5_000;

const MAX_JOB_ID_LENGTH = 128;
const FINGERPRINT_PATTERN = /^[0-9a-f]{16}$/;
/** Imports chasing an older build's concurrent writes, per change. */
const MAX_IMPORT_ROUNDS = 3;

const FNV64_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;

/**
 * A job's fingerprint: 64-bit FNV-1a over the id's UTF-8 bytes, as 16
 * lowercase hex digits (zero-padded). Used only for equality; a collision
 * could only keep one new job out of the history.
 */
export function historyJobKey(jobId: string): string {
  let hash = FNV64_OFFSET_BASIS;
  for (const byte of new TextEncoder().encode(jobId)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * FNV64_PRIME);
  }
  return hash.toString(16).padStart(16, "0");
}

// ---------------------------------------------------------------------------
// The record and its pure transitions (no storage, no randomness; the browser time is an input).

export type StoredHistory = {
  items: HistoryItem[];
  /** This generation's fingerprints, newest first. */
  retired: string[];
  /** The previous generation's. */
  retiredEarlier: string[];
  /** When this generation began (browser clock); null while both are empty. */
  retiredSince: number | null;
};

export const EMPTY_HISTORY: StoredHistory = Object.freeze({
  items: [],
  retired: [],
  retiredEarlier: [],
  retiredSince: null,
}) as StoredHistory;

/**
 * What the page shows: the entries, and whether details of jobs that left the
 * list are still in the older builds' key — null when that key could not be
 * read, so it is not known (the page then keeps what it shows).
 */
export type HistoryView = { items: HistoryItem[]; residue: boolean | null };

export type HistoryMutation =
  /** Import what older builds stored; nothing else. */
  | { kind: "sync" }
  | { kind: "record"; entry: HistoryItem }
  | { kind: "remove"; jobId: string }
  /** Every entry stored at commit time, plus the ones this page shows. */
  | { kind: "clear"; shownJobIds: readonly string[] };

export type RecordDecision = "recorded" | "present" | "suppressed";

export type MutationResult = { next: StoredHistory; changed: boolean; decision: RecordDecision | null };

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

/** Every well-formed entry, in order, one per job (the first wins). */
function parseItems(values: unknown): HistoryItem[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const items: HistoryItem[] = [];
  for (const value of values) {
    const item = parseItem(value);
    if (item === null || seen.has(item.jobId)) continue;
    seen.add(item.jobId);
    items.push(item);
  }
  return items;
}

/** The entries an older build stored under `videofetch:history`; anything unreadable is none. */
export function parseLegacyHistory(raw: string | null): HistoryItem[] {
  if (raw === null) return [];
  try {
    return parseItems(JSON.parse(raw));
  } catch {
    return [];
  }
}

/**
 * The stored record. Malformed elements are dropped one by one, so one bad
 * element never erases the rest when the record is next written. A record of
 * another format (a newer build) is `null`: this build then neither shows nor
 * writes it.
 */
export function parseStoredHistory(value: unknown): StoredHistory | null {
  if (value === undefined) return EMPTY_HISTORY;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.format !== RECORD_FORMAT) return null;
  const keys = (list: unknown): string[] =>
    Array.isArray(list)
      ? unique(list.filter((key): key is string => typeof key === "string" && FINGERPRINT_PATTERN.test(key))).slice(
          0,
          RETIRED_GENERATION_LIMIT,
        )
      : [];
  const since = record.retiredSince;
  return {
    items: parseItems(record.items),
    retired: keys(record.retired),
    retiredEarlier: keys(record.retiredEarlier),
    // An unreadable time restarts the generation at the next change (see `rotated`).
    retiredSince: typeof since === "number" && Number.isFinite(since) ? since : null,
  };
}

/** The value written to IndexedDB. */
export function serializeStoredHistory(state: StoredHistory) {
  return {
    format: RECORD_FORMAT,
    items: state.items.map((item) => ({ ...item })),
    retired: [...state.retired],
    retiredEarlier: [...state.retiredEarlier],
    retiredSince: state.retiredSince,
  };
}

/** Whether a job's fingerprint is kept (either generation). */
export function isRetired(state: StoredHistory, jobId: string): boolean {
  const key = historyJobKey(jobId);
  return state.retired.includes(key) || state.retiredEarlier.includes(key);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Starts a new generation when the current one is RETIRED_GENERATION_MS old:
 * it becomes the earlier one, and the one before is dropped. A clock that went
 * back (a start in the future) merges the two generations into one that starts
 * now: that drops nothing (but the oldest beyond the count limit), and the
 * merged fingerprints then need two more rotations, 24 hours apart on this
 * clock, to be dropped. Only moving the start back, keeping the earlier
 * generation, would let a later correction of the clock drop that generation
 * early; and waiting for the clock to catch up would keep fingerprints for as
 * long as the clock had been ahead. An unreadable start begins counting now. A
 * job whose details an older build still holds (`legacy`) stays retired
 * whatever its age (the count limit still applies while it is in the current
 * generation): dropping it would let the next import bring the job back
 * (listed if it is among the 8 newest by completion time).
 */
function rotated(state: StoredHistory, legacy: readonly HistoryItem[], now: number): StoredHistory {
  if (!Number.isFinite(now)) return state;
  const holding = state.retired.length > 0 || state.retiredEarlier.length > 0;
  if (state.retiredSince === null) return holding ? { ...state, retiredSince: now } : state;
  let next: StoredHistory;
  if (now < state.retiredSince) {
    const merged = unique([...state.retired, ...state.retiredEarlier]).slice(0, RETIRED_GENERATION_LIMIT);
    next = { items: state.items, retired: merged, retiredEarlier: [], retiredSince: merged.length > 0 ? now : null };
  } else if (now - state.retiredSince >= RETIRED_GENERATION_MS) {
    next = {
      items: state.items,
      retired: [],
      retiredEarlier: state.retired,
      retiredSince: state.retired.length > 0 ? now : null,
    };
  } else return state;
  const leftOver = legacy
    .filter((item) => isRetired(state, item.jobId) && !isRetired(next, item.jobId))
    .map((item) => historyJobKey(item.jobId));
  return leftOver.length > 0 ? retire(next, leftOver, now) : next;
}

/** Retires `keys` (newest first) into the current generation, keeping at most RETIRED_GENERATION_LIMIT there. */
function retire(state: StoredHistory, keys: readonly string[], now: number): StoredHistory {
  const known = new Set([...state.retired, ...state.retiredEarlier]);
  const added = unique(keys.filter((key) => !known.has(key)));
  if (added.length === 0) return state;
  return {
    ...state,
    retired: [...added, ...state.retired].slice(0, RETIRED_GENERATION_LIMIT),
    retiredSince: state.retiredSince ?? (Number.isFinite(now) ? now : null),
  };
}

/**
 * Brings in what an older build stored: every entry whose job is neither
 * listed nor retired, placed by its completion time among the current ones
 * (their own order is kept). The caller applies the limit.
 */
function importLegacy(state: StoredHistory, legacy: readonly HistoryItem[]): StoredHistory {
  const listed = new Set(state.items.map((item) => item.jobId));
  const incoming = legacy.filter((item) => !listed.has(item.jobId) && !isRetired(state, item.jobId));
  if (incoming.length === 0) return state;
  const merged = [...state.items];
  for (const item of incoming) {
    const at = merged.findIndex((current) => current.completedAt < item.completedAt);
    merged.splice(at === -1 ? merged.length : at, 0, item);
  }
  return { ...state, items: merged };
}

/** Keeps the newest HISTORY_LIMIT entries and retires the rest. */
function capped(state: StoredHistory, now: number): StoredHistory {
  if (state.items.length <= HISTORY_LIMIT) return state;
  const pushedOut = state.items.slice(HISTORY_LIMIT).map((item) => historyJobKey(item.jobId));
  return retire({ ...state, items: state.items.slice(0, HISTORY_LIMIT) }, pushedOut, now);
}

function sameState(a: StoredHistory, b: StoredHistory): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The single transition every transaction applies: rotate the fingerprint
 * generations, import, then the change. Pure: the same inputs (including the
 * browser time `now`) always give the same record.
 */
export function applyHistoryMutation(
  state: StoredHistory,
  legacy: readonly HistoryItem[] | null,
  mutation: HistoryMutation,
  now: number,
): MutationResult {
  // `legacy` null: the older builds' key could not be read. Nothing is then
  // imported and nothing rotates away (one might still guard details there);
  // the count limit still applies.
  // Entries beyond the limit (imported, or in a record written by hand) leave like any pushed-out entry.
  const base = legacy === null ? capped(state, now) : capped(importLegacy(rotated(state, legacy, now), legacy), now);
  let next = base;
  let decision: RecordDecision | null = null;
  switch (mutation.kind) {
    case "sync":
      break;
    case "record": {
      // Stored exactly as a read would return it.
      const entry = parseItem(mutation.entry) ?? mutation.entry;
      if (isRetired(base, entry.jobId)) decision = "suppressed";
      else if (base.items.some((item) => item.jobId === entry.jobId)) decision = "present";
      else {
        decision = "recorded";
        next = capped({ ...base, items: [entry, ...base.items] }, now);
      }
      break;
    }
    case "remove": {
      const kept = { ...base, items: base.items.filter((item) => item.jobId !== mutation.jobId) };
      next = retire(kept, [historyJobKey(mutation.jobId)], now);
      break;
    }
    case "clear": {
      const ids = [...base.items.map((item) => item.jobId), ...mutation.shownJobIds];
      next = retire({ ...base, items: [] }, ids.map(historyJobKey), now);
      break;
    }
  }
  return { next, changed: !sameState(state, next), decision };
}

/** The older builds' entries whose jobs have left the list: details that should no longer be stored. */
export function legacyResidue(state: StoredHistory, legacy: readonly HistoryItem[]): HistoryItem[] {
  return legacy.filter((item) => isRetired(state, item.jobId));
}

/**
 * The view of `state`, with what is known about the older builds' key (see
 * LegacyAfter): residue null when no read of it succeeded and nothing left
 * there is known.
 */
function viewOf(state: StoredHistory, legacy: LegacyAfter): HistoryView {
  const residue = legacy.legacyChecked ? legacyResidue(state, legacy.legacyLeft).length > 0 : legacy.leftAtCommit ? true : null;
  return { items: state.items.slice(0, HISTORY_LIMIT), residue };
}

// ---------------------------------------------------------------------------
// The browser: IndexedDB, the older builds' localStorage key, other tabs.

type ChannelLike = {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: () => void): void;
  removeEventListener(type: "message", listener: () => void): void;
  close(): void;
};
type ChannelConstructor = new (name: string) => ChannelLike;

/** What this module uses of the browser; tests pass their own. */
export type HistoryEnvironment = {
  indexedDB: IDBFactory | null;
  localStorage: Storage | null;
  BroadcastChannel: ChannelConstructor | null;
  /** This browser's clock: only ever compared with itself (fingerprint generations). */
  now: () => number;
};

/** The browser's own, read when called (nothing exists during server rendering). */
export function browserHistoryEnvironment(): HistoryEnvironment {
  const read = <T>(get: () => T): T | null => {
    try {
      return get() ?? null;
    } catch {
      return null;
    }
  };
  const now = () => Date.now();
  if (typeof window === "undefined") return { indexedDB: null, localStorage: null, BroadcastChannel: null, now };
  return {
    indexedDB: read(() => globalThis.indexedDB),
    localStorage: read(() => window.localStorage),
    BroadcastChannel: read(() => globalThis.BroadcastChannel as unknown as ChannelConstructor),
    now,
  };
}

const connections = new WeakMap<IDBFactory, Promise<IDBDatabase>>();

/** One connection per factory, opened on first use and forgotten when the browser closes it. */
function database(factory: IDBFactory): Promise<IDBDatabase> {
  const open = connections.get(factory);
  if (open) return open;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(HISTORY_DB_NAME, HISTORY_DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(HISTORY_STORE_NAME)) db.createObjectStore(HISTORY_STORE_NAME);
    };
    request.onsuccess = () => {
      const db = request.result;
      // A newer build upgrading the database: let it, and reopen next time.
      db.onversionchange = () => {
        db.close();
        if (connections.get(factory) === opening) connections.delete(factory);
      };
      // Closed by the browser (site data cleared, storage failure): reopen next time.
      db.onclose = () => {
        if (connections.get(factory) === opening) connections.delete(factory);
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    // `blocked` only delays the open (another tab still holds an older version open).
  });
  connections.set(factory, opening);
  opening.catch(() => {
    if (connections.get(factory) === opening) connections.delete(factory);
  });
  return opening;
}

function readLegacy(storage: Storage | null): { raw: string | null; readable: boolean } {
  if (storage === null) return { raw: null, readable: false };
  try {
    return { raw: storage.getItem(LEGACY_HISTORY_STORAGE_KEY), readable: true };
  } catch {
    return { raw: null, readable: false };
  }
}

type Committed = {
  state: StoredHistory;
  changed: boolean;
  decision: RecordDecision | null;
  /** The older builds' key as the transaction read it (null: absent, or not read). */
  legacyRaw: string | null;
  /** Whether the transaction could read that key. */
  legacyRead: boolean;
};

/**
 * Runs `mutation` as ONE readwrite transaction: read the record and the older
 * builds' key, compute, write only if something changed. Resolves when the
 * transaction has committed (durably where the browser supports it); null when
 * it did not — then nothing at all was written. A change that deletes
 * (`verifyLegacy`) is refused when localStorage exists but cannot be read: an
 * older build's copy of the details could not be checked, so no deletion could
 * be reported truthfully.
 */
function transact(
  db: IDBDatabase,
  env: HistoryEnvironment,
  mutation: HistoryMutation,
  verifyLegacy = false,
): Promise<Committed | null> {
  return new Promise((resolve) => {
    let committed: Committed | null = null;
    let tx: IDBTransaction;
    try {
      tx = db.transaction(HISTORY_STORE_NAME, "readwrite", { durability: "strict" });
    } catch {
      resolve(null);
      return;
    }
    tx.oncomplete = () => resolve(committed);
    tx.onabort = () => resolve(null);
    try {
      const store = tx.objectStore(HISTORY_STORE_NAME);
      const read = store.get(HISTORY_RECORD_KEY);
      read.onsuccess = () => {
        const state = parseStoredHistory(read.result);
        if (state === null) {
          tx.abort();
          return;
        }
        // Inside the transaction: no other change can commit between this read and the write below.
        const legacy = readLegacy(env.localStorage);
        // localStorage that exists but refuses reads: a deletion cannot be checked, so it is refused.
        if (verifyLegacy && env.localStorage !== null && !legacy.readable) {
          tx.abort();
          return;
        }
        // Unread (refused, or no localStorage at all): nothing is imported and no fingerprint rotates away.
        const result = applyHistoryMutation(state, legacy.readable ? parseLegacyHistory(legacy.raw) : null, mutation, env.now());
        if (result.changed) store.put(serializeStoredHistory(result.next), HISTORY_RECORD_KEY);
        committed = {
          state: result.next,
          changed: result.changed,
          decision: result.decision,
          legacyRaw: legacy.raw,
          legacyRead: legacy.readable,
        };
      };
    } catch {
      try {
        tx.abort();
      } catch {
        // Already finished: its abort event reports it.
      }
    }
  });
}

/** Reads the record in a readonly transaction; null when it cannot be read. */
function readRecord(db: IDBDatabase): Promise<StoredHistory | null> {
  return new Promise((resolve) => {
    try {
      const read = db.transaction(HISTORY_STORE_NAME, "readonly").objectStore(HISTORY_STORE_NAME).get(HISTORY_RECORD_KEY);
      read.onsuccess = () => resolve(parseStoredHistory(read.result));
      read.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** What a clean-up of the older builds' key found, by its last read of the key (made after the commit). */
type Cleanup =
  /** Read as absent: absent before, or deleted and read back as absent. */
  | { result: "absent" | "removed" }
  /** It holds something other than what the transaction read: another import is needed. */
  | { result: "changed"; seen: string }
  /**
   * It still holds a value: deleting it threw (`seen`: the read before that
   * attempt), or it was read back non-null (possibly another tab's newer write).
   */
  | { result: "kept"; seen: string }
  /** The first read was refused (nothing was deleted); or it was deleted, but no read after the deletion succeeded. */
  | { result: "unread" | "unverified" };

/**
 * After a commit whose record has retired a job the older builds' key still
 * holds: deletes the key, but only if it still holds exactly what that
 * transaction read (an older tab may have written since). "changed" asks for
 * another import.
 */
function removeImportedLegacy(storage: Storage | null, imported: string | null): Cleanup {
  if (storage === null || imported === null) return { result: "absent" };
  let current: string | null;
  try {
    current = storage.getItem(LEGACY_HISTORY_STORAGE_KEY);
  } catch {
    return { result: "unread" };
  }
  if (current === null) return { result: "absent" };
  if (current !== imported) return { result: "changed", seen: current };
  try {
    storage.removeItem(LEGACY_HISTORY_STORAGE_KEY);
  } catch {
    return { result: "kept", seen: current };
  }
  try {
    const after = storage.getItem(LEGACY_HISTORY_STORAGE_KEY);
    return after === null ? { result: "removed" } : { result: "kept", seen: after };
  } catch {
    return { result: "unverified" };
  }
}

/**
 * This tab's one channel, open while a page of the tab listens and closed with
 * the last one: a message posted on it never reaches this tab itself.
 */
const channels = new WeakMap<ChannelConstructor, { channel: ChannelLike; listeners: number }>();

function acquireChannel(env: HistoryEnvironment): ChannelLike | null {
  const Channel = env.BroadcastChannel;
  if (!Channel) return null;
  let open = channels.get(Channel);
  if (!open) {
    try {
      open = { channel: new Channel(HISTORY_CHANNEL_NAME), listeners: 0 };
    } catch {
      return null;
    }
    channels.set(Channel, open);
  }
  open.listeners += 1;
  return open.channel;
}

function releaseChannel(env: HistoryEnvironment): void {
  const Channel = env.BroadcastChannel;
  const open = Channel ? channels.get(Channel) : undefined;
  if (!Channel || !open) return;
  open.listeners -= 1;
  if (open.listeners > 0) return;
  channels.delete(Channel);
  try {
    open.channel.close();
  } catch {
    // Already closed.
  }
}

function notifyOtherTabs(env: HistoryEnvironment): void {
  const Channel = env.BroadcastChannel;
  if (!Channel) return;
  try {
    const open = channels.get(Channel);
    if (open) {
      open.channel.postMessage("changed");
      return;
    }
    // No page of this tab listens: a short-lived channel carries the notice.
    const once = new Channel(HISTORY_CHANNEL_NAME);
    once.postMessage("changed");
    once.close();
  } catch {
    // The other tabs still re-read when they are shown again.
  }
}

/** What is known about the older builds' key once a change is over. */
type LegacyAfter = {
  /** Its entries, as the last read that tells what it holds now found them (see legacyAfter). */
  legacyLeft: HistoryItem[];
  /**
   * False when what it holds now is not known: no read of it succeeded once
   * the change had committed (the clean-up's read counts, also when a later
   * import round could not read the key), or none after a deletion that
   * returned. True where localStorage does not exist (no page of the site can
   * hold an older copy).
   */
  legacyChecked: boolean;
  /**
   * Unchecked, but the transaction itself read details of jobs that have left
   * the list there, and nothing deleted them since: they are left.
   */
  leftAtCommit: boolean;
};

type ChangeRun = ({ committed: Committed } & LegacyAfter) | null;

/**
 * The older builds' key after a change: the read made once it is over or,
 * when that read is refused, the clean-up's last read (made after one of the
 * change's commits, with no read of the key since). With neither, only the
 * transaction's own read is known.
 */
function legacyAfter(storage: Storage | null, committed: Committed, cleanup: Cleanup | null): LegacyAfter {
  if (storage === null) return { legacyLeft: [], legacyChecked: true, leftAtCommit: false };
  const after = readLegacy(storage);
  if (after.readable) return { legacyLeft: parseLegacyHistory(after.raw), legacyChecked: true, leftAtCommit: false };
  switch (cleanup?.result) {
    case "absent":
    case "removed":
      return { legacyLeft: [], legacyChecked: true, leftAtCommit: false };
    case "changed":
    case "kept":
      return { legacyLeft: parseLegacyHistory(cleanup.seen), legacyChecked: true, leftAtCommit: false };
  }
  const held = legacyResidue(committed.state, parseLegacyHistory(committed.legacyRaw)).length > 0;
  return { legacyLeft: [], legacyChecked: false, leftAtCommit: held && cleanup?.result !== "unverified" };
}

/**
 * One change, end to end: the transaction, then the older builds' key —
 * imported again (bounded) if an older tab wrote it meanwhile — then the
 * notice to the other tabs. Null when the first transaction did not commit.
 */
async function change(env: HistoryEnvironment, mutation: HistoryMutation, verifyLegacy = false): Promise<ChangeRun> {
  if (env.indexedDB === null) return null;
  let db: IDBDatabase;
  try {
    db = await database(env.indexedDB);
  } catch {
    return null;
  }
  const first = await transact(db, env, mutation, verifyLegacy);
  if (first === null) return null;
  let committed = first;
  let anyChange = first.changed;
  /** The clean-up whose read of the key is the latest: the last one, kept across a later round that could not read the key. */
  let cleanup: Cleanup | null = null;
  for (let round = 1; ; round += 1) {
    // The older key is deleted only when it holds details of a job that has
    // left the list (B01). Deleting it is not atomic across tabs, so it is
    // not deleted otherwise: an older tab keeps its own list, and re-importing
    // it is harmless (listed and retired jobs are skipped).
    if (legacyResidue(committed.state, parseLegacyHistory(committed.legacyRaw)).length === 0) break;
    cleanup = removeImportedLegacy(env.localStorage, committed.legacyRaw);
    if (cleanup.result === "removed") anyChange = true;
    if (cleanup.result !== "changed" || round >= MAX_IMPORT_ROUNDS) break;
    const again = await transact(db, env, { kind: "sync" });
    if (again === null) break;
    committed = { ...again, decision: first.decision };
    // A round that could not read the key imported nothing: the clean-up's read stays the latest one.
    if (again.legacyRead) cleanup = null;
    anyChange ||= again.changed;
  }
  if (anyChange) notifyOtherTabs(env);
  return { committed, ...legacyAfter(env.localStorage, committed, cleanup) };
}

// ---------------------------------------------------------------------------
// What the page calls.

export type HistoryRead = { kind: "ok"; view: HistoryView } | { kind: "unavailable" };

/**
 * The history to show. Reads only — unless an older build left entries in its
 * localStorage key, which are then imported (a change like any other). While
 * localStorage refuses reads, the stored list is shown and `residue` is null.
 */
export async function refreshHistory(env: HistoryEnvironment = browserHistoryEnvironment()): Promise<HistoryRead> {
  if (env.indexedDB === null) return { kind: "unavailable" };
  const legacy = readLegacy(env.localStorage);
  if (legacy.raw !== null) {
    const run = await change(env, { kind: "sync" });
    if (run === null) return { kind: "unavailable" };
    return { kind: "ok", view: viewOf(run.committed.state, run) };
  }
  let db: IDBDatabase;
  try {
    db = await database(env.indexedDB);
  } catch {
    return { kind: "unavailable" };
  }
  const state = await readRecord(db);
  if (state === null) return { kind: "unavailable" };
  const checked = env.localStorage === null || legacy.readable;
  return { kind: "ok", view: viewOf(state, { legacyLeft: [], legacyChecked: checked, leftAtCommit: false }) };
}

export type RecordOutcome =
  | { kind: "recorded" | "present" | "suppressed"; view: HistoryView }
  /** Nothing was written (IndexedDB missing, refused or failed): a later observation may try again. */
  | { kind: "failed" };

/**
 * Records how `job` ended: once, and not again while it is listed or its
 * fingerprint is kept. The page calls this whenever it shows an ended job (see
 * `finishedJobForHistory`), however many times that happens.
 */
export async function recordFinishedJob(
  job: PolledJob,
  video: { title?: string | null; thumbnail?: string | null } | null,
  now: number,
  env: HistoryEnvironment = browserHistoryEnvironment(),
): Promise<RecordOutcome> {
  const run = await change(env, { kind: "record", entry: historyEntryForJob(job, video, now) });
  if (run === null) return { kind: "failed" };
  return { kind: run.committed.decision ?? "present", view: viewOf(run.committed.state, run) };
}

export type HistoryChangeOutcome =
  /**
   * Committed, its write left no copy of the details in the record, and the
   * last read of the older builds' key after the commit found none there (see
   * "Done" above): this browser's history storage only. The tab's reattachment
   * record, Worker job records, R2 objects, downloaded files and the browser's
   * own download list are never touched. For Remove: that job's details (the
   * notice can stay for other jobs'); for Clear and "Delete leftover details":
   * those of every job that has left the list.
   */
  | { kind: "done"; view: HistoryView & { residue: boolean } }
  /**
   * Committed — the list no longer has it, and it is not recorded again while
   * its fingerprint is kept — but an older build's copy of details could not
   * be deleted, or could not be read afterwards to check (the view's `residue`
   * is then true: the notice and its retry stay offered).
   */
  | { kind: "incomplete"; view: HistoryView & { residue: boolean } }
  /** Nothing changed. */
  | { kind: "failed" };

/** After a deleting change: a copy that could not be checked counts as left, so its deletion is never reported as done. */
function deletionView(run: NonNullable<ChangeRun>): HistoryView & { residue: boolean } {
  const view = viewOf(run.committed.state, run);
  return { ...view, residue: view.residue ?? true };
}

/**
 * Removes one job's entry: one transaction deletes its details and retires its
 * fingerprint. Removing an entry that is already gone (again, or in another
 * tab) is done too. "done" is reported only when no copy of its details is left
 * in the older builds' key either.
 */
export async function removeHistoryItem(
  jobId: string,
  env: HistoryEnvironment = browserHistoryEnvironment(),
): Promise<HistoryChangeOutcome> {
  const run = await change(env, { kind: "remove", jobId }, true);
  if (run === null) return { kind: "failed" };
  const left = !run.legacyChecked || run.legacyLeft.some((item) => item.jobId === jobId);
  return { kind: left ? "incomplete" : "done", view: deletionView(run) };
}

/**
 * Clears the history: every entry stored when the transaction commits, plus
 * the ones this page shows, leave together and are retired. A job recorded
 * after that commit stays. "done" only when no retired job's details are left
 * in the older builds' key.
 */
export async function clearHistory(
  shownJobIds: readonly string[] = [],
  env: HistoryEnvironment = browserHistoryEnvironment(),
): Promise<HistoryChangeOutcome> {
  const run = await change(env, { kind: "clear", shownJobIds }, true);
  if (run === null) return { kind: "failed" };
  const view = deletionView(run);
  return { kind: view.residue ? "incomplete" : "done", view };
}

/** Deletes details left in the older builds' key for jobs that have left the list (the page's "Delete leftover details"). */
export async function deleteHistoryResidue(env: HistoryEnvironment = browserHistoryEnvironment()): Promise<HistoryChangeOutcome> {
  const run = await change(env, { kind: "sync" }, true);
  if (run === null) return { kind: "failed" };
  const view = deletionView(run);
  return { kind: view.residue ? "incomplete" : "done", view };
}

/**
 * Calls `onChange` when another tab may have changed the history: a change
 * committed by a current tab (its notice), or an older build writing its key
 * (a `storage` event, which also fires for `localStorage.clear()`). Events only
 * prompt a re-read; nothing is decided by them.
 */
export function subscribeToHistoryChanges(
  onChange: () => void,
  env: HistoryEnvironment = browserHistoryEnvironment(),
): () => void {
  const open = acquireChannel(env);
  const onMessage = () => onChange();
  open?.addEventListener("message", onMessage);
  const onStorage = (event: StorageEvent) => {
    if (env.localStorage === null || event.storageArea !== env.localStorage) return;
    if (event.key === null || event.key === LEGACY_HISTORY_STORAGE_KEY) onChange();
  };
  const target = typeof window === "undefined" ? null : window;
  target?.addEventListener("storage", onStorage);
  return () => {
    open?.removeEventListener("message", onMessage);
    if (open) releaseChannel(env);
    target?.removeEventListener("storage", onStorage);
  };
}
