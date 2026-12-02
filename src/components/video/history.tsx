import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { HistoryItem } from "@/lib/client-api";
import {
  CLEAR_HISTORY_CANCEL,
  CLEAR_HISTORY_CONFIRM,
  CLEAR_HISTORY_DESCRIPTION,
  CLEAR_HISTORY_LABEL,
  CLEAR_HISTORY_TITLE,
  HISTORY_CLEAR_FAILED,
  HISTORY_CLEARED_INCOMPLETE_STATUS,
  HISTORY_CLEARED_STATUS,
  HISTORY_EMPTY,
  HISTORY_HEADING,
  HISTORY_RESIDUE_ACTION,
  HISTORY_RESIDUE_DELETED_STATUS,
  HISTORY_RESIDUE_NOTICE,
  historyItemDetails,
  historyRemoveIncompleteStatus,
  historyRemoveLabels,
  historyRemovedStatus,
  nextFocusIndex,
} from "@/lib/download-history-ui";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001: the history kept in
 * this browser, with a Remove control per entry and "Clear history" (confirmed
 * in a dialog). Both act on this browser's list only — through the page, which
 * stores the change and reports what happened — and never on a file, a running
 * download, the tab's reattachment record or the server.
 *
 * Every change is reported only once it is known (001B): "done" (the list and
 * the stored details are gone), "incomplete" (gone from the list, and not
 * recorded again while its fingerprint is kept, but an older version's copy of
 * some details is left, or could not be checked — the section then offers
 * "Delete leftover details") or "failed" (nothing changed: the entry stays; the
 * clear dialog stays open with the reason, to try again or cancel).
 *
 * A page that loads with no history shows no section, as before. Once the
 * section has been shown on this page (entries, or details left over), emptying
 * it — here or in another tab — keeps the heading with a short "No recent
 * downloads." line, which is where focus goes after the last entry is removed
 * or the history is cleared.
 */

const ANNOUNCEMENT_MS = 5_000;

export type HistoryChangeKind = "done" | "incomplete" | "failed";

type Announcement = { text: string; id: number };

/**
 * Where keyboard focus goes once the change it waits for is shown. `away`:
 * focus is elsewhere than `from` (the person moved it), so it is not moved.
 */
type FocusIntent =
  | { kind: "row"; jobId: string; index: number; from: HTMLElement; away: boolean }
  /** Somewhere that does nothing when pressed: the emptied list, else the heading. */
  | { kind: "section"; from: HTMLElement | null; away: boolean };

type Props = {
  items: HistoryItem[];
  /** Details of entries that left the list may still be stored where an older version keeps its history. */
  residue: boolean;
  onRemove: (jobId: string) => Promise<HistoryChangeKind>;
  onClear: () => Promise<HistoryChangeKind>;
  onDeleteResidue: () => Promise<HistoryChangeKind>;
};

/**
 * Focus may move only if the person has not moved it themselves since: it is
 * on the control the change started from, or it was lost with a control that
 * went away — not put on the page itself by a click on its background
 * (`parkedOnPage`).
 */
function focusIsFree(from: HTMLElement | null, parkedOnPage: boolean): boolean {
  if (typeof document === "undefined") return false;
  const active = document.activeElement;
  return active === from || ((active === null || active === document.body) && !parkedOnPage);
}

export function DownloadHistory({ items, residue, onRemove, onClear, onDeleteResidue }: Props) {
  const headingId = useId();
  /** Once shown (entries or left-over details), the section stays: announcements and focus need a place. */
  const [shown, setShown] = useState(items.length > 0 || residue);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const announcements = useRef(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmOpenRef = useRef(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const emptyLine = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const clearTrigger = useRef<HTMLButtonElement>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  /** Focus was put on the page itself (a click on its background) and has not moved since. */
  const parkedOnPage = useRef(false);
  /** Bumped when an intent is set after an await, so it is settled at the next render, never by a later unrelated one. */
  const [focusTick, setFocusTick] = useState(0);
  /** Changes already asked for and not yet answered: a second press waits for the first. */
  const pendingRemovals = useRef(new Set<string>());
  const clearPending = useRef(false);
  const residuePending = useRef(false);

  // Derived from the props of this and earlier renders (React's documented
  // pattern for remembering a previous value without an effect).
  if ((items.length > 0 || residue) && !shown) setShown(true);

  // A live region announces DOM changes: each message is a new node (its own
  // key), so the same words said twice are announced twice; it is emptied a
  // while later.
  function announce(text: string) {
    announcements.current += 1;
    setAnnouncement({ text, id: announcements.current });
  }
  useEffect(() => {
    if (!announcement) return;
    const timer = setTimeout(() => setAnnouncement(null), ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  }, [announcement]);

  // Keyboard focus follows a change only once the list shows it, and only if
  // focus is where the change left it (on the control, or lost with it).
  useEffect(() => {
    const intent = focusIntent.current;
    if (intent === null) return;
    if (intent.kind === "row" && items.some((item) => item.jobId === intent.jobId)) return;
    focusIntent.current = null;
    if (intent.away) return;
    // The control the person used is still on the page: focus stays with it.
    if (intent.kind === "section" && intent.from?.isConnected) return;
    if (!focusIsFree(intent.from, parkedOnPage.current)) return;
    if (intent.kind === "section") {
      (emptyLine.current ?? heading.current)?.focus();
      return;
    }
    const next = nextFocusIndex(intent.index, items.length);
    if (next === null) emptyLine.current?.focus();
    else removeButtons.current[next]?.focus();
  }, [items, residue, focusTick]);

  // While focus is away from the control a waiting move started from — on
  // another element, or on the page itself after a click on its background —
  // that move is not made: an answer that arrives later never takes focus
  // back. Focus returning to the control resumes it. A click on the page's
  // background also marks focus as put there (`parkedOnPage`), so a move set up
  // after it (once an answer arrives) leaves it there too. Focus lost because
  // its control was removed is neither: the control is out of the page once the
  // event is over (some browsers fire `focusout` as it goes), and a window that
  // loses focus to another app keeps its active element.
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      parkedOnPage.current = false;
      const intent = focusIntent.current;
      if (intent !== null) intent.away = event.target !== intent.from;
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget !== null) return;
      const left = event.target as HTMLElement | null;
      const intent = focusIntent.current;
      queueMicrotask(() => {
        if (!left?.isConnected || document.activeElement !== document.body) return;
        parkedOnPage.current = true;
        if (intent !== null && focusIntent.current === intent && left === intent.from) intent.away = true;
      });
    };
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    return () => {
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
    };
  }, []);

  /**
   * An intent set after an await, settled at the next render. It never
   * replaces a keyboard removal still waiting while focus is on that removal's
   * control.
   */
  function focusSectionAfter(from: HTMLElement | null) {
    const waiting = focusIntent.current;
    if (waiting?.kind === "row" && typeof document !== "undefined" && document.activeElement === waiting.from) return;
    focusIntent.current = { kind: "section", from, away: false };
    setFocusTick((tick) => tick + 1);
  }

  if (!shown && items.length === 0 && !residue) return null;

  const labels = historyRemoveLabels(items);

  async function remove(button: HTMLButtonElement, index: number, item: HistoryItem, fromKeyboard: boolean) {
    if (pendingRemovals.current.has(item.jobId)) return;
    pendingRemovals.current.add(item.jobId);
    // Focus follows a removal made from the keyboard only: it lands on the
    // Remove control of the entry that took this one's place. After a pointer
    // removal it is not moved, so a later Space (to scroll) can never remove
    // another entry.
    const hadFocus = fromKeyboard && typeof document !== "undefined" && document.activeElement === button;
    if (hadFocus) focusIntent.current = { kind: "row", jobId: item.jobId, index, from: button, away: false };
    try {
      const kind = await onRemove(item.jobId);
      if (kind === "failed") {
        if (focusIntent.current?.kind === "row" && focusIntent.current.jobId === item.jobId) focusIntent.current = null;
        return;
      }
      announce(kind === "done" ? historyRemovedStatus(item.title) : historyRemoveIncompleteStatus(item.title));
    } finally {
      pendingRemovals.current.delete(item.jobId);
    }
  }

  function setDialogOpen(open: boolean) {
    confirmOpenRef.current = open;
    if (open) setClearError(null);
    setConfirmOpen(open);
  }

  async function confirmClear(event: MouseEvent<HTMLButtonElement>) {
    // The dialog stays open until the outcome is known: a failure is said
    // there, where "Clear history" can be pressed again.
    event.preventDefault();
    if (clearPending.current) return;
    clearPending.current = true;
    setClearError(null);
    // The "Clear history" this dialog came from (Radix returns focus to it on Cancel).
    const trigger = clearTrigger.current;
    try {
      const kind = await onClear();
      if (kind === "failed") {
        setClearError(HISTORY_CLEAR_FAILED);
        return;
      }
      announce(kind === "done" ? HISTORY_CLEARED_STATUS : HISTORY_CLEARED_INCOMPLETE_STATUS);
      if (confirmOpenRef.current) setDialogOpen(false);
      else {
        // Cancelled while it ran: focus went back to "Clear history". Once the
        // emptied list no longer has it, focus is moved from there (or from
        // nowhere) — never from where the person has put it since.
        focusSectionAfter(trigger);
      }
    } finally {
      clearPending.current = false;
    }
  }

  async function deleteResidue(button: HTMLButtonElement, fromKeyboard: boolean) {
    if (residuePending.current) return;
    residuePending.current = true;
    // As for Remove: focus follows a keyboard activation only, and lands where
    // pressing a key does nothing (the heading, or the emptied list) — never on
    // an entry's Remove control.
    const hadFocus = fromKeyboard && typeof document !== "undefined" && document.activeElement === button;
    try {
      const kind = await onDeleteResidue();
      if (kind !== "done") return; // the page says why; the notice stays
      announce(HISTORY_RESIDUE_DELETED_STATUS);
      if (hadFocus) focusSectionAfter(button);
    } finally {
      residuePending.current = false;
    }
  }

  return (
    <AlertDialog open={confirmOpen} onOpenChange={setDialogOpen}>
      <section aria-labelledby={headingId} className="space-y-4">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h2 ref={heading} id={headingId} tabIndex={-1} className="text-sm font-medium text-muted-foreground outline-none">
            {HISTORY_HEADING}
          </h2>
          {items.length > 0 ? (
            <AlertDialogTrigger asChild>
              <Button
                ref={clearTrigger}
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-muted-foreground hover:text-foreground"
              >
                {CLEAR_HISTORY_LABEL}
              </Button>
            </AlertDialogTrigger>
          ) : null}
        </div>
        {residue ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 p-3">
            <p className="text-sm text-muted-foreground">{HISTORY_RESIDUE_NOTICE}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onKeyDown={(event) => {
                // A held key repeats: one attempt per press.
                if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
              }}
              onClick={(event) => {
                if (event.detail > 1) return;
                void deleteResidue(event.currentTarget, event.detail === 0);
              }}
            >
              {HISTORY_RESIDUE_ACTION}
            </Button>
          </div>
        ) : null}
        {items.length > 0 ? (
          <ul role="list" className="space-y-2">
            {items.map((item, index) => (
              <li
                key={item.jobId}
                className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-[var(--shadow-border)]"
              >
                <div className="size-12 shrink-0 overflow-hidden rounded-md bg-muted">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt=""
                      className="size-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="text-xs text-muted-foreground">{historyItemDetails(item)}</p>
                    <StatusBadge status={item.status} className="sm:hidden" />
                  </div>
                </div>
                <StatusBadge status={item.status} className="hidden shrink-0 sm:inline-flex" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label={labels[index]}
                  ref={(node) => {
                    removeButtons.current[index] = node;
                  }}
                  onKeyDown={(event) => {
                    // A held key repeats: one removal per press, so the next
                    // entry (which receives focus) is never removed by it.
                    if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
                  }}
                  onMouseDown={(event) => {
                    // The second press of a double-click lands on the entry
                    // that moved under the pointer: it must not even focus it
                    // (a later Space would remove it).
                    if (event.detail > 1) event.preventDefault();
                  }}
                  onClick={(event) => {
                    // The second click of a double-click would land on the
                    // entry that moved under the pointer. A click the keyboard
                    // made (Enter, Space) has detail 0.
                    if (event.detail > 1) return;
                    void remove(event.currentTarget, index, item, event.detail === 0);
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p ref={emptyLine} tabIndex={-1} className="text-sm text-muted-foreground outline-none">
            {HISTORY_EMPTY}
          </p>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {announcement ? <span key={announcement.id}>{announcement.text}</span> : null}
        </p>
      </section>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          // Once the list is empty — cleared here, or emptied by another tab
          // while the dialog was open — "Clear history" is gone: focus the
          // emptied list instead. Otherwise Radix returns focus to it.
          if (emptyLine.current) {
            event.preventDefault();
            emptyLine.current.focus();
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{CLEAR_HISTORY_TITLE}</AlertDialogTitle>
          <AlertDialogDescription>{CLEAR_HISTORY_DESCRIPTION}</AlertDialogDescription>
          {clearError ? (
            <p role="alert" className="text-sm font-medium text-foreground">
              {clearError}
            </p>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{CLEAR_HISTORY_CANCEL}</AlertDialogCancel>
          <AlertDialogAction onClick={(event) => void confirmClear(event)}>
            {CLEAR_HISTORY_CONFIRM}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge
      variant={status === "ready" ? "success" : status === "failed" ? "outline" : "muted"}
      className={className}
    >
      {status}
    </Badge>
  );
}
