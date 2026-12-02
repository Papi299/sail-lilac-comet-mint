import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardPaste, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractDomain, validatePublicHttpUrl } from "@/lib/validation/url";
import { SAMPLE_VIDEO_URL } from "@/lib/sample-url";
import { clearRecentUrls, loadRecentUrls } from "@/lib/client-api";

/**
 * VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001: the recently entered
 * links (kept in this tab's session storage by client-api) can be cleared from the row under the
 * field. Only that list is cleared: the typed link, the download history and
 * any download stay as they are.
 */
export const CLEAR_RECENT_LINKS_LABEL = "Clear recent links";
export const RECENT_LINKS_CLEARED_STATUS = "Recent links cleared.";
export const RECENT_LINKS_CLEAR_FAILED = "We couldn't clear recent links in this browser.";
const ANNOUNCEMENT_MS = 5_000;

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (url: string) => void;
  loading?: boolean;
  disabled?: boolean;
};

export function UrlInput({ value, onChange, onSubmit, loading, disabled }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  const [status, setStatus] = useState<{ text: string; id: number } | null>(null);
  const statuses = useRef(0);
  const helpText = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    setRecent(loadRecentUrls());
  }, []);

  // A field that becomes disabled (a submit, a running download) may lose
  // focus without a blur event (Chromium): close the recent list with it.
  useEffect(() => {
    if (loading || disabled) setFocused(false);
  }, [loading, disabled]);

  // A live region announces DOM changes: each message is a new node (its own
  // key), so the same words said twice are announced twice; it is emptied a
  // while later.
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  }, [status]);

  function clearRecent(button: HTMLButtonElement) {
    const hadFocus = typeof document !== "undefined" && document.activeElement === button;
    const cleared = clearRecentUrls();
    // What storage now holds, whatever happened.
    setRecent(loadRecentUrls());
    statuses.current += 1;
    setStatus({ text: cleared ? RECENT_LINKS_CLEARED_STATUS : RECENT_LINKS_CLEAR_FAILED, id: statuses.current });
    if (!cleared) setError(RECENT_LINKS_CLEAR_FAILED);
    // The control disappears with the list. Keyboard focus stays in this row,
    // on its text — never on a control that starts work, so a second or held
    // Enter does nothing.
    if (cleared && hadFocus) helpText.current?.focus();
  }

  const detected = useMemo(() => {
    const check = validatePublicHttpUrl(value);
    if (!check.ok) return null;
    const domain = extractDomain(check.url);
    return domain || null;
  }, [value]);

  function submit() {
    const check = validatePublicHttpUrl(value);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError(null);
    onSubmit(check.url);
    // The page remembers a submitted link; show the list as it is now.
    setRecent(loadRecentUrls());
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        onChange(text.trim());
        setError(null);
      }
    } catch {
      setError("Clipboard access is not available here. Paste with your keyboard instead.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-card p-2 shadow-[var(--shadow-border)] sm:p-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Input
              value={value}
              onChange={(e) => {
                onChange(e.target.value);
                if (error) setError(null);
              }}
              onFocus={() => {
                setRecent(loadRecentUrls());
                setFocused(true);
              }}
              onBlur={() => setTimeout(() => setFocused(false), 150)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="Paste a video link here..."
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              aria-label="Video URL"
              disabled={loading || disabled}
              className="h-12 border-0 bg-transparent pr-20 shadow-none focus-visible:ring-0"
            />
            <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
              {value ? (
                <button
                  type="button"
                  className="flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                  aria-label="Clear URL"
                  onClick={() => onChange("")}
                >
                  <X className="size-4" />
                </button>
              ) : (
                <button
                  type="button"
                  className="flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                  aria-label="Paste from clipboard"
                  onClick={() => void paste()}
                >
                  <ClipboardPaste className="size-4" />
                </button>
              )}
            </div>
          </div>
          <Button
            size="lg"
            className="h-12 w-full shrink-0 sm:w-auto"
            onClick={submit}
            disabled={loading || disabled}
          >
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              "Analyze Video"
            )}
          </Button>
        </div>
      </div>
      <div className="flex min-h-6 flex-wrap items-center justify-between gap-2 px-1">
        <p ref={helpText} tabIndex={-1} className="text-sm text-muted-foreground outline-none">
          {error ? (
            <span className="text-destructive">{error}</span>
          ) : detected ? (
            <>Detected: {detected}</>
          ) : (
            <span className="hidden sm:inline">Works with direct media files and many public video pages.</span>
          )}
        </p>
        <div className="flex items-center gap-4">
          {recent.length > 0 ? (
            <button
              type="button"
              className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => clearRecent(e.currentTarget)}
            >
              {CLEAR_RECENT_LINKS_LABEL}
            </button>
          ) : null}
          {/* Like the field and Analyze: not while an analysis or a download
              runs, which a new analysis would take this page away from. */}
          <button
            type="button"
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:pointer-events-none disabled:opacity-50"
            disabled={loading || disabled}
            onKeyDown={(e) => {
              if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
            }}
            onClick={() => {
              onChange(SAMPLE_VIDEO_URL);
              setError(null);
              onSubmit(SAMPLE_VIDEO_URL);
              setRecent(loadRecentUrls());
            }}
          >
            Try a sample clip
          </button>
        </div>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {status ? <span key={status.id}>{status.text}</span> : null}
      </p>
      {focused && recent.length > 0 ? (
        <div className="rounded-xl bg-card px-3 py-2 shadow-[var(--shadow-border)]">
          <p className="px-1 pb-1 text-xs text-muted-foreground">Recent</p>
          <ul>
            {recent.map((url) => (
              <li key={url}>
                <button
                  type="button"
                  className="w-full truncate rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onChange(url)}
                >
                  {url}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
