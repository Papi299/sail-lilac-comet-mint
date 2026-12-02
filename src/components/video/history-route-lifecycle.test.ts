import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { act, createElement, StrictMode, useState, type ComponentType } from "react";
import type { Root } from "react-dom/client";
import ts from "typescript";
import { ACTIVE_JOB_STORAGE_KEY, writeActiveJob } from "@/lib/active-job-storage";
import { RECENT_URLS_STORAGE_KEY, type HistoryItem, type PolledJob } from "@/lib/client-api";
import {
  HISTORY_DB_NAME,
  HISTORY_RECORD_KEY,
  HISTORY_STORE_NAME,
  LEGACY_HISTORY_STORAGE_KEY,
  clearHistory,
  historyJobKey,
  isRetired,
  parseStoredHistory,
  recordFinishedJob,
  removeHistoryItem,
  serializeStoredHistory,
  type HistoryEnvironment,
  type StoredHistory,
} from "@/lib/download-history";
import { FakeBroadcastHub, FakeIndexedDB, quotaExceeded } from "@/lib/download-history.fixtures";
import {
  CLEAR_HISTORY_TITLE,
  HISTORY_CLEAR_FAILED,
  HISTORY_CLEARED_INCOMPLETE_STATUS,
  HISTORY_CLEARED_STATUS,
  HISTORY_EMPTY,
  HISTORY_HEADING,
  HISTORY_REMOVE_FAILED,
  HISTORY_RESIDUE_ACTION,
  HISTORY_RESIDUE_DELETED_STATUS,
  HISTORY_RESIDUE_FAILED,
  HISTORY_RESIDUE_NOTICE,
  historyRemoveIncompleteStatus,
  historyRemovedStatus,
} from "@/lib/download-history-ui";
import { historyEntryForJob } from "@/lib/downloader-state";
import { polledJob } from "@/lib/job-status-poll.fixtures";
import type { HistoryChangeKind } from "./history.tsx";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 (B) — the download
 * history's lifecycle through the REAL `/` page.
 *
 * The page (`Home`: the access gate around the downloader) is mounted by React
 * 19's own client renderer in development mode, as in
 * private-access-gate-lifecycle.test.ts, whose minimal DOM double is copied
 * below unchanged. So the route's own effects do everything: the LD-4b restore,
 * the status poller, the finished-job effect that records history, and the
 * listeners that refresh the list. Only `fetch`, the storages and the window's
 * listener registry are doubles: every request is recorded, every
 * localStorage write is logged, and the history's IndexedDB is the in-memory
 * FakeIndexedDB (download-history.fixtures.ts), fresh for every test, whose
 * committed bytes the tests read directly.
 *
 * ANOTHER TAB is a second store environment over the same database: its
 * changes are real transactions, and its notice reaches this page through the
 * channel exactly as a browser delivers a BroadcastChannel message. An OLDER
 * BUILD's tab is a write to `videofetch:history` followed by the `storage`
 * event a browser delivers to the other tabs.
 *
 * What a person does on the page is a click (or a typed value) on the page's
 * own controls, delivered to React's listeners on the root as in the gate test.
 * Radix UI's dialog needs a real DOM, so this file alone swaps
 * `@/components/ui/alert-dialog` for history-route-lifecycle.dialog-double.tsx
 * (same parts, same open/confirm/cancel behaviour, rendered inline): the clear
 * confirm runs through the real section and the real page handler. For the
 * same reason Radix's Select and Switch are swapped for
 * history-route-lifecycle.controls-double.tsx (a controlled value, Radix's
 * placeholder rule), so the format selector's choice can be followed from the
 * page to the request it sends. Focus, Escape and layout are checked in a real
 * browser (the review kit).
 */

const DIALOG_DOUBLE = new URL("./history-route-lifecycle.dialog-double.tsx", import.meta.url).href;
const CONTROLS_DOUBLE = new URL("./history-route-lifecycle.controls-double.tsx", import.meta.url).href;

// Node strips types from .ts but cannot load .tsx; see source-quality-render.test.ts.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/components/ui/alert-dialog") return { url: DIALOG_DOUBLE, shortCircuit: true };
    if (specifier === "@/components/ui/select" || specifier === "@/components/ui/switch") return { url: CONTROLS_DOUBLE, shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.startsWith("file:") || !url.endsWith(".tsx")) return nextLoad(url, context);
    const fileName = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
      fileName,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

// ----------------------------------------------------------------------------
// Copied unchanged from private-access-gate-lifecycle.test.ts (lines 46-278 at
// main ffe2629a): the DOM double, the logged Storage and the iframe stand-in.
// The DOM double: what React DOM's client renderer touches, nothing more.

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const DOCUMENT_NODE = 9;
const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

type EventListenerRecord = { type: string; listener: (event: unknown) => void; capture: boolean };

function isCapture(options: unknown): boolean {
  return options === true || (typeof options === "object" && options !== null && "capture" in options && options.capture === true);
}

class FakeNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: FakeDocument | null;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  listeners: EventListenerRecord[] = [];

  constructor(nodeType: number, nodeName: string, ownerDocument: FakeDocument | null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): FakeNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes;
    return siblings ? (siblings[siblings.indexOf(this) + 1] ?? null) : null;
  }

  appendChild(child: FakeNode): FakeNode {
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(child: FakeNode, before: FakeNode | null): FakeNode {
    if (before === null) return this.appendChild(child);
    child.parentNode?.removeChild(child);
    const index = this.childNodes.indexOf(before);
    if (index < 0) throw new Error("DOM double: insertBefore's reference is not a child");
    child.parentNode = this;
    this.childNodes.splice(index, 0, child);
    return child;
  }

  removeChild(child: FakeNode): FakeNode {
    const index = this.childNodes.indexOf(child);
    if (index < 0) throw new Error("DOM double: removeChild's target is not a child");
    this.childNodes.splice(index, 1);
    child.parentNode = null;
    return child;
  }

  get textContent(): string {
    return this.childNodes.map((child) => child.textContent).join("");
  }

  set textContent(value: string) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes.length = 0;
    if (value) this.appendChild(new FakeText(String(value), this.ownerDocument));
  }

  addEventListener(type: string, listener: (event: unknown) => void, options?: unknown): void {
    this.listeners.push({ type, listener, capture: isCapture(options) });
  }

  removeEventListener(type: string, listener: (event: unknown) => void, options?: unknown): void {
    const capture = isCapture(options);
    const index = this.listeners.findIndex(
      (entry) => entry.type === type && entry.listener === listener && entry.capture === capture,
    );
    if (index >= 0) this.listeners.splice(index, 1);
  }
}

class FakeText extends FakeNode {
  nodeValue: string;

  constructor(text: string, ownerDocument: FakeDocument | null) {
    super(TEXT_NODE, "#text", ownerDocument);
    this.nodeValue = text;
  }

  get textContent(): string {
    return this.nodeValue;
  }

  set textContent(value: string) {
    this.nodeValue = value;
  }
}

class FakeStyle {
  [property: string]: unknown;

  setProperty(name: string, value: string): void {
    this[name] = value;
  }

  removeProperty(name: string): void {
    delete this[name];
  }
}

class FakeElement extends FakeNode {
  tagName: string;
  namespaceURI: string;
  attributes = new Map<string, string>();
  style = new FakeStyle();

  constructor(tagName: string, namespaceURI: string, ownerDocument: FakeDocument) {
    super(ELEMENT_NODE, tagName, ownerDocument);
    this.tagName = tagName;
    this.namespaceURI = namespaceURI;
  }

  setAttribute(name: string, value: unknown): void {
    this.attributes.set(name, String(value));
  }

  setAttributeNS(_namespace: string | null, name: string, value: unknown): void {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  removeAttributeNS(_namespace: string | null, name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  focus(): void {
    // Focus is not modelled: the active element stays the body.
  }

  blur(): void {
    // See focus().
  }
}

class FakeDocument extends FakeNode {
  documentElement: FakeElement;
  head: FakeElement;
  body: FakeElement;
  activeElement: FakeElement | null = null;
  defaultView: object | null = null;

  constructor() {
    super(DOCUMENT_NODE, "#document", null);
    this.documentElement = this.createElement("html");
    this.head = this.createElement("head");
    this.body = this.createElement("body");
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }

  createElement(tagName: string): FakeElement {
    return new FakeElement(tagName.toUpperCase(), HTML_NAMESPACE, this);
  }

  createElementNS(namespaceURI: string, qualifiedName: string): FakeElement {
    return new FakeElement(qualifiedName, namespaceURI, this);
  }

  createTextNode(text: string): FakeText {
    return new FakeText(text, this);
  }
}

/** The tab's storage: a Storage that also logs every write, in order. */
class LoggedStorage implements Storage {
  private readonly items = new Map<string, string>();
  readonly writes: string[] = [];

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes.push(`set ${key}`);
    this.items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.writes.push(`remove ${key}`);
    this.items.delete(key);
  }

  clear(): void {
    this.writes.push("clear");
    this.items.clear();
  }

  /** Forgets everything, the write log included (between tests only). */
  reset(): void {
    this.items.clear();
    this.writes.length = 0;
  }
}

/** React's focus walk asks whether the active element is an iframe; none ever is. */
class FakeIFrameElement {}

// ----------------------------------------------------------------------------
// This file's own doubles: localStorage that can fail, a window with a listener
// registry, and — fresh for every test — the history's IndexedDB and the tabs'
// channel.

/** localStorage of this browser profile, shared by its tabs; reads, writes and deletions can be made to fail. */
class BrowserStorage extends LoggedStorage {
  readonly failSet = new Set<string>();
  readonly failRemove = new Set<string>();
  /** When true, every read throws (the window still hands the store out). */
  failGet = false;
  readAttempts = 0;

  getItem(key: string): string | null {
    this.readAttempts += 1;
    if (this.failGet) throw new DOMException("The operation is insecure.", "SecurityError");
    return super.getItem(key);
  }

  setItem(key: string, value: string): void {
    if (this.failSet.has(key)) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    super.setItem(key, value);
  }

  removeItem(key: string): void {
    if (this.failRemove.has(key)) throw new DOMException("The operation is insecure.", "SecurityError");
    super.removeItem(key);
  }

  /** Every key and its raw value, past any injected failure: what the browser keeps on disk. */
  contents(): string {
    const out: string[] = [];
    for (let i = 0; i < this.length; i += 1) {
      const key = this.key(i);
      if (key !== null) out.push(`${key}=${super.getItem(key)}`);
    }
    return out.join("\n");
  }
}

/** This tab's sessionStorage; removing a key can be made to fail. */
class TabStorage extends LoggedStorage {
  failRemove = false;

  removeItem(key: string): void {
    if (this.failRemove) throw new DOMException("The operation is insecure.", "SecurityError");
    super.removeItem(key);
  }
}

const fakeDocument = new FakeDocument();
// React DOM decides once, when it loads, whether the browser has `input`
// events (`'oninput' in document`); without them it falls back to a legacy
// keyup/selectionchange polyfill. Every browser has them.
Object.assign(fakeDocument, { oninput: null });
const tabSession = new TabStorage();
const browserLocal = new BrowserStorage();
/** When true, reading `window.localStorage` throws, as with site data blocked. */
let localBlocked = false;
const windowListeners: EventListenerRecord[] = [];
const fakeWindow = {
  document: fakeDocument,
  sessionStorage: tabSession,
  get localStorage(): Storage {
    if (localBlocked) throw new DOMException("The operation is insecure.", "SecurityError");
    return browserLocal;
  },
  HTMLIFrameElement: FakeIFrameElement,
  event: undefined,
  addEventListener(type: string, listener: (event: unknown) => void, options?: unknown): void {
    windowListeners.push({ type, listener, capture: isCapture(options) });
  },
  removeEventListener(type: string, listener: (event: unknown) => void, options?: unknown): void {
    const capture = isCapture(options);
    const index = windowListeners.findIndex((e) => e.type === type && e.listener === listener && e.capture === capture);
    if (index >= 0) windowListeners.splice(index, 1);
  },
};
fakeDocument.defaultView = fakeWindow;
Object.assign(globalThis, { window: fakeWindow, document: fakeDocument, IS_REACT_ACT_ENVIRONMENT: true });

// Focus, modelled for this file's focus checks (the copied double does not model it): focus() makes the element the
// active element, blur() returns focus to the body, and removing the active element or an ancestor moves focus to the
// body, as browsers do (focus() and blur() are defined below, with their events).
const isInside = (node: FakeNode | null, root: FakeNode): boolean => {
  for (let at = node; at !== null; at = at.parentNode) if (at === root) return true;
  return false;
};
fakeDocument.activeElement = fakeDocument.body;
const detach = FakeNode.prototype.removeChild;
/** When true, removing the focused element fires `focusout` (no related target) as it goes, as Chromium does. */
let focusoutOnRemoval = false;
FakeNode.prototype.removeChild = function (this: FakeNode, child: FakeNode): FakeNode {
  const losing = isInside(fakeDocument.activeElement, child) ? fakeDocument.activeElement : null;
  if (losing && focusoutOnRemoval) toDocument("focusout", losing, null);
  const removed = detach.call(this, child);
  if (losing) fakeDocument.activeElement = fakeDocument.body;
  return removed;
};
/** The window loses focus to another app: `focusout` with no related target, and the active element stays. */
function switchToAnotherApp(): void {
  const active = fakeDocument.activeElement;
  if (active && active !== fakeDocument.body) toDocument("focusout", active, null);
}
// Also modelled (reviews 3 and 4): `isConnected`; the `focusout` (on the element left) and `focusin` (on the element
// focused) a browser fires when focus moves to another element; and the `focusout` with no related target that blur()
// — a click on the page's background — fires. They are delivered to the document's own listeners (the history section
// listens there; React's listeners on the root are not called, as before). Focus lost with a removed element fires
// nothing, as in browsers that follow the specification's focus fixup.
function inDocument(node: FakeNode): boolean {
  let at = node;
  while (at.parentNode !== null) {
    if (!at.parentNode.childNodes.includes(at)) return false;
    at = at.parentNode;
  }
  return at === fakeDocument;
}
Object.defineProperty(FakeNode.prototype, "isConnected", {
  get(this: FakeNode): boolean {
    return inDocument(this);
  },
});
function toDocument(type: "focusin" | "focusout", target: FakeElement, relatedTarget: FakeElement | null): void {
  const event = { type, target, relatedTarget, bubbles: true };
  for (const capture of [true, false]) {
    for (const entry of [...fakeDocument.listeners]) if (entry.type === type && entry.capture === capture) entry.listener(event);
  }
}
FakeElement.prototype.focus = function (this: FakeElement): void {
  if (fakeDocument.activeElement === this || !inDocument(this)) return;
  const left = fakeDocument.activeElement === fakeDocument.body ? null : fakeDocument.activeElement;
  fakeDocument.activeElement = this;
  if (left) toDocument("focusout", left, this);
  toDocument("focusin", this, left);
};
FakeElement.prototype.blur = function (this: FakeElement): void {
  if (fakeDocument.activeElement !== this) return;
  fakeDocument.activeElement = fakeDocument.body;
  toDocument("focusout", this, null);
};
Object.defineProperty(globalThis, "sessionStorage", { value: tabSession, configurable: true, writable: true });
Object.defineProperty(globalThis, "localStorage", { get: () => fakeWindow.localStorage, configurable: true });

let idb = new FakeIndexedDB();
let hub = new FakeBroadcastHub();
const otherTabs = new Map<string, HistoryEnvironment>();

/** A fresh profile's history storage: THIS tab's `indexedDB` and `BroadcastChannel` are the page's globals. */
function freshHistoryStorage(): void {
  idb = new FakeIndexedDB();
  hub = new FakeBroadcastHub();
  otherTabs.clear();
  Object.defineProperty(globalThis, "indexedDB", { value: idb.tab("this tab"), configurable: true, writable: true });
  Object.defineProperty(globalThis, "BroadcastChannel", {
    value: hub.constructorFor("this tab"),
    configurable: true,
    writable: true,
  });
}
freshHistoryStorage();
beforeEach(freshHistoryStorage);

/** Another tab of this profile: its own connection and channel over the same database. */
function anotherTab(name = "another tab"): HistoryEnvironment {
  let env = otherTabs.get(name);
  if (!env) {
    env = {
      indexedDB: idb.tab(name),
      localStorage: browserLocal,
      BroadcastChannel: hub.constructorFor(name) as unknown as HistoryEnvironment["BroadcastChannel"],
      now: () => Date.now(),
    };
    otherTabs.set(name, env);
  }
  return env;
}

/** Another tab whose notice never reaches this page (it was frozen, or the page missed it). */
function unheardTab(): HistoryEnvironment {
  return { ...anotherTab("unheard tab"), BroadcastChannel: null };
}

// ----------------------------------------------------------------------------
// The network: private access answers "development bypass"; status reads are
// scripted per job. Anything else is recorded, and every test asserts there
// was nothing else.

const DEVELOPMENT_BYPASS = { authenticated: false, configured: false, developmentBypass: true };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const network = {
  requests: [] as string[],
  plans: new Map<string, Array<() => Response | Promise<Response>>>(),
  /** What an analysis answers (null: analysis is not part of the test). */
  video: null as unknown,
  /** The bodies of the downloads the page asked for. */
  creates: [] as Array<{ formatId?: string }>,

  reset(): void {
    this.requests.length = 0;
    this.plans.clear();
    this.video = null;
    this.creates.length = 0;
  },

  async fetch(input: unknown, init?: { method?: string; body?: unknown }): Promise<Response> {
    const path = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    network.requests.push(`${method} ${path}`);
    if (method === "GET" && path === "/api/access/session") return json(200, DEVELOPMENT_BYPASS);
    if (method === "POST" && path === "/api/analyze" && network.video) return json(200, { success: true, video: network.video });
    if (method === "POST" && path === "/api/download" && network.video) {
      network.creates.push(JSON.parse(String(init?.body)) as { formatId?: string });
      return json(200, jobFor(CREATED, "queued"));
    }
    const status = /^\/api\/download\/([0-9a-f]{32})\/status$/.exec(path);
    if (status && method === "GET") {
      const plan = network.plans.get(status[1]);
      if (!plan || plan.length === 0) {
        return json(404, { success: false, error: { code: "NOT_FOUND", message: "This download was not found." } });
      }
      return (plan.length > 1 ? plan.shift()! : plan[0])();
    }
    throw new Error(`unexpected request: ${method} ${path}`);
  },
};
globalThis.fetch = network.fetch as typeof fetch;

// ----------------------------------------------------------------------------
// The page, imported only now that the doubles exist.

const { createRoot } = await import("react-dom/client");
const { toast } = await import("sonner");
const { Route } = await import("../../routes/index.tsx");
const Home = Route.options.component as ComponentType;

const id = (n: number) => n.toString(16).padStart(32, "0");
const X = id(0xa1);
const Y = id(0xb2);
const Z = id(0xc3);
const RUNNING = id(0xd4);
const W = id(0xe5);
const CREATED = id(0xf6);

const jobFor = (jobId: string, status: PolledJob["status"]) =>
  polledJob(status, { jobId, title: `Title ${jobId.slice(-2)}`, thumbnail: null });
const entryFor = (jobId: string, status: PolledJob["status"] = "ready"): HistoryItem =>
  historyEntryForJob(jobFor(jobId, status), null, 1_700_000_000_000);

/** The status route answers these, in order; the last one repeats. */
function answers(jobId: string, ...statuses: Array<PolledJob["status"] | 500>): void {
  network.plans.set(
    jobId,
    statuses.map((status) =>
      status === 500
        ? () => json(500, { success: false, error: { code: "INTERNAL_ERROR", message: "Something went wrong." } })
        : () => json(200, jobFor(jobId, status)),
    ),
  );
}

/**
 * The next status read of `jobId` is held in flight until the test releases
 * it with the job's terminal status — so "an answer that arrives after the
 * person removed or cleared" is reproduced deterministically, never by timing.
 */
function holdStatus(
  jobId: string,
  options: { first?: PolledJob["status"] } = {},
): { release: (status: PolledJob["status"]) => Promise<void> } {
  let answer!: (response: Response) => void;
  const held = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  // With `first`, that answer comes back at once and the NEXT read is held.
  const first = options.first;
  network.plans.set(jobId, first ? [() => json(200, jobFor(jobId, first)), () => held] : [() => held]);
  return {
    release: async (status) => {
      network.plans.set(jobId, [() => json(200, jobFor(jobId, status))]);
      await act(async () => {
        answer(json(200, jobFor(jobId, status)));
        await pause(0);
      });
    },
  };
}

/** The history as a committed transaction left it (no notice to any page). */
function storeHistory(items: HistoryItem[], retiredJobs: string[] = []): void {
  const state: StoredHistory = {
    items,
    retired: retiredJobs.map(historyJobKey),
    retiredEarlier: [],
    retiredSince: retiredJobs.length > 0 ? Date.now() : null,
  };
  idb.seed(HISTORY_DB_NAME, HISTORY_STORE_NAME, HISTORY_RECORD_KEY, serializeStoredHistory(state));
}

/** What an older build keeps under `videofetch:history` (localStorage). */
function storeLegacy(items: unknown): void {
  browserLocal.setItem(LEGACY_HISTORY_STORAGE_KEY, JSON.stringify(items));
  browserLocal.writes.length = 0;
}

function rememberJob(jobId: string): void {
  assert.ok(writeActiveJob(jobId, tabSession), "the test stores a job id");
  tabSession.writes.length = 0;
}

/** The committed record, parsed. */
function stored(): StoredHistory {
  const state = parseStoredHistory(idb.committed(HISTORY_DB_NAME, HISTORY_STORE_NAME, HISTORY_RECORD_KEY));
  assert.ok(state, "the stored record is readable");
  return state;
}
const storedIds = (): string[] => stored().items.map((item) => item.jobId);
/** The committed record's bytes (null when none was ever written): "nothing was rewritten" checks. */
const recordJson = () => JSON.stringify(idb.committed(HISTORY_DB_NAME, HISTORY_STORE_NAME, HISTORY_RECORD_KEY) ?? null);

/** No trace of a job's details in the history storage — the record and localStorage, raw. */
function assertDetailsGone(jobId: string, title: string): void {
  const everything = idb.dump() + "\n" + browserLocal.contents();
  assert.ok(!everything.includes(jobId), `${title}: its job id is in neither the record nor localStorage`);
  assert.ok(!everything.includes(`"${title}"`), `${title}: its title is in neither the record nor localStorage`);
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Lets the history store's transactions and React's updates finish (the store's tasks wait while a test holds them). */
async function drainInsideAct(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    if (!idb.held) await idb.settle();
    await pause(1);
  }
}

async function flush(): Promise<void> {
  await act(async () => {
    await drainInsideAct();
  });
}

async function settle(ms = 0): Promise<void> {
  await act(async () => {
    await pause(ms);
  });
}

async function waitFor(condition: () => boolean, what: string, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`timed out waiting for ${what}`);
    await settle(5);
  }
}

const mounted = new Set<Root>();
type Page = { container: FakeElement; text: () => string; unmount: () => Promise<void> };

/** A page load: the `/` route in a fresh container of the same tab. */
async function loadPage(options: { strict?: boolean } = {}): Promise<Page> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  mounted.add(root);
  const page = options.strict ? createElement(StrictMode, null, createElement(Home)) : createElement(Home);
  await act(async () => {
    root.render(page);
  });
  await waitFor(() => container.textContent.includes("Download videos"), "the downloader to show");
  await flush();
  return {
    container,
    text: () => container.textContent,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      mounted.delete(root);
      fakeDocument.body.removeChild(container);
    },
  };
}

function findAll(node: FakeNode, match: (element: FakeElement) => boolean, found: FakeElement[] = []): FakeElement[] {
  if (node instanceof FakeElement && match(node)) found.push(node);
  for (const child of node.childNodes) findAll(child, match, found);
  return found;
}

/** The history entries the page shows, by title, in order. */
function shownHistory(page: Page): string[] {
  const buttons = findAll(page.container, (e) => e.tagName === "BUTTON" && (e.getAttribute("aria-label") ?? "").startsWith("Remove “"));
  return buttons.map((button) => /^Remove “(.*)” \(/.exec(button.getAttribute("aria-label") ?? "")?.[1] ?? "?");
}

function removeButton(page: Page, title: string): FakeElement {
  const [button] = findAll(page.container, (e) => e.tagName === "BUTTON" && (e.getAttribute("aria-label") ?? "").startsWith(`Remove “${title}”`));
  assert.ok(button, `a Remove control for ${title}`);
  return button;
}

function buttonByText(page: Page, label: string): FakeElement | null {
  return findAll(page.container, (e) => e.tagName === "BUTTON" && e.textContent.trim() === label)[0] ?? null;
}

/** The download link on a ready job's card. */
function downloadHref(page: Page): string | null {
  const [link] = findAll(page.container, (e) => e.tagName === "A" && e.textContent.includes("Download File"));
  return link?.getAttribute("href") ?? null;
}

/** The text of the history section's status region (what assistive technology announces). */
function announced(page: Page): string {
  const [section] = findAll(page.container, (e) => e.tagName === "SECTION" && e.getAttribute("aria-labelledby") !== null);
  if (!section) return "";
  const [status] = findAll(section, (e) => e.getAttribute("role") === "status");
  return status?.textContent ?? "";
}

/**
 * A pointer click (detail 1), delivered to React's listeners on the root container; then the store settles. With
 * `focus`, the button is focused first, as Chromium and Firefox do on mousedown. `press` is the keyboard's click:
 * the control is focused and activated with detail 0, as Enter and Space do.
 */
async function click(page: Page, target: FakeElement, options: { focus?: boolean; detail?: number } = {}): Promise<void> {
  if (options.focus) target.focus();
  const event = {
    type: "click",
    target,
    srcElement: target,
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    isTrusted: true,
    timeStamp: Date.now(),
    button: 0,
    buttons: 0,
    detail: options.detail ?? 1,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation(): void {
      // React propagates through its own tree.
    },
  };
  await act(async () => {
    for (const capture of [true, false]) {
      for (const entry of page.container.listeners) {
        if (entry.type === "click" && entry.capture === capture) entry.listener(event);
      }
    }
    await pause(0);
    await drainInsideAct();
  });
}

async function press(page: Page, target: FakeElement): Promise<void> {
  await click(page, target, { focus: true, detail: 0 });
}

/**
 * Enter on a control, as a browser delivers it: focus, `keydown` to React's listeners on the root, then — unless that
 * keydown was prevented — the click it makes (detail 0). `repeat`: a held key's repeated keydown.
 */
async function keyPress(page: Page, target: FakeElement, options: { repeat?: boolean } = {}): Promise<{ clicked: boolean }> {
  target.focus();
  const keydown = {
    type: "keydown",
    target,
    srcElement: target,
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    isTrusted: true,
    timeStamp: Date.now(),
    key: "Enter",
    code: "Enter",
    keyCode: 13,
    which: 13,
    charCode: 0,
    repeat: options.repeat ?? false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation(): void {
      // React propagates through its own tree.
    },
  };
  await act(async () => {
    for (const capture of [true, false]) {
      for (const entry of page.container.listeners) {
        if (entry.type === "keydown" && entry.capture === capture) entry.listener(keydown);
      }
    }
    await pause(0);
  });
  if (keydown.defaultPrevented) return { clicked: false };
  await click(page, target, { detail: 0 });
  return { clicked: true };
}

const activeLabel = () => {
  const active = fakeDocument.activeElement;
  return active === fakeDocument.body ? "BODY" : (active?.getAttribute("aria-label") ?? active?.textContent ?? null);
};

/** Typing into a field: its value changes, then React's root listeners get the `input` event. */
async function typeInto(page: Page, input: FakeElement, value: string): Promise<void> {
  const field = input as unknown as { value: string; type?: string };
  // A browser's <input> without a type attribute reports "text"; React's
  // change handling checks it.
  field.type ??= "text";
  field.value = value;
  const event = {
    type: "input",
    target: input,
    srcElement: input,
    bubbles: true,
    cancelable: false,
    defaultPrevented: false,
    isTrusted: true,
    timeStamp: Date.now(),
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation(): void {
      // React propagates through its own tree.
    },
  };
  await act(async () => {
    for (const capture of [true, false]) {
      for (const entry of page.container.listeners) {
        if (entry.type === "input" && entry.capture === capture) entry.listener(event);
      }
    }
    await pause(0);
  });
}

/** A `storage` event as a browser delivers it to the OTHER tabs (here: an older build wrote its key). */
async function storageEventFromAnotherTab(key: string | null, storageArea: Storage = browserLocal): Promise<void> {
  await windowEvent({ type: "storage", key, storageArea, newValue: null, oldValue: null, url: "" });
}

/** An event delivered to the window's listeners (storage, pageshow, …); then the store settles. */
async function windowEvent(event: { type: string } & Record<string, unknown>): Promise<void> {
  await act(async () => {
    for (const entry of [...windowListeners]) {
      if (entry.type === event.type) entry.listener(event);
    }
    await pause(0);
    await drainInsideAct();
  });
}

/** The tab is hidden or shown again: `document.visibilityState`, then `visibilitychange` on the document. */
async function visibility(state: "hidden" | "visible"): Promise<void> {
  (fakeDocument as unknown as { visibilityState: string }).visibilityState = state;
  await act(async () => {
    for (const entry of [...fakeDocument.listeners]) {
      if (entry.type === "visibilitychange") entry.listener({ type: "visibilitychange" });
    }
    await pause(0);
    await drainInsideAct();
  });
}

/** Replaces `toast.error` while `run` runs, and returns what it was asked to show. */
async function toastErrors(run: () => Promise<void>): Promise<unknown[]> {
  const errors: unknown[] = [];
  const original = toast.error;
  toast.error = ((message: unknown) => {
    errors.push(message);
    return 0;
  }) as typeof toast.error;
  try {
    await run();
  } finally {
    toast.error = original;
  }
  return errors;
}

function dialogButton(page: Page, label: string): FakeElement {
  const [dialog] = findAll(page.container, (e) => e.getAttribute("role") === "alertdialog");
  assert.ok(dialog, "the confirmation is open");
  const [button] = findAll(dialog, (e) => e.tagName === "BUTTON" && e.textContent.trim() === label);
  assert.ok(button, `the dialog's ${label} button`);
  return button;
}

/** Only access checks and status reads: removing, clearing and recording send nothing. */
function assertOnlyReads(): void {
  const others = network.requests.filter((r) => r !== "GET /api/access/session" && !/^GET \/api\/download\/[0-9a-f]{32}\/status$/.test(r));
  assert.deepEqual(others, [], "no request other than access checks and status reads");
}

/** This tab's readwrite transactions so far (each is one change it asked the store for). */
const thisTabChanges = () => idb.log.filter((line) => /^begin \d+ readwrite \S+ this tab$/.test(line)).length;

afterEach(async () => {
  for (const root of mounted) {
    await act(async () => {
      root.unmount();
    });
  }
  mounted.clear();
  fakeDocument.body.childNodes.length = 0;
  fakeDocument.activeElement = fakeDocument.body;
  focusoutOnRemoval = false;
  network.reset();
  tabSession.reset();
  tabSession.failRemove = false;
  browserLocal.reset();
  browserLocal.failSet.clear();
  browserLocal.failRemove.clear();
  browserLocal.failGet = false;
  localBlocked = false;
  delete (fakeDocument as unknown as { visibilityState?: string }).visibilityState;
  assert.equal(windowListeners.filter((e) => e.type === "storage").length, 0, "every page removed its listeners");
  assert.equal(fakeDocument.listeners.filter((e) => e.type === "focusin" || e.type === "focusout").length, 0, "and its focus listeners");
});

// ----------------------------------------------------------------------------

describe("a removed entry does not come back through the page's own paths while its fingerprint is kept", () => {
  it("baseline (LD-4b): a reload that finds a recorded ready job shows it again and leaves its entry as it is", async () => {
    storeHistory([entryFor(X)]);
    const before = recordJson();
    rememberJob(X);
    answers(X, "ready");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    await flush();
    assert.deepEqual(shownHistory(page), ["Title a1"]);
    assert.equal(recordJson(), before, "its entry is not rewritten");
    assertOnlyReads();
  });

  for (const strict of [false, true]) {
    it(`remove, then reload${strict ? " under StrictMode" : ""}: the job's card and download link come back, its entry does not`, async () => {
      storeHistory([entryFor(X), entryFor(Y, "failed")]);
      rememberJob(X);
      answers(X, "ready");
      const page = await loadPage({ strict });
      await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
      const link = downloadHref(page);
      assert.equal(link, `/api/download/${X}/file`);
      // The LD-4b restore itself writes the same id again on load; from here
      // on, nothing may write to the tab's session at all.
      tabSession.writes.length = 0;

      await click(page, removeButton(page, "Title a1"));
      // Decisive first: committed, its details gone from the raw storage, shown, nothing else touched.
      assert.deepEqual(storedIds(), [Y]);
      assert.ok(isRetired(stored(), X), "its fingerprint is retired in the same record");
      assertDetailsGone(X, "Title a1");
      assert.deepEqual(shownHistory(page), ["Title b2"]);
      assert.equal(announced(page), historyRemovedStatus("Title a1"));
      assert.equal(downloadHref(page), link, "the ready link is untouched");
      assert.ok(page.text().includes("Your video is ready"), "the job is still shown");
      assert.deepEqual(tabSession.writes, [], "the tab's reattachment record is untouched");
      assert.equal(tabSession.getItem(ACTIVE_JOB_STORAGE_KEY), JSON.stringify({ v: 1, jobId: X }));
      const statusReadsBefore = network.requests.length;

      await page.unmount();
      const before = recordJson();
      const reloaded = await loadPage({ strict });
      await waitFor(() => reloaded.text().includes("Your video is ready"), "the job restored again");
      await flush();
      assert.ok(network.requests.length > statusReadsBefore, "the reload read the job's status again");
      assert.equal(downloadHref(reloaded), link);
      assert.deepEqual(shownHistory(reloaded), ["Title b2"]);
      assert.equal(recordJson(), before, "the restored job was not written back");
      assertOnlyReads();
    });
  }

  for (const status of ["failed", "cancelled"] as const) {
    it(`a ${status} job: recorded once when it is first seen ending, removed, and not recorded again while its fingerprint is kept`, async () => {
      rememberJob(Z);
      answers(Z, status);
      const page = await loadPage();
      await waitFor(() => shownHistory(page).length === 1, "the outcome to be recorded");
      assert.deepEqual(storedIds(), [Z]);
      await click(page, removeButton(page, "Title c3"));
      assert.deepEqual(storedIds(), []);
      assert.ok(page.text().includes(HISTORY_EMPTY), "the emptied list says so");
      await page.unmount();
      const before = recordJson();
      const reloaded = await loadPage();
      await waitFor(() => network.requests.filter((r) => r.endsWith(`${Z}/status`)).length >= 2, "the second status read");
      await flush();
      assert.equal(recordJson(), before);
      assert.deepEqual(shownHistory(reloaded), []);
    });
  }

  it("the same tab duplicated (its session copied) after a clear in another tab: nothing is put back", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    rememberJob(X);
    answers(X, "ready");
    assert.equal((await clearHistory([X, Y], anotherTab())).kind, "done");
    const before = recordJson();
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    await flush();
    assert.equal(recordJson(), before);
    assert.deepEqual(shownHistory(page), []);
    assert.ok(!page.text().includes(HISTORY_EMPTY), "a page that loads with no history shows no section");
  });

  it("a job pushed out by the eight-entry limit is not written back when its tab reloads", async () => {
    storeHistory(Array.from({ length: 8 }, (_, n) => entryFor(id(0x100 + n))));
    // X ends in another tab: X is recorded and the oldest entry is pushed out.
    const oldest = id(0x107);
    assert.equal((await recordFinishedJob(jobFor(X, "ready"), null, 1, anotherTab())).kind, "recorded");
    assert.ok(isRetired(stored(), oldest));
    rememberJob(oldest);
    answers(oldest, "ready");
    const before = recordJson();
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    await flush();
    assert.equal(recordJson(), before);
    assert.ok(!storedIds().includes(oldest));
  });

  it("a transport failure or a gone job is never recorded as an outcome", async () => {
    rememberJob(Z);
    answers(Z, 500);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${Z}/status`)), "a status read");
    await settle(50);
    await flush();
    assert.equal(recordJson(), "null", "a 500 is not an outcome");
    await page.unmount();

    tabSession.reset();
    rememberJob(Y);
    // No plan for Y: the status route answers NOT_FOUND.
    const second = await loadPage();
    await waitFor(() => second.text().includes("no longer available"), "the restore notice");
    await flush();
    assert.equal(recordJson(), "null", "NOT_FOUND is not an outcome");
  });
});

describe("answers that arrive after the person acted", () => {
  it("a terminal status already in flight when the entry was removed does not bring it back while its fingerprint is kept", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    rememberJob(X);
    const status = holdStatus(X);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${X}/status`)), "the status read in flight");
    assert.ok(!page.text().includes("Your video is ready"), "still restoring");
    // The person removes X from the list while the page is still restoring it.
    await click(page, removeButton(page, "Title a1"));
    assert.deepEqual(storedIds(), [Y]);
    const before = recordJson();
    await status.release("ready");
    await waitFor(() => page.text().includes("Your video is ready"), "the late answer to be shown");
    await flush();
    assert.equal(recordJson(), before, "the late terminal answer did not write X back");
    assert.deepEqual(shownHistory(page), ["Title b2"]);
  });

  it("an answer in flight when another tab cleared the history: a job already recorded stays cleared while its fingerprint is kept", async () => {
    storeHistory([entryFor(X)]);
    rememberJob(X);
    const status = holdStatus(X);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${X}/status`)), "the status read in flight");
    assert.equal((await clearHistory([X], anotherTab())).kind, "done");
    await flush();
    const before = recordJson();
    await status.release("cancelled");
    await waitFor(() => page.text().includes("cancel"), "the late answer to be shown");
    await flush();
    assert.equal(recordJson(), before);
    assert.deepEqual(shownHistory(page), []);
  });

  it("an answer in flight when another tab cleared the history: a job never recorded before is recorded", async () => {
    storeHistory([entryFor(X)]);
    rememberJob(Z);
    const status = holdStatus(Z);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${Z}/status`)), "the status read in flight");
    assert.equal((await clearHistory([X], anotherTab())).kind, "done");
    await flush();
    await status.release("ready");
    await waitFor(() => shownHistory(page).length === 1, "the outcome to be recorded");
    assert.deepEqual(storedIds(), [Z]);
    assert.deepEqual(shownHistory(page), ["Title c3"]);
  });
});

describe("new outcomes are still recorded", () => {
  it("a job that was still running when history was cleared is recorded once when it ends", async () => {
    storeHistory([entryFor(X)]);
    rememberJob(RUNNING);
    // The first read answers "downloading"; the next one is held until after the clear.
    const status = holdStatus(RUNNING, { first: "downloading" });
    const page = await loadPage();
    await waitFor(() => page.text().includes("Title d4"), "the running job");
    await waitFor(() => network.requests.filter((r) => r.endsWith(`${RUNNING}/status`)).length >= 2, "the next read in flight", 3_000);
    // History is cleared in another tab while the job runs.
    assert.equal((await clearHistory([X], anotherTab())).kind, "done");
    await flush();
    assert.deepEqual(shownHistory(page), []);
    await status.release("ready");
    await waitFor(() => page.text().includes("Your video is ready"), "the job to end");
    await waitFor(() => shownHistory(page).length === 1, "the outcome to be recorded");
    assert.deepEqual(storedIds(), [RUNNING]);
    assert.deepEqual(shownHistory(page), ["Title d4"]);
    // Observed again (a reload): still one entry, nothing rewritten.
    await page.unmount();
    const before = recordJson();
    const reloaded = await loadPage();
    await waitFor(() => reloaded.text().includes("Your video is ready"), "the restored job");
    await flush();
    assert.equal(recordJson(), before);
    assert.deepEqual(storedIds(), [RUNNING]);
    assertOnlyReads();
  });
});

describe("clearing while this page's own download runs", () => {
  it("cleared from this page while its own download runs: the job is recorded when it ends, after the clear", async () => {
    storeHistory([entryFor(X)]);
    rememberJob(RUNNING);
    const status = holdStatus(RUNNING, { first: "downloading" });
    const page = await loadPage();
    await waitFor(() => page.text().includes("Title d4"), "the running job");
    await waitFor(() => network.requests.filter((r) => r.endsWith(`${RUNNING}/status`)).length >= 2, "the next read in flight", 3_000);
    await click(page, buttonByText(page, "Clear history")!);
    await click(page, dialogButton(page, "Clear history"));
    assert.deepEqual(storedIds(), []);
    assert.ok(!isRetired(stored(), RUNNING), "a running job has no entry, so nothing about it is retired");
    assert.ok(page.text().includes("Title d4"), "the running download is untouched");
    await status.release("ready");
    await waitFor(() => page.text().includes("Your video is ready"), "the job to end");
    await waitFor(() => shownHistory(page).length === 1, "the outcome to be recorded");
    assert.deepEqual(storedIds(), [RUNNING]);
    assertOnlyReads();
  });
});

describe("removing from this page", () => {
  it("a removal that cannot be stored keeps the entry, says so, announces nothing and changes nothing", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    const before = recordJson();
    idb.hooks.put = () => quotaExceeded();
    const errors = await toastErrors(() => click(page, removeButton(page, "Title a1")));
    assert.deepEqual(errors, [HISTORY_REMOVE_FAILED]);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"]);
    assert.equal(recordJson(), before, "the stored record is byte-identical");
    assert.equal(announced(page), "", "no success is announced");
    idb.hooks.put = undefined;
    await click(page, removeButton(page, "Title a1"));
    assert.deepEqual(storedIds(), [Y], "the same control works once storage does");
  });

  it("an older version's copy that cannot be deleted: 'incomplete', a notice that survives a reload, and a way to delete it", async () => {
    storeLegacy([entryFor(X), entryFor(Y)]);
    browserLocal.failRemove.add(LEGACY_HISTORY_STORAGE_KEY);
    const page = await loadPage();
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"], "imported from the older version's key");
    assert.ok(!page.text().includes(HISTORY_RESIDUE_NOTICE), "nothing removed yet: nothing left over");

    const errors = await toastErrors(() => click(page, removeButton(page, "Title a1")));
    assert.deepEqual(errors, []);
    assert.deepEqual(storedIds(), [Y]);
    assert.ok(isRetired(stored(), X));
    assert.equal(announced(page), historyRemoveIncompleteStatus("Title a1"), "not announced as fully removed");
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE));
    assert.deepEqual(shownHistory(page), ["Title b2"]);

    await page.unmount();
    const reloaded = await loadPage();
    assert.ok(reloaded.text().includes(HISTORY_RESIDUE_NOTICE), "a reload still says details are left");
    assert.deepEqual(shownHistory(reloaded), ["Title b2"], "and does not bring the entry back");

    const stillFailing = await toastErrors(() => click(reloaded, buttonByText(reloaded, HISTORY_RESIDUE_ACTION)!));
    assert.deepEqual(stillFailing, [HISTORY_RESIDUE_FAILED]);
    assert.ok(reloaded.text().includes(HISTORY_RESIDUE_NOTICE), "still offered while the details are there");

    browserLocal.failRemove.clear();
    await click(reloaded, buttonByText(reloaded, HISTORY_RESIDUE_ACTION)!);
    assert.equal(announced(reloaded), HISTORY_RESIDUE_DELETED_STATUS);
    assert.ok(!reloaded.text().includes(HISTORY_RESIDUE_NOTICE));
    assert.equal(browserLocal.getItem(LEGACY_HISTORY_STORAGE_KEY), null);
    assertDetailsGone(X, "Title a1");
  });

  it("a second press while the first removal is still being stored changes nothing more", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    const before = thisTabChanges();
    const button = removeButton(page, "Title a1");
    idb.hold();
    await click(page, button);
    await click(page, button);
    idb.release();
    await flush();
    assert.equal(thisTabChanges() - before, 1, "one change was asked for");
    assert.deepEqual(storedIds(), [Y]);
    assert.equal(announced(page), historyRemovedStatus("Title a1"));
  });
});

describe("details an older version left behind, on a page that lists nothing", () => {
  it("deleting them keeps the section, says so, and shows the emptied list", async () => {
    storeHistory([], [X]); // X was removed here earlier…
    storeLegacy([entryFor(X)]); // …but an older version's copy of it could not be deleted
    browserLocal.failRemove.add(LEGACY_HISTORY_STORAGE_KEY);
    const page = await loadPage();
    assert.deepEqual(shownHistory(page), [], "the removed job is not listed again");
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "the section shows, to say what is left");
    browserLocal.failRemove.clear();
    await click(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    assert.ok(!page.text().includes(HISTORY_RESIDUE_NOTICE));
    assert.equal(announced(page), HISTORY_RESIDUE_DELETED_STATUS, "announced: the section, and its status region, stayed");
    assert.ok(page.text().includes(HISTORY_EMPTY));
    assertDetailsGone(X, "Title a1");
  });
});

/** A direct audio file: Simple lists Audio only and MP3; Advanced lists MP3 and the original file. */
const AUDIO_SOURCE = {
  title: "Synthetic track",
  thumbnail: null,
  duration: 60,
  source: "example.com",
  extractor: "direct",
  webpageUrl: "https://www.example.com/track.mp3",
  formats: [
    { id: "direct-original", resolution: "audio", width: null, height: null, fps: null, container: "mp3", videoCodec: null, audioCodec: "mp3", bitrate: null, fileSize: 2_900_000, hasVideo: false, hasAudio: true, formatNote: "audio/mpeg" },
  ],
  presets: [
    { id: "preset:audio", label: "Audio only", resolution: "audio", container: "mp3", fileSize: 2_900_000, hasVideo: false, hasAudio: true, formatId: "preset:audio", videoCodec: null, audioCodec: "mp3", fps: null },
    { id: "preset:mp3", label: "Audio only (MP3)", resolution: "audio", container: "mp3", fileSize: null, hasVideo: false, hasAudio: true, formatId: "preset:mp3", videoCodec: null, audioCodec: "mp3", fps: null },
  ],
  capabilities: { mp3: true, merge: true },
};

async function analyzed(): Promise<Page> {
  network.video = AUDIO_SOURCE;
  const page = await loadPage();
  const [input] = findAll(page.container, (e) => e.tagName === "INPUT" && e.getAttribute("aria-label") === "Video URL");
  await typeInto(page, input, "https://www.example.com/track.mp3");
  await click(page, buttonByText(page, "Analyze Video")!);
  await waitFor(() => page.text().includes("Choose quality and format"), "the format selector");
  return page;
}

const switchAdvanced = (page: Page) => click(page, findAll(page.container, (e) => e.getAttribute("role") === "switch")[0]);
const downloadDisabled = (page: Page) => buttonByText(page, "Download")?.getAttribute("disabled") === "";
const placeholder = (page: Page) => findAll(page.container, (e) => e.hasAttribute("data-placeholder")).map((e) => e.textContent);
const option = (page: Page, value: string) => findAll(page.container, (e) => e.getAttribute("data-value") === value)[0];

describe("what the format selector shows is what is sent", () => {
  it("a Simple choice that Advanced does not list: nothing selected there and Download off; back in Simple it is shown and sent", async () => {
    const page = await analyzed();
    assert.ok(!downloadDisabled(page), "Simple starts on 'Audio only', a listed choice");
    await switchAdvanced(page);
    assert.deepEqual(placeholder(page), ["Select format"], "Advanced shows nothing selected, not a hidden choice");
    assert.ok(downloadDisabled(page), "nothing hidden can be sent");
    assert.ok(page.text().includes("Estimated size: unavailable"));
    await switchAdvanced(page);
    assert.deepEqual(placeholder(page), [], "the choice is shown again");
    assert.ok(page.text().includes("Estimated size: 2.8 MB"));
    await click(page, buttonByText(page, "Download")!);
    assert.deepEqual(network.creates.map((c) => c.formatId), ["preset:audio"]);
  });

  it("an Advanced choice that Simple does not list: nothing selected in Simple; back in Advanced it is shown and sent", async () => {
    const page = await analyzed();
    await switchAdvanced(page);
    await click(page, option(page, "direct-original"));
    assert.ok(!downloadDisabled(page));
    await switchAdvanced(page);
    assert.deepEqual(placeholder(page), ["Select quality"]);
    assert.ok(page.text().includes("Choose a quality"), "the Format box claims no container");
    assert.ok(downloadDisabled(page));
    await switchAdvanced(page);
    await click(page, buttonByText(page, "Download")!);
    assert.deepEqual(network.creates.map((c) => c.formatId), ["direct-original"]);
  });
});

describe("where focus goes (review findings F5, F6)", () => {
  async function leftover(): Promise<Page> {
    storeLegacy([entryFor(X), entryFor(Y), entryFor(Z)]);
    browserLocal.failRemove.add(LEGACY_HISTORY_STORAGE_KEY);
    const page = await loadPage();
    await click(page, removeButton(page, "Title a1"));
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "an older copy of X is left");
    browserLocal.failRemove.clear();
    return page;
  }

  it("a keyboard 'Delete leftover details' puts focus on the section heading — nothing a key press would change", async () => {
    const page = await leftover();
    await press(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    assert.equal(announced(page), HISTORY_RESIDUE_DELETED_STATUS);
    assert.equal(activeLabel(), "Recent in this browser");
  });

  it("a pointer 'Delete leftover details' moves focus nowhere: never onto an entry's Remove control", async () => {
    const page = await leftover();
    await click(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!, { focus: true });
    assert.equal(announced(page), HISTORY_RESIDUE_DELETED_STATUS);
    assert.equal(activeLabel(), "BODY", "the control went away with the notice; focus was not moved");
  });

  for (const moved of [true, false]) {
    it(`a clear cancelled while it runs, ${moved ? "after the person moved focus: focus stays there" : "with focus left on Clear history: focus goes to the emptied list"}`, async () => {
      storeHistory([entryFor(X), entryFor(Y)]);
      const page = await loadPage();
      const trigger = buttonByText(page, "Clear history")!;
      await click(page, trigger);
      idb.hold();
      await click(page, dialogButton(page, "Clear history"));
      await click(page, dialogButton(page, "Cancel"));
      assert.ok(!page.text().includes(CLEAR_HISTORY_TITLE), "cancelled");
      const [input] = findAll(page.container, (e) => e.tagName === "INPUT" && e.getAttribute("aria-label") === "Video URL");
      if (moved) input.focus();
      else trigger.focus(); // where Radix returns focus on close
      idb.release();
      await flush();
      assert.deepEqual(storedIds(), [], "the confirmed clear still completed");
      assert.equal(announced(page), HISTORY_CLEARED_STATUS);
      assert.equal(activeLabel(), moved ? "Video URL" : HISTORY_EMPTY);
    });
  }
});

// ----------------------------------------------------------------------------
// Review 3: the history section alone, its answers held until the test releases them, in any order — orders the store
// makes rare (or that need another tab's timing) are then checked directly. As on the page, a change's view is shown,
// then its outcome returned to the section.

const { DownloadHistory } = await import("./history.tsx");

type ShownView = { items: HistoryItem[]; residue: boolean };
type HeldAnswer = { release: (kind: HistoryChangeKind, view?: ShownView) => Promise<void> };

function sectionWithHeldAnswers(initial: ShownView) {
  let setShown!: (view: ShownView) => void;
  const held = { remove: new Map<string, HeldAnswer>(), clear: [] as HeldAnswer[], residue: [] as HeldAnswer[] };
  const hold = (keep: (answer: HeldAnswer) => void) =>
    new Promise<HistoryChangeKind>((resolve) => {
      keep({
        release: async (kind, view) => {
          await act(async () => {
            if (view) setShown(view);
            resolve(kind);
            await pause(1);
          });
        },
      });
    });
  function Host() {
    const [view, setView] = useState(initial);
    setShown = setView;
    return createElement(DownloadHistory, {
      items: view.items,
      residue: view.residue,
      onRemove: (jobId: string) => hold((answer) => held.remove.set(jobId, answer)),
      onClear: () => hold((answer) => held.clear.push(answer)),
      onDeleteResidue: () => hold((answer) => held.residue.push(answer)),
    });
  }
  const show = (view: ShownView) =>
    act(async () => {
      setShown(view);
      await pause(1);
    });
  return { Host, held, show };
}

async function mountSection(Host: ComponentType): Promise<Page> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  mounted.add(root);
  await act(async () => {
    root.render(createElement(Host));
  });
  return {
    container,
    text: () => container.textContent,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      mounted.delete(root);
      fakeDocument.body.removeChild(container);
    },
  };
}

/** Opens the clear dialog, confirms (its answer is held), cancels; focus is back on "Clear history", as Radix puts it. */
async function cancelWhileClearing(page: Page): Promise<FakeElement> {
  const trigger = buttonByText(page, "Clear history")!;
  await click(page, trigger);
  await click(page, dialogButton(page, "Clear history"));
  await click(page, dialogButton(page, "Cancel"));
  trigger.focus();
  return trigger;
}

const removeLabelOf = (page: Page, title: string) => removeButton(page, title).getAttribute("aria-label");

describe("focus when answers arrive in any order (review 3)", () => {
  const A = entryFor(X);
  const B = entryFor(Y);
  const C = entryFor(Z);

  it("a keyboard removal still waiting, then a keyboard 'Delete leftover details' answered first: focus stays on the heading", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: true });
    const page = await mountSection(section.Host);
    await keyPress(page, removeButton(page, "Title a1"));
    await keyPress(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    await section.held.residue[0].release("done", { items: [A, B, C], residue: false });
    assert.equal(activeLabel(), HISTORY_HEADING);
    await section.held.remove.get(X)!.release("done", { items: [B, C], residue: false });
    assert.equal(activeLabel(), HISTORY_HEADING, "the earlier removal's answer does not take focus from there");
  });

  it("the same, with the earlier removal failing: focus stays on the heading", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: true });
    const page = await mountSection(section.Host);
    await keyPress(page, removeButton(page, "Title a1"));
    await keyPress(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    await section.held.residue[0].release("done", { items: [A, B, C], residue: false });
    await section.held.remove.get(X)!.release("failed");
    assert.equal(activeLabel(), HISTORY_HEADING);
  });

  it("a keyboard removal still waiting, then a pointer removal answered first: focus is not moved for either", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: false });
    const page = await mountSection(section.Host);
    await keyPress(page, removeButton(page, "Title a1"));
    await click(page, removeButton(page, "Title b2"), { focus: true }); // focused on mousedown (Chromium, Firefox)
    await section.held.remove.get(Y)!.release("done", { items: [A, C], residue: false });
    await section.held.remove.get(X)!.release("done", { items: [C], residue: false });
    assert.equal(activeLabel(), "BODY", "the person moved on with the pointer: no Remove control is focused for them");
  });

  it("a cancelled clear answered while a keyboard removal waits with focus on its control: focus follows that removal", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    await cancelWhileClearing(page);
    await keyPress(page, removeButton(page, "Title a1"));
    await section.held.clear[0].release("done"); // its own view is older than one already shown: not shown
    const next = removeLabelOf(page, "Title b2");
    await section.held.remove.get(X)!.release("done", { items: [B], residue: false });
    assert.equal(activeLabel(), next);
  });

  it("the same after the person moved focus off that control: focus is moved nowhere", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    await cancelWhileClearing(page);
    await keyPress(page, removeButton(page, "Title a1"));
    removeButton(page, "Title a1").blur(); // a click on the page's background
    await section.held.clear[0].release("done");
    await section.held.remove.get(X)!.release("done", { items: [B], residue: false });
    assert.equal(activeLabel(), "BODY");
  });

  it("a cancelled clear answered while the list still has entries: focus stays on 'Clear history'", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    await cancelWhileClearing(page);
    await section.held.clear[0].release("done", { items: [C], residue: false }); // a job recorded after the clear
    assert.equal(activeLabel(), "Clear history");
  });

  it("a cancelled clear answered after another view emptied the list: focus is settled at once, on the emptied list", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    await cancelWhileClearing(page);
    await section.show({ items: [], residue: false }); // another tab's clear, shown first: focus went with the control
    assert.equal(activeLabel(), "BODY");
    await section.held.clear[0].release("done"); // nothing new to show: only the answer
    assert.equal(activeLabel(), HISTORY_EMPTY, "not left for some later update to settle");
  });

  it("focus that leaves a waiting keyboard removal's control and comes back: the move is made after all (review 4, F1)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: false });
    const page = await mountSection(section.Host);
    const control = removeButton(page, "Title a1");
    await keyPress(page, control);
    removeButton(page, "Title b2").focus(); // Tab
    control.focus(); // Shift+Tab
    const next = removeLabelOf(page, "Title b2");
    await section.held.remove.get(X)!.release("done", { items: [B, C], residue: false });
    assert.equal(activeLabel(), next, "as if focus had never left: the next entry's Remove");
  });

  it("a click on the page's background while a keyboard removal waits: focus is not moved (review 4, F2)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: false });
    const page = await mountSection(section.Host);
    await keyPress(page, removeButton(page, "Title a1"));
    removeButton(page, "Title a1").blur(); // focus goes to the page itself: no focusin
    await section.held.remove.get(X)!.release("done", { items: [B, C], residue: false });
    assert.equal(activeLabel(), "BODY", "a later Space cannot remove another entry");
  });

  it("the same with a cancelled clear answered after the removal: focus is not moved (review 4, F2)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    await cancelWhileClearing(page);
    await keyPress(page, removeButton(page, "Title a1"));
    removeButton(page, "Title a1").blur();
    await section.held.remove.get(X)!.release("done", { items: [B], residue: false });
    await section.held.clear[0].release("done");
    assert.equal(activeLabel(), "BODY");
  });

  it("a cancelled clear whose 'Clear history' was replaced meanwhile: focus goes to the section, not lost (review 4, F4)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    const first = await cancelWhileClearing(page);
    await section.show({ items: [], residue: false }); // emptied elsewhere: focus went with that "Clear history"
    await section.show({ items: [C], residue: false }); // a new entry: a new "Clear history"
    assert.notEqual(buttonByText(page, "Clear history"), first);
    await section.held.clear[0].release("done");
    assert.equal(activeLabel(), HISTORY_HEADING);
  });

  it("a keyboard 'Delete leftover details' that waits, then a click on the page's background: focus stays on the page (review 5)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: true });
    const page = await mountSection(section.Host);
    await keyPress(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    buttonByText(page, HISTORY_RESIDUE_ACTION)!.blur();
    await section.held.residue[0].release("done", { items: [A, B], residue: false });
    assert.equal(activeLabel(), "BODY", "not moved to the heading");
  });

  it("a cancelled clear, then a click on the page's background, then the answer empties the list: focus stays on the page (review 5)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    const trigger = await cancelWhileClearing(page);
    trigger.blur();
    await section.held.clear[0].release("done", { items: [], residue: false });
    assert.equal(activeLabel(), "BODY", "not moved to the emptied list");
  });

  it("a cancelled clear and a waiting keyboard removal, then a background click: neither answer takes focus (review 5)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    await cancelWhileClearing(page);
    await keyPress(page, removeButton(page, "Title a1"));
    removeButton(page, "Title a1").blur();
    await section.held.clear[0].release("done", { items: [], residue: false }); // the clear commits first, as the store orders it
    assert.equal(activeLabel(), "BODY");
    await section.held.remove.get(X)!.release("done", { items: [], residue: false });
    assert.equal(activeLabel(), "BODY");
  });

  it("after a click on the page's background, focus taken back to a control makes keyboard removals move it again (review 5)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: false });
    const page = await mountSection(section.Host);
    removeButton(page, "Title b2").focus();
    removeButton(page, "Title b2").blur(); // focus put on the page…
    await settle(); // …(a click is a task of its own: what it marks is settled before the next key)
    await keyPress(page, removeButton(page, "Title a1")); // …and taken back by the keyboard
    const next = removeLabelOf(page, "Title b2");
    await section.held.remove.get(X)!.release("done", { items: [B, C], residue: false });
    assert.equal(activeLabel(), next);
  });

  it("switching to another app while a keyboard removal waits is not moving focus away (review 5)", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: false });
    const page = await mountSection(section.Host);
    await keyPress(page, removeButton(page, "Title a1"));
    switchToAnotherApp();
    const next = removeLabelOf(page, "Title b2");
    await section.held.remove.get(X)!.release("done", { items: [B, C], residue: false });
    assert.equal(activeLabel(), next, "back in the window, focus is on the next entry's Remove");
  });

  it("a browser that fires focusout as the focused control is removed: a keyboard removal still moves focus on (review 5)", async () => {
    focusoutOnRemoval = true;
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: false });
    const page = await mountSection(section.Host);
    await keyPress(page, removeButton(page, "Title a1"));
    const next = removeLabelOf(page, "Title b2");
    await section.held.remove.get(X)!.release("done", { items: [B, C], residue: false });
    assert.equal(activeLabel(), next);
    await keyPress(page, removeButton(page, "Title c3")); // the last in the list: focus moves to the entry before it
    await section.held.remove.get(Z)!.release("done", { items: [B], residue: false });
    assert.equal(activeLabel(), removeLabelOf(page, "Title b2"));
  });

  it("the same browser, a cancelled clear, and another view emptying the list first: focus still goes to the emptied list (review 5)", async () => {
    focusoutOnRemoval = true;
    const section = sectionWithHeldAnswers({ items: [A, B], residue: false });
    const page = await mountSection(section.Host);
    await cancelWhileClearing(page);
    await section.show({ items: [], residue: false }); // "Clear history" goes, with focus on it: a focusout as it goes
    assert.equal(activeLabel(), "BODY");
    await section.held.clear[0].release("done");
    assert.equal(activeLabel(), HISTORY_EMPTY, "focus lost with a removed control is not focus put on the page");
  });

  it("a held Enter makes one attempt: 'Delete leftover details' and Remove ignore its repeats", async () => {
    const section = sectionWithHeldAnswers({ items: [A, B, C], residue: true });
    const page = await mountSection(section.Host);
    const first = await keyPress(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    await section.held.residue[0].release("incomplete", { items: [A, B, C], residue: true }); // still left: still offered
    const repeated = await keyPress(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!, { repeat: true });
    assert.deepEqual([first.clicked, repeated.clicked, section.held.residue.length], [true, false, 1]);
    await keyPress(page, removeButton(page, "Title a1"));
    await section.held.remove.get(X)!.release("done", { items: [B, C], residue: true });
    assert.equal(activeLabel(), removeLabelOf(page, "Title b2"), "focus moved to the next entry's Remove");
    const held = await keyPress(page, removeButton(page, "Title b2"), { repeat: true });
    assert.equal(held.clicked, false);
    assert.equal(section.held.remove.has(Y), false, "the next entry is not removed by the held key");
  });
});

describe("clearing the history from this page", () => {
  it("the confirm clears every entry stored or shown, announces it, and the list says it is empty", async () => {
    storeHistory([entryFor(X), entryFor(Y), entryFor(Z)]);
    const page = await loadPage();
    // A change this page was not told about dropped Z (it is still shown here).
    storeHistory([entryFor(X), entryFor(Y)]);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2", "Title c3"]);
    const before = recordJson();
    await click(page, buttonByText(page, "Clear history")!);
    assert.ok(page.text().includes(CLEAR_HISTORY_TITLE), "asks first");
    assert.equal(recordJson(), before, "nothing changes before the confirm");
    const errors = await toastErrors(() => click(page, dialogButton(page, "Clear history")));
    assert.deepEqual(errors, []);
    assert.deepEqual(storedIds(), []);
    for (const jobId of [X, Y, Z]) assert.ok(isRetired(stored(), jobId), "every shown entry, even one storage no longer held");
    assertDetailsGone(X, "Title a1");
    assertDetailsGone(Y, "Title b2");
    assert.deepEqual(shownHistory(page), []);
    assert.ok(page.text().includes(HISTORY_EMPTY));
    assert.equal(announced(page), HISTORY_CLEARED_STATUS);
    assert.ok(!page.text().includes(CLEAR_HISTORY_TITLE), "the confirmation closed");
    assert.deepEqual(tabSession.writes, [], "nothing in the tab's session storage");
    assertOnlyReads();
  });

  it("Cancel changes nothing", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    const before = recordJson();
    await click(page, buttonByText(page, "Clear history")!);
    await click(page, dialogButton(page, "Cancel"));
    assert.ok(!page.text().includes(CLEAR_HISTORY_TITLE), "closed");
    assert.equal(recordJson(), before);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"]);
    assert.equal(announced(page), "");
  });

  it("a clear that cannot be stored keeps the dialog open with the reason, changes nothing, and can be tried again", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    const before = recordJson();
    idb.hooks.put = () => quotaExceeded();
    await click(page, buttonByText(page, "Clear history")!);
    const errors = await toastErrors(() => click(page, dialogButton(page, "Clear history")));
    assert.deepEqual(errors, [], "said in the dialog, not behind it");
    assert.ok(page.text().includes(CLEAR_HISTORY_TITLE), "the dialog stays open");
    assert.ok(page.text().includes(HISTORY_CLEAR_FAILED));
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"]);
    assert.equal(recordJson(), before);
    assert.equal(announced(page), "", "no success is announced");
    idb.hooks.put = undefined;
    await click(page, dialogButton(page, "Clear history"));
    assert.deepEqual(storedIds(), []);
    assert.equal(announced(page), HISTORY_CLEARED_STATUS);
    assert.ok(!page.text().includes(CLEAR_HISTORY_TITLE));
  });

  it("a clear whose older-version copy cannot be deleted is announced as incomplete and offers to delete it", async () => {
    storeLegacy([entryFor(X), entryFor(Y)]);
    browserLocal.failRemove.add(LEGACY_HISTORY_STORAGE_KEY);
    const page = await loadPage();
    await click(page, buttonByText(page, "Clear history")!);
    await click(page, dialogButton(page, "Clear history"));
    assert.deepEqual(storedIds(), []);
    assert.equal(announced(page), HISTORY_CLEARED_INCOMPLETE_STATUS);
    assert.ok(page.text().includes(HISTORY_EMPTY));
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE));
    assert.ok(!page.text().includes(CLEAR_HISTORY_TITLE), "the list was cleared: the dialog closed");
    browserLocal.failRemove.clear();
    await click(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    assert.ok(!page.text().includes(HISTORY_RESIDUE_NOTICE));
    assertDetailsGone(X, "Title a1");
    assertDetailsGone(Y, "Title b2");
  });

  it("a job another tab records while the dialog is open is cleared by the confirm; one recorded after it stays", async () => {
    storeHistory([entryFor(X)]);
    const page = await loadPage();
    await click(page, buttonByText(page, "Clear history")!);
    assert.equal((await recordFinishedJob(jobFor(Z, "ready"), null, 2, anotherTab())).kind, "recorded");
    await flush();
    assert.deepEqual(shownHistory(page), ["Title c3", "Title a1"], "the list behind the dialog follows the store");
    await click(page, dialogButton(page, "Clear history"));
    assert.deepEqual(storedIds(), []);
    assert.ok(isRetired(stored(), Z), "recorded before the clear committed: cleared");
    assert.equal((await recordFinishedJob(jobFor(W, "ready"), null, 3, anotherTab())).kind, "recorded");
    await flush();
    assert.deepEqual(shownHistory(page), ["Title e5"], "recorded after the clear: kept");
  });

  it("another tab clearing while the dialog is open: the confirm still completes and the dialog closes", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    await click(page, buttonByText(page, "Clear history")!);
    assert.equal((await clearHistory([], anotherTab())).kind, "done");
    await flush();
    assert.deepEqual(shownHistory(page), []);
    assert.ok(page.text().includes(CLEAR_HISTORY_TITLE), "still open");
    await click(page, dialogButton(page, "Clear history"));
    assert.ok(!page.text().includes(CLEAR_HISTORY_TITLE));
    assert.equal(announced(page), HISTORY_CLEARED_STATUS);
    assert.ok(page.text().includes(HISTORY_EMPTY));
  });
});

describe("announcements", () => {
  it("the same words twice are announced twice: a new node in the status region each time", async () => {
    storeHistory([{ ...entryFor(X), title: "video" }, { ...entryFor(Y), title: "video" }]);
    const page = await loadPage();
    const region = () => {
      // The history section (the hero is a <section> too).
      const [section] = findAll(page.container, (e) => e.tagName === "SECTION" && e.getAttribute("aria-labelledby") !== null);
      const [status] = findAll(section, (e) => e.getAttribute("role") === "status");
      return status;
    };
    assert.equal(region().textContent, "", "silent until something happens");
    await click(page, removeButton(page, "video"));
    const first = region().childNodes[0];
    assert.equal(region().textContent, historyRemovedStatus("video"));
    await click(page, removeButton(page, "video"));
    const second = region().childNodes[0];
    assert.equal(region().textContent, historyRemovedStatus("video"));
    assert.notEqual(second, first, "a new node, so assistive technology announces it again");
  });
});

describe("pages that missed other tabs' notices", () => {
  it("a page restored from the back/forward cache re-reads the list; an ordinary pageshow does not need to", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    assert.equal((await removeHistoryItem(X, unheardTab())).kind, "done");
    await flush();
    await windowEvent({ type: "pageshow", persisted: false });
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"]);
    await windowEvent({ type: "pageshow", persisted: true });
    assert.deepEqual(shownHistory(page), ["Title b2"]);
  });

  it("a tab shown again re-reads the list; hiding it does not", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    assert.equal((await clearHistory([], unheardTab())).kind, "done");
    await flush();
    await visibility("hidden");
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"]);
    await visibility("visible");
    assert.deepEqual(shownHistory(page), []);
    assert.ok(page.text().includes(HISTORY_EMPTY));
  });
});

describe("other tabs", () => {
  it("another tab's removal reaches this page through its notice", async () => {
    storeHistory([entryFor(X), entryFor(Y), entryFor(Z)]);
    const page = await loadPage();
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2", "Title c3"]);
    assert.equal((await removeHistoryItem(Y, anotherTab())).kind, "done");
    await flush();
    assert.deepEqual(shownHistory(page), ["Title a1", "Title c3"]);
    assert.ok(hub.posted.every(([, message]) => message === "changed"), "notices carry no history contents");
  });

  it("storage events re-read the list only for the older version's key in this profile's localStorage", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    assert.equal((await removeHistoryItem(Y, unheardTab())).kind, "done");
    await storageEventFromAnotherTab("vf-theme");
    await storageEventFromAnotherTab(LEGACY_HISTORY_STORAGE_KEY, tabSession);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"], "not a history event: nothing re-read");
    await storageEventFromAnotherTab(LEGACY_HISTORY_STORAGE_KEY);
    assert.deepEqual(shownHistory(page), ["Title a1"]);
  });

  it("a clear in another tab empties this page's list, which says so", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    assert.equal((await clearHistory([], anotherTab())).kind, "done");
    await flush();
    assert.deepEqual(shownHistory(page), []);
    assert.ok(page.text().includes(HISTORY_EMPTY));
    assert.equal(buttonByText(page, "Clear history"), null, "nothing left to clear");
  });

  it("a stale tab removing from its old copy cannot bring back what another tab removed", async () => {
    storeHistory([entryFor(X), entryFor(Y), entryFor(Z)]);
    const stale = await loadPage();
    assert.equal((await removeHistoryItem(X, unheardTab())).kind, "done");
    await flush();
    assert.deepEqual(shownHistory(stale), ["Title a1", "Title b2", "Title c3"], "this tab missed it");
    await click(stale, removeButton(stale, "Title c3"));
    assert.deepEqual(storedIds(), [Y], "the change read the stored record, not this tab's copy: X is not listed");
    assert.deepEqual(shownHistory(stale), ["Title b2"]);
  });

  it("a new job ending in another tab after a clear appears here", async () => {
    storeHistory([entryFor(X)]);
    const page = await loadPage();
    assert.equal((await clearHistory([X], anotherTab())).kind, "done");
    assert.equal((await recordFinishedJob(jobFor(Z, "ready"), null, 2, anotherTab())).kind, "recorded");
    await flush();
    assert.deepEqual(shownHistory(page), ["Title c3"]);
  });

  it("an older version's tab: what it records is imported; a removed job it writes back is dropped and deleted while its fingerprint is kept", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    browserLocal.setItem(LEGACY_HISTORY_STORAGE_KEY, JSON.stringify([entryFor(Z), entryFor(X), entryFor(Y)]));
    await storageEventFromAnotherTab(LEGACY_HISTORY_STORAGE_KEY);
    assert.deepEqual(new Set(shownHistory(page)), new Set(["Title a1", "Title b2", "Title c3"]));
    assert.notEqual(browserLocal.getItem(LEGACY_HISTORY_STORAGE_KEY), null, "imported; the older tab keeps its own list");

    await click(page, removeButton(page, "Title a1"));
    assert.equal(browserLocal.getItem(LEGACY_HISTORY_STORAGE_KEY), null, "a job in it left the list: its copy is deleted");
    // The older tab still has X in its own copy and writes it back.
    browserLocal.setItem(LEGACY_HISTORY_STORAGE_KEY, JSON.stringify([entryFor(X), entryFor(Z), entryFor(Y)]));
    await storageEventFromAnotherTab(LEGACY_HISTORY_STORAGE_KEY);
    assert.ok(!shownHistory(page).includes("Title a1"), "not shown again");
    assert.ok(!storedIds().includes(X));
    assertDetailsGone(X, "Title a1");
  });
});

describe("storage that is missing, fails or cannot be read", () => {
  it("with site data blocked the page still works and shows no history", async () => {
    localBlocked = true;
    idb.hooks.open = () => new DOMException("The operation is insecure.", "SecurityError");
    rememberJob(X);
    answers(X, "ready");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    await flush();
    assert.deepEqual(shownHistory(page), []);
  });

  it("without IndexedDB: no history is shown or recorded, and an older version's copy is left as it is", async () => {
    Object.defineProperty(globalThis, "indexedDB", { value: undefined, configurable: true, writable: true });
    storeLegacy([entryFor(X)]);
    const legacy = browserLocal.getItem(LEGACY_HISTORY_STORAGE_KEY);
    rememberJob(Z);
    answers(Z, "ready");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    await flush();
    assert.deepEqual(shownHistory(page), []);
    assert.equal(browserLocal.getItem(LEGACY_HISTORY_STORAGE_KEY), legacy);
    assert.deepEqual(browserLocal.writes, []);
  });

  it("a list already shown is kept when the store later cannot be opened", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    idb.hooks.open = () => new DOMException("Internal error opening backing store", "UnknownError");
    idb.closeAllConnections();
    const opensBefore = idb.log.filter((line) => line === "open this tab").length;
    await visibility("visible");
    assert.ok(idb.log.filter((line) => line === "open this tab").length > opensBefore, "the page did try to read again");
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"], "not blanked by a failed read");
  });

  it("while localStorage refuses reads, the stored list is shown at once and a job that ends is recorded (review 3)", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    browserLocal.failGet = true;
    rememberJob(RUNNING);
    const status = holdStatus(RUNNING, { first: "downloading" });
    const page = await loadPage();
    await waitFor(() => network.requests.filter((r) => r.endsWith(`${RUNNING}/status`)).length >= 2, "the next read in flight", 3_000);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"], "the page load shows the stored list");
    assert.ok(!page.text().includes(HISTORY_RESIDUE_NOTICE), "nothing is known to be left over");
    await status.release("ready");
    await waitFor(() => shownHistory(page).length === 3, "the outcome to be recorded");
    assert.deepEqual(shownHistory(page), ["Title d4", "Title a1", "Title b2"]);
  });

  it("details known to be left over stay offered while localStorage refuses reads, through a job ending here (review 3)", async () => {
    storeLegacy([entryFor(X), entryFor(Y)]);
    browserLocal.failRemove.add(LEGACY_HISTORY_STORAGE_KEY);
    rememberJob(RUNNING);
    const status = holdStatus(RUNNING, { first: "downloading" });
    const page = await loadPage();
    await waitFor(() => network.requests.filter((r) => r.endsWith(`${RUNNING}/status`)).length >= 2, "the next read in flight", 3_000);
    await click(page, removeButton(page, "Title a1"));
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "X's details could not be deleted");
    browserLocal.failGet = true;
    await status.release("ready");
    await waitFor(() => shownHistory(page).includes("Title d4"), "the outcome to be recorded");
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "a record that cannot read the older copy keeps the notice");
    assert.ok(buttonByText(page, HISTORY_RESIDUE_ACTION), "and its retry");
    assert.ok(browserLocal.contents().includes('"Title a1"'), "the details are indeed still there");
  });

  it("a page load that imports and pushes out an older copy's entries, then cannot read it: the notice is shown (review 4)", async () => {
    storeHistory(Array.from({ length: 8 }, (_, i) => entryFor(id(0x100 + i))));
    const older = [entryFor(X), entryFor(Y)].map((item) => ({ ...item, completedAt: 1 })); // older than the eight listed
    storeLegacy(older);
    idb.hooks.commit = () => {
      browserLocal.failGet = true; // read in the import's transaction, refused right after it
      return null;
    };
    const page = await loadPage();
    idb.hooks.commit = undefined;
    assert.ok(isRetired(stored(), X) && isRetired(stored(), Y), "both pushed out (retired) by the import");
    assert.ok(browserLocal.contents().includes('"Title a1"'), "X's details are still stored in this browser");
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "the notice says so");
    assert.ok(buttonByText(page, HISTORY_RESIDUE_ACTION), "with its retry");
  });

  it("an 'incomplete' removal answered after a newer read that could not tell: the notice and its retry are shown (review 4)", async () => {
    storeLegacy([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    assert.ok(!page.text().includes(HISTORY_RESIDUE_NOTICE));
    const reads = browserLocal.getItem;
    let commits = 0;
    idb.hooks.commit = () => {
      commits += 1;
      if (commits !== 1) return null;
      // While the removal commits, an older version's tab records Z (its own list still holds X), and its `storage`
      // event makes this page read the list again (a newer request).
      browserLocal.setItem(LEGACY_HISTORY_STORAGE_KEY, JSON.stringify([entryFor(Z), entryFor(X), entryFor(Y)]));
      for (const entry of [...windowListeners]) {
        if (entry.type === "storage") entry.listener({ type: "storage", key: LEGACY_HISTORY_STORAGE_KEY, storageArea: browserLocal });
      }
      // The removal's clean-up still reads the key (it changed: another import round); every read after that is refused.
      let armed = true;
      browserLocal.getItem = function (this: typeof browserLocal, key: string) {
        const value = reads.call(browserLocal, key);
        if (armed) {
          armed = false;
          browserLocal.failGet = true;
        }
        return value;
      } as typeof browserLocal.getItem;
      return null;
    };
    try {
      await click(page, removeButton(page, "Title a1"));
      await flush();
    } finally {
      idb.hooks.commit = undefined;
      browserLocal.getItem = reads;
    }
    assert.ok(commits >= 3, `the removal, the newer read and the removal's second round committed (${commits})`);
    assert.ok(browserLocal.contents().includes('"Title a1"'), "X's details are still stored");
    assert.equal(announced(page), historyRemoveIncompleteStatus("Title a1"));
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "the newer read could not tell; the removal could");
    assert.ok(buttonByText(page, HISTORY_RESIDUE_ACTION));
  });

  it("the same with localStorage readable throughout: removed, announced, nothing left (review 4)", async () => {
    storeLegacy([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    let commits = 0;
    idb.hooks.commit = () => {
      commits += 1;
      if (commits !== 1) return null;
      browserLocal.setItem(LEGACY_HISTORY_STORAGE_KEY, JSON.stringify([entryFor(Z), entryFor(X), entryFor(Y)]));
      for (const entry of [...windowListeners]) {
        if (entry.type === "storage") entry.listener({ type: "storage", key: LEGACY_HISTORY_STORAGE_KEY, storageArea: browserLocal });
      }
      return null;
    };
    try {
      await click(page, removeButton(page, "Title a1"));
      await flush();
    } finally {
      idb.hooks.commit = undefined;
    }
    assert.equal(announced(page), historyRemovedStatus("Title a1"));
    assert.ok(!page.text().includes(HISTORY_RESIDUE_NOTICE));
    assert.deepEqual(shownHistory(page), ["Title b2", "Title c3"], "Z, recorded by the older tab meanwhile, is imported");
    assertDetailsGone(X, "Title a1");
  });

  it("'Delete leftover details' that cannot read the key back says it could not confirm, never that it failed (review 4)", async () => {
    storeLegacy([entryFor(X), entryFor(Y)]);
    browserLocal.failRemove.add(LEGACY_HISTORY_STORAGE_KEY);
    const page = await loadPage();
    await click(page, removeButton(page, "Title a1"));
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE));
    browserLocal.failRemove.clear();
    const own = browserLocal as unknown as { removeItem: (key: string) => void };
    own.removeItem = (key: string) => {
      BrowserStorage.prototype.removeItem.call(browserLocal, key);
      if (key === LEGACY_HISTORY_STORAGE_KEY) browserLocal.failGet = true; // deleted; reading it back is refused
    };
    try {
      const errors = await toastErrors(() => click(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!));
      assert.equal(browserLocal.contents().includes(LEGACY_HISTORY_STORAGE_KEY), false, "it was in fact deleted");
      assert.deepEqual(errors, [HISTORY_RESIDUE_FAILED], "'We couldn't confirm that …': true, since it could not be read back");
      assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "not reported done: the retry stays");
    } finally {
      delete (browserLocal as unknown as { removeItem?: unknown }).removeItem;
    }
    browserLocal.failGet = false;
    await click(page, buttonByText(page, HISTORY_RESIDUE_ACTION)!);
    assert.equal(announced(page), HISTORY_RESIDUE_DELETED_STATUS, "readable again: checked, done");
    assert.ok(!page.text().includes(HISTORY_RESIDUE_NOTICE));
  });

  it("a notice already shown stays when the tab is shown again and the re-read cannot check the key (review 4)", async () => {
    storeLegacy([entryFor(X), entryFor(Y)]);
    browserLocal.failRemove.add(LEGACY_HISTORY_STORAGE_KEY);
    const page = await loadPage();
    await click(page, removeButton(page, "Title a1"));
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE));
    browserLocal.failGet = true;
    const attempts = browserLocal.readAttempts;
    await visibility("visible");
    assert.ok(browserLocal.readAttempts > attempts, "the re-read ran and reached the refused read");
    assert.ok(page.text().includes(HISTORY_RESIDUE_NOTICE), "the notice stays");
  });

  it("malformed stored data never breaks the page", async () => {
    idb.seed(HISTORY_DB_NAME, HISTORY_STORE_NAME, HISTORY_RECORD_KEY, {
      format: 1,
      items: ["junk", { jobId: Y, status: "ready", title: "Title b2" }],
      retired: "nope",
      retiredSince: {},
    });
    storeLegacy([null, { jobId: X, status: "ready", title: { x: 1 } }, 5]);
    const page = await loadPage();
    assert.deepEqual(shownHistory(page), ["Title b2", "Video"]);
  });
});

describe("recent links", () => {
  it("'Clear recent links' clears that list only: not the history, not the tab's job", async () => {
    storeHistory([entryFor(X)]);
    tabSession.setItem(RECENT_URLS_STORAGE_KEY, JSON.stringify(["https://www.example.com/a", "https://www.example.com/b"]));
    rememberJob(Y);
    answers(Y, "ready");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    // The restored job's ready outcome was recorded on load (first observation).
    await waitFor(() => shownHistory(page).length === 2, "the restored job's outcome");
    const historyBefore = shownHistory(page);
    const storedBefore = recordJson();
    const clear = buttonByText(page, "Clear recent links");
    assert.ok(clear, "offered while there are recent links");
    browserLocal.writes.length = 0;
    tabSession.writes.length = 0;
    await click(page, clear);
    assert.equal(tabSession.getItem(RECENT_URLS_STORAGE_KEY), null);
    assert.deepEqual(tabSession.writes, [`remove ${RECENT_URLS_STORAGE_KEY}`], "one key removed, nothing else");
    assert.equal(tabSession.getItem(ACTIVE_JOB_STORAGE_KEY), JSON.stringify({ v: 1, jobId: Y }));
    assert.deepEqual(browserLocal.writes, [], "nothing written to localStorage");
    assert.equal(recordJson(), storedBefore, "the download history is untouched");
    assert.deepEqual(shownHistory(page), historyBefore);
    assert.equal(buttonByText(page, "Clear recent links"), null, "nothing left to clear");
    assert.ok(page.text().includes("Recent links cleared."), "announced");
    assert.ok(page.text().includes("Your video is ready"), "the job is still shown");
    assertOnlyReads();
  });

  it("keeps the link typed in the field", async () => {
    tabSession.setItem(RECENT_URLS_STORAGE_KEY, JSON.stringify(["https://www.example.com/a"]));
    const page = await loadPage();
    const [input] = findAll(page.container, (e) => e.tagName === "INPUT" && e.getAttribute("aria-label") === "Video URL");
    assert.ok(input, "the URL field");
    await typeInto(page, input, "https://www.example.com/watch?v=typed");
    const typed = () => (input as unknown as { value: string }).value;
    assert.equal(typed(), "https://www.example.com/watch?v=typed");
    assert.ok(page.text().includes("Detected: example.com"), "the page took the typed link");
    await click(page, buttonByText(page, "Clear recent links")!);
    assert.equal(tabSession.getItem(RECENT_URLS_STORAGE_KEY), null);
    assert.equal(typed(), "https://www.example.com/watch?v=typed", "the typed link is kept");
    assert.ok(page.text().includes("Detected: example.com"));
  });

  it("a clear the tab's storage refuses is reported, not announced as done", async () => {
    tabSession.setItem(RECENT_URLS_STORAGE_KEY, JSON.stringify(["https://www.example.com/a"]));
    const page = await loadPage();
    tabSession.failRemove = true;
    await click(page, buttonByText(page, "Clear recent links")!);
    assert.ok(page.text().includes("We couldn't clear recent links in this browser."));
    assert.ok(!page.text().includes("Recent links cleared."));
    assert.ok(buttonByText(page, "Clear recent links"), "still offered: the links are still there");
    assert.equal(tabSession.getItem(RECENT_URLS_STORAGE_KEY), JSON.stringify(["https://www.example.com/a"]));
  });

  it("is not offered when there are no recent links", async () => {
    const page = await loadPage();
    assert.equal(buttonByText(page, "Clear recent links"), null);
  });

  it("'Try a sample clip' is unavailable while a download runs: pressing it changes nothing", async () => {
    tabSession.setItem(RECENT_URLS_STORAGE_KEY, JSON.stringify(["https://www.example.com/a"]));
    rememberJob(RUNNING);
    answers(RUNNING, "downloading");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Title d4"), "the running job");
    const sample = buttonByText(page, "Try a sample clip");
    assert.ok(sample, "the sample link");
    assert.equal(sample.getAttribute("disabled"), "", "disabled, like the field and Analyze");
    await click(page, sample);
    await settle(20);
    assert.ok(page.text().includes("Title d4"), "the running download is still shown");
    assert.equal(tabSession.getItem(ACTIVE_JOB_STORAGE_KEY), JSON.stringify({ v: 1, jobId: RUNNING }));
    assert.ok(!network.requests.some((r) => r.includes("/api/analyze")), "no analysis was started");
    assert.equal(tabSession.getItem(RECENT_URLS_STORAGE_KEY), JSON.stringify(["https://www.example.com/a"]), "no link remembered");
  });
});
