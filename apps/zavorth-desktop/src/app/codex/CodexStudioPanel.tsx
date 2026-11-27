/**
 * Multi-Format Studio Panel
 *
 * Creation and artifact management hub backed by Gateway MNEMOS synthesis:
 * - Pre-generation customization modal
 * - Real HTMLAudioElement playback backed by CAS audio bytes (fetchArtifactAudio)
 * - In-app viewers for every canonical Codex artifact type
 * - Real file downloads and Zavorth Studio workspace handoff
 */

import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconAlertTriangle,
  IconCards,
  IconCopy,
  IconDownload,
  IconEye,
  IconFileText,
  IconGitFork,
  IconLayersDifference,
  IconMicrophone,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconPresentation,
  IconQuestionMark,
  IconRewindBackward10,
  IconRewindForward10,
  IconSparkles,
  IconTable,
  IconVolume,
  IconVolumeOff,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $codexError,
  $isSynthesizing,
  fetchArtifactAudio,
  synthesizeArtifact,
  type CodexSourceItem,
  type CodexStudioArtifactItem,
  type StudioArtifactType,
} from '@/store/codex';
import { openStudio } from '@/store/studio';
import { CodexCustomizeArtifactModal, type ArtifactKind } from './CodexCustomizeArtifactModal';
import {
  CodexDataTableViewer,
  CodexFlashcardsViewer,
  CodexQuizViewer,
} from './CodexStudyArtifactViewers';
import { cn } from '@/lib/utils';

export interface CodexStudioPanelProps {
  readonly codexId: string;
  readonly artifacts: readonly CodexStudioArtifactItem[];
  readonly sources: readonly CodexSourceItem[];
  readonly onHidePanel?: () => void;
}

interface CreationOption {
  readonly type: ArtifactKind;
  readonly title: string;
  readonly badge: string;
  readonly icon: React.ReactNode;
}

interface PodcastDialogueLine {
  readonly speaker: string;
  readonly time: string;
  readonly text: string;
}

function parsePodcastDialogue(artifact: CodexStudioArtifactItem | null): readonly PodcastDialogueLine[] {
  if (!artifact || artifact.artifactType !== 'audio_overview') return [];
  try {
    const parsed = JSON.parse(artifact.content) as {
      dialogue?: readonly { speaker?: string; time?: string; text?: string }[];
      turns?: readonly { speakerName?: string; speakerId?: string; text?: string; estimatedDurationSeconds?: number }[];
    };
    if (Array.isArray(parsed.dialogue)) {
      return parsed.dialogue.map((line) => ({
        speaker: line.speaker ?? '',
        time: line.time ?? '00:00',
        text: line.text ?? '',
      }));
    }
    if (Array.isArray(parsed.turns)) {
      let elapsed = 0;
      return parsed.turns.map((turn) => {
        const mins = Math.floor(elapsed / 60);
        const secs = Math.floor(elapsed % 60);
        const time = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        elapsed += typeof turn.estimatedDurationSeconds === 'number' ? turn.estimatedDurationSeconds : 15;
        return {
          speaker: turn.speakerName ?? turn.speakerId ?? 'Speaker',
          time,
          text: turn.text ?? '',
        };
      });
    }
  } catch {
    // Non-JSON audio content
  }
  return [];
}

function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function downloadBlob(content: BlobPart, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function CodexStudioPanel({
  codexId,
  artifacts,
  sources,
  onHidePanel,
}: CodexStudioPanelProps) {
  const t = useTranslator();
  const isGenerating = useStore($isSynthesizing);
  const storeError = useStore($codexError);

  const [playingArtifactId, setPlayingArtifactId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackTime, setPlaybackTime] = useState<number>(0);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [viewingArtifact, setViewingArtifact] = useState<CodexStudioArtifactItem | null>(null);
  const [customizingType, setCustomizingType] = useState<ArtifactKind | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);
  const [filterType, setFilterType] = useState<string>('all');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const activeSources = sources.filter((s) => s.isActive);
  const activeSourcesCount = activeSources.length;
  const activeSourceNames = activeSources.map((s) => s.title).join(', ');
  const visibleError = localError ?? storeError;
  const artifactTypeLabels: Record<StudioArtifactType, string> = {
    audio_overview: t('codex.studio.typeAudio'),
    slide_deck: t('codex.studio.typeSlides'),
    mind_map: t('codex.studio.typeMap'),
    report: t('codex.studio.typeReport'),
    flashcards: t('codex.studio.typeFlashcards'),
    quiz: t('codex.studio.typeQuiz'),
    data_table: t('codex.studio.typeDataTable'),
  };
  const artifactTypeIcons: Record<StudioArtifactType, React.ReactNode> = {
    audio_overview: <IconMicrophone className="size-5" stroke={2} />,
    slide_deck: <IconPresentation className="size-5" stroke={2} />,
    mind_map: <IconGitFork className="size-5" stroke={2} />,
    report: <IconFileText className="size-5" stroke={2} />,
    flashcards: <IconCards className="size-5" stroke={2} />,
    quiz: <IconQuestionMark className="size-5" stroke={2} />,
    data_table: <IconTable className="size-5" stroke={2} />,
  };

  const CREATION_OPTIONS: readonly CreationOption[] = [
    {
      type: 'audio_overview',
      title: t('codex.studio.audioOverview'),
      badge: t('codex.studio.typeAudio'),
      icon: <IconMicrophone className="size-5" stroke={2} />,
    },
    {
      type: 'slide_deck',
      title: t('codex.studio.slideDeck'),
      badge: t('codex.studio.typeSlides'),
      icon: <IconPresentation className="size-5" stroke={2} />,
    },
    {
      type: 'mind_map',
      title: t('codex.studio.mindMap'),
      badge: t('codex.studio.typeMap'),
      icon: <IconGitFork className="size-5" stroke={2} />,
    },
    {
      type: 'report',
      title: t('codex.studio.report'),
      badge: t('codex.studio.typeReport'),
      icon: <IconFileText className="size-5" stroke={2} />,
    },
    {
      type: 'flashcards',
      title: t('codex.studio.generateTyped', { artifact: artifactTypeLabels.flashcards }),
      badge: artifactTypeLabels.flashcards,
      icon: artifactTypeIcons.flashcards,
    },
    {
      type: 'quiz',
      title: t('codex.studio.generateTyped', { artifact: artifactTypeLabels.quiz }),
      badge: artifactTypeLabels.quiz,
      icon: artifactTypeIcons.quiz,
    },
    {
      type: 'data_table',
      title: t('codex.studio.generateTyped', { artifact: artifactTypeLabels.data_table }),
      badge: artifactTypeLabels.data_table,
      icon: artifactTypeIcons.data_table,
    },
  ];

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
  };

  const handleToggleAudio = async (artifact: CodexStudioArtifactItem) => {
    setLocalError(null);
    if (playingArtifactId === artifact.id && audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        try {
          await audioRef.current.play();
          setIsPlaying(true);
        } catch (error: unknown) {
          setLocalError(error instanceof Error ? error.message : String(error));
        }
      }
      return;
    }

    stopAudio();
    setPlayingArtifactId(artifact.id);
    setPlaybackTime(0);
    setAudioDuration(artifact.metadata?.durationSeconds ?? 0);

    try {
      const audioAsset = await fetchArtifactAudio(artifact.id);
      if (!audioAsset || !audioAsset.audioBase64) {
        throw new Error(`No synthesized audio stream is stored in CAS for "${artifact.title}".`);
      }
      const audio = new Audio(`data:${audioAsset.mimeType};base64,${audioAsset.audioBase64}`);
      audio.playbackRate = playbackSpeed;
      audio.muted = isMuted;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setAudioDuration(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        setPlaybackTime(audio.currentTime);
      };
      audio.onended = () => {
        setIsPlaying(false);
        setPlaybackTime(0);
      };
      audio.onerror = () => {
        setIsPlaying(false);
        setLocalError(`Failed to decode audio stream for "${artifact.title}".`);
      };
      audioRef.current = audio;
      await audio.play();
      setIsPlaying(true);
    } catch (error: unknown) {
      setIsPlaying(false);
      setLocalError(error instanceof Error ? error.message : String(error));
    }
  };

  const seekBy = (deltaSeconds: number) => {
    const durationLimit = Math.max(
      audioDuration,
      viewingArtifact?.metadata?.durationSeconds ?? 0,
      playbackTime,
    );
    const next = Math.max(0, Math.min(durationLimit, playbackTime + deltaSeconds));
    setPlaybackTime(next);
    if (audioRef.current) {
      audioRef.current.currentTime = next;
    }
  };

  const seekToRatio = (ratio: number) => {
    const durationLimit = Math.max(
      1,
      audioDuration || (viewingArtifact?.metadata?.durationSeconds ?? 0),
    );
    const next = Math.max(0, Math.min(durationLimit, Math.round(ratio * durationLimit)));
    setPlaybackTime(next);
    if (audioRef.current) {
      audioRef.current.currentTime = next;
    }
  };

  const handleStartCustomizing = (type: ArtifactKind) => {
    setLocalError(null);
    if (activeSourcesCount === 0) {
      setLocalError(t('codex.studio.noSourcesWarning'));
      return;
    }
    setCustomizingType(type);
  };

  const handleExecuteSynthesis = async (config: {
    readonly duration: 'short' | 'default' | 'detailed';
    readonly language: string;
    readonly style: string;
    readonly focusPrompt: string;
  }) => {
    if (!customizingType) return;
    const type: StudioArtifactType = customizingType;
    setCustomizingType(null);
    setLocalError(null);

    try {
      const artifact = await synthesizeArtifact(codexId, type, {
        duration: config.duration,
        language: config.language,
        style: config.style,
        focusPrompt: config.focusPrompt,
      });
      if (artifact) {
        setViewingArtifact(artifact);
        setActiveSlideIndex(0);
      }
    } catch (error: unknown) {
      setLocalError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleDownloadArtifact = async (artifact: CodexStudioArtifactItem) => {
    setLocalError(null);
    if (artifact.artifactType === 'audio_overview') {
      try {
        const audioAsset = await fetchArtifactAudio(artifact.id);
        if (audioAsset?.audioBase64) {
          const ext = audioAsset.mimeType.includes('mpeg') ? 'mp3' : 'wav';
          const bytes = base64ToUint8Array(audioAsset.audioBase64);
          downloadBlob(bytes.buffer as ArrayBuffer, `${artifact.title}.${ext}`, audioAsset.mimeType);
          setStatusNotice(t('codex.studio.exportingToast', { title: artifact.title }));
          return;
        }
      } catch (error: unknown) {
        setLocalError(error instanceof Error ? error.message : String(error));
        return;
      }
    }

    const ext =
      artifact.format === 'mermaid'
        ? 'mmd'
        : artifact.format === 'markdown'
          ? 'md'
          : 'json';
    downloadBlob(artifact.content, `${artifact.title}.${ext}`, 'text/plain;charset=utf-8');
    setStatusNotice(t('codex.studio.exportingToast', { title: artifact.title }));
  };

  const filteredArtifacts = artifacts.filter((a) => {
    if (filterType === 'all') return true;
    return a.artifactType === filterType;
  });

  const parsedSlides =
    viewingArtifact?.artifactType === 'slide_deck'
      ? viewingArtifact.content.split('---').map((s) => s.trim()).filter(Boolean)
      : [];

  const podcastDialogue = parsePodcastDialogue(viewingArtifact);
  const viewerDuration = Math.max(
    1,
    audioDuration || (viewingArtifact?.metadata?.durationSeconds ?? 1),
  );
  const viewerWaveform = viewingArtifact?.metadata?.waveform;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-(--ui-background) p-6 select-none">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IconSparkles className="size-4 text-foreground" stroke={2} />
              <h2 className="text-sm font-semibold text-foreground">{t('codex.studio.title')}</h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2.5 py-0.5 text-xs text-(--ui-text-tertiary)">
                <span className="size-1.5 rounded-full bg-foreground" />
                <span>
                  {t('codex.detail.groundingBadge', {
                    count: activeSourcesCount,
                    noun:
                      activeSourcesCount === 1
                        ? t('codex.detail.sourceSingular')
                        : t('codex.detail.sourcePlural'),
                  })}
                </span>
              </div>

              {onHidePanel && (
                <button
                  type="button"
                  onClick={onHidePanel}
                  title={t('codex.studio.hidePanel')}
                  aria-label={t('codex.studio.hidePanel')}
                  className="rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-1 text-(--ui-text-tertiary) hover:text-foreground"
                >
                  <IconX className="size-3.5" stroke={2} />
                </button>
              )}
            </div>
          </div>

          {visibleError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive"
            >
              <div className="flex items-center gap-2">
                <IconAlertTriangle className="size-4 shrink-0" stroke={2} />
                <span>{visibleError}</span>
              </div>
              <button
                type="button"
                onClick={() => setLocalError(null)}
                aria-label={t('action.dismiss')}
                className="text-destructive hover:opacity-80"
              >
                <IconX className="size-3.5" stroke={2} />
              </button>
            </div>
          )}

          {statusNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-control-background) px-4 py-2 text-xs text-foreground"
            >
              <span>{statusNotice}</span>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                aria-label={t('action.dismiss')}
                className="text-(--ui-text-tertiary) hover:text-foreground"
              >
                <IconX className="size-3.5" stroke={2} />
              </button>
            </div>
          )}

          {isGenerating && (
            <div className="flex items-center gap-3 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-control-background)/70 px-4 py-3 text-xs">
              <IconSparkles className="size-4 animate-pulse text-foreground" stroke={2} />
              <div className="flex flex-col">
                <span className="font-semibold text-foreground">{t('codex.studio.synthesizing')}</span>
                <span className="text-[11px] text-(--ui-text-tertiary)">
                  {t('codex.studio.synthesizingDesc')}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CREATION_OPTIONS.map((opt) => (
              <button
                key={opt.type}
                type="button"
                onClick={() => handleStartCustomizing(opt.type)}
                disabled={isGenerating}
                className="group relative flex flex-col justify-between rounded-2xl border border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/50 p-4 text-left transition-all duration-150 hover:border-(--ui-stroke-secondary) hover:bg-(--ui-control-hover-background) hover:shadow-xs active:scale-[0.98] disabled:opacity-50"
              >
                <div className="mb-3 flex w-full items-center justify-between">
                  <div className="flex size-9 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-background) text-foreground transition-colors group-hover:border-foreground/30">
                    {opt.icon}
                  </div>
                  <span className="rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2 py-0.5 font-mono text-[10px] text-(--ui-text-tertiary)">
                    {opt.badge}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-foreground">{opt.title}</span>
                </div>

                <div className="mt-4 flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <IconPlus className="size-3.5" stroke={2.5} />
                  <span>{opt.title}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                {t('codex.studio.synthesizedHeading')}
              </h2>
              <span className="rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2 py-0.2 font-mono text-[10px] text-(--ui-text-secondary)">
                {artifacts.length}
              </span>
            </div>

            <div className="flex items-center gap-1 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5">
              {(
                [
                  { id: 'all', label: t('common.all') },
                  { id: 'audio_overview', label: t('codex.studio.typeAudio') },
                  { id: 'slide_deck', label: t('codex.studio.typeSlides') },
                  { id: 'mind_map', label: t('codex.studio.typeMap') },
                  { id: 'report', label: t('codex.studio.typeReport') },
                  { id: 'flashcards', label: t('codex.studio.typeFlashcards') },
                  { id: 'quiz', label: t('codex.studio.typeQuiz') },
                  { id: 'data_table', label: t('codex.studio.typeDataTable') },
                ] as const
              ).map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setFilterType(filter.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium transition-all',
                    filterType === filter.id
                      ? 'bg-foreground font-semibold text-background shadow-xs'
                      : 'text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground',
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          {filteredArtifacts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-(--ui-stroke-tertiary) p-8 text-center text-xs text-(--ui-text-tertiary)">
              {t('codex.studio.empty')}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {filteredArtifacts.map((artifact) => {
                const isPodcast = artifact.artifactType === 'audio_overview';
                const isSlide = artifact.artifactType === 'slide_deck';
                const isMindMap = artifact.artifactType === 'mind_map';
                const isCardPlaying = isPlaying && playingArtifactId === artifact.id;
                const cardWaveform = artifact.metadata?.waveform;
                const studyArtifactCount =
                  artifact.artifactType === 'flashcards'
                    ? artifact.metadata?.cardCount
                    : artifact.artifactType === 'quiz'
                      ? artifact.metadata?.questionCount
                      : artifact.artifactType === 'data_table'
                        ? artifact.metadata?.rowCount
                        : undefined;

                return (
                  <div
                    key={artifact.id}
                    className="flex flex-col justify-between rounded-2xl border border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/40 p-4.5 transition-all hover:border-(--ui-stroke-secondary) hover:shadow-xs"
                  >
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-background) text-foreground">
                          {artifactTypeIcons[artifact.artifactType]}
                        </div>

                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-xs font-semibold text-foreground" title={artifact.title}>
                            {artifact.title}
                          </span>
                          <span className="text-[10px] text-(--ui-text-tertiary)">
                            {isPodcast
                              ? `${t('codex.studio.typeAudio')} · ${formatTime(artifact.metadata?.durationSeconds ?? 0)}`
                              : isSlide
                                ? `${t('codex.studio.typeSlides')} · ${artifact.metadata?.slideCount ?? 0}`
                                : isMindMap
                                  ? artifactTypeLabels.mind_map
                                  : studyArtifactCount !== undefined
                                    ? `${artifactTypeLabels[artifact.artifactType]} · ${studyArtifactCount}`
                                    : artifactTypeLabels[artifact.artifactType]}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isPodcast && (
                      <div className="my-2 flex items-center justify-between rounded-xl border border-(--ui-stroke-tertiary)/60 bg-(--ui-background) px-3 py-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleAudio(artifact)}
                          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-xs transition-all hover:scale-105 active:scale-95"
                          title={
                            isCardPlaying
                              ? t('codex.studio.pauseAudio')
                              : t('codex.studio.playAudio')
                          }
                        >
                          {isCardPlaying ? (
                            <IconPlayerPause className="size-3.5" fill="currentColor" />
                          ) : (
                            <IconPlayerPlay className="ml-0.5 size-3.5" fill="currentColor" />
                          )}
                        </button>

                        <div className="flex h-5 flex-1 items-center justify-center gap-0.5 px-2">
                          {(cardWaveform && cardWaveform.length > 0
                            ? cardWaveform.slice(0, 24)
                            : Array.from({ length: 24 }, (_, idx) => ((idx * 17) % 60) + 25)
                          ).map((amp, i) => (
                            <div
                              key={i}
                              style={{ height: `${Math.max(15, Math.min(95, amp > 1 ? amp : amp * 100))}%` }}
                              className={cn(
                                'w-0.5 rounded-full transition-all',
                                isCardPlaying ? 'bg-foreground animate-pulse' : 'bg-(--ui-stroke-secondary)',
                              )}
                            />
                          ))}
                        </div>

                        <span className="font-mono text-[10px] text-(--ui-text-secondary)">
                          {playingArtifactId === artifact.id
                            ? formatTime(playbackTime)
                            : formatTime(artifact.metadata?.durationSeconds ?? 0)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 border-t border-(--ui-stroke-tertiary)/40 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setViewingArtifact(artifact);
                          setActiveSlideIndex(0);
                        }}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-(--ui-control-hover-background)"
                      >
                        <IconEye className="size-3.5" stroke={2} />
                        <span>{t('codex.studio.open')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownloadArtifact(artifact)}
                        title={t('codex.studio.downloadArtifact')}
                        aria-label={t('codex.studio.downloadArtifact')}
                        className="flex items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-1.5 text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
                      >
                        <IconDownload className="size-3.5" stroke={2} />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          openStudio(codexId, artifact);
                          setStatusNotice(t('codex.studio.openedInStudioToast', { title: artifact.title }));
                        }}
                        title={t('codex.studio.openInStudio')}
                        aria-label={t('codex.studio.openInStudio')}
                        className="flex items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-1.5 text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
                      >
                        <IconLayersDifference className="size-3.5" stroke={2} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {customizingType && (
        <CodexCustomizeArtifactModal
          isOpen={customizingType !== null}
          type={customizingType}
          activeSourcesCount={activeSourcesCount}
          activeSourceNames={activeSourceNames}
          onClose={() => setCustomizingType(null)}
          onGenerate={(cfg) => {
            void handleExecuteSynthesis(cfg);
          }}
        />
      )}

      {viewingArtifact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md select-none sm:p-6">
          <div className="animate-in fade-in zoom-in-95 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl duration-200">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/30 px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2.5 py-0.5 font-mono text-xs text-(--ui-text-secondary) uppercase">
                  {viewingArtifact.artifactType === 'audio_overview'
                    ? t('codex.studio.audioShortBadge')
                    : artifactTypeLabels[viewingArtifact.artifactType]}
                </span>
                <h3 className="max-w-md truncate text-sm font-semibold text-foreground">
                  {viewingArtifact.title}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    openStudio(codexId, viewingArtifact);
                    setStatusNotice(
                      t('codex.studio.openedInStudioToast', { title: viewingArtifact.title }),
                    );
                  }}
                  className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background)"
                >
                  <IconLayersDifference className="size-3.5" stroke={2} />
                  <span>{t('codex.studio.openInStudio')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewingArtifact(null)}
                  aria-label={t('action.close')}
                  className="cursor-pointer rounded-xl p-1.5 text-(--ui-text-tertiary) transition-all hover:bg-(--ui-control-hover-background) hover:text-foreground"
                >
                  <IconX className="size-4" stroke={2} />
                </button>
              </div>
            </div>

            <div className="flex max-h-[60vh] min-h-[350px] flex-1 flex-col overflow-y-auto p-5">
              {viewingArtifact.artifactType === 'slide_deck' && (
                <div className="flex flex-1 flex-col gap-4">
                  <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary)/50 pb-2">
                    <span className="font-mono text-xs text-(--ui-text-secondary)">
                      {t('codex.studio.slideCounter', {
                        current: activeSlideIndex + 1,
                        total: Math.max(1, parsedSlides.length),
                      })}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={activeSlideIndex === 0}
                        onClick={() => setActiveSlideIndex(Math.max(0, activeSlideIndex - 1))}
                        className="rounded-lg border border-(--ui-stroke-tertiary) px-2.5 py-1 text-xs hover:bg-(--ui-control-hover-background) disabled:opacity-40"
                      >
                        {t('codex.studio.prevSlide')}
                      </button>
                      <button
                        type="button"
                        disabled={activeSlideIndex >= parsedSlides.length - 1}
                        onClick={() =>
                          setActiveSlideIndex(Math.min(parsedSlides.length - 1, activeSlideIndex + 1))
                        }
                        className="rounded-lg border border-(--ui-stroke-tertiary) px-2.5 py-1 text-xs hover:bg-(--ui-control-hover-background) disabled:opacity-40"
                      >
                        {t('codex.studio.nextSlide')}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-control-background) p-8 text-center shadow-inner">
                    <div className="max-w-lg space-y-3 text-left font-sans">
                      <pre className="font-sans text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                        {parsedSlides[activeSlideIndex] || viewingArtifact.content}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {viewingArtifact.artifactType === 'audio_overview' && (
                <div className="flex flex-1 flex-col justify-between gap-6 p-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex flex-col gap-1.5">
                      <span className="w-fit rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2 py-0.5 font-mono text-[10px] font-medium tracking-wider text-(--ui-text-secondary) uppercase">
                        {t('codex.studio.spatialMeta')}
                      </span>
                      <h4 className="text-base font-semibold tracking-tight text-foreground">
                        {viewingArtifact.title}
                      </h4>
                      <p className="text-xs text-(--ui-text-secondary)">
                        {t('codex.studio.audioCastSub')}
                      </p>
                    </div>

                    <div className="flex items-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5 font-mono text-xs">
                      {[1, 1.25, 1.5, 2].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => setPlaybackSpeed(spd)}
                          className={cn(
                            'cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-all',
                            playbackSpeed === spd
                              ? 'bg-foreground font-semibold text-background shadow-xs'
                              : 'text-(--ui-text-secondary) hover:text-foreground',
                          )}
                        >
                          {`${spd}${t('common.multiple')}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex h-28 w-full flex-col justify-end rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/30 p-4">
                    <div className="flex h-16 w-full items-end justify-between gap-1">
                      {(viewerWaveform && viewerWaveform.length > 0
                        ? viewerWaveform.slice(0, 48)
                        : Array.from({ length: 48 }, (_, idx) => ((idx * 19) % 60) + 22)
                      ).map((amp, i, arr) => {
                        const progressRatio = playbackTime / Math.max(1, viewerDuration);
                        const isBarPassed = i / arr.length <= progressRatio;
                        const normalized = amp > 1 ? amp : amp * 100;
                        return (
                          <div
                            key={i}
                            style={{ height: `${Math.max(10, Math.min(95, normalized))}%` }}
                            className={cn(
                              'w-full rounded-full transition-all duration-100',
                              isBarPassed ? 'bg-foreground' : 'bg-(--ui-stroke-secondary)',
                            )}
                          />
                        );
                      })}
                    </div>

                    <div className="mt-2 flex items-center justify-between border-t border-(--ui-stroke-tertiary)/50 pt-2.5 font-mono text-[11px]">
                      <span className="font-semibold text-foreground tabular-nums">
                        {formatTime(playbackTime)}
                      </span>
                      <span className="text-(--ui-text-tertiary) tabular-nums">
                        {t('codex.studio.totalDuration', { duration: formatTime(viewerDuration) })}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <div
                      role="slider"
                      aria-valuenow={playbackTime}
                      aria-valuemin={0}
                      aria-valuemax={viewerDuration}
                      tabIndex={0}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        if (rect.width > 0) {
                          seekToRatio((e.clientX - rect.left) / rect.width);
                        }
                      }}
                      className="group relative h-2 w-full cursor-pointer overflow-hidden rounded-full bg-(--ui-stroke-tertiary)/60 transition-all hover:h-2.5"
                    >
                      <div
                        className="h-full bg-foreground transition-all duration-150"
                        style={{ width: `${(playbackTime / Math.max(1, viewerDuration)) * 100}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-(--ui-stroke-tertiary)/50 pt-3">
                    <button
                      type="button"
                      onClick={() => setIsMuted(!isMuted)}
                      title={isMuted ? t('codex.studio.unmuteAudio') : t('codex.studio.muteAudio')}
                      className={cn(
                        'flex size-10 cursor-pointer items-center justify-center rounded-full border transition-all active:scale-95',
                        isMuted
                          ? 'border-destructive/30 bg-destructive/10 text-destructive'
                          : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground',
                      )}
                    >
                      {isMuted ? (
                        <IconVolumeOff className="size-4.5" stroke={2} />
                      ) : (
                        <IconVolume className="size-4.5" stroke={2} />
                      )}
                    </button>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => seekBy(-10)}
                        title={t('codex.studio.rewind10')}
                        aria-label={t('codex.studio.rewind10')}
                        className="flex size-10 cursor-pointer items-center justify-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-secondary) transition-all hover:bg-(--ui-control-hover-background) hover:text-foreground active:scale-95"
                      >
                        <IconRewindBackward10 className="size-4.5" stroke={2} />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleAudio(viewingArtifact)}
                        className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground font-bold text-background shadow-xs transition-all hover:opacity-90 active:scale-95"
                        title={
                          isPlaying && playingArtifactId === viewingArtifact.id
                            ? t('codex.studio.pause')
                            : t('codex.studio.play')
                        }
                      >
                        {isPlaying && playingArtifactId === viewingArtifact.id ? (
                          <IconPlayerPause className="size-5" fill="currentColor" />
                        ) : (
                          <IconPlayerPlay className="ml-0.5 size-5" fill="currentColor" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => seekBy(10)}
                        title={t('codex.studio.forward10')}
                        aria-label={t('codex.studio.forward10')}
                        className="flex size-10 cursor-pointer items-center justify-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-secondary) transition-all hover:bg-(--ui-control-hover-background) hover:text-foreground active:scale-95"
                      >
                        <IconRewindForward10 className="size-4.5" stroke={2} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDownloadArtifact(viewingArtifact)}
                      className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3.5 py-2 text-xs font-medium text-(--ui-text-secondary) transition-all hover:bg-(--ui-control-hover-background) hover:text-foreground"
                    >
                      <IconDownload className="size-3.5" stroke={2} />
                      <span>{t('codex.studio.exportAudio')}</span>
                    </button>
                  </div>

                  {podcastDialogue.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/30 p-3 text-xs">
                      {podcastDialogue.map((line, idx) => (
                        <div key={idx} className="flex flex-col gap-0.5">
                          <span className="font-semibold text-foreground">
                            [{line.time}] {line.speaker}
                          </span>
                          <p className="leading-relaxed text-(--ui-text-secondary)">{line.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {viewingArtifact.artifactType === 'mind_map' && (
                <div className="flex flex-1 flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      {t('codex.studio.semanticNodes')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(viewingArtifact.content);
                        setStatusNotice(t('codex.studio.copiedMermaidToast'));
                      }}
                      className="flex items-center gap-1 text-xs text-(--ui-text-secondary) hover:text-foreground"
                    >
                      <IconCopy className="size-3.5" stroke={2} />
                      <span>{t('codex.studio.copyMermaid')}</span>
                    </button>
                  </div>
                  <div className="flex-1 overflow-x-auto rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-5 font-mono text-xs text-foreground">
                    <pre>{viewingArtifact.content}</pre>
                  </div>
                </div>
              )}

              {viewingArtifact.artifactType === 'report' && (
                <div className="flex flex-1 flex-col gap-3">
                  <div className="flex-1 rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/30 p-5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-foreground">
                    {viewingArtifact.content}
                  </div>
                </div>
              )}

              {viewingArtifact.artifactType === 'flashcards' && (
                <CodexFlashcardsViewer content={viewingArtifact.content} />
              )}

              {viewingArtifact.artifactType === 'quiz' && (
                <CodexQuizViewer content={viewingArtifact.content} />
              )}

              {viewingArtifact.artifactType === 'data_table' && (
                <CodexDataTableViewer content={viewingArtifact.content} />
              )}
            </div>

            <div className="flex h-13 shrink-0 items-center justify-between border-t border-(--ui-stroke-tertiary) bg-(--ui-control-background)/20 px-5">
              <span className="text-[11px] text-(--ui-text-tertiary)">
                {t('codex.studio.footerGrounding', { count: activeSourcesCount })}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewingArtifact(null)}
                  className="rounded-xl px-4 py-1.5 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
                >
                  {t('action.close')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    openStudio(codexId, viewingArtifact);
                    setStatusNotice(
                      t('codex.studio.installedToast', { title: viewingArtifact.title }),
                    );
                    setViewingArtifact(null);
                  }}
                  className="cursor-pointer rounded-xl bg-foreground px-4 py-1.5 text-xs font-medium text-background shadow-xs transition-all hover:opacity-90"
                >
                  {t('codex.studio.installInProject')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
