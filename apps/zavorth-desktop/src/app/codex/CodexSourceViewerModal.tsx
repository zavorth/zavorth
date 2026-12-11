/**
 * Codex Source Viewer Modal
 *
 * In-app document and transcript reader with collapsible AI summary card,
 * line-numbered full text fetched from CAS via Gateway, clipboard copy, and download.
 */

import React, { useEffect, useState } from 'react';
import {
  IconCheck,
  IconChevronUp,
  IconCopy,
  IconDownload,
  IconSparkles,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { Codicon } from '@/components/ui/codicon';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { type CodexSourceItem } from '@/store/codex';
import { cn } from '@/lib/utils';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export interface CodexSourceViewerModalProps {
  readonly codexId: string;
  readonly source: CodexSourceItem | null;
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

function resolveSourceIcon(mimeType: string, filename: string): string {
  if (mimeType.includes('audio')) return 'mic';
  if (mimeType.includes('html') || filename.startsWith('http')) return 'globe';
  if (filename.endsWith('.md') || filename.endsWith('.txt')) return 'file-text';
  if (filename.endsWith('.ts') || filename.endsWith('.js') || filename.endsWith('.json')) return 'file-code';
  return 'file';
}

export function CodexSourceViewerModal({
  codexId,
  source,
  isOpen,
  onClose,
}: CodexSourceViewerModalProps) {
  const t = useTranslator();
  const [isCopied, setIsCopied] = useState(false);
  const [isSummaryExpanded, setIsSummaryExpanded] = useState(true);
  const [loadedFullText, setLoadedFullText] = useState<string | null>(null);
  const [loadedSummary, setLoadedSummary] = useState<string | null>(null);
  const [isLoadingSource, setIsLoadingSource] = useState(false);

  useEffect(() => {
    if (!isOpen || !source) {
      setLoadedFullText(null);
      setLoadedSummary(null);
      return;
    }

    if (source.fullContent) {
      setLoadedFullText(source.fullContent);
      setLoadedSummary(source.aiSummary ?? null);
      return;
    }

    const client = getRendererGatewayClient();
    if (!client?.getCodexSource) {
      setLoadedFullText(source.contentPreview);
      setLoadedSummary(source.aiSummary ?? null);
      return;
    }

    let cancelled = false;
    setIsLoadingSource(true);
    void client
      .getCodexSource(source.id)
      .then((res) => {
        if (cancelled) return;
        setLoadedFullText(res.source.fullContent || res.source.contentPreview || '');
        setLoadedSummary(res.source.aiSummary ?? source.aiSummary ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedFullText(source.contentPreview);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSource(false);
      });

    return () => {
      cancelled = true;
    };
  }, [codexId, isOpen, source]);

  if (!isOpen || !source) return null;

  const icon = resolveSourceIcon(source.mimeType, source.title);
  const fullText = loadedFullText ?? source.fullContent ?? source.contentPreview ?? '';
  const aiSummary = loadedSummary ?? source.aiSummary ?? t('codex.viewer.cachedNotice');
  const lines = fullText ? fullText.split('\n') : [];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (error) { rendererLogger.debug('Clipboard unavailable in restricted context', error); }
  };

  const handleDownload = () => {
    const blob = new Blob([fullText], { type: source.mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = source.originalFilename || `${source.title}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs select-none sm:p-6">
      <div className="animate-in fade-in zoom-in-95 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl duration-150">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/30 px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-background) text-foreground">
              <Codicon name={icon} className="size-4.5" />
            </div>

            <div className="flex min-w-0 flex-col">
              <h2 className="max-w-md truncate text-sm font-semibold text-foreground" title={source.title}>
                {source.title}
              </h2>
              <div className="flex items-center gap-2 font-mono text-[11px] text-(--ui-text-tertiary)">
                <span>{source.mimeType}</span>
                <span>·</span>
                <span>{t('codex.viewer.chunksCount', { count: source.chunkCount })}</span>
                <span>·</span>
                <span>~{source.totalTokens} {t('common.tokens')}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              title={t('codex.viewer.downloadTitle')}
              aria-label={t('codex.viewer.downloadTitle')}
              className="flex size-8 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-secondary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
            >
              <IconDownload className="size-3.5" stroke={2} />
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              title={t('action.copy')}
              className="flex items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-(--ui-control-hover-background)"
            >
              {isCopied ? <IconCheck className="size-3.5" stroke={2} /> : <IconCopy className="size-3.5" stroke={2} />}
              <span>{isCopied ? t('action.copied') : t('action.copy')}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('action.close')}
              className="flex size-8 items-center justify-center rounded-xl text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
            >
              <IconX className="size-4" stroke={2} />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
          <div className="flex flex-col gap-2 rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-control-background)/50 p-4 transition-all">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-foreground">
                <IconSparkles className="size-4" stroke={2} />
                <span className="text-xs font-semibold tracking-wide text-foreground uppercase">
                  {t('codex.viewer.aiSummaryHeading')}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[10px] text-(--ui-text-tertiary)">
                  {t('codex.viewer.chunksAnalyzed', { count: source.chunkCount })}
                </span>
                <button
                  type="button"
                  onClick={() => setIsSummaryExpanded(!isSummaryExpanded)}
                  className="flex size-6 cursor-pointer items-center justify-center rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
                  title={isSummaryExpanded ? t('codex.viewer.collapseSummary') : t('codex.viewer.expandSummary')}
                >
                  <IconChevronUp
                    className={cn(
                      'size-3.5 transition-transform duration-200',
                      !isSummaryExpanded && 'rotate-180',
                    )}
                    stroke={2}
                  />
                </button>
              </div>
            </div>

            {isSummaryExpanded ? (
              <p className="animate-in fade-in font-sans text-xs leading-relaxed text-(--ui-text-secondary) duration-150">
                {aiSummary}
              </p>
            ) : (
              <p className="truncate font-sans text-xs text-(--ui-text-tertiary)">
                {aiSummary}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-semibold text-foreground">
              {source.mimeType.includes('audio')
                ? t('codex.viewer.audioTranscriptHeading')
                : t('codex.viewer.fullTextHeading')}
            </span>
            <span className="font-mono text-[11px] text-(--ui-text-tertiary)">
              {isLoadingSource
                ? t('common.loading')
                : t('codex.viewer.lineCount', { count: lines.length })}
            </span>
          </div>

          <div className="min-h-[240px] flex-1 overflow-y-auto rounded-xl border border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/30 p-4 font-mono text-xs">
            {lines.length === 0 ? (
              <span className="text-(--ui-text-tertiary)">
                {isLoadingSource ? t('common.loading') : t('common.empty')}
              </span>
            ) : (
              lines.map((line, idx) => {
                const isAudioTimestamp = line.startsWith('[') && line.includes(']');
                return (
                  <div
                    key={idx}
                    className={cn(
                      'flex items-start gap-3 rounded-xs px-1 py-0.5 leading-relaxed',
                      isAudioTimestamp && 'font-semibold text-foreground',
                    )}
                  >
                    <span className="w-8 shrink-0 text-right font-mono text-[10px] text-(--ui-text-tertiary)/50 select-none">
                      {idx + 1}
                    </span>
                    <span className="flex-1 break-all whitespace-pre-wrap text-foreground/90">
                      {line}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex h-13 shrink-0 items-center justify-between border-t border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/20 px-6">
          <span className="text-[11px] text-(--ui-text-tertiary)">
            {t('codex.viewer.cachedNotice')}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-foreground px-5 py-1.5 text-xs font-medium text-background shadow-xs transition-opacity hover:opacity-90"
          >
            {t('codex.viewer.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
