import React, { useMemo, useState } from 'react';
import { IconCheck, IconColumns, IconMessagePlus, IconSend, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { DiffEngine } from '@/core/workbench/DiffEngine';
import { attachPinToComposer } from '@/core/workspace/previewOverlayStore';

export interface DiffReviewComment {
  readonly id: string;
  readonly filePath: string;
  readonly lineNumber: number;
  readonly lineText: string;
  readonly comment: string;
}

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
  readonly onSubmitReviewBatch?: (comments: readonly DiffReviewComment[]) => void;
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
  onSubmitReviewBatch,
}) => {
  const t = useTranslator();
  const [reviewComments, setReviewComments] = useState<readonly DiffReviewComment[]>([]);
  const [activeCommentLine, setActiveCommentLine] = useState<number | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  const handleSaveLineComment = (lineNumber: number, lineText: string) => {
    const trimmed = commentDraft.trim();
    if (!trimmed) return;
    setReviewComments((prev) => [
      ...prev,
      {
        id: `drc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        filePath,
        lineNumber,
        lineText,
        comment: trimmed,
      },
    ]);
    setCommentDraft('');
    setActiveCommentLine(null);
  };

  const handleSendReviewBatch = () => {
    if (reviewComments.length === 0) return;
    if (onSubmitReviewBatch) {
      onSubmitReviewBatch(reviewComments);
    } else {
      const formatted = reviewComments
        .map((c) => `Line ${c.lineNumber}: \`${c.lineText.trim()}\`\nFeedback: ${c.comment}`)
        .join('\n\n');
      attachPinToComposer({
        id: `diff-review-${Date.now()}`,
        number: reviewComments.length,
        note: formatted,
        kind: 'area',
        pageTitle: `${filePath} (${reviewComments.length} review comments)`,
        identity: {
          selector: filePath,
          tagName: 'diff-review',
        },
      });
    }
    setReviewComments([]);
    setActiveCommentLine(null);
  };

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
          {reviewComments.length > 0 && (
            <button
              type="button"
              data-testid="ide-diff-send-review-btn"
              onClick={handleSendReviewBatch}
              className="zv-btn-press inline-flex h-6 items-center gap-1 rounded-full bg-zv-accent px-2.5 text-[11px] font-medium text-white hover:opacity-90 cursor-pointer"
            >
              <IconSend size={11} stroke={2} />
              <span>{`Send review (${reviewComments.length})`}</span>
            </button>
          )}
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
            const rightLineNum = row.newLine?.newLineNumber ?? null;
            const lineComments =
              rightLineNum !== null
                ? reviewComments.filter((c) => c.lineNumber === rightLineNum)
                : [];
            return (
              <React.Fragment key={idx}>
                <div className="group grid grid-cols-2 border-b border-white/[0.02]">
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
                    className={`flex min-w-0 items-start ${
                      rightKind === 'addition'
                        ? 'bg-zv-success/12 text-[#86EFAC]'
                        : row.newLine
                        ? 'text-[#D4D4D8]'
                        : 'bg-[#141414]/60'
                    }`}
                  >
                    <span className="w-10 shrink-0 select-none pr-1 text-right text-[11px] text-[#5A5A62]">
                      {rightLineNum ?? ''}
                    </span>
                    {rightLineNum !== null ? (
                      <button
                        type="button"
                        data-testid={`ide-diff-comment-line-${rightLineNum}`}
                        onClick={() => {
                          setActiveCommentLine(activeCommentLine === rightLineNum ? null : rightLineNum);
                          setCommentDraft('');
                        }}
                        className="w-4 shrink-0 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 text-[#93C5FD] hover:text-white cursor-pointer mt-0.5"
                        title="Add review comment on this line"
                        aria-label={`Add review comment on line ${rightLineNum}`}
                      >
                        <IconMessagePlus size={12} />
                      </button>
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}
                    <span className="w-4 shrink-0 select-none text-center text-[11px] opacity-75">
                      {rightKind === 'addition' ? '+' : ''}
                    </span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-2">
                      {row.newLine?.text ?? ''}
                    </span>
                  </div>
                </div>

                {lineComments.map((item) => (
                  <div
                    key={item.id}
                    data-testid="ide-diff-review-comment-item"
                    className="flex items-center justify-between gap-2 border-b border-[#242426] bg-[#1E222D] px-4 py-1.5 text-[11.5px] font-sans text-[#E4E4E7]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="mr-2 font-mono text-[10px] text-[#93C5FD]">L{item.lineNumber}</span>
                      <span>{item.comment}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewComments((prev) => prev.filter((c) => c.id !== item.id))}
                      className="text-[#7A7A82] hover:text-[#F4F4F5] cursor-pointer"
                      aria-label="Remove review comment"
                    >
                      <IconX size={12} />
                    </button>
                  </div>
                ))}

                {rightLineNum !== null && activeCommentLine === rightLineNum && (
                  <div className="flex items-center gap-2 border-b border-[#242426] bg-[#1B1D24] px-4 py-2 font-sans">
                    <input
                      type="text"
                      data-testid="ide-diff-comment-input"
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveLineComment(rightLineNum, row.newLine?.text ?? '');
                        } else if (e.key === 'Escape') {
                          setActiveCommentLine(null);
                        }
                      }}
                      placeholder={`Review note for line ${rightLineNum}...`}
                      className="h-7 flex-1 rounded-md border border-[#2E2E36] bg-[#141414] px-2.5 text-[11.5px] text-[#E4E4E7] outline-none focus:border-[#93C5FD]"
                      autoFocus
                    />
                    <button
                      type="button"
                      data-testid="ide-diff-comment-add-btn"
                      onClick={() => handleSaveLineComment(rightLineNum, row.newLine?.text ?? '')}
                      className="h-7 rounded-md bg-[#E4E4E7] px-2.5 text-[11px] font-medium text-[#141414] hover:opacity-90 cursor-pointer"
                    >
                      {t('action.add')}
                    </button>
                  </div>
                )}
              </React.Fragment>
            );
          })
        )}
      </div>
    </div>
  );
};
