import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { act, createElement, StrictMode, type ComponentType } from "react";
import type { Root } from "react-dom/client";
import ts from "typescript";
import { ACTIVE_JOB_STORAGE_KEY, writeActiveJob } from "@/lib/active-job-storage";
import { RECENT_URLS_STORAGE_KEY, type HistoryItem, type PolledJob } from "@/lib/client-api";
import {
  HISTORY_EVICTED_STORAGE_KEY,
  HISTORY_REMOVED_STORAGE_KEY,
  HISTORY_STORAGE_KEY,
  clearHistory,
  historyJobKey,
  recordFinishedJob,
  removeHistoryItem,
} from "@/lib/download-history";
import { HISTORY_EMPTY, HISTORY_REMOVE_FAILED } from "@/lib/download-history-ui";
import { historyEntryForJob } from "@/lib/downloader-state";
import { polledJob } from "@/lib/job-status-poll.fixtures";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 — the download history's
 * lifecycle through the REAL `/` page.
 *
 * The page (`Home`: the access gate around the downloader) is mounted by React
 * 19's own client renderer in development mode, as in
 * private-access-gate-lifecycle.test.ts, whose minimal DOM double is copied
 * below unchanged. So the route's own effects do everything: the LD-4b restore,
 * the status poller, the finished-job effect that records history, and the
 * listeners that refresh the list. Only `fetch`, the two storages and the
 * window's listener registry are doubles: every request is recorded, every
 * storage write is logged, and a `storage` event is delivered exactly as a
 * browser delivers it to the OTHER tabs.
 *
 * What a person does on the page is a click on the page's own controls (the
 * same root-listener click the gate test uses). The clear-history DIALOG is
 * Radix UI and needs a real DOM, so its confirm is exercised in the browser
 * review kit; here, a clear made in another tab is `clearHistory` — the same
 * function the confirm calls — followed by that tab's storage event.
 */

// Node strips types from .ts but cannot load .tsx; see source-quality-render.test.ts.
registerHooks({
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
// This file's own doubles: failing storage, a window with a listener registry.

/** localStorage of this browser profile, shared by its tabs; writes can be made to fail. */
class BrowserStorage extends LoggedStorage {
  readonly failSet = new Set<string>();

  setItem(key: string, value: string): void {
    if (this.failSet.has(key)) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    super.setItem(key, value);
  }
}

const fakeDocument = new FakeDocument();
const tabSession = new LoggedStorage();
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
Object.defineProperty(globalThis, "sessionStorage", { value: tabSession, configurable: true, writable: true });
Object.defineProperty(globalThis, "localStorage", { get: () => fakeWindow.localStorage, configurable: true });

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

  reset(): void {
    this.requests.length = 0;
    this.plans.clear();
  },

  async fetch(input: unknown, init?: { method?: string }): Promise<Response> {
    const path = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    network.requests.push(`${method} ${path}`);
    if (method === "GET" && path === "/api/access/session") return json(200, DEVELOPMENT_BYPASS);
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
function holdStatus(jobId: string): { release: (status: PolledJob["status"]) => Promise<void> } {
  let answer!: (response: Response) => void;
  const held = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  network.plans.set(jobId, [() => held]);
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

function storeHistory(items: HistoryItem[]): void {
  browserLocal.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items));
  browserLocal.writes.length = 0;
}

function rememberJob(jobId: string): void {
  assert.ok(writeActiveJob(jobId, tabSession), "the test stores a job id");
  tabSession.writes.length = 0;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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

/** A pointer click (detail 1), delivered to React's listeners on the root container. */
async function click(page: Page, target: FakeElement): Promise<void> {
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
    detail: 1,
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
  });
}

/** Another tab changed `key` in this profile's localStorage: the event this window receives. */
async function storageEventFromAnotherTab(key: string | null, storageArea: Storage = browserLocal): Promise<void> {
  await act(async () => {
    for (const entry of [...windowListeners]) {
      if (entry.type === "storage") entry.listener({ type: "storage", key, storageArea, newValue: null, oldValue: null, url: "" });
    }
    await pause(0);
  });
}

const historyWrites = () => browserLocal.writes.filter((w) => w.includes(HISTORY_STORAGE_KEY) && !w.includes(":v1"));
const storedIds = (): string[] => JSON.parse(browserLocal.getItem(HISTORY_STORAGE_KEY) ?? "[]").map((i: HistoryItem) => i.jobId);
const listed = (key: string): string[] => (JSON.parse(browserLocal.getItem(key) ?? '{"keys":[]}') as { keys: string[] }).keys;

/** Only access checks and status reads: removing, clearing and recording send nothing. */
function assertOnlyReads(): void {
  const others = network.requests.filter((r) => r !== "GET /api/access/session" && !/^GET \/api\/download\/[0-9a-f]{32}\/status$/.test(r));
  assert.deepEqual(others, [], "no request other than access checks and status reads");
}

afterEach(async () => {
  for (const root of mounted) {
    await act(async () => {
      root.unmount();
    });
  }
  mounted.clear();
  fakeDocument.body.childNodes.length = 0;
  network.reset();
  tabSession.reset();
  browserLocal.reset();
  browserLocal.failSet.clear();
  localBlocked = false;
  assert.equal(windowListeners.filter((e) => e.type === "storage").length, 0, "every page removed its listeners");
});

// ----------------------------------------------------------------------------

describe("a removed entry never comes back through the page's own paths", () => {
  it("baseline (LD-4b): a reload that finds a recorded ready job shows it again and leaves its entry as it is", async () => {
    storeHistory([entryFor(X)]);
    rememberJob(X);
    answers(X, "ready");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    assert.deepEqual(shownHistory(page), ["Title a1"]);
    assert.deepEqual(historyWrites(), [], "its entry is not rewritten");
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
      // Decisive first: stored, shown, nothing else touched.
      assert.deepEqual(storedIds(), [Y]);
      assert.deepEqual(listed(HISTORY_REMOVED_STORAGE_KEY), [historyJobKey(X)]);
      assert.deepEqual(shownHistory(page), ["Title b2"]);
      assert.equal(downloadHref(page), link, "the ready link is untouched");
      assert.ok(page.text().includes("Your video is ready"), "the job is still shown");
      assert.deepEqual(tabSession.writes, [], "the tab's reattachment record is untouched");
      assert.equal(tabSession.getItem(ACTIVE_JOB_STORAGE_KEY), JSON.stringify({ v: 1, jobId: X }));
      const statusReadsBefore = network.requests.length;

      await page.unmount();
      browserLocal.writes.length = 0;
      const reloaded = await loadPage({ strict });
      await waitFor(() => reloaded.text().includes("Your video is ready"), "the job restored again");
      assert.ok(network.requests.length > statusReadsBefore, "the reload read the job's status again");
      assert.equal(downloadHref(reloaded), link);
      assert.deepEqual(shownHistory(reloaded), ["Title b2"]);
      assert.deepEqual(historyWrites(), [], "the restored job was not written back");
      assert.deepEqual(storedIds(), [Y]);
      assertOnlyReads();
    });
  }

  for (const status of ["failed", "cancelled"] as const) {
    it(`a ${status} job: recorded once when it is first seen ending, removed, and never recorded again`, async () => {
      rememberJob(Z);
      answers(Z, status);
      const page = await loadPage();
      await waitFor(() => shownHistory(page).length === 1, "the outcome to be recorded");
      assert.deepEqual(storedIds(), [Z]);
      await click(page, removeButton(page, "Title c3"));
      assert.deepEqual(storedIds(), []);
      assert.ok(page.text().includes(HISTORY_EMPTY), "the emptied list says so");
      await page.unmount();
      browserLocal.writes.length = 0;
      const reloaded = await loadPage();
      await waitFor(() => network.requests.filter((r) => r.endsWith(`${Z}/status`)).length >= 2, "the second status read");
      await settle(20);
      assert.deepEqual(historyWrites(), []);
      assert.deepEqual(shownHistory(reloaded), []);
    });
  }

  it("the same tab duplicated (its session copied) after a clear: nothing is put back", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    rememberJob(X);
    answers(X, "ready");
    // The clear happened elsewhere, before this copy of the tab loads.
    assert.deepEqual(clearHistory([X, Y], browserLocal), { ok: true });
    browserLocal.writes.length = 0;
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    await settle(20);
    assert.deepEqual(historyWrites(), []);
    assert.deepEqual(shownHistory(page), []);
    assert.ok(!page.text().includes(HISTORY_EMPTY), "a page that loads with no history shows no section");
  });

  it("a job pushed out by the eight-entry limit is not written back when its tab reloads", async () => {
    storeHistory(Array.from({ length: 8 }, (_, n) => entryFor(id(0x100 + n))));
    // X ends in another tab: X is recorded and the oldest entry is pushed out.
    const oldest = id(0x107);
    assert.equal(recordFinishedJob(jobFor(X, "ready"), null, 1, browserLocal), "recorded");
    assert.deepEqual(listed(HISTORY_EVICTED_STORAGE_KEY), [historyJobKey(oldest)]);
    rememberJob(oldest);
    answers(oldest, "ready");
    browserLocal.writes.length = 0;
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    await settle(20);
    assert.deepEqual(historyWrites(), []);
    assert.ok(!storedIds().includes(oldest));
  });

  it("a transport failure or a gone job is never recorded as an outcome", async () => {
    rememberJob(Z);
    answers(Z, 500);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${Z}/status`)), "a status read");
    await settle(50);
    assert.deepEqual(historyWrites(), [], "a 500 is not an outcome");
    await page.unmount();

    tabSession.reset();
    rememberJob(Y);
    // No plan for Y: the status route answers NOT_FOUND.
    const second = await loadPage();
    await waitFor(() => second.text().includes("no longer available"), "the restore notice");
    assert.deepEqual(historyWrites(), [], "NOT_FOUND is not an outcome");
  });
});

describe("answers that arrive after the person acted", () => {
  it("a terminal status already in flight when the entry was removed does not bring it back", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    rememberJob(X);
    const status = holdStatus(X);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${X}/status`)), "the status read in flight");
    assert.ok(!page.text().includes("Your video is ready"), "still restoring");
    // The person removes X from the list while the page is still restoring it.
    await click(page, removeButton(page, "Title a1"));
    assert.deepEqual(storedIds(), [Y]);
    browserLocal.writes.length = 0;
    await status.release("ready");
    await waitFor(() => page.text().includes("Your video is ready"), "the late answer to be shown");
    await settle(20);
    assert.deepEqual(historyWrites(), [], "the late terminal answer did not write X back");
    assert.deepEqual(shownHistory(page), ["Title b2"]);
  });

  it("an answer in flight when history was cleared: a job already recorded stays cleared", async () => {
    storeHistory([entryFor(X)]);
    rememberJob(X);
    const status = holdStatus(X);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${X}/status`)), "the status read in flight");
    assert.deepEqual(clearHistory([X], browserLocal), { ok: true });
    await storageEventFromAnotherTab(HISTORY_STORAGE_KEY);
    browserLocal.writes.length = 0;
    await status.release("cancelled");
    await waitFor(() => page.text().includes("cancel"), "the late answer to be shown");
    await settle(20);
    assert.deepEqual(historyWrites(), []);
    assert.deepEqual(shownHistory(page), []);
  });

  it("an answer in flight when history was cleared: a job never recorded before is recorded", async () => {
    storeHistory([entryFor(X)]);
    rememberJob(Z);
    const status = holdStatus(Z);
    const page = await loadPage();
    await waitFor(() => network.requests.some((r) => r.endsWith(`${Z}/status`)), "the status read in flight");
    assert.deepEqual(clearHistory([X], browserLocal), { ok: true });
    await storageEventFromAnotherTab(HISTORY_STORAGE_KEY);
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
    answers(RUNNING, "downloading", "ready");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Regression") || page.text().includes("Title d4"), "the running job");
    // History is cleared (in this or another tab) while the job runs.
    assert.deepEqual(clearHistory([X], browserLocal), { ok: true });
    await storageEventFromAnotherTab(HISTORY_STORAGE_KEY);
    assert.deepEqual(shownHistory(page), []);
    await waitFor(() => page.text().includes("Your video is ready"), "the job to end", 6_000);
    await waitFor(() => shownHistory(page).length === 1, "the outcome to be recorded");
    assert.deepEqual(storedIds(), [RUNNING]);
    assert.deepEqual(shownHistory(page), ["Title d4"]);
    // Observed again (a reload): still one entry.
    await page.unmount();
    browserLocal.writes.length = 0;
    const reloaded = await loadPage();
    await waitFor(() => reloaded.text().includes("Your video is ready"), "the restored job");
    await settle(20);
    assert.deepEqual(historyWrites(), []);
    assert.deepEqual(storedIds(), [RUNNING]);
    assertOnlyReads();
  });
});

describe("other tabs", () => {
  it("a removal in another tab reaches this page through the storage event; unrelated events change nothing", async () => {
    storeHistory([entryFor(X), entryFor(Y), entryFor(Z)]);
    const page = await loadPage();
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2", "Title c3"]);
    assert.deepEqual(removeHistoryItem(Y, browserLocal), { ok: true });
    await storageEventFromAnotherTab("vf-theme");
    await storageEventFromAnotherTab(HISTORY_REMOVED_STORAGE_KEY, tabSession);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2", "Title c3"], "not a history event: nothing re-read");
    await storageEventFromAnotherTab(HISTORY_REMOVED_STORAGE_KEY);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title c3"]);
  });

  it("a clear in another tab empties this page's list, which says so", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    assert.deepEqual(clearHistory([], browserLocal), { ok: true });
    await storageEventFromAnotherTab(HISTORY_STORAGE_KEY);
    assert.deepEqual(shownHistory(page), []);
    assert.ok(page.text().includes(HISTORY_EMPTY));
    assert.equal(buttonByText(page, "Clear history"), null, "nothing left to clear");
  });

  it("a stale tab removing from its old copy can never bring back what another tab removed", async () => {
    storeHistory([entryFor(X), entryFor(Y), entryFor(Z)]);
    const stale = await loadPage();
    // Another tab removes X; this tab misses the event and still shows X.
    assert.deepEqual(removeHistoryItem(X, browserLocal), { ok: true });
    assert.deepEqual(shownHistory(stale), ["Title a1", "Title b2", "Title c3"]);
    await click(stale, removeButton(stale, "Title c3"));
    assert.deepEqual(storedIds(), [Y], "storage was re-read; X stays removed");
    assert.deepEqual(shownHistory(stale), ["Title b2"]);
  });

  it("a new job ending in another tab after a clear appears here", async () => {
    storeHistory([entryFor(X)]);
    const page = await loadPage();
    clearHistory([X], browserLocal);
    await storageEventFromAnotherTab(HISTORY_STORAGE_KEY);
    assert.equal(recordFinishedJob(jobFor(Z, "ready"), null, 2, browserLocal), "recorded");
    await storageEventFromAnotherTab(HISTORY_STORAGE_KEY);
    assert.deepEqual(shownHistory(page), ["Title c3"]);
  });
});

describe("storage that fails or cannot be read", () => {
  it("a removal that cannot be stored keeps the entry, says so, and changes nothing", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    browserLocal.failSet.add(HISTORY_REMOVED_STORAGE_KEY);
    const errors: unknown[] = [];
    const original = toast.error;
    toast.error = ((message: unknown) => {
      errors.push(message);
      return 0;
    }) as typeof toast.error;
    try {
      await click(page, removeButton(page, "Title a1"));
    } finally {
      toast.error = original;
    }
    assert.deepEqual(errors, [HISTORY_REMOVE_FAILED]);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"]);
    assert.deepEqual(storedIds(), [X, Y]);
  });

  it("with site data blocked the page still works and shows no history", async () => {
    localBlocked = true;
    rememberJob(X);
    answers(X, "ready");
    const page = await loadPage();
    await waitFor(() => page.text().includes("Your video is ready"), "the restored job");
    assert.deepEqual(shownHistory(page), []);
  });

  it("a list already shown is kept when storage later cannot be read", async () => {
    storeHistory([entryFor(X), entryFor(Y)]);
    const page = await loadPage();
    localBlocked = true;
    await storageEventFromAnotherTab(HISTORY_STORAGE_KEY, browserLocal);
    assert.deepEqual(shownHistory(page), ["Title a1", "Title b2"], "not blanked by a failed read");
  });

  it("a malformed history and malformed id lists never break the page", async () => {
    browserLocal.setItem(HISTORY_STORAGE_KEY, JSON.stringify([null, { jobId: X, status: "ready", title: { x: 1 } }, 5]));
    browserLocal.setItem(HISTORY_REMOVED_STORAGE_KEY, "{");
    browserLocal.setItem(HISTORY_EVICTED_STORAGE_KEY, JSON.stringify({ v: 1, keys: [3, "zz"] }));
    browserLocal.writes.length = 0;
    const page = await loadPage();
    assert.deepEqual(shownHistory(page), ["Video"]);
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
    const storedBefore = browserLocal.getItem(HISTORY_STORAGE_KEY);
    const clear = buttonByText(page, "Clear recent links");
    assert.ok(clear, "offered while there are recent links");
    browserLocal.writes.length = 0;
    tabSession.writes.length = 0;
    await click(page, clear);
    assert.equal(tabSession.getItem(RECENT_URLS_STORAGE_KEY), null);
    assert.deepEqual(tabSession.writes, [`remove ${RECENT_URLS_STORAGE_KEY}`], "one key removed, nothing else");
    assert.equal(tabSession.getItem(ACTIVE_JOB_STORAGE_KEY), JSON.stringify({ v: 1, jobId: Y }));
    assert.deepEqual(browserLocal.writes, [], "the download history is untouched");
    assert.equal(browserLocal.getItem(HISTORY_STORAGE_KEY), storedBefore);
    assert.deepEqual(shownHistory(page), historyBefore);
    assert.equal(buttonByText(page, "Clear recent links"), null, "nothing left to clear");
    assert.ok(page.text().includes("Recent links cleared."), "announced");
    assert.ok(page.text().includes("Your video is ready"), "the job is still shown");
    assertOnlyReads();
  });

  it("is not offered when there are no recent links", async () => {
    const page = await loadPage();
    assert.equal(buttonByText(page, "Clear recent links"), null);
  });
});
