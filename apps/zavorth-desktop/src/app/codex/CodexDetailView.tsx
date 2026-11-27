/**
 * Codex Detail View
 *
 * Workspace view for an active Codex notebook backed by real Gateway MNEMOS calls:
 * - Header with settings gear button, New Codex trigger, segmented Chat/Studio tabs, and Sources toggle
 * - Collapsible Sources Checklist Sidebar (strict_sources vs sources_and_agent_web)
 * - Grounded conversational thread with interactive NLI/web citation pills
 * - Composer with (+) Add source, Grounding pill, dynamic Sovereign model selector,
 *   reasoning effort selector, real MediaRecorder voice transcription, and send button
 */

import React, { useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowUp,
  IconBook,
  IconBookmark,
  IconLayoutSidebar,
  IconLock,
  IconMessageCircle,
  IconMicrophone,
  IconPlus,
  IconSettings,
  IconSparkles,
  IconWorld,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $codexActiveTab,
  $codexError,
  $codexModels,
  $isQueryingCodex,
  $messagesByCodex,
  clearCodexError,
  sendCodexMessage,
  transcribeCodexVoice,
  type CodexSourceItem,
  type CodexStudioArtifactItem,
  type CodexWorkspaceItem,
} from '@/store/codex';
import { CodexSourcesSidebar } from './CodexSourcesSidebar';
import { CodexStudioPanel } from './CodexStudioPanel';
import { AddSourceDialog } from './AddSourceDialog';
import { CodexSourceViewerModal } from './CodexSourceViewerModal';
import { CodexSettingsModal } from './CodexSettingsModal';
import { cn } from '@/lib/utils';

export interface CodexDetailViewProps {
  readonly codex: CodexWorkspaceItem;
  readonly sources: readonly CodexSourceItem[];
  readonly artifacts: readonly CodexStudioArtifactItem[];
  readonly onOpenNewCodex: () => void;
  readonly onNavigateBack?: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode audio blob'));
    reader.readAsDataURL(blob);
  });
}

export function CodexDetailView({
  codex,
  sources,
  artifacts,
  onOpenNewCodex,
  onNavigateBack,
}: CodexDetailViewProps) {
  const t = useTranslator();
  const activeTab = useStore($codexActiveTab);
  const messagesMap = useStore($messagesByCodex);
  const codexModels = useStore($codexModels);
  const isQuerying = useStore($isQueryingCodex);
  const storeError = useStore($codexError);

  const [isSourcesOpen, setIsSourcesOpen] = useState(true);
  const [isAddSourceOpen, setIsAddSourceOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [inspectingSource, setInspectingSource] = useState<CodexSourceItem | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [reasoningEffort, setReasoningEffort] = useState<'medium' | 'high' | 'max'>('high');
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [promptText, setPromptText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const messages = messagesMap[codex.id] ?? [];
  const activeSourcesCount = sources.filter((s) => s.isActive).length;
  const isGroundingStrict = codex.scopeMode === 'strict_sources';
  const visibleError = localError ?? storeError;

  const sourceNoun =
    activeSourcesCount === 1 ? t('codex.detail.sourceSingular') : t('codex.detail.sourcePlural');

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = promptText.trim();
    if (!trimmed || isQuerying) return;

    setLocalError(null);
    clearCodexError();
    try {
      await sendCodexMessage(codex.id, trimmed, {
        modelName: selectedModel || undefined,
        reasoningEffort,
      });
      setPromptText('');
    } catch (error: unknown) {
      setLocalError(error instanceof Error ? error.message : String(error));
    }
  };

  const toggleVoiceRecording = async () => {
    setLocalError(null);
    if (isRecordingVoice) {
      mediaRecorderRef.current?.stop();
      setIsRecordingVoice(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setLocalError('Microphone capture is unavailable in this environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        const mimeType = recorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        void blobToBase64(audioBlob)
          .then((base64) => transcribeCodexVoice(base64, mimeType))
          .then((transcript) => {
            if (transcript.trim()) {
              setPromptText((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()));
            }
          })
          .catch((error: unknown) => {
            setLocalError(error instanceof Error ? error.message : String(error));
          });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
    } catch (error: unknown) {
      setIsRecordingVoice(false);
      setLocalError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-(--ui-background) select-none">
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/60 bg-(--ui-background)/95 px-5">
        <div className="flex min-w-0 items-center gap-3">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              title={t('codex.view.backToChat')}
              aria-label={t('codex.view.backToChat')}
              className="rounded-lg p-1.5 text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
            >
              <IconArrowLeft className="size-4" stroke={2} />
            </button>
          )}

          <div className="flex size-8 items-center justify-center text-(--ui-text-secondary)">
            <IconBook className="size-5" stroke={2} />
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-base font-semibold tracking-tight text-foreground">
              {codex.title}
            </h1>
            <span className="hidden max-w-sm truncate text-xs text-(--ui-text-tertiary) sm:inline">
              {codex.description}
            </span>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              title={t('codex.detail.settingsTitle')}
              aria-label={t('codex.detail.settingsTitle')}
              className="rounded-lg p-1 text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
            >
              <IconSettings className="size-3.5" stroke={2} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenNewCodex}
            className="flex h-8 items-center gap-1 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2.5 text-xs font-medium text-(--ui-text-secondary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
          >
            <IconPlus className="size-3.5" stroke={2} />
            <span>{t('codex.detail.newCodex')}</span>
          </button>

          <div className="flex items-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => $codexActiveTab.set('chat')}
              className={cn(
                'flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-all',
                activeTab === 'chat'
                  ? 'bg-foreground font-semibold text-background shadow-xs'
                  : 'text-(--ui-text-secondary) hover:text-foreground',
              )}
            >
              <IconMessageCircle className="size-3.5" stroke={2} />
              <span>{t('common.chat')}</span>
            </button>

            <button
              type="button"
              onClick={() => $codexActiveTab.set('studio')}
              title={t('codex.detail.showStudio')}
              className={cn(
                'flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-all',
                activeTab === 'studio'
                  ? 'bg-foreground font-semibold text-background shadow-xs'
                  : 'text-(--ui-text-secondary) hover:text-foreground',
              )}
            >
              <IconSparkles className="size-3.5" stroke={2} />
              <span>{t('codex.detail.studioLabel')}</span>
              {artifacts.length > 0 && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.2 font-mono text-[10px]',
                    activeTab === 'studio'
                      ? 'bg-background/20 text-background'
                      : 'bg-(--ui-control-hover-background) text-(--ui-text-secondary)',
                  )}
                >
                  {artifacts.length}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsSourcesOpen(!isSourcesOpen)}
            title={t('codex.detail.showSources')}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-2xs transition-all',
              isSourcesOpen
                ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground'
                : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-secondary) hover:text-foreground',
            )}
          >
            <IconLayoutSidebar className="size-3.5" stroke={2} />
            <span>{t('codex.detail.showSources')}</span>
            <span className="rounded-full bg-(--ui-control-hover-background) px-1.5 py-0.2 font-mono text-[10px]">
              {activeSourcesCount}
            </span>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {activeTab === 'studio' ? (
            <CodexStudioPanel
              codexId={codex.id}
              artifacts={artifacts}
              sources={sources}
              onHidePanel={() => $codexActiveTab.set('chat')}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="mx-auto w-full max-w-3xl flex-1 space-y-4 overflow-y-auto px-6 py-6">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                    <IconSparkles className="size-6 text-(--ui-text-secondary)" stroke={1.8} />
                    <h2 className="text-sm font-semibold text-foreground">
                      {t('codex.detail.emptyTitle')}
                    </h2>
                    <p className="max-w-md text-xs leading-relaxed text-(--ui-text-tertiary)">
                      {isGroundingStrict
                        ? t('codex.detail.emptyStrictSubtitle')
                        : t('codex.detail.emptyWebSubtitle')}
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex flex-col gap-1.5',
                        msg.role === 'user' ? 'items-end' : 'items-start',
                      )}
                    >
                      {msg.role === 'assistant' && (
                        <div className="flex items-center gap-1.5 text-xs font-medium text-(--ui-text-tertiary)">
                          <IconSparkles className="size-3 text-(--ui-text-secondary)" stroke={2} />
                          <span>{msg.modelName ?? t('common.auto')}</span>
                          <span>·</span>
                          <span className="text-[11px] text-(--ui-text-tertiary)">
                            {t('codex.detail.groundingBadge', {
                              count: activeSourcesCount,
                              noun: sourceNoun,
                            })}
                          </span>
                        </div>
                      )}

                      <div
                        className={cn(
                          'max-w-[85%] rounded-2xl px-4.5 py-3.5 text-xs leading-relaxed',
                          msg.role === 'user'
                            ? 'bg-foreground font-medium text-background shadow-xs'
                            : 'border border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/80 text-foreground shadow-2xs',
                        )}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>

                        {msg.citations && msg.citations.length > 0 && (
                          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-(--ui-stroke-tertiary)/40 pt-2">
                            {msg.citations.map((cite, idx) => (
                              <button
                                key={`${cite.sourceId}-${idx}`}
                                type="button"
                                onClick={() => {
                                  if (cite.url) {
                                    window.open(cite.url, '_blank', 'noopener,noreferrer');
                                    return;
                                  }
                                  const matched = sources.find((s) => s.id === cite.sourceId);
                                  if (matched) setInspectingSource(matched);
                                }}
                                title={t('codex.detail.sourceQuoteTooltip')}
                                className="flex cursor-pointer items-center gap-1 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2.5 py-0.5 text-[10px] font-medium text-(--ui-text-secondary) hover:text-foreground"
                              >
                                <IconBookmark className="size-2.5" stroke={2} />
                                <span>{cite.pill ?? `[${cite.index}]`}</span>
                                <span className="max-w-[140px] truncate">{cite.sourceTitle}</span>
                                {cite.classification && (
                                  <span className="font-mono text-[9px] text-(--ui-text-tertiary)">
                                    {cite.classification}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <span className="px-2 text-[10px] text-(--ui-text-tertiary)">
                        {msg.timestamp}
                      </span>
                    </div>
                  ))
                )}

                {isQuerying && (
                  <div className="flex items-center gap-2 rounded-2xl border border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/60 px-4 py-3 text-xs text-(--ui-text-secondary)">
                    <IconSparkles className="size-3.5 animate-pulse" stroke={2} />
                    <span>{t('codex.detail.thinking')}</span>
                  </div>
                )}

                {visibleError && (
                  <div
                    role="alert"
                    className="flex items-start justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive"
                  >
                    <div className="flex items-start gap-2">
                      <IconAlertTriangle className="mt-0.5 size-4 shrink-0" stroke={2} />
                      <span>{visibleError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLocalError(null);
                        clearCodexError();
                      }}
                      aria-label={t('action.dismiss')}
                      className="text-destructive hover:opacity-80"
                    >
                      <IconX className="size-3.5" stroke={2} />
                    </button>
                  </div>
                )}
              </div>

              <div className="mx-auto w-full max-w-3xl shrink-0 p-5 pt-0">
                <form
                  onSubmit={(e) => void handleSendMessage(e)}
                  className="relative flex flex-col rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 p-2.5 shadow-xs transition-colors focus-within:border-(--ui-stroke-secondary)"
                >
                  <textarea
                    rows={2}
                    value={promptText}
                    onChange={(e) => setPromptText(e.target.value)}
                    disabled={isQuerying}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder={
                      activeSourcesCount === 0 && isGroundingStrict
                        ? t('codex.detail.placeholderNoSources')
                        : t('codex.detail.placeholderWithSources', { count: activeSourcesCount })
                    }
                    className="w-full resize-none bg-transparent px-2.5 py-1 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:outline-hidden"
                  />

                  <div className="mt-2 flex items-center justify-between border-t border-(--ui-stroke-tertiary)/40 px-1 pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsAddSourceOpen(true)}
                        title={t('codex.addSource.title')}
                        aria-label={t('codex.addSource.title')}
                        className="flex size-7 items-center justify-center rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
                      >
                        <IconPlus className="size-3.5" stroke={2} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsSourcesOpen(true)}
                        title={t('codex.sources.headerTitle')}
                        className={cn(
                          'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all',
                          activeSourcesCount > 0
                            ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs'
                            : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-tertiary)',
                        )}
                      >
                        {isGroundingStrict ? (
                          <IconLock className="size-3" stroke={2.5} />
                        ) : (
                          <IconWorld className="size-3" stroke={2.5} />
                        )}
                        <span>
                          {t('codex.detail.groundingBadgeShort', { count: activeSourcesCount })}
                          {!isGroundingStrict && ` · ${t('codex.sources.scopeWeb')}`}
                        </span>
                      </button>

                      <select
                        value={selectedModel}
                        onChange={(e) => setSelectedModel(e.target.value)}
                        aria-label={t('common.options')}
                        className="h-6 cursor-pointer rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2.5 text-[11px] font-medium text-foreground focus:outline-hidden"
                      >
                        <option value="">{t('common.auto')}</option>
                        {codexModels.map((model) => (
                          <option key={model.id} value={model.id}>
                            {model.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={reasoningEffort}
                        onChange={(e) => setReasoningEffort(e.target.value as 'medium' | 'high' | 'max')}
                        aria-label={t('common.default')}
                        className="h-6 cursor-pointer rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2.5 text-[11px] font-medium text-(--ui-text-secondary) focus:outline-hidden"
                      >
                        <option value="medium">{t('risk.medium')}</option>
                        <option value="high">{t('risk.high')}</option>
                        <option value="max">{t('action.maximize')}</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void toggleVoiceRecording()}
                        aria-label={t('codex.studio.typeAudio')}
                        className={cn(
                          'flex size-7 items-center justify-center rounded-lg transition-all',
                          isRecordingVoice
                            ? 'animate-pulse bg-destructive/15 text-destructive'
                            : 'text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground',
                        )}
                      >
                        <IconMicrophone className="size-4" stroke={2} />
                      </button>

                      <button
                        type="submit"
                        disabled={!promptText.trim() || isQuerying}
                        aria-label={t('action.confirm')}
                        className={cn(
                          'flex size-7 items-center justify-center rounded-full transition-all',
                          promptText.trim() && !isQuerying
                            ? 'bg-foreground text-background shadow-xs hover:scale-105 active:scale-95'
                            : 'cursor-not-allowed text-(--ui-text-tertiary) opacity-30',
                        )}
                      >
                        <IconArrowUp className="size-3.5" stroke={2.5} />
                      </button>
                    </div>
                  </div>
                </form>

                <p className="mt-2 text-center text-[10px] text-(--ui-text-tertiary)">
                  {t('codex.detail.disclaimer')}
                </p>
              </div>
            </div>
          )}
        </div>

        <CodexSourcesSidebar
          codexId={codex.id}
          sources={sources}
          scopeMode={codex.scopeMode}
          isOpen={isSourcesOpen}
          onClose={() => setIsSourcesOpen(false)}
          onOpenAddSource={() => setIsAddSourceOpen(true)}
          onSelectSource={(source) => setInspectingSource(source)}
        />
      </div>

      <CodexSourceViewerModal
        codexId={codex.id}
        source={inspectingSource}
        isOpen={inspectingSource !== null}
        onClose={() => setInspectingSource(null)}
      />

      <CodexSettingsModal
        codex={codex}
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      <AddSourceDialog
        open={isAddSourceOpen}
        codexId={codex.id}
        onClose={() => setIsAddSourceOpen(false)}
      />
    </div>
  );
}
