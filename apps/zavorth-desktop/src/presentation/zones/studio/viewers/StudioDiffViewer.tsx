import React, { useState, useMemo } from 'react';
import {
  IconRotateClockwise,
  IconCheck,
  IconColumns,
  IconList,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface StudioDiffViewerProps {
  readonly originalContent: string;
  readonly currentContent: string;
  readonly revision: number;
  readonly onRollback?: (() => void) | undefined;
}

interface DiffLine {
  readonly type: 'added' | 'removed' | 'unchanged';
  readonly text: string;
  readonly oldLineNum?: number | undefined;
  readonly newLineNum?: number | undefined;
}

export const StudioDiffViewer: React.FC<StudioDiffViewerProps> = ({
  originalContent,
  currentContent,
  revision,
  onRollback,
}) => {
  const t = useTranslator();
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>('unified');

  const diffLines = useMemo<readonly DiffLine[]>(() => {
    const oldLines = originalContent.split('\n');
    const newLines = currentContent.split('\n');
    const m = oldLines.length;
    const n = newLines.length;

    // Standard LCS dynamic programming table for accurate line-level diffs.
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (oldLines[i] === newLines[j]) {
          dp[i]![j] = dp[i + 1]![j + 1]! + 1;
        } else {
          dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
        }
      }
    }

    const result: DiffLine[] = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (oldLines[i] === newLines[j]) {
        result.push({
          type: 'unchanged',
          text: oldLines[i] ?? '',
          oldLineNum: i + 1,
          newLineNum: j + 1,
        });
        i++;
        j++;
      } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
        result.push({ type: 'removed', text: oldLines[i] ?? '', oldLineNum: i + 1 });
        i++;
      } else {
        result.push({ type: 'added', text: newLines[j] ?? '', newLineNum: j + 1 });
        j++;
      }
    }
    while (i < m) {
      result.push({ type: 'removed', text: oldLines[i] ?? '', oldLineNum: i + 1 });
      i++;
    }
    while (j < n) {
      result.push({ type: 'added', text: newLines[j] ?? '', newLineNum: j + 1 });
      j++;
    }

    return result;
  }, [originalContent, currentContent]);

  const hasDiffs = originalContent !== currentContent;
  const addedCount = diffLines.filter((l) => l.type === 'added').length;
  const removedCount = diffLines.filter((l) => l.type === 'removed').length;

  return (
    <div data-testid="studio-diff-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11px] leading-5">
      <header className="h-8 px-4 bg-zv-canvas/80 border-b border-zv-line flex items-center justify-between text-zv-muted shrink-0 select-none">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-zv-primary">Revision #{revision} Diffs</span>
          <span className="text-zv-line">|</span>
          <span className="text-zv-success font-medium">+{addedCount} additions</span>
          <span className="text-zv-danger font-medium">-{removedCount} deletions</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line font-sans text-[10.5px]">
            <button
              type="button"
              onClick={() => setDiffMode('unified')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                diffMode === 'unified' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconList size={11} />
              <span>{t('studio.diff.unified')}</span>
            </button>
            <button
              type="button"
              onClick={() => setDiffMode('split')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                diffMode === 'split' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconColumns size={11} />
              <span>{t('studio.diff.sideBySide')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onRollback}
            disabled={!hasDiffs}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              hasDiffs
                ? 'bg-zv-danger-soft text-zv-danger border border-zv-line-danger/30 hover:bg-zv-danger/20'
                : 'text-zv-disabled border border-transparent opacity-40 cursor-default'
            }`}
            title={t('studio.diff.rollback')}
          >
            <IconRotateClockwise size={12} />
            <span>{t('studio.diff.rollback')}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4 scrollbar-thin">
        {!hasDiffs ? (
          <div className="p-8 text-center text-zv-muted font-sans text-[12px] bg-zv-canvas/40 rounded-xl border border-zv-line">
            <IconCheck size={16} className="inline-block text-zv-success mr-2 -mt-0.5" />
            Buffer is completely synchronized with repository baseline. Zero uncommitted changes.
          </div>
        ) : diffMode === 'unified' ? (
          <div className="space-y-0.5 select-text">
            {diffLines.map((line, idx) => (
              <div
                key={idx}
                className={`flex items-start px-2 py-0.5 rounded ${
                  line.type === 'added'
                    ? 'bg-zv-success-soft/70 text-zv-success font-medium'
                    : line.type === 'removed'
                    ? 'bg-zv-danger-soft/70 text-zv-danger line-through font-medium'
                    : 'text-zv-secondary hover:bg-zv-hover/40'
                }`}
              >
                <span className="w-10 text-right pr-2 text-zv-disabled select-none shrink-0">
                  {line.newLineNum ?? line.oldLineNum}
                </span>
                <span className="w-4 text-center select-none shrink-0">
                  {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                </span>
                <span className="flex-1 whitespace-pre-wrap break-all">{line.text}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-full divide-x divide-zv-line select-text">
            <div className="flex-1 pr-3 overflow-x-auto">
              <div className="text-[10px] text-zv-danger uppercase font-bold pb-2 border-b border-zv-line mb-2">
                Original Baseline
              </div>
              <pre className="text-zv-muted whitespace-pre-wrap leading-5">
                <code>{originalContent}</code>
              </pre>
            </div>
            <div className="flex-1 pl-3 overflow-x-auto">
              <div className="text-[10px] text-zv-success uppercase font-bold pb-2 border-b border-zv-line mb-2">
                Current Modified Buffer
              </div>
              <pre className="text-zv-primary whitespace-pre-wrap leading-5">
                <code>{currentContent}</code>
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
