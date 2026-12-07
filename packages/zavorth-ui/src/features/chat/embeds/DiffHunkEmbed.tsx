import React, { useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';
import type { DiffHunk, ParsedDiffDocument } from './richEmbedParsers';

export interface DiffHunkActionPayload {
  readonly hunkId: string;
  readonly filePath: string;
  readonly header: string;
  readonly action: 'apply' | 'revert';
}

export interface DiffHunkEmbedProps {
  readonly document: ParsedDiffDocument;
  readonly defaultExpanded?: boolean | undefined;
  readonly onHunkAction?: ((payload: DiffHunkActionPayload) => void) | undefined;
}

type HunkResolution = 'idle' | 'applied' | 'reverted';

/**
 * Compact collapsible file diff row: displays only file icon, filename, and +N / -M
 * summary by default, expanding the full unified diff underneath when clicked.
 */
export const DiffHunkEmbed: React.FC<DiffHunkEmbedProps> = ({
  document,
  defaultExpanded = false,
  onHunkAction,
}) => {
  const t = useTranslator();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [statuses, setStatuses] = useState<Readonly<Record<string, HunkResolution>>>({});

  const filePath = document.files[0] ?? t('chat.embed.diffTitle');
  const fileName = filePath.split(/[\\/]/).pop() || filePath;

  const triggerHunkAction = (hunk: DiffHunk, action: 'apply' | 'revert') => {
    setStatuses((prev) => ({
      ...prev,
      [hunk.id]: action === 'apply' ? 'applied' : 'reverted',
    }));
    onHunkAction?.({
      hunkId: hunk.id,
      filePath: hunk.filePath,
      header: hunk.header,
      action,
    });
  };

  return (
    <div
      data-testid="rich-embed-diff-hunk"
      className="my-2 rounded-xl border border-zv-line/55 bg-zv-raised/35 overflow-hidden transition-colors"
    >
      <button
        type="button"
        data-testid="diff-embed-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-zv-hover/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Icon name="chrome.code" size={14} className="text-zv-muted shrink-0" />
          <span className="font-mono text-[12px] text-zv-primary truncate" title={filePath}>
            {fileName}
          </span>
          {filePath !== fileName && (
            <span className="text-[11px] text-zv-muted/75 truncate hidden sm:inline">
              {filePath}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
          {document.totalAdded > 0 && (
            <span className="text-zv-success">+{document.totalAdded}</span>
          )}
          {document.totalRemoved > 0 && (
            <span className="text-zv-danger">-{document.totalRemoved}</span>
          )}
          <Icon
            name={expanded ? 'chrome.chevron-down' : 'chrome.chevron-right'}
            size={12}
            className="text-zv-muted"
          />
        </div>
      </button>

      {expanded && (
        <div
          data-testid="diff-embed-expanded-body"
          className="border-t border-zv-line/45 bg-zv-code/85 divide-y divide-zv-line/40"
        >
          {document.hunks.map((hunk) => {
            const status = statuses[hunk.id] ?? 'idle';
            return (
              <div key={hunk.id} data-testid={`diff-hunk-${hunk.id}`}>
                <div className="px-3 py-1 bg-zv-raised/30 flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-mono text-zv-muted truncate">{hunk.header}</span>
                  {onHunkAction && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`diff-apply-${hunk.id}`}
                        onClick={() => triggerHunkAction(hunk, 'apply')}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors cursor-pointer ${
                          status === 'applied'
                            ? 'text-zv-success bg-zv-hover/60'
                            : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                        }`}
                      >
                        <Icon name="chrome.check" size={11} />
                        <span>
                          {status === 'applied' ? t('chat.embed.diffApplied') : t('chat.embed.diffApply')}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid={`diff-revert-${hunk.id}`}
                        onClick={() => triggerHunkAction(hunk, 'revert')}
                        className={`rounded px-1.5 py-0.5 transition-colors cursor-pointer ${
                          status === 'reverted'
                            ? 'text-zv-danger bg-zv-hover/60'
                            : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                        }`}
                      >
                        {status === 'reverted' ? t('chat.embed.diffReverted') : t('chat.embed.diffRevert')}
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto py-1 font-mono text-[11.5px] leading-[20px]">
                  {hunk.lines.map((line, idx) => {
                    const rowBg =
                      line.kind === 'add'
                        ? 'bg-zv-accent-soft/25 text-zv-primary'
                        : line.kind === 'remove'
                          ? 'bg-zv-raised/60 text-zv-danger/90'
                          : 'text-zv-code-plain/85';
                    const prefix = line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' ';
                    const prefixTone =
                      line.kind === 'add'
                        ? 'text-zv-success'
                        : line.kind === 'remove'
                          ? 'text-zv-danger'
                          : 'text-zv-muted/60';
                    return (
                      <div key={idx} className={`flex items-baseline px-3 ${rowBg}`}>
                        <span className="w-7 shrink-0 text-right pr-2 text-[10px] text-zv-muted/60 tabular-nums select-none">
                          {line.oldLine ?? ''}
                        </span>
                        <span className="w-7 shrink-0 text-right pr-2 text-[10px] text-zv-muted/60 tabular-nums select-none">
                          {line.newLine ?? ''}
                        </span>
                        <span className={`w-4 shrink-0 select-none ${prefixTone}`}>{prefix}</span>
                        <span className="whitespace-pre-wrap break-all">{line.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
