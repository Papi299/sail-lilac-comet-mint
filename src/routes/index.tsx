import { useEffect, useReducer, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { UrlInput } from "@/components/video/url-input";
import { VideoCard } from "@/components/video/video-card";
import { FormatSelector } from "@/components/video/format-selector";
import { NoCompatibleDownload } from "@/components/video/no-compatible-download";
import { ProgressCard } from "@/components/video/progress-card";
import { CompleteCard } from "@/components/video/complete-card";
import { DownloadHistory } from "@/components/video/history";
import { PrivateAccessGate } from "@/components/video/private-access-gate";
import { ErrorCard } from "@/components/video/error-card";
import { StatusConnectionNotice } from "@/components/video/status-connection-notice";
import { CancelDownload } from "@/components/video/cancel-download";
import { JobSummary } from "@/components/video/job-summary";
import { RestoringCard } from "@/components/video/restoring-card";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  analyzeVideo,
  cancelDownload,
  getJobStatus,
  rememberUrl,
  startDownload,
  type HistoryItem,
} from "@/lib/client-api";
import {
  clearHistory,
  isHistoryStorageEvent,
  readHistory,
  recordFinishedJob,
  removeHistoryItem,
} from "@/lib/download-history";
import { HISTORY_CLEAR_FAILED, HISTORY_REMOVE_FAILED } from "@/lib/download-history-ui";
import { hasDownloadOptions, initialSelectionId } from "@/lib/download-options";
import {
  downloaderReducer,
  finishedJobForHistory,
  initialDownloaderState,
  startStatusPollSession,
  statusPollTarget,
  type DownloaderState,
} from "@/lib/downloader-state";
import { createCancelController, type CancelController } from "@/lib/download-cancel";
import { applyStoredJobDirective, restoreActionFromStorage } from "@/lib/active-job-storage";
import { errorCardHeading, jobOutcomeRetry } from "@/lib/job-failure-ui";
import type { VideoMetadata } from "@/types/media";

export const Route = createFileRoute("/")({ component: Home });

/**
 * The history to show now, or null when this browser's storage cannot be read
 * at all — the page then keeps showing what it has (see download-history).
 */
function storedHistory(): HistoryItem[] | null {
  const read = readHistory();
  return read.kind === "ok" ? read.items : null;
}

function Home() {
  return (
    <PrivateAccessGate>
      <Downloader />
    </PrivateAccessGate>
  );
}

function Downloader() {
  const [url, setUrl] = useState("");
  const [state, dispatch] = useReducer(downloaderReducer, initialDownloaderState);
  const { phase, job, error, connectivity, notice } = state;
  const [video, setVideo] = useState<VideoMetadata | null>(null);
  const [simpleMode, setSimpleMode] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [starting, setStarting] = useState(false);
  const videoRef = useRef<VideoMetadata | null>(null);
  const stateRef = useRef<DownloaderState>(state);
  const cancelRef = useRef<CancelController | null>(null);

  // VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001: the history lives in
  // this browser's localStorage, shared by its tabs. This page reads it after
  // hydration, and again whenever another tab changes it (the `storage` event
  // fires in the OTHER tabs only) or this page may have missed that (restored
  // from the back/forward cache, or shown again). Events only refresh what is
  // shown; what may be recorded is decided by storage alone.
  useEffect(() => {
    const refresh = () => {
      const items = storedHistory();
      if (items) setHistory(items);
    };
    refresh();
    const onStorage = (event: StorageEvent) => {
      if (isHistoryStorageEvent(event)) refresh();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    videoRef.current = video;
  }, [video]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // VIDEOFETCH-LD4B-ACTIVITY-CONTRACT-PROGRESS-AND-REATTACHMENT-001: after a
  // reload, find this tab's job again — by reading its status, never by
  // creating one. Runs once, after hydration (storage does not exist on the
  // server); a repeated run (React's development double effect) asks the
  // reducer to restore the same id again, which changes nothing. An entry that
  // is not a well-formed id of this version is removed.
  useEffect(() => {
    const restore = restoreActionFromStorage();
    if (restore) dispatch(restore);
  }, []);

  // The reducer decides what this tab remembers; this only carries it out. The
  // initial "keep" touches nothing, so the restore above reads what the
  // previous page stored.
  const storedDirective = state.stored;
  useEffect(() => {
    applyStoredJobDirective(storedDirective);
  }, [storedDirective]);

  // LD-4a: one cancellation controller for the page's lifetime. Unmounting
  // ignores a pending answer but never aborts a cancellation the person
  // confirmed (see download-cancel).
  useEffect(() => {
    const controller = createCancelController({
      getState: () => stateRef.current,
      dispatch,
      cancel: (id, signal) => cancelDownload(id, { signal }),
    });
    cancelRef.current = controller;
    return () => {
      controller.dispose();
      cancelRef.current = null;
    };
  }, []);

  // One single-flight polling loop per session. The session changes only when
  // a new job starts or the person asks to retry the status, so progress
  // updates never restart the loop; reset, a new job and unmount all stop it.
  // A transient failure keeps the job in `processing` (see downloader-state).
  const pollTarget = statusPollTarget(state);
  const pollJobId = pollTarget?.jobId ?? null;
  const pollSession = pollTarget?.session ?? null;
  useEffect(() => {
    if (!pollJobId || !pollSession) return;
    const poller = startStatusPollSession(
      { jobId: pollJobId, session: pollSession },
      dispatch,
      (id, signal) => getJobStatus(id, { signal }),
    );
    return () => poller.stop();
  }, [pollJobId, pollSession]);

  // History records how a job ended — `ready`, `failed` or `cancelled` — and is
  // derived from accepted state, never from a lost connection.
  const finishedJob = finishedJobForHistory(state);
  useEffect(() => {
    if (!finishedJob) return;
    // Once per job, in any tab. LD-4b: a reload that finds an ended job shows
    // it again, so this runs again for it — and so does a duplicated or
    // restored tab, a Retry status, or React running effects twice. Its entry
    // is never rewritten, and a job whose entry the person removed or cleared
    // (or that the eight-entry limit pushed out) is never written back.
    recordFinishedJob(finishedJob, videoRef.current, Date.now());
    const items = storedHistory();
    if (items) setHistory(items);
  }, [finishedJob]);

  // Removing or clearing changes this browser's list only: no request is
  // sent, and the job shown on this page — its card, its download link, the
  // tab's reattachment record — is left exactly as it is.
  function removeFromHistory(jobId: string): boolean {
    const { ok } = removeHistoryItem(jobId);
    const items = storedHistory();
    if (items) setHistory(items);
    if (!ok) toast.error(HISTORY_REMOVE_FAILED);
    return ok;
  }

  function clearAllHistory(): boolean {
    const { ok } = clearHistory(history.map((item) => item.jobId));
    const items = storedHistory();
    if (items) setHistory(items);
    if (!ok) toast.error(HISTORY_CLEAR_FAILED);
    return ok;
  }

  async function handleAnalyze(nextUrl: string) {
    setUrl(nextUrl);
    dispatch({ type: "analyze_started" });
    setVideo(null);
    rememberUrl(nextUrl);
    try {
      const result = await analyzeVideo(nextUrl);
      setVideo(result);
      setSelectedId(initialSelectionId(result));
      dispatch({ type: "analyze_succeeded" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "We couldn't analyze this video.";
      dispatch({ type: "analyze_failed", message });
      toast.error(message);
    }
  }

  async function handleDownload() {
    if (!video || !selectedId) return;
    setStarting(true);
    dispatch({ type: "download_requested" });
    try {
      const created = await startDownload({
        url: video.webpageUrl || url,
        formatId: selectedId,
        title: video.title,
        thumbnail: video.thumbnail,
        source: video.source,
      });
      dispatch({ type: "download_started", job: created });
    } catch (err) {
      const message = err instanceof Error ? err.message : "We couldn't process this video.";
      dispatch({ type: "download_failed", message });
      toast.error(message);
    } finally {
      setStarting(false);
    }
  }

  function reset() {
    dispatch({ type: "reset" });
    setVideo(null);
    setSelectedId("");
  }

  function retryStatus() {
    dispatch({ type: "retry_status" });
  }

  // Sends nothing unless the page may: the controller and the reducer both
  // refuse a second request while one is out, and any job other than the one
  // being processed.
  function confirmCancel() {
    if (job) cancelRef.current?.request(job.jobId);
  }

  // Back to the quality choice for the same video. A new job is created only
  // when the person presses Download again.
  function chooseAgain() {
    dispatch({ type: "choose_again" });
  }

  const outcomeRetry = video ? jobOutcomeRetry(phase === "error" ? job : null) : null;

  // Unlike `reset`, clears the URL: analyzing the same link again would yield
  // the same result.
  function tryAnotherUrl() {
    setUrl("");
    reset();
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-20">
      <section className="mb-10 space-y-4 text-center sm:mb-14">
        <p className="text-sm font-medium tracking-wide text-muted-foreground">VideoFetch</p>
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">
          Download videos
          <span className="mt-1 block italic text-muted-foreground">in the format you want</span>
        </h1>
        <p className="mx-auto max-w-lg text-base text-muted-foreground">
          Paste a video link, choose your quality, and download.
        </p>
      </section>

      <UrlInput
        value={url}
        onChange={setUrl}
        onSubmit={(next) => void handleAnalyze(next)}
        loading={phase === "analyzing"}
        disabled={phase === "processing" || phase === "restoring"}
      />

      <div className="mt-8 space-y-8">
        {phase === "idle" && notice ? (
          <p role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}

        {phase === "restoring" ? (
          <RestoringCard connectivity={connectivity} onRetryStatus={retryStatus} onReset={reset} />
        ) : null}

        {phase === "analyzing" ? (
          <Card>
            <CardContent className="space-y-4 p-5 sm:p-6">
              <p className="text-sm text-muted-foreground">Analyzing video...</p>
              <div className="flex flex-col gap-4 sm:flex-row">
                <Skeleton className="aspect-video w-full rounded-lg sm:w-56" />
                <div className="flex-1 space-y-3">
                  <Skeleton className="h-6 w-4/5" />
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {phase === "error" && error ? (
          // Only a job's own ending changes the heading — a FAILED job's closed
          // stage label, or a cancelled job — and only such an ending offers
          // "Try again"; an analysis error or a definitive status answer
          // (NOT_FOUND, EXPIRED, an access failure) has neither and keeps the
          // generic heading. A transient status failure, or a cancellation the
          // Worker did not confirm, never reaches this card.
          <ErrorCard
            heading={errorCardHeading(job)}
            message={error}
            onReset={reset}
            retry={outcomeRetry ? { ...outcomeRetry, onRetry: chooseAgain } : null}
          />
        ) : null}

        {(video && phase === "ready") || ((phase === "processing" || phase === "complete") && job) ? (
          <Card>
            <CardContent className="space-y-6 p-5 sm:p-6">
              {/* LD-4b: a job restored after a reload has no analysis on this
                  page; it is described by its own status instead. */}
              {video ? <VideoCard video={video} /> : job ? <JobSummary job={job} /> : null}
              {phase === "ready" && video ? (
                hasDownloadOptions(video) ? (
                  <FormatSelector
                    video={video}
                    simpleMode={simpleMode}
                    onSimpleMode={setSimpleMode}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onDownload={() => void handleDownload()}
                    downloading={starting}
                  />
                ) : (
                  <NoCompatibleDownload
                    sourceQuality={video.sourceQuality}
                    onTryAnother={tryAnotherUrl}
                  />
                )
              ) : null}
              {phase === "processing" && job ? (
                <>
                  <ProgressCard job={job} connectivity={connectivity} />
                  <CancelDownload
                    downloadedBytes={job.downloadedBytes}
                    cancel={state.cancel}
                    onConfirm={confirmCancel}
                  />
                  <StatusConnectionNotice
                    connectivity={connectivity}
                    onRetryStatus={retryStatus}
                    onReset={reset}
                  />
                </>
              ) : null}
              {phase === "complete" && job ? <CompleteCard job={job} onReset={reset} /> : null}
            </CardContent>
          </Card>
        ) : null}

        <DownloadHistory items={history} onRemove={removeFromHistory} onClear={clearAllHistory} />
      </div>
    </div>
  );
}
