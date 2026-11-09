import type { CronHistoryResult } from "@zavorth/gateway-protocol";
import { lazy, onSettled } from "solid-js";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { CronRunLogEntry } from "../../../api/types.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { formatMs } from "../../../lib/format.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { ChatLazyBoundary } from "../../../pages/chat/components/chat-lazy-boundary.tsx";

const ChatTranscriptFeed = lazy(() => import("../../../pages/chat/components/chat-transcript-feed-view.tsx"), {
  export: "ChatTranscriptFeed",
});
const ChatHistoryBoundary = lazy(() => import("./AutomationRunTranscriptService.ts"), {
  export: "ChatHistoryBoundary",
});

type TranscriptScope = { client: GatewayBrowserClient; isCurrent: () => boolean };

export function createCronRunTranscript(
  notify: () => void,
  captureScope: () => TranscriptScope | null,
) {
  let invocationIndex = 0;
  let activeTriggerElement: HTMLButtonElement | null = null;
  let currentScope: TranscriptScope | null = null;
  let transcriptRegionElement: HTMLElement | undefined;
  const processedCursors = new Set<string>();

  const state: {
    entry: CronRunLogEntry | null;
    messages: unknown[];
    nextCursor?: string;
    loading: boolean;
    error: string | null;
    failedCursor?: string;
  } = { entry: null, messages: [], loading: false, error: null };

  function closeTranscript(restoreFocus = false) {
    const prevTrigger = activeTriggerElement;
    activeTriggerElement = null;
    invocationIndex++;
    state.entry = null;
    currentScope = null;
    state.messages = [];
    state.nextCursor = undefined;
    processedCursors.clear();
    state.loading = false;
    state.error = null;
    state.failedCursor = undefined;
    notify();

    if (restoreFocus && prevTrigger?.isConnected) {
      prevTrigger.focus();
    }
  }

  async function openTranscript(entry: CronRunLogEntry, triggerButton: HTMLButtonElement) {
    closeTranscript();
    const captured = captureScope();
    if (!captured) {
      return;
    }
    state.entry = entry;
    activeTriggerElement = triggerButton;
    currentScope = captured;
    await loadTranscript();

    onSettled(() => {
      if (state.entry !== entry || currentScope !== captured || !captured.isCurrent()) {
        return;
      }
      transcriptRegionElement?.focus({ preventScroll: true });
      transcriptRegionElement?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  async function loadTranscript(cursor?: string) {
    const { entry } = state;
    const captured = currentScope;
    const requestGeneration = invocationIndex;

    if (!entry || !captured || state.loading || !captured.isCurrent()) {
      return;
    }

    const isCurrent = () => invocationIndex === requestGeneration && captured.isCurrent();
    state.loading = true;
    state.error = null;
    state.failedCursor = cursor;
    notify();

    try {
      if (!entry.runId && entry.runAtMs === undefined) {
        throw new Error(t("cron.runEntry.transcriptMissingMetadata"));
      }

      const historyResult = await captured.client.request<CronHistoryResult>("cron.history", {
        id: entry.jobId,
        ...(entry.runId ? { runId: entry.runId } : { runAtMs: entry.runAtMs }),
        limit: 100,
        ...(cursor ? { cursor } : {}),
      });

      if (!isCurrent()) {
        return;
      }

      const { prepareCronRunTranscriptMessages } = await import("./AutomationRunTranscriptService.ts");
      if (!isCurrent()) {
        return;
      }

      const mergedMessages = prepareCronRunTranscriptMessages(
        historyResult,
        cursor ? state.messages : undefined,
      );

      if (cursor) {
        processedCursors.add(cursor);
      }
      state.messages = mergedMessages;
      state.nextCursor =
        historyResult.nextCursor && !processedCursors.has(historyResult.nextCursor)
          ? historyResult.nextCursor
          : undefined;
      state.failedCursor = undefined;
    } catch (err) {
      if (!isCurrent()) {
        return;
      }
      state.error = formatUiError(err, t("cron.runEntry.transcriptUnavailable"));
    }

    if (isCurrent()) {
      state.loading = false;
      notify();
    }
  }

  return Object.assign(state, {
    close: closeTranscript,
    open: openTranscript,
    load: loadTranscript,
    reconnect() {
      const wasInterrupted = state.loading;
      invocationIndex += 1;
      currentScope = captureScope();
      state.loading = false;
      if (state.entry && currentScope && (wasInterrupted || state.messages.length === 0)) {
        void loadTranscript(state.failedCursor);
      }
    },
    ref: (element: HTMLElement) => {
      transcriptRegionElement = element;
    },
  });
}

export function AutomationRunTranscriptComponent(props: {
  transcript: ReturnType<typeof createCronRunTranscript>;
  revision: () => number;
}) {
  const currentTranscript = () => {
    props.revision();
    return props.transcript;
  };

  return (
    <>
      {currentTranscript().entry ? (
        <section
          ref={(el) => props.transcript.ref(el)}
          class="card"
          role="region"
          tabindex="-1"
          aria-label={t("cron.runEntry.transcript")}
          data-cron-run-transcript
        >
          <div class="row">
            <h2>{t("cron.runEntry.transcript")}</h2>
            <button class="btn btn--sm" onClick={() => props.transcript.close(true)}>
              {t("common.close")}
            </button>
          </div>
          <div>{currentTranscript().entry?.jobName ?? currentTranscript().entry?.jobId}</div>
          {currentTranscript().entry?.runAtMs !== undefined ? (
            <div class="muted">
              {`${t("cron.runEntry.runAt")} ${formatMs(currentTranscript().entry?.runAtMs)}`}
            </div>
          ) : null}
          <p class="muted">{t("cron.runEntry.transcriptScope")}</p>
          {currentTranscript().error ? (
            <>
              <p role="alert">{currentTranscript().error}</p>
              <button
                class="btn btn--sm"
                disabled={currentTranscript().loading}
                onClick={() => void props.transcript.load(props.transcript.failedCursor)}
              >
                {t("common.retry")}
              </button>
            </>
          ) : null}
          {currentTranscript().loading ? <p role="status">{t("common.loading")}</p> : null}
          {!currentTranscript().loading && !currentTranscript().error && currentTranscript().messages.length === 0 ? (
            <p>{t("cron.runEntry.transcriptEmpty")}</p>
          ) : null}
          {currentTranscript().nextCursor ? (
            <ChatLazyBoundary>
              <ChatHistoryBoundary
                hasMore={true}
                loading={currentTranscript().loading}
                onShowEarlier={() => void props.transcript.load(props.transcript.nextCursor)}
              />
            </ChatLazyBoundary>
          ) : undefined}
          <ChatLazyBoundary fallback={<p role="status">{t("common.loading")}</p>}>
            <ChatTranscriptFeed messages={currentTranscript().messages} />
          </ChatLazyBoundary>
        </section>
      ) : null}
    </>
  );
}

export const CronRunTranscriptView = AutomationRunTranscriptComponent;
