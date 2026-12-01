import { useEffect, useId, useRef, useState } from "react";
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
  HISTORY_CLEARED_STATUS,
  HISTORY_EMPTY,
  HISTORY_HEADING,
  historyItemDetails,
  historyRemoveLabels,
  historyRemovedStatus,
  nextFocusIndex,
} from "@/lib/download-history-ui";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001: the history kept in
 * this browser, with a Remove control per entry and "Clear history" (confirmed
 * in a dialog). Both act on this browser's list only — through the page, which
 * stores the change and passes back whether it was stored — and never on a
 * file, a running download, the tab's reattachment record or the server.
 *
 * A page that loads with no history shows no section, as before. Once the
 * list has had entries on this page, emptying it — here or in another tab —
 * keeps the heading with a short "No recent downloads." line, which is where
 * focus goes after the last entry is removed or the history is cleared.
 */

const ANNOUNCEMENT_MS = 5_000;

type Announcement = { text: string; id: number };

type Props = {
  items: HistoryItem[];
  /** Removes one entry; true when the removal was stored. */
  onRemove: (jobId: string) => boolean;
  /** Clears every entry; true when the clear was stored. */
  onClear: () => boolean;
};

export function DownloadHistory({ items, onRemove, onClear }: Props) {
  const headingId = useId();
  const [hadEntries, setHadEntries] = useState(items.length > 0);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const announcements = useRef(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const emptyLine = useRef<HTMLParagraphElement>(null);
  /** The removed row's index while focus should follow a keyboard removal. */
  const focusAfterRemoval = useRef<number | null>(null);

  // Derived from the props of this and earlier renders (React's documented
  // pattern for remembering a previous value without an effect).
  if (items.length > 0 && !hadEntries) setHadEntries(true);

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

  useEffect(() => {
    const removedIndex = focusAfterRemoval.current;
    if (removedIndex === null) return;
    focusAfterRemoval.current = null;
    const next = nextFocusIndex(removedIndex, items.length);
    if (next === null) emptyLine.current?.focus();
    else removeButtons.current[next]?.focus();
  }, [items]);

  if (items.length === 0 && !hadEntries) return null;

  const labels = historyRemoveLabels(items);

  function remove(button: HTMLButtonElement, index: number, item: HistoryItem, fromKeyboard: boolean) {
    // Focus follows a removal made from the keyboard only: it lands on the
    // Remove control of the entry that took this one's place. After a pointer
    // removal it is not moved, so a later Space (to scroll) can never remove
    // another entry.
    const hadFocus = fromKeyboard && typeof document !== "undefined" && document.activeElement === button;
    if (!onRemove(item.jobId)) return;
    announce(historyRemovedStatus(item.title));
    focusAfterRemoval.current = hadFocus ? index : null;
  }

  function confirmClear() {
    if (onClear()) announce(HISTORY_CLEARED_STATUS);
  }

  return (
    <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      <section aria-labelledby={headingId} className="space-y-4">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h2 id={headingId} className="text-sm font-medium text-muted-foreground">
            {HISTORY_HEADING}
          </h2>
          {items.length > 0 ? (
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 px-2 text-muted-foreground hover:text-foreground">
                {CLEAR_HISTORY_LABEL}
              </Button>
            </AlertDialogTrigger>
          ) : null}
        </div>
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
                    remove(event.currentTarget, index, item, event.detail === 0);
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
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{CLEAR_HISTORY_CANCEL}</AlertDialogCancel>
          <AlertDialogAction onClick={confirmClear}>{CLEAR_HISTORY_CONFIRM}</AlertDialogAction>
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
