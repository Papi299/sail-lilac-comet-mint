/**
 * TEST DOUBLES for the download history store (VIDEOFETCH-DOWNLOAD-HISTORY-
 * CONTROLS-AND-SIZE-UX-001B). Imported by tests only; the app never imports
 * this file.
 *
 * `FakeIndexedDB` is an in-memory IndexedDB with the semantics the store
 * relies on, so its transaction discipline can be tested deterministically in
 * Node (real browsers are covered by the review kit):
 *
 *  - every tab (`backend.tab()`) gets its own factory, connections and
 *    transactions, all over ONE backing store, as tabs of one origin share one
 *    database;
 *  - transactions run one at a time, in creation order, across every tab (a
 *    valid IndexedDB schedule: readwrite transactions on one store never
 *    overlap, and each reads what the previous ones committed);
 *  - a request may be placed only while its transaction is active — in the
 *    task that created it, or in a request callback — and a transaction with
 *    no pending request after that commits on its own (auto-commit);
 *  - writes are staged and reach the store only at commit; a failed request
 *    (unless its error event is cancelled), an exception thrown in a callback,
 *    an explicit abort, or a failing commit leaves the store exactly as it was;
 *  - values are structured-cloned in and out.
 *
 * Every step is a task. `hold()` stops the tasks so a test can interleave
 * operations of several tabs one task at a time (`step()`), then `release()`.
 * Hooks inject failures: refuse to open, fail a put, fail a commit.
 */

type Listener = (event: FakeEvent) => void;

export class FakeEvent {
  defaultPrevented = false;
  readonly type: string;
  readonly target: unknown;
  constructor(type: string, target: unknown) {
    this.type = type;
    this.target = target;
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
}

function domError(name: string, message = name): DOMException {
  return new DOMException(message, name);
}

type DatabaseData = { version: number; stores: Map<string, Map<string, unknown>> };

export type FakeIdbHooks = {
  /** An error refuses every open while set. */
  open?: () => Error | null;
  /** An error fails that put (the request's error event, then — unless cancelled — the transaction aborts). */
  put?: (key: string, value: unknown) => Error | null;
  /** An error makes that commit fail: the transaction aborts and nothing is written. */
  commit?: (tx: FakeTransaction) => Error | null;
};

export class FakeIndexedDB {
  readonly hooks: FakeIdbHooks = {};
  /** "open <tab>", "begin <id> <mode> <durability> <tab>", "commit <id>", "abort <id>": the order things happened in. */
  readonly log: string[] = [];
  private readonly databases = new Map<string, DatabaseData>();
  private readonly waiting: FakeTransaction[] = [];
  private running: FakeTransaction | null = null;
  private readonly tasks: (() => void)[] = [];
  private holding = false;
  private nextTransactionId = 1;
  readonly connections = new Set<FakeConnection>();

  /** A tab's `indexedDB`: its own factory object over this backing store. */
  tab(name = "tab"): IDBFactory {
    return new FakeFactory(this, name) as unknown as IDBFactory;
  }

  // --- scheduling -----------------------------------------------------------

  /** Queues one task (a macrotask, as the browser's IndexedDB tasks are). */
  task(run: () => void): void {
    this.tasks.push(run);
    if (!this.holding) setImmediate(() => this.runOne());
  }

  private runOne(): void {
    const run = this.tasks.shift();
    run?.();
  }

  /** Stops running tasks until `step()` or `release()`. */
  hold(): void {
    this.holding = true;
  }

  /** Runs every held task, and later ones, as they come. */
  release(): void {
    this.holding = false;
    for (let i = 0; i < this.tasks.length; i += 1) setImmediate(() => this.runOne());
  }

  get pendingTasks(): number {
    return this.tasks.length;
  }

  get held(): boolean {
    return this.holding;
  }

  /** While held: runs ONE task, then lets the promise reactions it caused settle. False when none was queued. */
  async step(): Promise<boolean> {
    const run = this.tasks.shift();
    if (!run) {
      await turns(2);
      return false;
    }
    run();
    await turns(2);
    return true;
  }

  /** Waits until nothing is queued or running (not while held). */
  async settle(): Promise<void> {
    if (this.holding) throw new Error("settle() while held: release() first");
    let quiet = 0;
    while (quiet < 3) {
      await turns(1);
      quiet = this.tasks.length === 0 && this.running === null && this.waiting.length === 0 ? quiet + 1 : 0;
    }
  }

  // --- the backing store ----------------------------------------------------

  /** The committed value (a clone), as the browser has it on disk. */
  committed(database: string, store: string, key: string): unknown {
    const value = this.databases.get(database)?.stores.get(store)?.get(key);
    return value === undefined ? undefined : structuredClone(value);
  }

  /** Every committed value, serialized: for "is this text stored anywhere?" checks. */
  dump(): string {
    const out: Record<string, Record<string, Record<string, unknown>>> = {};
    for (const [name, data] of this.databases) {
      out[name] = {};
      for (const [store, values] of data.stores) out[name][store] = Object.fromEntries(values);
    }
    return JSON.stringify(out);
  }

  /** Writes a committed value directly (seeding, or what another build wrote). */
  seed(database: string, store: string, key: string, value: unknown, version = 1): void {
    let data = this.databases.get(database);
    if (!data) {
      data = { version, stores: new Map() };
      this.databases.set(database, data);
    }
    let values = data.stores.get(store);
    if (!values) {
      values = new Map();
      data.stores.set(store, values);
    }
    values.set(key, structuredClone(value));
  }

  /** The browser closing every connection (site data cleared, storage failure): unfinished transactions abort, `close` fires. */
  closeAllConnections(): void {
    for (const connection of [...this.connections]) {
      for (const tx of this.unfinished()) if (tx.connection === connection) tx.abortWith(domError("AbortError", "the connection was closed"));
      connection.forceClose();
    }
  }

  private unfinished(): FakeTransaction[] {
    return [...this.waiting, ...(this.running ? [this.running] : [])];
  }

  /** A newer build asking to upgrade the database: every open connection gets `versionchange`. */
  fireVersionChange(): void {
    for (const connection of [...this.connections]) connection.onversionchange?.call(connection, new FakeEvent("versionchange", connection));
  }

  /** A tab going away: its connections close and its transactions that have not committed abort. */
  closeTab(factory: IDBFactory): void {
    const tab = (factory as unknown as FakeFactory).name;
    for (const tx of this.unfinished()) {
      if (tx.connection.tab === tab) tx.abortWith(domError("AbortError", "the tab was closed"));
    }
    for (const connection of [...this.connections]) if (connection.tab === tab) connection.close();
  }

  // --- internals used by the parts below -------------------------------------

  databaseData(name: string): DatabaseData | undefined {
    return this.databases.get(name);
  }

  createDatabase(name: string): DatabaseData {
    const data: DatabaseData = { version: 0, stores: new Map() };
    this.databases.set(name, data);
    return data;
  }

  transactionId(): number {
    const id = this.nextTransactionId;
    this.nextTransactionId += 1;
    return id;
  }

  enqueue(tx: FakeTransaction): void {
    this.waiting.push(tx);
    this.startNext();
  }

  finished(tx: FakeTransaction): void {
    if (this.running === tx) this.running = null;
    const at = this.waiting.indexOf(tx);
    if (at !== -1) this.waiting.splice(at, 1);
    this.startNext();
  }

  private startNext(): void {
    if (this.running !== null) return;
    const next = this.waiting.shift();
    if (!next) return;
    this.running = next;
    this.task(() => next.start());
  }
}

/** Lets the promise reactions and timers queued so far run. */
async function turns(count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

class FakeFactory {
  readonly backend: FakeIndexedDB;
  readonly name: string;
  constructor(backend: FakeIndexedDB, name: string) {
    this.backend = backend;
    this.name = name;
  }

  open(database: string, version?: number): FakeOpenRequest {
    const request = new FakeOpenRequest();
    const backend = this.backend;
    const tab = this.name;
    backend.task(() => {
      backend.log.push(`open ${tab}`);
      const refused = backend.hooks.open?.() ?? null;
      if (refused) {
        request.fail(refused);
        return;
      }
      const existing = backend.databaseData(database);
      const current = existing?.version ?? 0;
      const wanted = version ?? Math.max(current, 1);
      if (wanted < current) {
        request.fail(domError("VersionError"));
        return;
      }
      const data = existing ?? backend.createDatabase(database);
      const connection = new FakeConnection(backend, data, tab);
      request.result = connection;
      if (wanted > current) {
        connection.upgrading = true;
        request.dispatch("upgradeneeded");
        connection.upgrading = false;
        data.version = wanted;
      }
      backend.connections.add(connection);
      request.dispatch("success");
    });
    return request;
  }
}

class FakeRequest {
  result: unknown = undefined;
  error: DOMException | Error | null = null;
  readyState: "pending" | "done" = "pending";
  onsuccess: Listener | null = null;
  onerror: Listener | null = null;

  dispatch(type: string): FakeEvent {
    const event = new FakeEvent(type, this);
    const handler = (this as unknown as Record<string, Listener | null>)[`on${type}`];
    handler?.call(this, event);
    return event;
  }

  fail(error: DOMException | Error): FakeEvent {
    this.readyState = "done";
    this.error = error;
    return this.dispatch("error");
  }
}

class FakeOpenRequest extends FakeRequest {
  onupgradeneeded: Listener | null = null;
  onblocked: Listener | null = null;
}

export class FakeConnection {
  upgrading = false;
  closed = false;
  onversionchange: Listener | null = null;
  onclose: Listener | null = null;
  readonly backend: FakeIndexedDB;
  readonly data: DatabaseData;
  readonly tab: string;

  constructor(backend: FakeIndexedDB, data: DatabaseData, tab: string) {
    this.backend = backend;
    this.data = data;
    this.tab = tab;
  }

  get objectStoreNames() {
    return { contains: (name: string) => this.data.stores.has(name) };
  }

  createObjectStore(name: string) {
    if (!this.upgrading) throw domError("InvalidStateError", "createObjectStore outside an upgrade");
    if (!this.data.stores.has(name)) this.data.stores.set(name, new Map());
    return {};
  }

  transaction(names: string | string[], mode: IDBTransactionMode = "readonly", options?: { durability?: string }) {
    if (this.closed) throw domError("InvalidStateError", "the connection is closed");
    const stores = Array.isArray(names) ? names : [names];
    for (const name of stores) if (!this.data.stores.has(name)) throw domError("NotFoundError", `no store ${name}`);
    const tx = new FakeTransaction(this, stores, mode, options?.durability ?? "default");
    this.backend.log.push(`begin ${tx.id} ${mode} ${tx.durability} ${this.tab}`);
    this.backend.enqueue(tx);
    return tx;
  }

  close() {
    this.closed = true;
    this.backend.connections.delete(this);
  }

  /** The browser closed it: like close(), and the `close` event fires. */
  forceClose() {
    this.close();
    this.onclose?.call(this, new FakeEvent("close", this));
  }
}

const DELETED = Symbol("deleted");

export class FakeTransaction {
  readonly id: number;
  state: "waiting" | "running" | "finished" = "waiting";
  /** Requests may be placed only while active: the creating task, and request callbacks. */
  active = true;
  error: DOMException | Error | null = null;
  oncomplete: Listener | null = null;
  onabort: Listener | null = null;
  onerror: Listener | null = null;
  private readonly requests: { request: FakeRequest; run: () => unknown }[] = [];
  private executing = false;
  private readonly staged = new Map<string, Map<string, unknown>>();
  readonly connection: FakeConnection;
  readonly storeNames: string[];
  readonly mode: IDBTransactionMode;
  readonly durability: string;

  constructor(connection: FakeConnection, storeNames: string[], mode: IDBTransactionMode, durability: string) {
    this.connection = connection;
    this.storeNames = storeNames;
    this.mode = mode;
    this.durability = durability;
    this.id = connection.backend.transactionId();
    // The creating task ends: no more requests unless a callback places them.
    setImmediate(() => {
      this.active = false;
      this.advance();
    });
  }

  get backend(): FakeIndexedDB {
    return this.connection.backend;
  }

  objectStore(name: string) {
    if (this.state === "finished") throw domError("InvalidStateError", "transaction finished");
    if (!this.storeNames.includes(name)) throw domError("NotFoundError", `not in scope: ${name}`);
    return new FakeObjectStore(this, name);
  }

  abort() {
    if (this.state === "finished") throw domError("InvalidStateError", "transaction finished");
    this.abortWith(domError("AbortError"));
  }

  place(run: () => unknown): FakeRequest {
    if (this.state === "finished" || !this.active) throw domError("TransactionInactiveError");
    const request = new FakeRequest();
    this.requests.push({ request, run });
    this.advance();
    return request;
  }

  read(store: string, key: string): unknown {
    const staged = this.staged.get(store);
    if (staged?.has(key)) {
      const value = staged.get(key);
      return value === DELETED ? undefined : structuredClone(value);
    }
    const value = this.connection.data.stores.get(store)?.get(key);
    return value === undefined ? undefined : structuredClone(value);
  }

  stage(store: string, key: string, value: unknown) {
    let staged = this.staged.get(store);
    if (!staged) {
      staged = new Map();
      this.staged.set(store, staged);
    }
    staged.set(key, value);
  }

  start() {
    if (this.state !== "waiting") return;
    this.state = "running";
    this.advance();
  }

  /** Runs the next request, or commits once nothing is pending and nothing can be placed. */
  private advance() {
    if (this.state !== "running" || this.executing) return;
    const next = this.requests.shift();
    if (next) {
      this.executing = true;
      this.backend.task(() => this.execute(next.request, next.run));
      return;
    }
    if (!this.active) {
      this.executing = true;
      this.backend.task(() => this.commit());
    }
  }

  private execute(request: FakeRequest, run: () => unknown) {
    this.executing = false;
    if (this.state !== "running") return;
    let result: unknown;
    try {
      result = run();
    } catch (error) {
      this.active = true;
      const event = request.fail(error as Error);
      this.active = false;
      if (!event.defaultPrevented && this.state === "running") {
        this.abortWith(error as Error);
        return;
      }
      this.advance();
      return;
    }
    request.readyState = "done";
    request.result = result;
    this.active = true;
    try {
      request.dispatch("success");
    } catch (error) {
      // An exception thrown by a callback aborts the transaction.
      this.abortWith(error as Error);
      return;
    }
    // Promise reactions of the callback may still place requests; then the task ends.
    setImmediate(() => {
      this.active = false;
      this.advance();
    });
  }

  private commit() {
    this.executing = false;
    if (this.state !== "running") return;
    if (this.requests.length > 0 || this.active) {
      this.advance();
      return;
    }
    const refused = this.backend.hooks.commit?.(this) ?? null;
    if (refused) {
      this.abortWith(refused);
      return;
    }
    for (const [store, values] of this.staged) {
      const target = this.connection.data.stores.get(store);
      if (!target) continue;
      for (const [key, value] of values) {
        if (value === DELETED) target.delete(key);
        else target.set(key, value);
      }
    }
    this.state = "finished";
    this.backend.log.push(`commit ${this.id}`);
    this.backend.finished(this);
    this.oncomplete?.call(this, new FakeEvent("complete", this));
  }

  abortWith(error: Error) {
    if (this.state === "finished") return;
    this.state = "finished";
    this.error = error;
    this.staged.clear();
    this.requests.length = 0;
    this.backend.log.push(`abort ${this.id}`);
    this.backend.finished(this);
    this.backend.task(() => this.onabort?.call(this, new FakeEvent("abort", this)));
  }
}

class FakeObjectStore {
  private readonly tx: FakeTransaction;
  private readonly name: string;
  constructor(tx: FakeTransaction, name: string) {
    this.tx = tx;
    this.name = name;
  }

  get(key: string) {
    return this.tx.place(() => this.tx.read(this.name, key));
  }

  put(value: unknown, key: string) {
    if (this.tx.mode === "readonly") throw domError("ReadOnlyError");
    const copy = structuredClone(value);
    return this.tx.place(() => {
      const refused = this.tx.backend.hooks.put?.(key, copy) ?? null;
      if (refused) throw refused;
      this.tx.stage(this.name, key, copy);
      return key;
    });
  }

  delete(key: string) {
    if (this.tx.mode === "readonly") throw domError("ReadOnlyError");
    return this.tx.place(() => {
      this.tx.stage(this.name, key, DELETED);
      return undefined;
    });
  }
}

/** A quota failure, as browsers report one. */
export function quotaExceeded(): DOMException {
  return domError("QuotaExceededError", "the quota has been exceeded");
}

// ---------------------------------------------------------------------------
// BroadcastChannel: one hub per test; each tab gets its own constructor.

type ChannelListener = (event: { data: unknown }) => void;

export class FakeBroadcastHub {
  /** [tab, message] in the order they were posted. */
  readonly posted: [string, unknown][] = [];
  private readonly open = new Set<FakeChannelInstance>();

  constructorFor(tab: string): new (name: string) => FakeChannelInstance {
    return channelClass(this, tab);
  }

  /** Channels created and not yet closed. */
  get openChannels(): number {
    return this.open.size;
  }

  register(channel: FakeChannelInstance) {
    this.open.add(channel);
  }

  unregister(channel: FakeChannelInstance) {
    this.open.delete(channel);
  }

  /** Delivers to every OTHER open channel of that name, each in its own task. */
  deliver(from: FakeChannelInstance, message: unknown) {
    this.posted.push([from.tab, message]);
    for (const channel of this.open) {
      if (channel === from || channel.name !== from.name) continue;
      setImmediate(() => channel.receive(message));
    }
  }
}

/** A tab's BroadcastChannel constructor over `hub`. */
function channelClass(hub: FakeBroadcastHub, tab: string): new (name: string) => FakeChannelInstance {
  return class extends FakeChannelInstance {
    constructor(name: string) {
      super(hub, tab, name);
    }
  };
}

export class FakeChannelInstance {
  private readonly listeners = new Set<ChannelListener>();
  private closed = false;
  private readonly hub: FakeBroadcastHub;
  readonly tab: string;
  readonly name: string;

  constructor(hub: FakeBroadcastHub, tab: string, name: string) {
    this.hub = hub;
    this.tab = tab;
    this.name = name;
    hub.register(this);
  }

  postMessage(message: unknown) {
    if (this.closed) throw domError("InvalidStateError");
    this.hub.deliver(this, message);
  }

  addEventListener(type: string, listener: ChannelListener) {
    if (type === "message") this.listeners.add(listener);
  }

  removeEventListener(type: string, listener: ChannelListener) {
    if (type === "message") this.listeners.delete(listener);
  }

  close() {
    this.closed = true;
    this.hub.unregister(this);
  }

  receive(message: unknown) {
    if (this.closed) return;
    for (const listener of [...this.listeners]) listener({ data: message });
  }
}

// ---------------------------------------------------------------------------
// localStorage: shared by the tabs of a test, every write logged, failures injectable.

export class LoggedLocalStorage implements Storage {
  readonly map = new Map<string, string>();
  readonly writes: string[] = [];
  failGet = false;
  /** When a number: that many more reads succeed, then every read is refused (as with failGet). */
  readsLeft: number | null = null;
  failSet = false;
  failRemove = false;
  clears = 0;

  get length() {
    return this.map.size;
  }
  clear() {
    this.clears += 1;
    this.writes.push("clear");
    this.map.clear();
  }
  getItem(key: string) {
    if (this.readsLeft !== null) {
      if (this.readsLeft <= 0) this.failGet = true;
      else this.readsLeft -= 1;
    }
    if (this.failGet) throw domError("SecurityError", "storage blocked");
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string) {
    if (this.failRemove) throw domError("SecurityError", "storage blocked");
    this.writes.push(`remove ${key}`);
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.failSet) throw quotaExceeded();
    this.writes.push(`set ${key}`);
    this.map.set(key, value);
  }
}
