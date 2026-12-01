import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RECENT_URLS_STORAGE_KEY, clearRecentUrls, loadRecentUrls, rememberUrl } from "@/lib/client-api";
import { ACTIVE_JOB_STORAGE_KEY } from "@/lib/active-job-storage";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 — recently entered
 * links: this tab's sessionStorage, a collection separate from the download
 * history, cleared on its own.
 */

class TabStorage implements Storage {
  readonly map = new Map<string, string>();
  readonly writes: string[] = [];
  failGet = false;
  failSet = false;
  failRemove = false;
  /** removeItem "succeeds" but the value stays (a store that silently ignores it). */
  ignoreRemove = false;
  get length() {
    return this.map.size;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string) {
    if (this.failGet) throw new DOMException("blocked", "SecurityError");
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failSet) throw new DOMException("full", "QuotaExceededError");
    this.writes.push(`set ${key}`);
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    if (this.failRemove) throw new DOMException("blocked", "SecurityError");
    this.writes.push(`remove ${key}`);
    if (!this.ignoreRemove) this.map.delete(key);
  }
  clear() {
    this.writes.push("clear");
    this.map.clear();
  }
}

const ACTIVE_JOB = JSON.stringify({ v: 1, jobId: "0123456789abcdef0123456789abcdef" });

describe("reading recent links", () => {
  it("reads what earlier builds stored: newest first, at most five", () => {
    const tab = new TabStorage();
    tab.map.set(RECENT_URLS_STORAGE_KEY, JSON.stringify(["u1", "u2", "u3", "u4", "u5", "u6"]));
    assert.deepEqual(loadRecentUrls(tab), ["u1", "u2", "u3", "u4", "u5"]);
  });

  it("keeps only strings, once each — a malformed entry can no longer break the page", () => {
    const tab = new TabStorage();
    tab.map.set(RECENT_URLS_STORAGE_KEY, JSON.stringify([{ url: "x" }, "u1", null, 3, "", "u1", ["u2"], "u2"]));
    assert.deepEqual(loadRecentUrls(tab), ["u1", "u2"]);
  });

  it("anything else reads as no links, without throwing", () => {
    const tab = new TabStorage();
    for (const raw of ["{", "null", '"u1"', '{"0":"u1"}']) {
      tab.map.set(RECENT_URLS_STORAGE_KEY, raw);
      assert.deepEqual(loadRecentUrls(tab), [], raw);
    }
    tab.failGet = true;
    assert.deepEqual(loadRecentUrls(tab), []);
    assert.deepEqual(loadRecentUrls(null), []);
  });

  it("remembering still puts the newest first, once, and tolerates a store that refuses", () => {
    const tab = new TabStorage();
    rememberUrl("u1", tab);
    rememberUrl("u2", tab);
    rememberUrl("u1", tab);
    assert.deepEqual(loadRecentUrls(tab), ["u1", "u2"]);
    tab.failSet = true;
    rememberUrl("u3", tab);
    assert.deepEqual(loadRecentUrls(tab), ["u1", "u2"]);
    rememberUrl("u4", null);
  });
});

describe("clearing recent links", () => {
  it("removes that one key and nothing else: not the history, not the tab's job, not other keys", () => {
    const tab = new TabStorage();
    tab.map.set(RECENT_URLS_STORAGE_KEY, JSON.stringify(["u1", "u2"]));
    tab.map.set(ACTIVE_JOB_STORAGE_KEY, ACTIVE_JOB);
    tab.map.set("videofetch:history", "[]");
    tab.map.set("other", "keep");
    assert.equal(clearRecentUrls(tab), true);
    assert.deepEqual(loadRecentUrls(tab), []);
    assert.deepEqual(tab.writes, [`remove ${RECENT_URLS_STORAGE_KEY}`]);
    assert.equal(tab.map.get(ACTIVE_JOB_STORAGE_KEY), ACTIVE_JOB);
    assert.equal(tab.map.get("videofetch:history"), "[]");
    assert.equal(tab.map.get("other"), "keep");
  });

  it("clearing nothing succeeds; new links are remembered again afterwards", () => {
    const tab = new TabStorage();
    assert.equal(clearRecentUrls(tab), true);
    rememberUrl("u9", tab);
    assert.deepEqual(loadRecentUrls(tab), ["u9"]);
  });

  it("reports failure when the store refuses, is missing, or keeps the value", () => {
    const refusing = new TabStorage();
    refusing.map.set(RECENT_URLS_STORAGE_KEY, JSON.stringify(["u1"]));
    refusing.failRemove = true;
    assert.equal(clearRecentUrls(refusing), false);
    assert.deepEqual(loadRecentUrls(refusing), ["u1"], "still there, and still shown");
    assert.equal(clearRecentUrls(null), false);
    const ignoring = new TabStorage();
    ignoring.map.set(RECENT_URLS_STORAGE_KEY, JSON.stringify(["u1"]));
    ignoring.ignoreRemove = true;
    assert.equal(clearRecentUrls(ignoring), false);
  });
});
