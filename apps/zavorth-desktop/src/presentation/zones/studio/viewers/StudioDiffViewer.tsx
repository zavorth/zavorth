import { useTranslator } from '@zavorth/ui';
import React, { useState, useMemo } from 'react';
import {
  IconRotateClockwise,
  IconCheck,
  IconColumns,
  IconList,
} from '@tabler/icons-react';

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
    const result: DiffLine[] = [];

    let oldIdx = 0;
    let newIdx = 0;

    while (oldIdx < oldLines.length || newIdx < newLines.length) {
      const oldLine = oldLines[oldIdx];
      const newLine = newLines[newIdx];

      if (oldLine === newLine) {
        result.push({
          type: 'unchanged',
          text: oldLine || '',
          oldLineNum: oldIdx + 1,
          newLineNum: newIdx + 1,
        });
        oldIdx++;
        newIdx++;
      } else if (oldLine !== undefined && (newLine === undefined || !newLines.includes(oldLine))) {
        result.push({
          type: 'removed',
          text: oldLine,
          oldLineNum: oldIdx + 1,
        });
        oldIdx++;
      } else if (newLine !== undefined) {
        result.push({
          type: 'added',
          text: newLine,
          newLineNum: newIdx + 1,
        });
        newIdx++;
      }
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
              <span>Side-by-Side</span>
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
            title="Rollback uncommitted buffer modifications"
          >
            <IconRotateClockwise size={12} />
            <span>Rollback Changes</span>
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
