import React, { useMemo } from 'react';
import { IconCheck, IconColumns, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { DiffEngine } from '@/core/workbench/DiffEngine';

export interface IdeSplitDiffViewerProps {
  readonly filePath: string;
  readonly originalContent: string;
  readonly modifiedContent: string;
  readonly originalLabel?: string;
  readonly modifiedLabel?: string;
  readonly onApplyContent?: (nextContent: string) => void;
  readonly onAccept?: () => void;
  readonly onReject?: () => void;
  readonly onClose?: () => void;
}

const splitDiffEngine = new DiffEngine({ contextLines: 4 });

/**
 * Cursor Dark side-by-side Split Diff Viewer powered by Zavorth's DiffEngine
 * with hunk-level cherry-picking and whole-file Accept / Reject.
 */
export const IdeSplitDiffViewer: React.FC<IdeSplitDiffViewerProps> = ({
  filePath,
  originalContent,
  modifiedContent,
  originalLabel = 'Original',
  modifiedLabel = 'Proposed / Modified',
  onApplyContent,
  onAccept,
  onReject,
  onClose,
}) => {
  const t = useTranslator();

  const { hunks, rows, summary } = useMemo(() => {
    const computedHunks = splitDiffEngine.computeUnifiedDiff(originalContent, modifiedContent);
    return {
      hunks: computedHunks,
      rows: splitDiffEngine.computeSplitRows(computedHunks),
      summary: splitDiffEngine.computeSummary(computedHunks),
    };
  }, [modifiedContent, originalContent]);

  const handleAcceptFirstHunk = () => {
    if (!onApplyContent || hunks.length === 0) return;
    const first = hunks[0];
    if (!first) return;
    const origLines = originalContent.split('\n');
    const hunkReplacements = first.lines
      .filter((l) => l.kind === 'addition' || l.kind === 'context')
      .map((l) => l.text);
    const startIdx = Math.max(0, first.oldStart - 1);
    const nextLines = [...origLines];
    nextLines.splice(startIdx, first.oldCount, ...hunkReplacements);
    onApplyContent(nextLines.join('\n'));
  };

  return (
    <div
      data-testid="ide-split-diff-viewer"
      className="flex h-full w-full flex-col overflow-hidden bg-[#181818] text-[#D4D4D8]"
    >
      {/* Split Diff Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#242426] bg-[#141414] px-3 text-[11.5px]">
        <div className="flex min-w-0 items-center gap-2">
          <IconColumns size={13.5} className="shrink-0 text-[#93C5FD]" />
          <span className="truncate font-mono text-[#E4E4E7]">{filePath}</span>
          <span className="inline-flex items-center gap-1 font-mono text-[10.5px]">
            <span className="text-zv-success">+{summary.additions}</span>
            <span className="text-[#5A5A62]">/</span>
            <span className="text-zv-danger">-{summary.deletions}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onApplyContent && hunks.length > 1 && (
            <button
              type="button"
              onClick={handleAcceptFirstHunk}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-[#2E2E36] bg-white/[0.04] px-2.5 text-[11px] text-[#93C5FD] hover:bg-white/[0.08] cursor-pointer"
            >
              <span>{t('ide.diff.acceptNextHunk')}</span>
            </button>
          )}
          {onAccept && (
            <button
              type="button"
              data-testid="ide-diff-accept-btn"
              onClick={onAccept}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-[#E4E4E7] px-2.5 text-[11px] font-medium text-[#141414] hover:opacity-90 cursor-pointer"
            >
              <IconCheck size={11.5} stroke={2.2} />
              <span>{t('studio.marginalia.accept')}</span>
            </button>
          )}
          {onReject && (
            <button
              type="button"
              data-testid="ide-diff-reject-btn"
              onClick={onReject}
              className="inline-flex h-6 items-center gap-1 rounded-full border border-[#2E2E36] bg-white/[0.04] px-2.5 text-[11px] text-[#B4B4BC] hover:bg-white/[0.08] hover:text-[#F4F4F5] cursor-pointer"
            >
              <IconX size={11.5} />
              <span>{t('studio.marginalia.reject')}</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Column Labels */}
      <div className="grid shrink-0 grid-cols-2 border-b border-[#242426] bg-[#141414] text-[10.5px] font-medium text-[#7A7A82]">
        <div className="border-r border-[#242426] px-3 py-1">{originalLabel}</div>
        <div className="px-3 py-1">{modifiedLabel}</div>
      </div>

      {/* Side-by-Side Diff Rows */}
      <div className="min-h-0 flex-1 overflow-y-auto font-mono text-[12px] leading-[1.6] select-text">
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[12px] text-[#6E6E77]">
            No differences detected.
          </div>
        ) : (
          rows.map((row, idx) => {
            const leftKind = row.oldLine?.kind;
            const rightKind = row.newLine?.kind;
            return (
              <div key={idx} className="grid grid-cols-2 border-b border-white/[0.02]">
                {/* Left (Original) */}
                <div
                  className={`flex min-w-0 border-r border-[#242426] ${
                    leftKind === 'deletion'
                      ? 'bg-zv-danger/12 text-[#FCA5A5]'
                      : row.oldLine
                      ? 'text-[#B4B4BC]'
                      : 'bg-[#141414]/60'
                  }`}
                >
                  <span className="w-10 shrink-0 select-none pr-2 text-right text-[11px] text-[#5A5A62]">
                    {row.oldLine?.oldLineNumber ?? ''}
                  </span>
                  <span className="w-4 shrink-0 select-none text-center text-[11px] opacity-75">
                    {leftKind === 'deletion' ? '-' : ''}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-2">
                    {row.oldLine?.text ?? ''}
                  </span>
                </div>

                {/* Right (Modified) */}
                <div
                  className={`flex min-w-0 ${
                    rightKind === 'addition'
                      ? 'bg-zv-success/12 text-[#86EFAC]'
                      : row.newLine
                      ? 'text-[#D4D4D8]'
                      : 'bg-[#141414]/60'
                  }`}
                >
                  <span className="w-10 shrink-0 select-none pr-2 text-right text-[11px] text-[#5A5A62]">
                    {row.newLine?.newLineNumber ?? ''}
                  </span>
                  <span className="w-4 shrink-0 select-none text-center text-[11px] opacity-75">
                    {rightKind === 'addition' ? '+' : ''}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-2">
                    {row.newLine?.text ?? ''}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
