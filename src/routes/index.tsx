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
} from "@/lib/client-api";
import {
  clearHistory,
  deleteHistoryResidue,
  recordFinishedJob,
  refreshHistory,
  removeHistoryItem,
  subscribeToHistoryChanges,
  type HistoryChangeOutcome,
  type HistoryView,
} from "@/lib/download-history";
import { HISTORY_REMOVE_FAILED, HISTORY_RESIDUE_FAILED } from "@/lib/download-history-ui";
import { hasDownloadOptions, initialSelectionId, shownSelectionId } from "@/lib/download-options";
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
  const [history, setHistory] = useState<HistoryView & { residue: boolean }>({ items: [], residue: false });
  const [starting, setStarting] = useState(false);
  const videoRef = useRef<VideoMetadata | null>(null);
  const stateRef = useRef<DownloaderState>(state);
  const cancelRef = useRef<CancelController | null>(null);
  const historyRequests = useRef(0);
  const historyShown = useRef(0);
  const residueShown = useRef(0);

  // VIDEOFETCH-DOWNLOAD-HISTORY-CONTROLS-AND-SIZE-UX-001 (B): the history is
  // one IndexedDB record shared by this browser's tabs; every change is one
  // transaction (see download-history). Results arrive asynchronously, so each
  // read or change is numbered when it starts and only a newer one replaces
  // what is shown: a slow, older answer never overwrites a newer list.
  function nextHistoryRequest(): number {
    historyRequests.current += 1;
    return historyRequests.current;
  }

  function showHistory(request: number, view: HistoryView) {
    // The list follows the newest answer. Whether details are left over
    // follows the newest answer that could tell (`residue` null: it could not
    // read the older version's copy), even one older than the list shown: an
    // answer that could not tell never replaces one that could.
    const residue = view.residue !== null && request > residueShown.current ? view.residue : null;
    if (residue !== null) residueShown.current = request;
    const newer = request > historyShown.current;
    if (newer) historyShown.current = request;
    if (!newer && residue === null) return;
    setHistory((shown) => ({ items: newer ? view.items : shown.items, residue: residue ?? shown.residue }));
  }

  // This page reads the history after hydration, and again whenever another
  // tab may have changed it (its notice, or an older build writing its key) or
  // this page may have missed that (restored from the back/forward cache, or
  // shown again). Events only prompt a re-read; what may be recorded is decided
  // inside the transaction alone. A read that fails keeps what is shown.
  useEffect(() => {
    let active = true;
    const refresh = () => {
      const request = nextHistoryRequest();
      void refreshHistory().then((read) => {
        if (active && read.kind === "ok") showHistory(request, read.view);
      });
    };
    refresh();
    const unsubscribe = subscribeToHistoryChanges(refresh);
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      unsubscribe();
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
    // Recorded once per job in any tab, and not again while it is listed or its
    // fingerprint is kept (see download-history). LD-4b: a reload that finds an
    // ended job shows it again, so this runs again for it — and so does a
    // duplicated or restored tab, a Retry status, or React running effects
    // twice. For those the transaction records nothing while the job is listed
    // or its fingerprint is kept (it may still write a rotation of the
    // fingerprint generations or an import).
    const request = nextHistoryRequest();
    void recordFinishedJob(finishedJob, videoRef.current, Date.now()).then((outcome) => {
      if (outcome.kind !== "failed") showHistory(request, outcome.view);
    });
  }, [finishedJob]);

  // Removing or clearing changes this browser's list only: no request is
  // sent, and the job shown on this page — its card, its download link, the
  // tab's reattachment record — is left exactly as it is. The section says
  // what happened; a removal that changed nothing is also a toast.
  async function removeFromHistory(jobId: string): Promise<HistoryChangeOutcome["kind"]> {
    const request = nextHistoryRequest();
    const outcome = await removeHistoryItem(jobId);
    if (outcome.kind === "failed") toast.error(HISTORY_REMOVE_FAILED);
    else showHistory(request, outcome.view);
    return outcome.kind;
  }

  async function clearAllHistory(): Promise<HistoryChangeOutcome["kind"]> {
    const request = nextHistoryRequest();
    const outcome = await clearHistory(history.items.map((item) => item.jobId));
    if (outcome.kind !== "failed") showHistory(request, outcome.view);
    return outcome.kind;
  }

  async function deleteLeftoverHistory(): Promise<HistoryChangeOutcome["kind"]> {
    const request = nextHistoryRequest();
    const outcome = await deleteHistoryResidue();
    if (outcome.kind !== "failed") showHistory(request, outcome.view);
    if (outcome.kind !== "done") toast.error(HISTORY_RESIDUE_FAILED);
    return outcome.kind;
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

  // What the selector shows is what is sent (see shownSelectionId).
  const shownId = video ? shownSelectionId(video, simpleMode, selectedId) : "";

  async function handleDownload() {
    if (!video || !shownId) return;
    setStarting(true);
    dispatch({ type: "download_requested" });
    try {
      const created = await startDownload({
        url: video.webpageUrl || url,
        formatId: shownId,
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
                    selectedId={shownId}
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

        <DownloadHistory
          items={history.items}
          residue={history.residue}
          onRemove={removeFromHistory}
          onClear={clearAllHistory}
          onDeleteResidue={deleteLeftoverHistory}
        />
      </div>
    </div>
  );
}
