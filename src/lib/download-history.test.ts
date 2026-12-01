import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { HistoryItem, PolledJob } from "@/lib/client-api";
import {
  HISTORY_EVICTED_STORAGE_KEY,
  HISTORY_KEY_LIST_LIMIT,
  HISTORY_LIMIT,
  HISTORY_REMOVED_STORAGE_KEY,
  HISTORY_STORAGE_KEY,
  clearHistory,
  historyJobKey,
  isHistoryStorageEvent,
  loadHistory,
  readHistory,
  recordFinishedJob,
  removeHistoryItem,
} from "@/lib/download-history";
import { historyEntryForJob } from "@/lib/downloader-state";
import { polledJob } from "@/lib/job-status-poll.fixtures";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 — the browser-local
 * history store: reading, recording once, removing, clearing, the two id
 * lists, their bounds, and every storage failure.
 */

/** localStorage with a write log and injectable failures. */
class TestStorage implements Storage {
  readonly map = new Map<string, string>();
  readonly writes: string[] = [];
  /** Keys whose setItem throws ("*" = every key). */
  readonly failSet = new Set<string>();
  /** Keys whose removeItem throws. */
  readonly failRemove = new Set<string>();
  failGet = false;

  get length() {
    return this.map.size;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string) {
    if (this.failGet) throw new DOMException("The operation is insecure.", "SecurityError");
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failSet.has(key) || this.failSet.has("*")) {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }
    this.writes.push(`set ${key}`);
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    if (this.failRemove.has(key)) throw new DOMException("blocked", "SecurityError");
    this.writes.push(`remove ${key}`);
    this.map.delete(key);
  }
  clear() {
    this.writes.push("clear");
    this.map.clear();
  }
  snapshot() {
    return new Map(this.map);
  }
}

const id = (n: number) => n.toString(16).padStart(32, "0");
const job = (n: number, status: PolledJob["status"] = "ready", overrides: Partial<PolledJob> = {}) =>
  polledJob(status, { jobId: id(n), title: `Clip ${n}`, thumbnail: `https://img.example.com/${n}.jpg`, ...overrides });
/** An entry exactly as the previous build stored it. */
const entry = (n: number, status: PolledJob["status"] = "ready"): HistoryItem =>
  historyEntryForJob(job(n, status), null, 1_700_000_000_000 + n);

function storeItems(storage: TestStorage, items: unknown) {
  storage.map.set(HISTORY_STORAGE_KEY, JSON.stringify(items));
}
function keyList(storage: TestStorage, key: string): string[] {
  const raw = storage.map.get(key);
  return raw === undefined ? [] : (JSON.parse(raw) as { keys: string[] }).keys;
}
const ids = (items: HistoryItem[]) => items.map((item) => item.jobId);
function readOk(storage: Storage): HistoryItem[] {
  const read = readHistory(storage);
  assert.equal(read.kind, "ok");
  return read.kind === "ok" ? read.items : [];
}

describe("historyJobKey: 64-bit FNV-1a over UTF-8, 16 zero-padded hex digits", () => {
  // Expected values computed independently (Python's int arithmetic over the
  // same bytes); the first three are FNV-1a's published 64-bit test vectors.
  const vectors: Array<[string, string]> = [
    ["", "cbf29ce484222325"],
    ["a", "af63dc4c8601ec8c"],
    ["foobar", "85944171f73967e8"],
    ["0123456789abcdef0123456789abcdef", "01527c9731f0ff55"],
    ["fedcba9876543210fedcba9876543210", "2266fa3ad67ebce5"],
    // A hash whose first hex digit is 0: unpadded it would be 15 digits.
    ["ae770918faa8738c8bd8eea248779b62", "08cfa8eadd28dd2a"],
    // Hashed as UTF-8 bytes, not UTF-16 code units.
    ["été", "009a8f0e88b51857"],
  ];
  for (const [input, expected] of vectors) {
    it(`${JSON.stringify(input)} -> ${expected}`, () => {
      assert.equal(historyJobKey(input), expected);
    });
  }

  it("is always 16 lowercase hex digits, and distinct for distinct ids in a large sample", () => {
    const seen = new Set<string>();
    for (let n = 0; n < 5_000; n += 1) {
      const key = historyJobKey(id(n * 7919 + 1));
      assert.match(key, /^[0-9a-f]{16}$/);
      seen.add(key);
    }
    assert.equal(seen.size, 5_000);
  });
});

describe("reading the history", () => {
  it("reads history the previous build stored, unchanged and in order", () => {
    const storage = new TestStorage();
    const stored = [entry(1), entry(2, "failed"), entry(3, "cancelled")];
    storeItems(storage, stored);
    assert.deepEqual(readOk(storage), stored);
    assert.deepEqual(loadHistory(storage), stored);
  });

  it("shows at most eight entries", () => {
    const storage = new TestStorage();
    storeItems(storage, Array.from({ length: 11 }, (_, n) => entry(n + 1)));
    const items = readOk(storage);
    assert.equal(items.length, HISTORY_LIMIT);
    assert.deepEqual(ids(items), Array.from({ length: 8 }, (_, n) => id(n + 1)));
  });

  it("never writes, and an empty storage reads as an empty history", () => {
    const storage = new TestStorage();
    assert.deepEqual(readOk(storage), []);
    storeItems(storage, [entry(1)]);
    readHistory(storage);
    loadHistory(storage);
    assert.deepEqual(storage.writes, []);
  });

  for (const [label, raw] of [
    ["not JSON", "{not json"],
    ["a JSON object", JSON.stringify({ jobId: id(1) })],
    ["JSON null", "null"],
    ["a string", JSON.stringify("history")],
    ["a number", "42"],
  ] as const) {
    it(`a stored value that is ${label} reads as empty, without throwing`, () => {
      const storage = new TestStorage();
      storage.map.set(HISTORY_STORAGE_KEY, raw);
      assert.deepEqual(readOk(storage), []);
    });
  }

  it("drops entries that cannot be shown and keeps every valid one in order", () => {
    const storage = new TestStorage();
    const valid = entry(1);
    storeItems(storage, [
      null,
      7,
      "x",
      [valid],
      { ...valid, jobId: undefined },
      { ...valid, jobId: "" },
      { ...valid, jobId: "x".repeat(129) },
      { ...valid, jobId: 42 },
      { ...valid, jobId: id(2), status: 1 },
      { ...valid, jobId: id(3), status: "" },
      valid,
      { ...entry(4), title: { text: "object title" }, thumbnail: 9, format: ["mp4"], quality: false, completedAt: "now" },
      { ...entry(5), title: "   " },
      { ...entry(1), title: "duplicate of the first" },
    ]);
    const items = readOk(storage);
    assert.deepEqual(ids(items), [id(1), id(4), id(5)]);
    assert.equal(items[0].title, "Clip 1", "the first of two entries for one job wins");
    assert.deepEqual(items[1], {
      jobId: id(4),
      title: "Video",
      thumbnail: null,
      status: "ready",
      format: null,
      quality: null,
      completedAt: 0,
    });
    assert.equal(items[2].title, "Video");
  });

  it("keeps entries whose ids an older build wrote in another form", () => {
    const storage = new TestStorage();
    const legacy = { ...entry(1), jobId: "4f9c2c1e-6b1a-4d6e-9a59-2f3c7d1e8b00" };
    storeItems(storage, [legacy]);
    assert.deepEqual(readOk(storage), [legacy]);
    assert.deepEqual(removeHistoryItem(legacy.jobId, storage), { ok: true });
    assert.deepEqual(readOk(storage), []);
  });

  it("is 'unavailable' — never an error — when storage is missing or refuses access", () => {
    assert.deepEqual(readHistory(null), { kind: "unavailable" });
    assert.deepEqual(loadHistory(null), []);
    const blocked = new TestStorage();
    storeItems(blocked, [entry(1)]);
    blocked.failGet = true;
    assert.deepEqual(readHistory(blocked), { kind: "unavailable" });
    assert.deepEqual(loadHistory(blocked), []);
  });

  it("without a window (server rendering) the default storage is unavailable", () => {
    assert.equal(typeof globalThis.window, "undefined");
    assert.deepEqual(readHistory(), { kind: "unavailable" });
    assert.equal(recordFinishedJob(job(1), null, 1), "unavailable");
    assert.deepEqual(removeHistoryItem(id(1)), { ok: false });
    assert.deepEqual(clearHistory([id(1)]), { ok: false });
  });
});

describe("recording a finished job: once per job", () => {
  it("writes a new job's outcome at the top, from the job and the analysis", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1)]);
    const video = { title: "Analyzed title", thumbnail: "https://img.example.com/a.jpg" };
    assert.equal(recordFinishedJob(job(2, "ready", { title: null, thumbnail: null }), video, 42, storage), "recorded");
    const items = readOk(storage);
    assert.deepEqual(ids(items), [id(2), id(1)]);
    assert.deepEqual(items[0], historyEntryForJob(job(2, "ready", { title: null, thumbnail: null }), video, 42));
  });

  for (const status of ["ready", "failed", "cancelled"] as const) {
    it(`records a ${status} outcome`, () => {
      const storage = new TestStorage();
      assert.equal(recordFinishedJob(job(1, status), null, 1, storage), "recorded");
      assert.equal(readOk(storage)[0].status, status);
    });
  }

  it("a job already in the history is left exactly as it is (no rewrite, no reorder, no new time)", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(2), entry(1)]);
    const before = storage.map.get(HISTORY_STORAGE_KEY);
    assert.equal(recordFinishedJob(job(1), null, 999, storage), "present");
    assert.equal(recordFinishedJob(job(1), null, 1_000, storage), "present");
    assert.equal(storage.map.get(HISTORY_STORAGE_KEY), before);
    assert.deepEqual(storage.writes, []);
  });

  it("a removed job is never written again, however often it is observed", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    assert.deepEqual(removeHistoryItem(id(1), storage), { ok: true });
    storage.writes.length = 0;
    for (let n = 0; n < 5; n += 1) assert.equal(recordFinishedJob(job(1), null, n, storage), "suppressed");
    assert.deepEqual(storage.writes, []);
    assert.deepEqual(ids(readOk(storage)), [id(2)]);
  });

  it("a job pushed out by the eight-entry limit is listed and never written back", () => {
    const storage = new TestStorage();
    storeItems(storage, Array.from({ length: 8 }, (_, n) => entry(8 - n)));
    assert.equal(recordFinishedJob(job(9), null, 1, storage), "recorded");
    const items = readOk(storage);
    assert.equal(items.length, 8);
    assert.deepEqual(ids(items)[0], id(9));
    assert.ok(!ids(items).includes(id(1)), "the oldest entry was pushed out");
    assert.deepEqual(keyList(storage, HISTORY_EVICTED_STORAGE_KEY), [historyJobKey(id(1))]);
    assert.equal(recordFinishedJob(job(1), null, 2, storage), "suppressed");
    assert.ok(!ids(readOk(storage)).includes(id(1)));
  });

  it("lists the pushed-out keys BEFORE the entries change; either write failing records nothing", () => {
    const full = () => {
      const storage = new TestStorage();
      storeItems(storage, Array.from({ length: 8 }, (_, n) => entry(8 - n)));
      return storage;
    };
    const a = full();
    a.failSet.add(HISTORY_EVICTED_STORAGE_KEY);
    const beforeA = a.snapshot();
    assert.equal(recordFinishedJob(job(9), null, 1, a), "failed");
    assert.deepEqual(a.snapshot(), beforeA, "nothing changed");

    const b = full();
    b.failSet.add(HISTORY_STORAGE_KEY);
    assert.equal(recordFinishedJob(job(9), null, 1, b), "failed");
    assert.deepEqual(b.writes, [`set ${HISTORY_EVICTED_STORAGE_KEY}`]);
    // The listed entry is still stored and still shown; the list only stops
    // it from being recorded AGAIN. The new job was not recorded, so it can be
    // recorded when it is next observed.
    assert.ok(ids(readOk(b)).includes(id(1)));
    b.failSet.clear();
    assert.equal(recordFinishedJob(job(9), null, 2, b), "recorded");
  });

  it("a failed write records nothing and a later observation records it once", () => {
    const storage = new TestStorage();
    storage.failSet.add("*");
    assert.equal(recordFinishedJob(job(1), null, 1, storage), "failed");
    assert.deepEqual(readOk(storage), []);
    storage.failSet.clear();
    assert.equal(recordFinishedJob(job(1), null, 2, storage), "recorded");
    assert.equal(recordFinishedJob(job(1), null, 3, storage), "present");
  });

  it("never writes the removed list, and drops removed entries still stored when it writes", () => {
    const storage = new TestStorage();
    // A removed entry written back into the array by another tab's stale copy.
    storeItems(storage, [entry(1), entry(2)]);
    storage.map.set(HISTORY_REMOVED_STORAGE_KEY, JSON.stringify({ v: 1, keys: [historyJobKey(id(1))] }));
    assert.deepEqual(ids(readOk(storage)), [id(2)], "hidden on read");
    assert.equal(recordFinishedJob(job(3), null, 1, storage), "recorded");
    assert.ok(storage.writes.every((w) => !w.includes(HISTORY_REMOVED_STORAGE_KEY)));
    const raw = storage.map.get(HISTORY_STORAGE_KEY) ?? "";
    assert.ok(!raw.includes(id(1)) && !raw.includes("Clip 1"), "its details are gone from storage");
  });

  it("is 'unavailable' when storage refuses access, and writes nothing", () => {
    const storage = new TestStorage();
    storage.failGet = true;
    assert.equal(recordFinishedJob(job(1), null, 1, storage), "unavailable");
    assert.equal(recordFinishedJob(job(1), null, 1, null), "unavailable");
    assert.deepEqual(storage.writes, []);
  });
});

describe("removing one entry", () => {
  it("removes only that entry; the others keep their order and contents", () => {
    const storage = new TestStorage();
    const stored = [entry(1), entry(2, "failed"), entry(3, "cancelled")];
    storeItems(storage, stored);
    assert.deepEqual(removeHistoryItem(id(2), storage), { ok: true });
    assert.deepEqual(readOk(storage), [stored[0], stored[2]]);
  });

  it("survives a reload: a fresh read of the same storage does not show it", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    removeHistoryItem(id(1), storage);
    const reloaded = new TestStorage();
    for (const [k, v] of storage.map) reloaded.map.set(k, v);
    assert.deepEqual(ids(readOk(reloaded)), [id(2)]);
  });

  it("commits by listing the key, then deletes the entry's details; the list holds only the key", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    removeHistoryItem(id(1), storage);
    assert.deepEqual(storage.writes, [`set ${HISTORY_REMOVED_STORAGE_KEY}`, `set ${HISTORY_STORAGE_KEY}`]);
    assert.deepEqual(JSON.parse(storage.map.get(HISTORY_REMOVED_STORAGE_KEY) ?? ""), {
      v: 1,
      keys: [historyJobKey(id(1))],
    });
    for (const [key, raw] of storage.map) {
      for (const secret of [id(1), "Clip 1", "img.example.com/1.jpg"]) {
        assert.ok(!raw.includes(secret), `${key} must not keep ${secret}`);
      }
    }
  });

  it("removing again, or removing what another tab already removed, succeeds and writes nothing", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    removeHistoryItem(id(1), storage);
    storage.writes.length = 0;
    assert.deepEqual(removeHistoryItem(id(1), storage), { ok: true });
    assert.deepEqual(removeHistoryItem(id(1), storage), { ok: true });
    assert.deepEqual(storage.writes, []);
  });

  it("when the removed list cannot be written, nothing changes and the failure is reported", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    storage.failSet.add(HISTORY_REMOVED_STORAGE_KEY);
    const before = storage.snapshot();
    assert.deepEqual(removeHistoryItem(id(1), storage), { ok: false });
    assert.deepEqual(storage.snapshot(), before);
    assert.deepEqual(ids(readOk(storage)), [id(1), id(2)], "still shown: nothing claims it was removed");
  });

  it("when only the details cannot be deleted, it is still removed everywhere, and the next history write deletes them", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    storage.failSet.add(HISTORY_STORAGE_KEY);
    assert.deepEqual(removeHistoryItem(id(1), storage), { ok: true });
    assert.deepEqual(ids(readOk(storage)), [id(2)]);
    assert.equal(recordFinishedJob(job(1), null, 1, storage), "suppressed");
    storage.failSet.clear();
    assert.equal(recordFinishedJob(job(3), null, 2, storage), "recorded");
    assert.ok(!(storage.map.get(HISTORY_STORAGE_KEY) ?? "").includes(id(1)));
  });

  it("also deletes the details of earlier-removed entries a stale tab wrote back", () => {
    const storage = new TestStorage();
    // E was removed, then a stale tab's recording wrote E back into the array.
    storeItems(storage, [entry(5), entry(6), entry(7)]);
    storage.map.set(HISTORY_REMOVED_STORAGE_KEY, JSON.stringify({ v: 1, keys: [historyJobKey(id(5))] }));
    assert.deepEqual(removeHistoryItem(id(6), storage), { ok: true });
    const raw = storage.map.get(HISTORY_STORAGE_KEY) ?? "";
    for (const gone of [id(5), "Clip 5", id(6), "Clip 6"]) assert.ok(!raw.includes(gone), `${gone} deleted`);
    assert.deepEqual(ids(readOk(storage)), [id(7)]);
  });

  it("removing an entry that is listed but still stored deletes its details", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(5), entry(7)]);
    storage.map.set(HISTORY_REMOVED_STORAGE_KEY, JSON.stringify({ v: 1, keys: [historyJobKey(id(5))] }));
    assert.deepEqual(removeHistoryItem(id(5), storage), { ok: true });
    assert.deepEqual(storage.writes, [`set ${HISTORY_STORAGE_KEY}`], "already listed: only the details are deleted");
    assert.ok(!(storage.map.get(HISTORY_STORAGE_KEY) ?? "").includes(id(5)));
  });

  it("reports failure when storage is missing or refuses access", () => {
    assert.deepEqual(removeHistoryItem(id(1), null), { ok: false });
    const blocked = new TestStorage();
    blocked.failGet = true;
    assert.deepEqual(removeHistoryItem(id(1), blocked), { ok: false });
    assert.deepEqual(blocked.writes, []);
  });
});

describe("clearing the history", () => {
  it("removes every entry, survives a reload, and no earlier outcome is recorded again", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2, "failed"), entry(3, "cancelled")]);
    assert.deepEqual(clearHistory([], storage), { ok: true });
    assert.deepEqual(readOk(storage), []);
    assert.equal(storage.map.has(HISTORY_STORAGE_KEY), false, "the entries' details are deleted");
    for (const n of [1, 2, 3]) assert.equal(recordFinishedJob(job(n), null, n, storage), "suppressed");
    assert.deepEqual(readOk(storage), []);
  });

  it("a job still running when history was cleared is recorded when it ends", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1)]);
    clearHistory([id(1)], storage);
    assert.equal(recordFinishedJob(job(7), null, 1, storage), "recorded");
    assert.deepEqual(ids(readOk(storage)), [id(7)]);
  });

  it("also lists entries the page showed but storage no longer holds (an older copy of the list)", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1)]);
    // id(9) was shown by this tab, then pushed out by another tab before the
    // evicted list existed (an older build): clearing still covers it.
    clearHistory([id(1), id(9)], storage);
    assert.equal(recordFinishedJob(job(9), null, 1, storage), "suppressed");
  });

  it("only the history key is deleted: never another key, never clear()", () => {
    const storage = new TestStorage();
    storage.map.set("vf-theme", "dark");
    storage.map.set("videofetch:other", "keep");
    storeItems(storage, [entry(1)]);
    clearHistory([], storage);
    assert.equal(storage.map.get("vf-theme"), "dark");
    assert.equal(storage.map.get("videofetch:other"), "keep");
    assert.ok(!storage.writes.includes("clear"));
    assert.deepEqual(storage.writes, [`set ${HISTORY_REMOVED_STORAGE_KEY}`, `remove ${HISTORY_STORAGE_KEY}`]);
  });

  it("clearing an empty history again succeeds without listing anything", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1)]);
    clearHistory([], storage);
    storage.writes.length = 0;
    assert.deepEqual(clearHistory([], storage), { ok: true });
    assert.deepEqual(storage.writes, [`remove ${HISTORY_STORAGE_KEY}`]);
  });

  it("when the removed list cannot be written, nothing changes and the failure is reported", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    storage.failSet.add(HISTORY_REMOVED_STORAGE_KEY);
    const before = storage.snapshot();
    assert.deepEqual(clearHistory([], storage), { ok: false });
    assert.deepEqual(storage.snapshot(), before);
    assert.deepEqual(ids(readOk(storage)), [id(1), id(2)]);
  });

  it("when only the entries cannot be deleted, they are hidden and blocked, and the next write deletes them", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2)]);
    storage.failRemove.add(HISTORY_STORAGE_KEY);
    assert.deepEqual(clearHistory([], storage), { ok: true });
    assert.deepEqual(readOk(storage), []);
    assert.equal(recordFinishedJob(job(1), null, 1, storage), "suppressed");
    assert.equal(recordFinishedJob(job(3), null, 2, storage), "recorded");
    assert.deepEqual(JSON.parse(storage.map.get(HISTORY_STORAGE_KEY) ?? "[]").map((i: HistoryItem) => i.jobId), [id(3)]);
  });

  it("reports failure when storage is missing or refuses access", () => {
    assert.deepEqual(clearHistory([], null), { ok: false });
    const blocked = new TestStorage();
    blocked.failGet = true;
    assert.deepEqual(clearHistory([id(1)], blocked), { ok: false });
  });
});

describe("the id lists stay bounded and survive damage element by element", () => {
  it("the removed list keeps the 200 newest keys", () => {
    const storage = new TestStorage();
    for (let n = 1; n <= 250; n += 1) removeHistoryItem(id(n), storage);
    const keys = keyList(storage, HISTORY_REMOVED_STORAGE_KEY);
    assert.equal(keys.length, HISTORY_KEY_LIST_LIMIT);
    assert.equal(keys[0], historyJobKey(id(250)));
    assert.equal(keys[199], historyJobKey(id(51)));
    assert.ok((storage.map.get(HISTORY_REMOVED_STORAGE_KEY) ?? "").length < 5_000);
  });

  it("the evicted list keeps the 200 newest keys and the history stays at eight", () => {
    const storage = new TestStorage();
    for (let n = 1; n <= 260; n += 1) assert.equal(recordFinishedJob(job(n), null, n, storage), "recorded");
    assert.equal(readOk(storage).length, 8);
    const keys = keyList(storage, HISTORY_EVICTED_STORAGE_KEY);
    assert.equal(keys.length, HISTORY_KEY_LIST_LIMIT);
    assert.equal(keys[0], historyJobKey(id(252)));
  });

  it("one malformed element never empties a list; the next write keeps every valid key", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1), entry(2), entry(3)]);
    storage.map.set(
      HISTORY_REMOVED_STORAGE_KEY,
      JSON.stringify({ v: 1, extra: true, keys: ["not-a-key", 7, null, historyJobKey(id(1)), "ABCDEF0123456789"] }),
    );
    assert.deepEqual(ids(readOk(storage)), [id(2), id(3)]);
    removeHistoryItem(id(2), storage);
    assert.deepEqual(keyList(storage, HISTORY_REMOVED_STORAGE_KEY), [historyJobKey(id(2)), historyJobKey(id(1))]);
    assert.equal(recordFinishedJob(job(1), null, 1, storage), "suppressed");
  });

  it("a list of another version is still honoured; an unreadable or oversized value reads as empty", () => {
    const storage = new TestStorage();
    storeItems(storage, [entry(1)]);
    storage.map.set(HISTORY_REMOVED_STORAGE_KEY, JSON.stringify({ v: 2, keys: [historyJobKey(id(1))] }));
    assert.deepEqual(readOk(storage), []);
    // The oversized value names id(1)'s own key: were it honoured, id(1) would be hidden.
    const oversized = JSON.stringify({ v: 1, keys: [historyJobKey(id(1))], pad: "x".repeat(17_000) });
    for (const raw of ["{", "[]", "null", JSON.stringify({ v: 1, keys: "x" }), oversized]) {
      storage.map.set(HISTORY_REMOVED_STORAGE_KEY, raw);
      assert.deepEqual(ids(readOk(storage)), [id(1)], raw.slice(0, 20));
    }
  });
});

describe("storage events that change what the page shows", () => {
  const local = new TestStorage();
  const session = new TestStorage();
  it("a change to the entries or the removed list, or a clear(), in this site's localStorage", () => {
    assert.equal(isHistoryStorageEvent({ key: HISTORY_STORAGE_KEY, storageArea: local }, local), true);
    assert.equal(isHistoryStorageEvent({ key: HISTORY_REMOVED_STORAGE_KEY, storageArea: local }, local), true);
    assert.equal(isHistoryStorageEvent({ key: null, storageArea: local }, local), true);
  });
  it("not the evicted list (it never changes what is shown), other keys, or sessionStorage", () => {
    assert.equal(isHistoryStorageEvent({ key: HISTORY_EVICTED_STORAGE_KEY, storageArea: local }, local), false);
    assert.equal(isHistoryStorageEvent({ key: "vf-theme", storageArea: local }, local), false);
    assert.equal(isHistoryStorageEvent({ key: HISTORY_STORAGE_KEY, storageArea: session }, local), false);
    assert.equal(isHistoryStorageEvent({ key: null, storageArea: session }, local), false);
    assert.equal(isHistoryStorageEvent({ key: HISTORY_STORAGE_KEY, storageArea: local }, null), false);
  });
});
