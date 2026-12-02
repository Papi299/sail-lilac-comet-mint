import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { HistoryItem, PolledJob } from "@/lib/client-api";
import {
  EMPTY_HISTORY,
  HISTORY_DB_NAME,
  HISTORY_LIMIT,
  HISTORY_RECORD_KEY,
  HISTORY_STORE_NAME,
  LEGACY_HISTORY_STORAGE_KEY,
  RETIRED_GENERATION_LIMIT,
  RETIRED_GENERATION_MS,
  applyHistoryMutation,
  clearHistory,
  deleteHistoryResidue,
  historyJobKey,
  isRetired,
  parseLegacyHistory,
  parseStoredHistory,
  recordFinishedJob,
  refreshHistory,
  removeHistoryItem,
  serializeStoredHistory,
  subscribeToHistoryChanges,
  type HistoryEnvironment,
  type HistoryMutation,
  type StoredHistory,
} from "@/lib/download-history";
import { historyEntryForJob } from "@/lib/downloader-state";
import { polledJob } from "@/lib/job-status-poll.fixtures";
import { FakeBroadcastHub, FakeIndexedDB, LoggedLocalStorage, quotaExceeded } from "@/lib/download-history.fixtures";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001B — the browser-local
 * history store: one IndexedDB record changed only inside readwrite
 * transactions. Covered here: the pure transitions, success reported only when
 * the details are really gone (B01, checked against the raw stored bytes),
 * changes from several tabs that overlap (B02, with every interleaving of their
 * start times and a model check of the commit order), fingerprint retention,
 * the older builds' localStorage key, and every storage failure.
 */

const id = (n: number) => n.toString(16).padStart(32, "0");
const job = (n: number, status: PolledJob["status"] = "ready"): PolledJob =>
  polledJob(status, { jobId: id(n), title: `Clip ${n}`, thumbnail: `https://img.example.com/${n}.jpg` });
const entry = (n: number, status: PolledJob["status"] = "ready"): HistoryItem =>
  historyEntryForJob(job(n, status), null, 1_700_000_000_000 + n);
const T0 = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;

/** One browser profile: one IndexedDB backend, one localStorage, one channel hub, one clock — and its tabs. */
class Browser {
  readonly idb = new FakeIndexedDB();
  readonly local = new LoggedLocalStorage();
  readonly hub = new FakeBroadcastHub();
  clock = T0;
  private readonly tabs = new Map<string, HistoryEnvironment>();

  tab(name = "A"): HistoryEnvironment {
    let env = this.tabs.get(name);
    if (!env) {
      env = {
        indexedDB: this.idb.tab(name),
        localStorage: this.local,
        BroadcastChannel: this.hub.constructorFor(name) as unknown as HistoryEnvironment["BroadcastChannel"],
        now: () => this.clock,
      };
      this.tabs.set(name, env);
    }
    return env;
  }

  /** The record exactly as committed (a clone), or undefined. */
  raw(): unknown {
    return this.idb.committed(HISTORY_DB_NAME, HISTORY_STORE_NAME, HISTORY_RECORD_KEY);
  }

  state(): StoredHistory {
    const state = parseStoredHistory(this.raw());
    assert.ok(state, "the record is readable");
    return state;
  }

  listed(): string[] {
    return this.state().items.map((item) => item.jobId);
  }

  /** Everything this browser stores for the site, as text: for "is it stored anywhere?" checks. */
  everything(): string {
    return this.idb.dump() + JSON.stringify([...this.local.map]);
  }

  seedLegacy(items: unknown) {
    this.local.map.set(LEGACY_HISTORY_STORAGE_KEY, JSON.stringify(items));
  }

  /** Writes the record directly, as a finished transaction would have. */
  seed(state: StoredHistory) {
    this.idb.seed(HISTORY_DB_NAME, HISTORY_STORE_NAME, HISTORY_RECORD_KEY, serializeStoredHistory(state));
  }
}

/** Seeds the history through the store itself, from a tab of its own (so commit orders name only the tabs under test). */
async function recordN(browser: Browser, ns: number[], tab = "setup") {
  for (const n of ns) {
    const outcome = await recordFinishedJob(job(n), null, 1_700_000_000_000 + n, browser.tab(tab));
    assert.equal(outcome.kind, "recorded", `job ${n} recorded`);
  }
}

/** No trace of the job's details — id, title, thumbnail — in IndexedDB or localStorage (all the store can reach). */
function assertDetailsGone(browser: Browser, n: number) {
  const everything = browser.everything();
  assert.ok(!everything.includes(id(n)), `job ${n}'s id is in neither IndexedDB nor localStorage`);
  assert.ok(!everything.includes(`"Clip ${n}"`), `job ${n}'s title is in neither IndexedDB nor localStorage`);
  assert.ok(!everything.includes(`https://img.example.com/${n}.jpg`), `job ${n}'s thumbnail is in neither IndexedDB nor localStorage`);
}

const state = (items: HistoryItem[], retired: string[] = [], retiredEarlier: string[] = [], since: number | null = null) =>
  ({ items, retired, retiredEarlier, retiredSince: since }) satisfies StoredHistory;

describe("fingerprints", () => {
  it("64-bit FNV-1a, 16 lowercase hex digits, zero-padded", () => {
    assert.equal(historyJobKey(""), "cbf29ce484222325");
    assert.equal(historyJobKey("a"), "af63dc4c8601ec8c");
    assert.equal(historyJobKey("foobar"), "85944171f73967e8");
    assert.equal(historyJobKey("ae770918faa8738c8bd8eea248779b62"), "08cfa8eadd28dd2a");
  });
});

describe("transitions (pure)", () => {
  const apply = (s: StoredHistory, m: HistoryMutation, legacy: HistoryItem[] = [], now = T0) =>
    applyHistoryMutation(s, legacy, m, now);

  it("records a new job at the top, once", () => {
    const first = apply(state([entry(1)]), { kind: "record", entry: entry(2) });
    assert.equal(first.decision, "recorded");
    assert.deepEqual(first.next.items.map((i) => i.jobId), [id(2), id(1)]);
    const again = apply(first.next, { kind: "record", entry: entry(2) });
    assert.equal(again.decision, "present");
    assert.equal(again.changed, false);
  });

  it("never records a retired job, from either generation", () => {
    for (const s of [state([], [historyJobKey(id(3))], [], T0), state([], [], [historyJobKey(id(3))], T0)]) {
      const result = apply(s, { kind: "record", entry: entry(3) });
      assert.equal(result.decision, "suppressed");
      assert.equal(result.changed, false);
    }
  });

  it("the limit pushes the oldest out and retires it", () => {
    const eight = state(Array.from({ length: HISTORY_LIMIT }, (_, i) => entry(HISTORY_LIMIT - i)));
    const result = apply(eight, { kind: "record", entry: entry(99) });
    assert.equal(result.next.items.length, HISTORY_LIMIT);
    assert.equal(result.next.items[0].jobId, id(99));
    assert.ok(!result.next.items.some((i) => i.jobId === id(1)));
    assert.deepEqual(result.next.retired, [historyJobKey(id(1))]);
    assert.equal(result.next.retiredSince, T0);
  });

  it("remove deletes the entry and retires its job in the same new record", () => {
    const result = apply(state([entry(1), entry(2)]), { kind: "remove", jobId: id(1) });
    assert.deepEqual(result.next.items.map((i) => i.jobId), [id(2)]);
    assert.deepEqual(result.next.retired, [historyJobKey(id(1))]);
    assert.ok(!JSON.stringify(serializeStoredHistory(result.next)).includes(id(1)));
  });

  it("removing an entry already gone still retires it; twice changes nothing", () => {
    const once = apply(state([entry(2)]), { kind: "remove", jobId: id(1) });
    assert.equal(once.changed, true);
    assert.deepEqual(once.next.retired, [historyJobKey(id(1))]);
    assert.equal(apply(once.next, { kind: "remove", jobId: id(1) }).changed, false);
  });

  it("clear empties the list and retires every stored and shown job", () => {
    const result = apply(state([entry(1), entry(2)]), { kind: "clear", shownJobIds: [id(2), id(3)] });
    assert.deepEqual(result.next.items, []);
    assert.deepEqual(new Set(result.next.retired), new Set([1, 2, 3].map((n) => historyJobKey(id(n)))));
    assert.equal(apply(state([]), { kind: "clear", shownJobIds: [] }).changed, false);
  });

  it("retired lists hold fingerprints only", () => {
    const result = apply(state([entry(1), entry(2)]), { kind: "clear", shownJobIds: [] });
    for (const key of [...result.next.retired, ...result.next.retiredEarlier]) assert.match(key, /^[0-9a-f]{16}$/);
  });

  it("import: older builds' entries join by completion time, listed and retired jobs excepted, limit applied", () => {
    const current = state([entry(10), entry(4)], [historyJobKey(id(7))], [], T0);
    const legacy = [entry(7), entry(6), entry(4), entry(2)];
    const result = apply(current, { kind: "sync" }, legacy);
    assert.deepEqual(result.next.items.map((i) => i.jobId), [id(10), id(6), id(4), id(2)]);
    const many = Array.from({ length: 12 }, (_, i) => entry(100 - i));
    const capped = apply(EMPTY_HISTORY, { kind: "sync" }, many);
    assert.equal(capped.next.items.length, HISTORY_LIMIT);
    assert.deepEqual(new Set(capped.next.retired), new Set([92, 91, 90, 89].map((n) => historyJobKey(id(n)))));
  });

  it("a generation 24 h old (browser clock) becomes the earlier one; the one before is dropped", () => {
    assert.equal(RETIRED_GENERATION_MS, 24 * HOUR, "24 hours: 24 times the hour in which a tab can still be told that a retired job ended");
    const s = state([], [historyJobKey(id(2))], [historyJobKey(id(1))], T0);
    const early = apply(s, { kind: "sync" }, [], T0 + RETIRED_GENERATION_MS - 1);
    assert.equal(early.changed, false);
    const rotated = apply(s, { kind: "sync" }, [], T0 + RETIRED_GENERATION_MS);
    assert.deepEqual(rotated.next.retired, []);
    assert.deepEqual(rotated.next.retiredEarlier, [historyJobKey(id(2))]);
    assert.equal(rotated.next.retiredSince, T0 + RETIRED_GENERATION_MS);
  });

  it("a clock that went back merges both generations into one starting then: nothing is dropped beyond the count limit, and that clock runs the rest (review 3)", () => {
    const s = state([], [historyJobKey(id(2))], [historyJobKey(id(1))], T0);
    const back = apply(s, { kind: "sync" }, [], T0 - 10 * RETIRED_GENERATION_MS);
    assert.deepEqual(back.next.retired, [historyJobKey(id(2)), historyJobKey(id(1))], "one generation, newest first");
    assert.deepEqual(back.next.retiredEarlier, []);
    assert.equal(back.next.retiredSince, T0 - 10 * RETIRED_GENERATION_MS);
    const almost = apply(back.next, { kind: "sync" }, [], T0 - 9 * RETIRED_GENERATION_MS - 1);
    assert.equal(almost.changed, false, "not yet 24 h by that clock: nothing moves");
    const once = apply(back.next, { kind: "sync" }, [], T0 - 9 * RETIRED_GENERATION_MS);
    assert.deepEqual(once.next.retiredEarlier, [historyJobKey(id(2)), historyJobKey(id(1))], "24 h later: the earlier generation");
    const twice = apply(once.next, { kind: "sync" }, [], T0 - 8 * RETIRED_GENERATION_MS);
    assert.ok(!isRetired(twice.next, id(1)) && !isRetired(twice.next, id(2)), "48 h later: dropped, not kept until the clock is back at T0");
    const restarted = apply(state([], [historyJobKey(id(2))], [], null), { kind: "sync" }, [], T0 + 5);
    assert.equal(restarted.next.retiredSince, T0 + 5, "an unreadable start begins counting now");
    assert.deepEqual(restarted.next.retired, [historyJobKey(id(2))]);
  });

  it("a clock set back after a rotation and then corrected does not drop the earlier generation early (review 2)", () => {
    // Rotation at T0 moved job 1's fingerprint into the earlier generation.
    let s = state([], [], [historyJobKey(id(1))], T0);
    s = apply(s, { kind: "remove", jobId: id(2) }, [], T0 - 3 * RETIRED_GENERATION_MS).next; // the clock is set back 3 days
    s = apply(s, { kind: "sync" }, [], T0 + HOUR).next; // and corrected, one hour after the rotation
    assert.ok(isRetired(s, id(1)) && isRetired(s, id(2)), "both kept after the correction");
    s = apply(s, { kind: "sync" }, [], T0 + RETIRED_GENERATION_MS).next;
    assert.ok(isRetired(s, id(1)) && isRetired(s, id(2)), "24 h after job 1's rotation: both still kept");
    s = apply(s, { kind: "sync" }, [], T0 + HOUR + RETIRED_GENERATION_MS).next;
    assert.ok(!isRetired(s, id(1)) && !isRetired(s, id(2)), "dropped 24 h (by the clock) after the correction's rotation");
  });

  it(`merging keeps the newest ${RETIRED_GENERATION_LIMIT}: a fingerprint goes only with that many newer ones (review 3)`, () => {
    for (const newer of [RETIRED_GENERATION_LIMIT - 1, RETIRED_GENERATION_LIMIT]) {
      // Job 1 is in the earlier generation, with 10 newer there; the rest of the newer ones are in the current one.
      const earlier = [...Array.from({ length: 10 }, (_, i) => historyJobKey(id(100 + i))), historyJobKey(id(1))];
      const current = Array.from({ length: newer - 10 }, (_, i) => historyJobKey(id(10_000 + i)));
      const merged = apply(state([], current, earlier, T0), { kind: "sync" }, [], T0 - HOUR).next;
      assert.equal(isRetired(merged, id(1)), newer < RETIRED_GENERATION_LIMIT, `${newer} newer fingerprints`);
      assert.ok(merged.retired.length <= RETIRED_GENERATION_LIMIT);
    }
  });

  it("a fingerprint is dropped early only under the documented conditions, whatever the clock does (property, review 3)", () => {
    // Real time t and the browser clock c = t + offset are tracked apart. A fingerprint retired at real time r may
    // still matter until r + 1 h. Before then it may be gone only if RETIRED_GENERATION_LIMIT or more other
    // fingerprints were retired after it, or two changes made after it read browser times 24 h or more apart.
    const MIN = 60 * 1000;
    let seed = 20_261_201;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    let early = 0;
    for (let run = 0; run < 400; run += 1) {
      const targeted = run % 2 === 1;
      let s: StoredHistory = EMPTY_HISTORY;
      let t = T0;
      let offset = 0;
      let next = run * 1_000_000;
      let order = 0; // retirement order: a larger number is retired later
      const retired = new Map<string, { at: number; order: number; change: number }>();
      const clocks: number[] = []; // the browser time each change read, in order
      for (let step = 0; step < 70; step += 1) {
        const r = random();
        let mutation: HistoryMutation | null = null;
        let legacy: HistoryItem[] | null = [];
        if (r < 0.3) t += Math.floor(random() * (random() < (targeted ? 0.7 : 0.5) ? 40 * MIN : 25 * HOUR));
        else if (r < 0.4) offset -= Math.floor(targeted ? (20 + random() * 8) * HOUR : random() * 10 * RETIRED_GENERATION_MS);
        else if (r < 0.5) offset += Math.floor(targeted ? (20 + random() * 8) * HOUR : random() * 10 * RETIRED_GENERATION_MS);
        else if (r < 0.65)
          mutation = { kind: "remove", jobId: s.items.length > 0 && random() < 0.5 ? s.items[0].jobId : id((next += 1)) };
        else if (r < 0.8) mutation = { kind: "record", entry: historyEntryForJob(job((next += 1)), null, t + offset) };
        else if (r < 0.86) mutation = { kind: "clear", shownJobIds: [id((next += 1)), id((next += 1))] };
        else if (r < 0.96) mutation = { kind: "sync" };
        else {
          mutation = { kind: "sync" };
          legacy = null; // the older builds' key could not be read
        }
        if (mutation === null) continue;
        const now = t + offset;
        const before = new Set([...s.retired, ...s.retiredEarlier]);
        s = applyHistoryMutation(s, legacy, mutation, now).next;
        clocks.push(now);
        const kept = [...s.retired, ...s.retiredEarlier];
        // Newly retired keys, oldest first (each generation lists the newest first).
        for (const key of [...s.retired].reverse()) {
          if (!before.has(key)) retired.set(key, { at: t, order: (order += 1), change: clocks.length });
        }
        const keptSet = new Set(kept);
        for (const [key, info] of retired) {
          if (keptSet.has(key) || t - info.at >= HOUR) continue;
          // The largest c_j - c_i over two changes i < j made after it (all within the hour).
          let clockGain = 0;
          let lowest = Infinity;
          for (const c of clocks.slice(info.change)) {
            clockGain = Math.max(clockGain, c - lowest);
            lowest = Math.min(lowest, c);
          }
          const excused = order - info.order >= RETIRED_GENERATION_LIMIT || clockGain >= RETIRED_GENERATION_MS;
          assert.ok(excused, `run ${run}: a fingerprint retired ${(t - info.at) / MIN} min ago was dropped without cause`);
          early += 1;
          retired.delete(key);
        }
      }
    }
    assert.ok(early > 0, "the clock moves made early drops happen (each under a documented condition)");
  });

  it("removals only (60 a run, far below the count limit), the clock moving forward: every fingerprint is kept at least 24 h of browser time (property)", () => {
    let seed = 42;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let run = 0; run < 200; run += 1) {
      let s: StoredHistory = EMPTY_HISTORY;
      let now = T0;
      const retiredAt = new Map<string, number>();
      for (let step = 0; step < 60; step += 1) {
        now += Math.floor(random() * 12 * HOUR);
        const n = run * 1000 + step;
        s = apply(s, { kind: "remove", jobId: id(n) }, [], now).next;
        retiredAt.set(historyJobKey(id(n)), now);
        for (const [key, at] of retiredAt) {
          const kept = s.retired.includes(key) || s.retiredEarlier.includes(key);
          if (now - at < RETIRED_GENERATION_MS) assert.ok(kept, `kept while younger than 24 h (run ${run})`);
          if (now - at >= 3 * RETIRED_GENERATION_MS) assert.ok(!kept, `dropped once 48 h past its generation (run ${run})`);
        }
      }
    }
  });

  it("fingerprints a rotation keeps for an older copy count as placed after the ones it moves on (review 4)", () => {
    const MIN = 60 * 1000;
    for (const others of [RETIRED_GENERATION_LIMIT - 9, RETIRED_GENERATION_LIMIT - 8]) {
      // Eight removed jobs whose details an older copy keeps, in the earlier generation; the current one began at T0.
      const held = Array.from({ length: 8 }, (_, i) => entry(200 + i));
      let s = state([], [], held.map((item) => historyJobKey(item.jobId)), T0);
      s = apply(s, { kind: "remove", jobId: id(1) }, held, T0 + RETIRED_GENERATION_MS - MIN).next; // F, a minute before rotating
      s = apply(s, { kind: "sync" }, held, T0 + RETIRED_GENERATION_MS).next; // the rotation keeps the eight: placed after F
      assert.deepEqual(s.retiredEarlier, [historyJobKey(id(1))]);
      const shown = Array.from({ length: others }, (_, i) => id(10_000 + i));
      s = apply(s, { kind: "clear", shownJobIds: shown }, held, T0 + RETIRED_GENERATION_MS + MIN).next;
      s = apply(s, { kind: "sync" }, held, T0 + RETIRED_GENERATION_MS - 60 * MIN).next; // the clock goes back: a merge
      const placedAfter = others + held.length;
      assert.equal(isRetired(s, id(1)), placedAfter < RETIRED_GENERATION_LIMIT, `${placedAfter} placed after F, 3 minutes after it`);
    }
  });

  it("fingerprints a merge keeps for an older copy also count as placed after the ones it moves on (review 5)", () => {
    const MIN = 60 * 1000;
    for (const withHeldCopy of [false, true]) {
      const legacy = withHeldCopy ? [entry(300)] : []; // L, whose details an older copy holds (or not)
      const since = T0 - RETIRED_GENERATION_MS + MIN;
      let s = apply(EMPTY_HISTORY, { kind: "remove", jobId: id(300) }, legacy, since).next; // L, in a generation begun then
      s = apply(s, { kind: "remove", jobId: id(1) }, legacy, T0).next; // F
      s = apply(s, { kind: "sync" }, legacy, T0 + MIN).next; // a rotation: the earlier generation is [F, L]
      assert.deepEqual(s.retiredEarlier, [historyJobKey(id(1)), historyJobKey(id(300))]);
      const shown = Array.from({ length: RETIRED_GENERATION_LIMIT - 1 }, (_, i) => id(10_000 + i));
      s = apply(s, { kind: "clear", shownJobIds: shown }, legacy, T0 + 2 * MIN).next;
      s = apply(s, { kind: "sync" }, legacy, T0 - 30 * MIN).next; // the clock goes back: a merge
      // 4,999 retired after F; with the older copy, the merge keeps L too, placed after F: 5,000, and F goes.
      assert.equal(isRetired(s, id(1)), !withHeldCopy, withHeldCopy ? "F goes: L was placed after it" : "F stays: 4,999 placed after it");
      if (withHeldCopy) assert.ok(isRetired(s, id(300)), "L is kept for the older copy");
    }
  });

  it("the count limit applies to a job whose details an older copy holds: pushed out, it is imported from that copy again (listed here: nothing newer is listed) (review 4)", () => {
    let s = apply(state([entry(1)]), { kind: "remove", jobId: id(1) }, [entry(1)]).next;
    assert.ok(isRetired(s, id(1)));
    const shown = Array.from({ length: RETIRED_GENERATION_LIMIT }, (_, i) => id(10_000 + i));
    s = apply(s, { kind: "clear", shownJobIds: shown }, [entry(1)]).next;
    assert.ok(!isRetired(s, id(1)), "pushed out by 5,000 newer ones");
    const again = apply(s, { kind: "sync" }, [entry(1)]).next;
    assert.deepEqual(again.items.map((item) => item.jobId), [id(1)], "documented limit: the older copy brings it back");
  });

  it("a job whose details an older build still holds stays retired across any number of rotations", () => {
    let s = apply(EMPTY_HISTORY, { kind: "remove", jobId: id(1) }, [], T0).next;
    const leftover = [entry(1)];
    for (let day = 1; day <= 5; day += 1) {
      s = apply(s, { kind: "sync" }, leftover, T0 + day * RETIRED_GENERATION_MS).next;
      assert.ok(isRetired(s, id(1)), `still retired on day ${day}`);
      assert.deepEqual(s.items, [], `not imported again (day ${day})`);
    }
    const gone = apply(s, { kind: "sync" }, [], T0 + 8 * RETIRED_GENERATION_MS).next;
    const goneLater = apply(gone, { kind: "sync" }, [], T0 + 9 * RETIRED_GENERATION_MS).next;
    assert.ok(!isRetired(goneLater, id(1)), "dropped once the details are gone and two generations have passed");
  });

  it("while the older builds' key cannot be read, nothing is imported and no fingerprint rotates away (pure)", () => {
    const s = state([entry(2)], [historyJobKey(id(9))], [historyJobKey(id(1))], T0);
    const result = applyHistoryMutation(s, null, { kind: "record", entry: entry(3) }, T0 + 5 * RETIRED_GENERATION_MS);
    assert.equal(result.decision, "recorded");
    assert.deepEqual(result.next.retiredEarlier, [historyJobKey(id(1))], "not rotated away");
    assert.deepEqual(result.next.retired, [historyJobKey(id(9))]);
  });

  it(`each generation keeps at most ${RETIRED_GENERATION_LIMIT} fingerprints, newest first`, () => {
    let s: StoredHistory = EMPTY_HISTORY;
    const shown = Array.from({ length: RETIRED_GENERATION_LIMIT + 10 }, (_, i) => id(i + 1));
    s = apply(s, { kind: "clear", shownJobIds: shown }).next;
    assert.equal(s.retired.length, RETIRED_GENERATION_LIMIT);
    s = apply(s, { kind: "remove", jobId: id(999_999) }).next;
    assert.equal(s.retired[0], historyJobKey(id(999_999)));
    assert.equal(s.retired.length, RETIRED_GENERATION_LIMIT);
  });

  it("parse: element by element; a record of another format is not read", () => {
    const parsed = parseStoredHistory({
      format: 1,
      items: [null, { jobId: id(1), status: "ready", title: { x: 1 } }, { jobId: "", status: "ready" }, entry(2), entry(2)],
      retired: ["zz", historyJobKey(id(5)), 5, historyJobKey(id(5))],
      retiredEarlier: "nope",
      retiredSince: "yesterday",
    });
    assert.ok(parsed);
    assert.deepEqual(parsed.items.map((i) => [i.jobId, i.title]), [[id(1), "Video"], [id(2), "Clip 2"]]);
    assert.deepEqual(parsed.retired, [historyJobKey(id(5))]);
    assert.deepEqual(parsed.retiredEarlier, []);
    assert.equal(parsed.retiredSince, null);
    assert.equal(parseStoredHistory(undefined), EMPTY_HISTORY);
    assert.equal(parseStoredHistory({ format: 2, items: [] }), null);
    assert.equal(parseStoredHistory("garbage"), null);
    assert.deepEqual(parseLegacyHistory("{not json"), []);
    assert.deepEqual(parseLegacyHistory(JSON.stringify({ items: [] })), []);
  });
});

describe("the store, one tab", () => {
  it("reads nothing at first, records once, removes, clears — all durable readwrite transactions", async () => {
    const browser = new Browser();
    const tab = browser.tab();
    assert.deepEqual(await refreshHistory(tab), { kind: "ok", view: { items: [], residue: false } });
    await recordN(browser, [1, 2]);
    assert.equal((await recordFinishedJob(job(2), null, 5, tab)).kind, "present");
    assert.deepEqual(browser.listed(), [id(2), id(1)]);
    const removed = await removeHistoryItem(id(2), tab);
    assert.equal(removed.kind, "done");
    assert.deepEqual(removed.kind === "done" ? removed.view.items.map((i) => i.jobId) : null, [id(1)]);
    assertDetailsGone(browser, 2);
    assert.ok(isRetired(browser.state(), id(2)));
    assert.equal((await recordFinishedJob(job(2), null, 6, tab)).kind, "suppressed", "a removed job is suppressed while its fingerprint is kept");
    const cleared = await clearHistory([id(1)], tab);
    assert.equal(cleared.kind, "done");
    assertDetailsGone(browser, 1);
    assert.deepEqual(browser.listed(), []);
    const writes = browser.idb.log.filter((line) => line.startsWith("begin") && line.includes("readwrite"));
    assert.ok(writes.length > 0 && writes.every((line) => line.includes(" strict ")), "every change asks for strict durability");
  });

  it("touches no other key and never calls localStorage.clear(); it writes no localStorage key but the older one", async () => {
    const browser = new Browser();
    browser.local.map.set("videofetch:theme", "dark");
    browser.local.map.set("other-app", "x");
    browser.seedLegacy([entry(1)]);
    const tab = browser.tab();
    await refreshHistory(tab);
    await recordN(browser, [2]);
    await removeHistoryItem(id(1), tab);
    await clearHistory([], tab);
    assert.equal(browser.local.map.get("videofetch:theme"), "dark");
    assert.equal(browser.local.map.get("other-app"), "x");
    assert.equal(browser.local.clears, 0);
    assert.deepEqual(
      browser.local.writes.filter((w) => !w.endsWith(LEGACY_HISTORY_STORAGE_KEY)),
      [],
      "no localStorage key but the older builds' one is written",
    );
  });
});

describe("B01: a change is reported done only when the details are gone", () => {
  it("a failing write changes nothing and is reported as failed — the details stay, listed", async () => {
    const browser = new Browser();
    await recordN(browser, [1]);
    const before = browser.idb.dump();
    browser.idb.hooks.put = () => quotaExceeded();
    assert.deepEqual(await removeHistoryItem(id(1), browser.tab()), { kind: "failed" });
    assert.deepEqual(await clearHistory([id(1)], browser.tab()), { kind: "failed" });
    assert.equal(browser.idb.dump(), before, "the stored record is byte-identical");
    assert.deepEqual(browser.listed(), [id(1)]);
    browser.idb.hooks.put = undefined;
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "done", "the same control works once storage does");
    assertDetailsGone(browser, 1);
  });

  it("a commit the browser fails is a failure, not a success", async () => {
    const browser = new Browser();
    await recordN(browser, [1]);
    browser.idb.hooks.commit = () => quotaExceeded();
    assert.deepEqual(await removeHistoryItem(id(1), browser.tab()), { kind: "failed" });
    assert.deepEqual(browser.listed(), [id(1)]);
    assert.ok(!isRetired(browser.state(), id(1)), "not even the fingerprint was written");
  });

  it("IndexedDB missing or refusing to open: nothing is written anywhere, everything reports failure", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1)]);
    const before = browser.everything();
    const none: HistoryEnvironment = { ...browser.tab(), indexedDB: null };
    assert.deepEqual(await refreshHistory(none), { kind: "unavailable" });
    assert.deepEqual(await recordFinishedJob(job(2), null, 1, none), { kind: "failed" });
    assert.deepEqual(await removeHistoryItem(id(1), none), { kind: "failed" });
    assert.deepEqual(await clearHistory([id(1)], none), { kind: "failed" });
    browser.idb.hooks.open = () => new DOMException("blocked", "UnknownError");
    assert.deepEqual(await refreshHistory(browser.tab()), { kind: "unavailable" });
    assert.deepEqual(await removeHistoryItem(id(1), browser.tab()), { kind: "failed" });
    assert.equal(browser.everything(), before, "the older builds' copy is left exactly as it was");
    browser.idb.hooks.open = undefined;
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "done", "the next change opens it again");
    assertDetailsGone(browser, 1);
  });

  it("an older build's copy that cannot be deleted makes the change 'incomplete' — after a reload too — until deleted", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1), entry(2)]);
    browser.local.failRemove = true;
    const tab = browser.tab();
    const removed = await removeHistoryItem(id(1), tab);
    assert.equal(removed.kind, "incomplete");
    assert.equal(removed.kind === "incomplete" && removed.view.residue, true);
    assert.deepEqual(browser.listed(), [id(2)], "the entry has left the list");
    assert.ok(isRetired(browser.state(), id(1)));
    const reloaded = await refreshHistory(browser.tab("after-reload"));
    assert.equal(reloaded.kind === "ok" && reloaded.view.residue, true, "a reload still says details are left");
    assert.equal((await deleteHistoryResidue(tab)).kind, "incomplete", "still failing: still not done");
    browser.local.failRemove = false;
    assert.equal((await deleteHistoryResidue(tab)).kind, "done");
    assertDetailsGone(browser, 1);
    const after = await refreshHistory(browser.tab("after-reload"));
    assert.deepEqual(after.kind === "ok" ? after.view : null, { items: [entry(2)], residue: false });
  });

  it("clear with an undeletable older copy is 'incomplete'; the list is empty and the job is suppressed while its fingerprint is kept", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1)]);
    browser.local.failRemove = true;
    const cleared = await clearHistory([], browser.tab());
    assert.equal(cleared.kind, "incomplete");
    assert.deepEqual(browser.listed(), []);
    assert.equal((await recordFinishedJob(job(1), null, 1, browser.tab("B"))).kind, "suppressed");
  });

  it("while localStorage refuses reads, Remove, Clear and 'Delete leftover details' change nothing and report failure", async () => {
    const browser = new Browser();
    await recordN(browser, [1, 2]);
    browser.seedLegacy([entry(1)]);
    const before = browser.idb.dump();
    browser.local.failGet = true;
    assert.deepEqual(await removeHistoryItem(id(1), browser.tab()), { kind: "failed" });
    assert.deepEqual(await clearHistory([], browser.tab()), { kind: "failed" });
    assert.deepEqual(await deleteHistoryResidue(browser.tab()), { kind: "failed" });
    assert.equal(browser.idb.dump(), before, "nothing committed");
    assert.equal((await recordFinishedJob(job(3), null, 3, browser.tab())).kind, "recorded", "recording does not delete: it goes on");
    browser.local.failGet = false;
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "done", "once readable, the older copy is checked and deleted");
    assertDetailsGone(browser, 1);
  });

  it("while localStorage refuses reads, the list is read and recorded, nothing rotates away, and residue is unknown (review 3)", async () => {
    const browser = new Browser();
    browser.seed(state([entry(2)], [historyJobKey(id(9))], [historyJobKey(id(1))], T0));
    browser.clock = T0 + 5 * RETIRED_GENERATION_MS;
    browser.local.failGet = true;
    const recorded = await recordFinishedJob(job(3), null, 1_700_000_000_000 + 3, browser.tab());
    assert.equal(recorded.kind, "recorded");
    assert.equal(recorded.kind === "recorded" && recorded.view.residue, null, "a record cannot tell whether details are left");
    assert.ok(isRetired(browser.state(), id(1)) && isRetired(browser.state(), id(9)), "no generation dropped while unread");
    assert.deepEqual(
      await refreshHistory(browser.tab("after-reload")),
      { kind: "ok", view: { items: [entry(3), entry(2)], residue: null } },
      "a reload shows the stored list; whether details are left cannot be told",
    );
  });

  it("an import whose older-copy check fails after the commit reports residue as unknown, never as none (review 3)", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1)]);
    browser.idb.hooks.commit = () => {
      browser.local.failGet = true; // readable inside the transaction, refused right after it
      return null;
    };
    const read = await refreshHistory(browser.tab());
    browser.idb.hooks.commit = undefined;
    assert.deepEqual(read, { kind: "ok", view: { items: [entry(1)], residue: null } });
    browser.local.failGet = false;
    browser.idb.hooks.commit = () => {
      browser.local.failGet = true;
      return null;
    };
    const recorded = await recordFinishedJob(job(2), null, 2, browser.tab());
    browser.idb.hooks.commit = undefined;
    assert.equal(recorded.kind === "recorded" && recorded.view.residue, null, "the same for a record");
  });

  it("a deletion whose older-copy check fails after the commit is 'incomplete' and keeps the notice", async () => {
    const browser = new Browser();
    await recordN(browser, [1, 2]);
    browser.idb.hooks.commit = () => {
      browser.local.failGet = true; // readable inside the transaction, refused right after it
      return null;
    };
    const removed = await removeHistoryItem(id(1), browser.tab());
    browser.idb.hooks.commit = undefined;
    assert.equal(removed.kind, "incomplete");
    assert.equal(removed.kind === "incomplete" && removed.view.residue, true, "the retry stays offered until a read can tell");
    assert.deepEqual(browser.listed(), [id(2)]);
    for (const run of [() => clearHistory([], browser.tab()), () => deleteHistoryResidue(browser.tab())]) {
      browser.local.failGet = false;
      browser.idb.hooks.commit = () => {
        browser.local.failGet = true;
        return null;
      };
      const outcome = await run();
      browser.idb.hooks.commit = undefined;
      assert.equal(outcome.kind, "incomplete", "Clear and Delete leftover details: unchecked is never done");
      assert.equal(outcome.kind === "incomplete" && outcome.view.residue, true);
    }
  });

  it("a record that pushes out an entry the older copy holds, when reads are refused right after: left over, not unknown (review 4)", async () => {
    const browser = new Browser();
    browser.seed(state([11, 12, 13, 14, 15, 16, 17].map((n) => entry(n))));
    browser.seedLegacy([entry(1)]); // completed before the listed ones: imported last, then pushed out by the record
    browser.idb.hooks.commit = () => {
      browser.local.failGet = true; // read inside the transaction, refused right after it
      return null;
    };
    const recorded = await recordFinishedJob(job(20), null, 1_700_000_000_000 + 20, browser.tab());
    browser.idb.hooks.commit = undefined;
    assert.equal(recorded.kind, "recorded");
    assert.ok(isRetired(browser.state(), id(1)), "pushed out, so retired");
    assert.ok(browser.local.map.get(LEGACY_HISTORY_STORAGE_KEY)?.includes('"Clip 1"'), "its details are still in the older copy");
    assert.equal(recorded.kind === "recorded" && recorded.view.residue, true, "the transaction read them and nothing deleted them");
  });

  it("the same through a refresh that imports: left over, not unknown (review 4)", async () => {
    const browser = new Browser();
    browser.seed(state([11, 12, 13, 14, 15, 16, 17, 18].map((n) => entry(n))));
    browser.seedLegacy([entry(1)]);
    browser.idb.hooks.commit = () => {
      browser.local.failGet = true;
      return null;
    };
    const read = await refreshHistory(browser.tab());
    browser.idb.hooks.commit = undefined;
    assert.equal(read.kind === "ok" && read.view.residue, true);
  });

  it("a clean-up that read the key back as deleted is a check, even when the read after it is refused (review 4)", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1), entry(2)]);
    browser.local.failRemove = true;
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "incomplete");
    browser.local.failRemove = false;
    browser.local.readsLeft = 3; // the transaction's read, the clean-up's read and its read-back; the final read is refused
    const deleted = await deleteHistoryResidue(browser.tab());
    browser.local.readsLeft = null;
    browser.local.failGet = false;
    assert.deepEqual(deleted.kind === "done" ? deleted.view.residue : deleted, false, "done: the clean-up read the key back as absent");
    assertDetailsGone(browser, 1);
  });

  it("a deletion that returned but could not be read back is not known either way (review 4)", async () => {
    const browser = new Browser();
    browser.seed(state([11, 12, 13, 14, 15, 16, 17].map((n) => entry(n))));
    browser.seedLegacy([entry(1)]);
    browser.local.readsLeft = 2; // the transaction's read and the clean-up's first read; reading back is refused
    const recorded = await recordFinishedJob(job(20), null, 1_700_000_000_000 + 20, browser.tab());
    browser.local.readsLeft = null;
    browser.local.failGet = false;
    assert.equal(recorded.kind === "recorded" && recorded.view.residue, null, "a record: unknown (the deletion may have worked)");
    assert.equal(browser.local.map.has(LEGACY_HISTORY_STORAGE_KEY), false, "it did, in fact");
    browser.seedLegacy([entry(1)]);
    browser.local.readsLeft = 2;
    const deleted = await deleteHistoryResidue(browser.tab());
    browser.local.readsLeft = null;
    browser.local.failGet = false;
    assert.equal(deleted.kind, "incomplete", "a deletion that cannot be read back is never 'done'");
    assert.equal(deleted.kind === "incomplete" && deleted.view.residue, true);
  });

  it("a second import round that cannot read the key keeps what the first clean-up read: left over, not unknown (review 5)", async () => {
    for (const via of ["record", "refresh"] as const) {
      const browser = new Browser();
      // Seven listed: the record pushes the older copy's entry out; eight: the import itself does.
      const listed = via === "record" ? [11, 12, 13, 14, 15, 16, 17] : [11, 12, 13, 14, 15, 16, 17, 18];
      browser.seed(state(listed.map((n) => entry(n))));
      browser.seedLegacy([entry(1)]);
      let commits = 0;
      browser.idb.hooks.commit = () => {
        commits += 1;
        if (commits === 1) {
          browser.seedLegacy([entry(30), entry(1)]); // an older tab writes meanwhile: the clean-up sees it changed
          browser.local.readsLeft = 1; // the clean-up's read succeeds; from the second round on, reads are refused
        }
        return null;
      };
      const view =
        via === "record"
          ? await recordFinishedJob(job(20), null, 1_700_000_000_000 + 20, browser.tab()).then((r) => (r.kind === "failed" ? null : r.view))
          : await refreshHistory(browser.tab()).then((r) => (r.kind === "ok" ? r.view : null));
      browser.idb.hooks.commit = undefined;
      browser.local.readsLeft = null;
      browser.local.failGet = false;
      assert.ok(commits >= 2, `${via}: a second round ran`);
      assert.ok(isRetired(browser.state(), id(1)));
      assert.ok(browser.local.map.get(LEGACY_HISTORY_STORAGE_KEY)?.includes('"Clip 1"'), `${via}: its details are still stored`);
      assert.equal(view?.residue, true, `${via}: the clean-up read them after the commit, and nothing deleted them`);
    }
  });

  it("a clean-up whose deletion throws, then a refused final read: incomplete, never done (review 5)", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1), entry(2)]);
    browser.local.failRemove = true;
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "incomplete");
    browser.local.readsLeft = 2; // the transaction's read and the clean-up's read; the final read is refused
    const deleted = await deleteHistoryResidue(browser.tab());
    browser.local.readsLeft = null;
    browser.local.failGet = false;
    browser.local.failRemove = false;
    assert.equal(deleted.kind, "incomplete", "never 'done' while the details are there");
    assert.equal(deleted.kind === "incomplete" && deleted.view.residue, true);
    assert.ok(browser.local.map.get(LEGACY_HISTORY_STORAGE_KEY)?.includes('"Clip 1"'));
  });

  it("removing a job the older copy does not hold, when the clean-up's deletion throws and the final read is refused: done (review 6)", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1), entry(3)]);
    browser.local.failRemove = true;
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "incomplete", "job 1's details stay in the older copy");
    assert.equal((await recordFinishedJob(job(4), null, 1_700_000_000_004, browser.tab())).kind, "recorded");
    browser.local.readsLeft = 2; // the transaction's read and the clean-up's read; the final read is refused
    const removed = await removeHistoryItem(id(4), browser.tab());
    browser.local.readsLeft = null;
    browser.local.failGet = false;
    browser.local.failRemove = false;
    assert.equal(removed.kind, "done", "the clean-up read the older copy after the commit: it does not hold job 4");
    assert.equal(removed.kind === "done" && removed.view.residue, true, "job 1's leftover details are still offered for deletion");
    assert.ok(!browser.everything().includes(id(4)));
  });

  it("a clean-up that reads back a newer value without removed jobs' details: done, from that read (review 5)", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1), entry(2)]);
    browser.local.failRemove = true;
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "incomplete");
    browser.local.failRemove = false;
    const local = browser.local as unknown as { removeItem: (key: string) => void };
    local.removeItem = (key: string) => {
      LoggedLocalStorage.prototype.removeItem.call(browser.local, key);
      browser.local.map.set(key, JSON.stringify([entry(30)])); // an older tab writes again before the read-back
    };
    browser.local.readsLeft = 3; // the transaction's read, the clean-up's read and its read-back; the final read is refused
    const deleted = await deleteHistoryResidue(browser.tab());
    delete (browser.local as unknown as { removeItem?: unknown }).removeItem;
    browser.local.readsLeft = null;
    browser.local.failGet = false;
    assert.deepEqual(deleted.kind === "done" ? deleted.view.residue : deleted, false, "the read-back holds no removed job's details");
    assertDetailsGone(browser, 1);
  });

  it("without localStorage there is no older copy to check: changes commit and report done", async () => {
    const browser = new Browser();
    const tab: HistoryEnvironment = { ...browser.tab(), localStorage: null };
    await recordFinishedJob(job(1), null, 1, tab);
    assert.equal((await removeHistoryItem(id(1), tab)).kind, "done");
    assertDetailsGone(browser, 1);
  });

  it("without localStorage no fingerprint rotates away (an older copy might be out of reach, not gone)", async () => {
    const browser = new Browser();
    browser.seed(state([], [historyJobKey(id(9))], [historyJobKey(id(1))], T0));
    browser.clock = T0 + 5 * RETIRED_GENERATION_MS;
    const tab: HistoryEnvironment = { ...browser.tab(), localStorage: null };
    assert.equal((await recordFinishedJob(job(3), null, 3, tab)).kind, "recorded");
    assert.ok(isRetired(browser.state(), id(1)) && isRetired(browser.state(), id(9)));
  });

  it("a record written by a newer build is neither shown nor overwritten", async () => {
    const browser = new Browser();
    const newer = { format: 2, entries: ["opaque"] };
    browser.idb.seed(HISTORY_DB_NAME, HISTORY_STORE_NAME, HISTORY_RECORD_KEY, newer);
    assert.deepEqual(await refreshHistory(browser.tab()), { kind: "unavailable" });
    assert.deepEqual(await recordFinishedJob(job(1), null, 1, browser.tab()), { kind: "failed" });
    assert.deepEqual(await removeHistoryItem(id(1), browser.tab()), { kind: "failed" });
    assert.deepEqual(browser.raw(), newer);
  });
});

/** Starts `b` after `offset` steps of `a` (backend held), then lets everything finish. */
async function interleave<A, B>(browser: Browser, offset: number, a: () => Promise<A>, b: () => Promise<B>) {
  browser.idb.hold();
  const first = a();
  for (let i = 0; i < offset; i += 1) await browser.idb.step();
  const second = b();
  browser.idb.release();
  const results = await Promise.all([first, second]);
  await browser.idb.settle();
  return results;
}

/** Commit order of the two tabs' first transactions, from the backend's log. */
function commitOrder(browser: Browser, tabs: string[]): string[] {
  const byId = new Map<string, string>();
  for (const line of browser.idb.log) {
    const begin = /^begin (\d+) readwrite \S+ (\S+)$/.exec(line);
    if (begin && tabs.includes(begin[2]) && ![...byId.values()].includes(begin[2])) byId.set(begin[1], begin[2]);
  }
  return browser.idb.log.flatMap((line) => {
    const commit = /^commit (\d+)$/.exec(line);
    return commit && byId.has(commit[1]) ? [byId.get(commit[1]) as string] : [];
  });
}

const OFFSETS = Array.from({ length: 14 }, (_, i) => i);

describe("B02: changes from several tabs do not undo each other", () => {
  it("tab A removes job 1 while tab B removes job 2 — at every start offset", async () => {
    for (const offset of OFFSETS) {
      const browser = new Browser();
      await recordN(browser, [1, 2, 3]);
      const [a, b] = await interleave(
        browser,
        offset,
        () => removeHistoryItem(id(1), browser.tab("A")),
        () => removeHistoryItem(id(2), browser.tab("B")),
      );
      assert.equal(a.kind, "done", `offset ${offset}`);
      assert.equal(b.kind, "done", `offset ${offset}`);
      assert.deepEqual(browser.listed(), [id(3)], `offset ${offset}: both removals kept`);
      assert.ok(isRetired(browser.state(), id(1)) && isRetired(browser.state(), id(2)), `offset ${offset}`);
      assertDetailsGone(browser, 1);
      assertDetailsGone(browser, 2);
    }
  });

  it("two tabs remove the same job: both done, one fingerprint", async () => {
    for (const offset of OFFSETS) {
      const browser = new Browser();
      await recordN(browser, [1, 2]);
      const [a, b] = await interleave(
        browser,
        offset,
        () => removeHistoryItem(id(1), browser.tab("A")),
        () => removeHistoryItem(id(1), browser.tab("B")),
      );
      assert.deepEqual([a.kind, b.kind], ["done", "done"], `offset ${offset}`);
      assert.deepEqual(browser.listed(), [id(2)]);
      assert.equal(browser.state().retired.filter((k) => k === historyJobKey(id(1))).length, 1);
    }
  });

  it("Remove and Clear do not undo each other, in either order", async () => {
    for (const offset of OFFSETS) {
      for (const removeFirst of [true, false]) {
        const browser = new Browser();
        await recordN(browser, [1, 2, 3]);
        const remove = () => removeHistoryItem(id(1), browser.tab("R"));
        const clear = () => clearHistory([], browser.tab("C"));
        const outcomes = await (removeFirst ? interleave(browser, offset, remove, clear) : interleave(browser, offset, clear, remove));
        assert.deepEqual(outcomes.map((o) => o.kind), ["done", "done"], `offset ${offset}: both reported done`);
        assert.deepEqual(browser.listed(), [], `offset ${offset}`);
        for (const n of [1, 2, 3]) {
          assert.ok(isRetired(browser.state(), id(n)), `offset ${offset}: ${n} retired`);
          assertDetailsGone(browser, n);
        }
      }
    }
  });

  it("recording a new job and removing another: both hold, in either order", async () => {
    for (const offset of OFFSETS) {
      const browser = new Browser();
      await recordN(browser, [1, 2]);
      const [recorded, removed] = await interleave(
        browser,
        offset,
        () => recordFinishedJob(job(9), null, 9, browser.tab("A")),
        () => removeHistoryItem(id(1), browser.tab("B")),
      );
      assert.equal(recorded.kind, "recorded", `offset ${offset}`);
      assert.equal(removed.kind, "done", `offset ${offset}`);
      assert.deepEqual(browser.listed(), [id(9), id(2)], `offset ${offset}: the new job stays, the removed one is gone`);
    }
  });

  it("recording and Clear: a job recorded before the clear's commit is cleared; one recorded after it stays", async () => {
    const seen = new Set<string>();
    for (const offset of OFFSETS) {
      for (const recordFirst of [true, false]) {
        const browser = new Browser();
        await recordN(browser, [1]);
        const record = () => recordFinishedJob(job(9), null, 9, browser.tab("A"));
        const clear = () => clearHistory([], browser.tab("C"));
        await (recordFirst ? interleave(browser, offset, record, clear) : interleave(browser, offset, clear, record));
        const order = commitOrder(browser, ["A", "C"]).join(",");
        seen.add(order);
        if (order === "A,C") {
          assert.deepEqual(browser.listed(), [], `record committed first: cleared (offset ${offset})`);
          assert.ok(isRetired(browser.state(), id(9)));
        } else {
          assert.equal(order, "C,A");
          assert.deepEqual(browser.listed(), [id(9)], `clear committed first: the new job stays (offset ${offset})`);
        }
        assert.ok(isRetired(browser.state(), id(1)));
      }
    }
    assert.deepEqual(seen, new Set(["A,C", "C,A"]), "both orders were exercised");
  });

  it("a job still running at the clear is recorded when it ends", async () => {
    const browser = new Browser();
    await recordN(browser, [1]);
    await clearHistory([id(1)], browser.tab("A"));
    assert.equal((await recordFinishedJob(job(5), null, 5, browser.tab("B"))).kind, "recorded");
    assert.deepEqual(browser.listed(), [id(5)]);
  });

  it("two new jobs recorded at once in two tabs are both kept", async () => {
    for (const offset of OFFSETS) {
      const browser = new Browser();
      await recordN(browser, [1]);
      const [a, b] = await interleave(
        browser,
        offset,
        () => recordFinishedJob(job(7), null, 7, browser.tab("A")),
        () => recordFinishedJob(job(8), null, 8, browser.tab("B")),
      );
      assert.deepEqual([a.kind, b.kind], ["recorded", "recorded"], `offset ${offset}`);
      assert.deepEqual(new Set(browser.listed()), new Set([id(1), id(7), id(8)]), `offset ${offset}`);
    }
  });

  it("an old tab showing a removed job again (reload, reattachment, late status) does not bring it back while its fingerprint is kept", async () => {
    const browser = new Browser();
    await recordN(browser, [1, 2]);
    await clearHistory([], browser.tab("A"));
    for (const status of ["ready", "failed", "cancelled"] as const) {
      const outcome = await recordFinishedJob(job(1, status), null, 99, browser.tab("stale"));
      assert.equal(outcome.kind, "suppressed");
    }
    assert.deepEqual(browser.listed(), []);
    assertDetailsGone(browser, 1);
  });

  it("a tab closed before its change commits leaves nothing half-done; the others carry on", async () => {
    const browser = new Browser();
    await recordN(browser, [1, 2]);
    const before = browser.idb.dump();
    browser.idb.hold();
    const pending = removeHistoryItem(id(1), browser.tab("closing"));
    for (let i = 0; i < 4; i += 1) await browser.idb.step();
    browser.idb.closeTab(browser.tab("closing").indexedDB as IDBFactory);
    browser.idb.release();
    assert.deepEqual(await pending, { kind: "failed" });
    await browser.idb.settle();
    assert.equal(browser.idb.dump(), before, "aborted: the record is exactly as before");
    assert.equal((await removeHistoryItem(id(2), browser.tab("B"))).kind, "done");
    assert.deepEqual(browser.listed(), [id(1)]);
  });

  it("a write failing in one tab does not disturb another tab's change", async () => {
    const browser = new Browser();
    await recordN(browser, [1, 2]);
    let failures = 0;
    browser.idb.hooks.put = (_key, value) => {
      const items = (value as { items: HistoryItem[] }).items.map((i) => i.jobId);
      if (!items.includes(id(1)) && failures === 0) {
        failures += 1;
        return quotaExceeded();
      }
      return null;
    };
    const [a, b] = await interleave(
      browser,
      0,
      () => removeHistoryItem(id(1), browser.tab("A")),
      () => recordFinishedJob(job(3), null, 3, browser.tab("B")),
    );
    assert.equal(a.kind, "failed");
    assert.equal(b.kind, "recorded");
    assert.deepEqual(browser.listed(), [id(3), id(2), id(1)], "the failed removal changed nothing; the recording stands");
  });

  it("model check: random overlapping changes in many tabs equal the same changes applied one by one in commit order", async () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let run = 0; run < 60; run += 1) {
      const browser = new Browser();
      await recordN(browser, [1, 2, 3, 4, 5, 6], "setup");
      const initial = browser.state();
      const ops: { tab: string; mutation: HistoryMutation; run: () => Promise<unknown> }[] = [];
      for (let i = 0; i < 6; i += 1) {
        const tab = `t${i}`;
        const roll = random();
        const n = 1 + Math.floor(random() * 14);
        const mutation: HistoryMutation =
          roll < 0.45
            ? { kind: "record", entry: historyEntryForJob(job(n), null, 2_000 + i) }
            : roll < 0.9
              ? { kind: "remove", jobId: id(n) }
              : { kind: "clear", shownJobIds: [] };
        const run =
          mutation.kind === "record"
            ? () => recordFinishedJob(job(n), null, 2_000 + i, browser.tab(tab))
            : mutation.kind === "remove"
              ? () => removeHistoryItem(id(n), browser.tab(tab))
              : () => clearHistory([], browser.tab(tab));
        ops.push({ tab, mutation, run });
      }
      browser.idb.hold();
      const running: Promise<unknown>[] = [];
      for (const op of ops) {
        running.push(op.run());
        const steps = Math.floor(random() * 6);
        for (let s = 0; s < steps; s += 1) await browser.idb.step();
      }
      browser.idb.release();
      const outcomes = await Promise.all(running);
      await browser.idb.settle();
      const order = commitOrder(
        browser,
        ops.map((op) => op.tab),
      );
      assert.equal(order.length, ops.length, `run ${run}: every change committed`);
      let expected = initial;
      for (const tab of order) {
        const index = ops.findIndex((o) => o.tab === tab);
        const op = ops[index];
        assert.ok(op);
        const step = applyHistoryMutation(expected, [], op.mutation, T0);
        // What each tab was told matches its place in the order.
        const reported = (outcomes[index] as { kind: string }).kind;
        assert.equal(reported, op.mutation.kind === "record" ? step.decision : "done", `run ${run}: ${tab} reported ${reported}`);
        expected = step.next;
      }
      assert.deepEqual(browser.state(), expected, `run ${run}: the stored record is the sequential result (order ${order.join(",")})`);
    }
  });
});

describe("other tabs are told, and only of real changes", () => {
  it("a committed change notifies the other tabs once; a no-op notifies nobody; never the sender", async () => {
    const browser = new Browser();
    const heardB: number[] = [];
    const heardA: number[] = [];
    const unsubscribeB = subscribeToHistoryChanges(() => heardB.push(1), browser.tab("B"));
    const unsubscribeA = subscribeToHistoryChanges(() => heardA.push(1), browser.tab("A"));
    await recordN(browser, [1], "A");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(heardB.length, 1);
    assert.equal(heardA.length, 0, "the sending tab is not told about its own change");
    await recordFinishedJob(job(1), null, 1, browser.tab("A"));
    await removeHistoryItem(id(42), browser.tab("A"));
    await removeHistoryItem(id(42), browser.tab("A"));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(heardB.length, 2, "only the first removal of 42 changed anything");
    assert.ok(browser.hub.posted.every(([, message]) => message === "changed"), "notices carry no history contents");
    unsubscribeA();
    unsubscribeB();
  });
});

describe("the tab's channel", () => {
  it("closes with the tab's last listener; a change made afterwards still reaches the other tabs", async () => {
    const browser = new Browser();
    const heardB: number[] = [];
    const unsubscribeB = subscribeToHistoryChanges(() => heardB.push(1), browser.tab("B"));
    const first = subscribeToHistoryChanges(() => {}, browser.tab("A"));
    const second = subscribeToHistoryChanges(() => {}, browser.tab("A"));
    first();
    await recordN(browser, [1], "A");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(heardB.length, 1, "still open for the second listener");
    second();
    await recordN(browser, [2], "A");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(heardB.length, 2, "a short-lived channel carried the notice");
    unsubscribeB();
    await recordN(browser, [3], "A");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(heardB.length, 2, "nobody listens any more");
    assert.equal(browser.hub.openChannels, 0, "every channel was closed");
  });
});

describe("older builds' localStorage key", () => {
  it("is imported in order and left in place for older tabs — until one of its jobs leaves the list; then it is deleted", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(3), entry(2), entry(1)]);
    const raw = browser.local.map.get(LEGACY_HISTORY_STORAGE_KEY);
    const read = await refreshHistory(browser.tab());
    assert.deepEqual(read.kind === "ok" ? read.view.items.map((i) => i.jobId) : null, [id(3), id(2), id(1)]);
    assert.equal(browser.local.map.get(LEGACY_HISTORY_STORAGE_KEY), raw, "an import alone leaves the key exactly as it was");
    // main ffe2629a's loadHistory, in behaviour: an older build still reads its own list.
    const olderBuildSees = JSON.parse(browser.local.getItem(LEGACY_HISTORY_STORAGE_KEY) ?? "[]") as unknown[];
    assert.equal(olderBuildSees.length, 3);
    assert.equal((await removeHistoryItem(id(2), browser.tab())).kind, "done");
    assert.equal(browser.local.map.has(LEGACY_HISTORY_STORAGE_KEY), false, "a job in it left the list: the key is deleted");
    assertDetailsGone(browser, 2);
    assert.deepEqual(browser.listed(), [id(3), id(1)]);
  });

  it("importing the same older list again and again lists each job once", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(2), entry(1)]);
    for (const tab of ["A", "B", "A"]) await refreshHistory(browser.tab(tab));
    assert.deepEqual(browser.listed(), [id(2), id(1)]);
  });

  it("an older tab writing a removed job back: dropped at the next refresh while its fingerprint is kept, its details deleted", async () => {
    const browser = new Browser();
    await recordN(browser, [1, 2]);
    await removeHistoryItem(id(1), browser.tab());
    browser.seedLegacy([entry(1), entry(5)]); // an older build: saveHistoryItem from its own copy
    const read = await refreshHistory(browser.tab("B"));
    assert.deepEqual(read.kind === "ok" ? read.view.items.map((i) => i.jobId) : null, [id(5), id(2)]);
    assertDetailsGone(browser, 1);
  });

  it("a plain import never deletes what an older tab writes meanwhile: the next refresh imports it", async () => {
    const browser = new Browser();
    browser.seedLegacy([entry(1)]);
    let wrote = false;
    browser.idb.hooks.commit = () => {
      if (!wrote) {
        wrote = true;
        browser.seedLegacy([entry(4), entry(1)]); // lands after the import read
      }
      return null;
    };
    await refreshHistory(browser.tab());
    browser.idb.hooks.commit = undefined;
    assert.equal(browser.local.map.has(LEGACY_HISTORY_STORAGE_KEY), true, "not deleted: nothing in it had left the list");
    const read = await refreshHistory(browser.tab());
    assert.deepEqual(read.kind === "ok" ? read.view.items.map((i) => i.jobId) : null, [id(4), id(1)]);
  });

  it("when the key must be deleted, an older tab's write since the read is imported in another round first, not lost", async () => {
    const browser = new Browser();
    await recordN(browser, [1]);
    await removeHistoryItem(id(1), browser.tab()); // job 1 is retired…
    browser.seedLegacy([entry(1)]); // …and an older tab writes it back
    let wrote = false;
    browser.idb.hooks.commit = () => {
      if (!wrote) {
        wrote = true;
        browser.seedLegacy([entry(4), entry(1)]); // a new job, after the read, before the deletion
      }
      return null;
    };
    const read = await refreshHistory(browser.tab("B"));
    browser.idb.hooks.commit = undefined;
    assert.deepEqual(read.kind === "ok" ? read.view : null, { items: [entry(4)], residue: false });
    assert.equal(browser.local.map.has(LEGACY_HISTORY_STORAGE_KEY), false);
    assertDetailsGone(browser, 1);
  });

  it("an older tab rewriting its key after every commit cannot keep a change importing forever (bounded rounds)", async () => {
    const browser = new Browser();
    await recordN(browser, [1]);
    await removeHistoryItem(id(1), browser.tab()); // job 1 retired
    browser.seedLegacy([entry(1)]); // left-over details: the key must be deleted
    const before = browser.idb.log.length;
    let writes = 0;
    browser.idb.hooks.commit = () => {
      // A new entry each time, as fast as the store commits (for 20 commits: an unbounded loop would show as 21).
      if (writes < 20) {
        writes += 1;
        browser.seedLegacy([entry(100 + writes), entry(1)]);
      }
      return null;
    };
    const outcome = await deleteHistoryResidue(browser.tab("B"));
    browser.idb.hooks.commit = undefined;
    const changes = browser.idb.log.slice(before).filter((line) => line.startsWith("begin") && line.includes("readwrite")).length;
    assert.equal(changes, 3, "the first transaction and at most two more rounds");
    assert.equal(outcome.kind, "incomplete", "the key still holds details: not reported as done");
  });

  it("malformed older data never fails the page", async () => {
    const browser = new Browser();
    browser.local.map.set(LEGACY_HISTORY_STORAGE_KEY, "{definitely not json");
    assert.deepEqual(await refreshHistory(browser.tab()), { kind: "ok", view: { items: [], residue: false } });
  });
});

describe("connections", () => {
  it("a connection the browser closes is reopened by the next change", async () => {
    const browser = new Browser();
    await recordN(browser, [1], "A");
    browser.idb.closeAllConnections();
    assert.equal((await removeHistoryItem(id(1), browser.tab())).kind, "done");
    const opens = browser.idb.log.filter((line) => line.startsWith("open A")).length;
    assert.equal(opens, 2, "opened again exactly once");
  });

  it("a newer build's upgrade request closes this tab's connection; the next change opens a new one", async () => {
    const browser = new Browser();
    await recordN(browser, [1], "A");
    assert.equal(browser.idb.connections.size, 1, "tab A's");
    browser.idb.fireVersionChange();
    assert.equal(browser.idb.connections.size, 0, "every connection closed itself");
    assert.equal((await recordFinishedJob(job(2), null, 2, browser.tab("A"))).kind, "recorded");
    assert.equal(browser.idb.log.filter((line) => line.startsWith("open A")).length, 2);
  });
});
