import React, { useMemo, useState } from 'react';
import {
  IconArrowBackUp,
  IconCheck,
  IconChevronRight,
  IconExternalLink,
  IconFileDiff,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { ToolCallExecution } from '../../../core/session/types';
import { openInStudio, requestFileRollback } from '../../../core/studio/StudioGateway';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface InlineDiffLine {
  readonly type: 'add' | 'del' | 'same';
  readonly code: string;
}

export interface InlineDiffEntry {
  readonly id: string;
  readonly filePath: string;
  readonly fileName: string;
  readonly addedLines: number;
  readonly removedLines: number;
  readonly lines: readonly InlineDiffLine[];
}

export interface InlineDiffCardProps {
  readonly toolCalls?: readonly ToolCallExecution[];
}

function tryParseJson(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function extractInlineDiffEntries(
  toolCalls: readonly ToolCallExecution[] | undefined,
): readonly InlineDiffEntry[] {
  if (!toolCalls || toolCalls.length === 0) return [];

  const entries: InlineDiffEntry[] = [];
  for (const tc of toolCalls) {
    const rawName = tc.toolName ?? (tc as { readonly name?: string }).name ?? '';
    const name = rawName.toLowerCase();
    const isFileChangeTool =
      name.includes('edit') ||
      name.includes('write') ||
      name.includes('create') ||
      name.includes('patch') ||
      name.includes('replace');
    if (!isFileChangeTool) continue;

    const args = tc.args ?? {};
    const result = tryParseJson(tc.result) ?? {};
    const rawPath =
      args.filePath ??
      args.path ??
      args.TargetFile ??
      result.filePath ??
      result.path;
    const filePath = typeof rawPath === 'string' ? rawPath.trim() : '';
    if (!filePath) continue;

    const fileName = filePath.split(/[/\\]/).pop() || filePath;
    const rawDiffLines = Array.isArray(result.diffLines)
      ? result.diffLines
      : Array.isArray(args.diffLines)
        ? args.diffLines
        : [];

    const lines: InlineDiffLine[] = [];
    for (const item of rawDiffLines) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const type: InlineDiffLine['type'] =
        rec.type === 'add' || rec.type === 'del' ? rec.type : 'same';
      const code = typeof rec.code === 'string' ? rec.code : '';
      lines.push({ type, code });
    }

    if (lines.length === 0) {
      const oldSrc =
        (typeof args.oldText === 'string' && args.oldText) ||
        (typeof args.oldString === 'string' && args.oldString) ||
        (typeof args.TargetContent === 'string' && args.TargetContent) ||
        '';
      const newSrc =
        (typeof args.newText === 'string' && args.newText) ||
        (typeof args.newString === 'string' && args.newString) ||
        (typeof args.ReplacementContent === 'string' && args.ReplacementContent) ||
        (typeof args.content === 'string' && args.content) ||
        '';
      if (oldSrc || newSrc) {
        const oldLines = oldSrc ? oldSrc.split(/\r?\n/) : [];
        const newLines = newSrc ? newSrc.split(/\r?\n/) : [];
        let prefix = 0;
        while (
          prefix < oldLines.length &&
          prefix < newLines.length &&
          oldLines[prefix] === newLines[prefix]
        ) {
          lines.push({ type: 'same', code: oldLines[prefix] ?? '' });
          prefix += 1;
        }
        let suffix = 0;
        while (
          suffix < oldLines.length - prefix &&
          suffix < newLines.length - prefix &&
          oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
        ) {
          suffix += 1;
        }
        for (let i = prefix; i < oldLines.length - suffix; i += 1) {
          lines.push({ type: 'del', code: oldLines[i] ?? '' });
        }
        for (let i = prefix; i < newLines.length - suffix; i += 1) {
          lines.push({ type: 'add', code: newLines[i] ?? '' });
        }
        for (let i = oldLines.length - suffix; i < oldLines.length; i += 1) {
          lines.push({ type: 'same', code: oldLines[i] ?? '' });
        }
      }
    }

    const addedLines =
      typeof result.addedLines === 'number'
        ? result.addedLines
        : lines.filter((l) => l.type === 'add').length;
    const removedLines =
      typeof result.removedLines === 'number'
        ? result.removedLines
        : lines.filter((l) => l.type === 'del').length;

    entries.push({
      id: tc.id,
      filePath,
      fileName,
      addedLines,
      removedLines,
      lines,
    });
  }

  return entries;
}

const InlineDiffRow: React.FC<{ readonly entry: InlineDiffEntry }> = ({ entry }) => {
  const t = useTranslator();
  const [isOpen, setIsOpen] = useState(false);
  const [reverted, setReverted] = useState(false);
  const [reverting, setReverting] = useState(false);

  const handleOpenStudio = (e: React.MouseEvent): void => {
    e.stopPropagation();
    const originalText = entry.lines
      .filter((l) => l.type !== 'add')
      .map((l) => l.code)
      .join('\n');
    const updatedText = entry.lines
      .filter((l) => l.type !== 'del')
      .map((l) => l.code)
      .join('\n');
    openInStudio({
      filePath: entry.filePath,
      action: 'diff',
      lineNumber: 1,
      content: updatedText || undefined,
      originalContent: originalText || undefined,
      viewMode: 'diff',
    });
  };

  const hasDiffLines = entry.lines.length > 0;

  const handleRevert = (e: React.MouseEvent): void => {
    e.stopPropagation();
    if (reverting || reverted) return;
    setReverting(true);
    void requestFileRollback(entry.filePath)
      .then((res) => {
        if (res.ok) {
          setReverted(true);
        } else {
          rendererLogger.warn('[InlineDiffCard] File rollback returned error:', res.error);
        }
      })
      .catch((error: unknown) => {
        rendererLogger.warn('[InlineDiffCard] File rollback failed:', error);
      })
      .finally(() => {
        setReverting(false);
      });
  };

  return (
    <div
      className="rounded-lg border border-zv-line/60 bg-zv-raised/35 hover:bg-zv-raised/60 overflow-hidden transition-colors"
      data-testid="inline-diff-row"
    >
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px]">
        <button
          type="button"
          onClick={hasDiffLines ? () => setIsOpen((prev) => !prev) : undefined}
          disabled={!hasDiffLines}
          className={`flex-1 min-w-0 flex items-center gap-1.5 text-left border-none bg-transparent p-0 ${
            hasDiffLines ? 'cursor-pointer' : 'cursor-default'
          }`}
          aria-expanded={hasDiffLines ? isOpen : undefined}
          data-testid="inline-diff-toggle"
        >
          {hasDiffLines && (
            <IconChevronRight
              size={12}
              className={`text-zv-muted transition-transform duration-150 shrink-0 ${
                isOpen ? 'rotate-90 text-zv-primary' : ''
              }`}
              aria-hidden="true"
            />
          )}
          <IconFileDiff size={13} className="text-zv-muted shrink-0" aria-hidden="true" />
          <span className="font-mono text-[11.5px] text-zv-primary truncate">
            {entry.fileName}
          </span>
          {(entry.addedLines > 0 || entry.removedLines > 0) && (
            <span className="flex items-center gap-1 font-mono text-[10.5px] tabular-nums shrink-0 ml-1">
              {entry.addedLines > 0 && (
                <span className="text-zv-success">+{entry.addedLines}</span>
              )}
              {entry.removedLines > 0 && (
                <span className="text-zv-danger">-{entry.removedLines}</span>
              )}
            </span>
          )}
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenStudio}
            className="size-6 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors flex items-center justify-center cursor-pointer"
            title={t('chat.diff.openInStudio')}
            aria-label={t('chat.diff.openInStudio')}
            data-testid="inline-diff-studio-btn"
          >
            <IconExternalLink size={12} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleRevert}
            disabled={reverting || reverted}
            className="size-6 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover disabled:opacity-50 transition-colors flex items-center justify-center cursor-pointer"
            title={reverted ? t('chat.diff.reverted') : t('chat.diff.revert')}
            aria-label={reverted ? t('chat.diff.reverted') : t('chat.diff.revert')}
            data-testid="inline-diff-revert-btn"
          >
            {reverted ? (
              <IconCheck size={12} className="text-zv-success" aria-hidden="true" />
            ) : (
              <IconArrowBackUp size={12} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {entry.lines.length > 0 && (
        <div
          className={`grid transition-all duration-200 ease-out ${
            isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
          }`}
          aria-hidden={!isOpen}
        >
          <div className="overflow-hidden min-h-0">
            <div className="border-t border-zv-line/60 bg-zv-code/80 px-3 py-2 font-mono text-[11.5px] leading-relaxed overflow-x-auto max-h-80 overflow-y-auto custom-scrollbar">
              {entry.lines.map((line, idx) => (
                <div
                  key={idx}
                  className={
                    line.type === 'add'
                      ? 'text-zv-success bg-zv-success-soft/30 px-1.5 rounded-xs whitespace-pre'
                      : line.type === 'del'
                        ? 'text-zv-danger bg-zv-danger-soft/30 px-1.5 rounded-xs whitespace-pre'
                        : 'text-zv-muted px-1.5 whitespace-pre'
                  }
                >
                  <span className="inline-block w-4 select-none opacity-70">
                    {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
                  </span>
                  <span>{line.code}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const InlineDiffCard: React.FC<InlineDiffCardProps> = ({ toolCalls }) => {
  const t = useTranslator();
  const entries = useMemo(() => extractInlineDiffEntries(toolCalls), [toolCalls]);
  const [groupExpanded, setGroupExpanded] = useState(false);

  const totals = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const entry of entries) {
      added += entry.addedLines;
      removed += entry.removedLines;
    }
    return { added, removed };
  }, [entries]);

  if (entries.length === 0) return null;

  if (entries.length === 1) {
    return (
      <div className="flex flex-col gap-1.5 my-1" data-testid="inline-diff-card">
        <InlineDiffRow entry={entries[0]} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 my-1" data-testid="inline-diff-card">
      <button
        type="button"
        onClick={() => setGroupExpanded((prev) => !prev)}
        aria-expanded={groupExpanded}
        data-testid="inline-diff-group-toggle"
        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-zv-line/80 bg-zv-raised/50 hover:bg-zv-hover/60 text-left text-[12px] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <IconChevronRight
            size={12}
            stroke={1.7}
            className={`text-zv-muted shrink-0 transition-transform duration-150 ${
              groupExpanded ? 'rotate-90 text-zv-primary' : ''
            }`}
          />
          <IconFileDiff size={13} stroke={1.5} className="text-zv-muted shrink-0" />
          <span className="font-medium text-zv-primary truncate">
            {t('chat.diff.filesChanged', { count: entries.length })}
          </span>
        </span>
        {(totals.added > 0 || totals.removed > 0) && (
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums shrink-0">
            {totals.added > 0 && <span className="text-zv-success">+{totals.added}</span>}
            {totals.removed > 0 && <span className="text-zv-danger">-{totals.removed}</span>}
          </span>
        )}
      </button>
      {groupExpanded && (
        <div className="flex flex-col gap-1.5 pl-3 border-l border-zv-line/60">
          {entries.map((entry) => (
            <InlineDiffRow key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
};
