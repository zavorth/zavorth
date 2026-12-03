import React, { useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconCheck,
  IconColumns,
  IconGitCompare,
  IconList,
  IconRotateClockwise,
} from '@tabler/icons-react';
import type { StudioDiffViewerProps } from './viewers/StudioDiffViewer';

interface DiffLine {
  readonly type: 'added' | 'removed' | 'unchanged';
  readonly text: string;
  readonly oldLineNum?: number | undefined;
  readonly newLineNum?: number | undefined;
}

export const StudioLocalDraftDiff: React.FC<StudioDiffViewerProps> = ({
  originalContent,
  currentContent,
  onRollback,
}) => {
  const t = useTranslator();
  const [layout, setLayout] = useState<'unified' | 'split'>('unified');

  const diffLines = useMemo<readonly DiffLine[]>(() => {
    const oldLines = originalContent.split('\n');
    const newLines = currentContent.split('\n');
    const result: DiffLine[] = [];
    let oldIndex = 0;
    let newIndex = 0;

    while (oldIndex < oldLines.length || newIndex < newLines.length) {
      const oldLine = oldLines[oldIndex];
      const newLine = newLines[newIndex];
      if (oldLine === newLine) {
        result.push({
          type: 'unchanged',
          text: oldLine ?? '',
          oldLineNum: oldIndex + 1,
          newLineNum: newIndex + 1,
        });
        oldIndex += 1;
        newIndex += 1;
      } else if (oldLine !== undefined && (newLine === undefined || !newLines.includes(oldLine))) {
        result.push({ type: 'removed', text: oldLine, oldLineNum: oldIndex + 1 });
        oldIndex += 1;
      } else if (newLine !== undefined) {
        result.push({ type: 'added', text: newLine, newLineNum: newIndex + 1 });
        newIndex += 1;
      }
    }
    return result;
  }, [originalContent, currentContent]);

  const hasChanges = originalContent !== currentContent;
  const addedCount = diffLines.filter((line) => line.type === 'added').length;
  const removedCount = diffLines.filter((line) => line.type === 'removed').length;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zv-canvas">
      <div className="m-6 mb-0 p-5 rounded-2xl border border-zv-line bg-zv-raised shadow-zv-sm flex items-center gap-4 shrink-0">
        <div className="size-10 rounded-xl bg-zv-info-soft border border-zv-line-info/20 flex items-center justify-center text-zv-info shrink-0">
          <IconGitCompare size={18} />
        </div>
        <div>
          <h3 className="text-[14px] font-semibold text-zv-primary">
            {t('studio.diff.localTitle')}
          </h3>
          <p className="text-[11.5px] text-zv-muted mt-0.5 leading-relaxed">
            {t('studio.diff.description')}
          </p>
        </div>
      </div>

      <div className="flex-1 m-6 mt-5 rounded-2xl border border-zv-line bg-zv-raised overflow-hidden flex flex-col min-h-0">
        <div className="min-h-9 px-4 py-1.5 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-[12px] font-semibold text-zv-primary truncate">
              {t('studio.diff.localTitle')}
            </span>
            {hasChanges && (
              <span className="text-[10px] font-mono text-zv-muted shrink-0">
                {t('studio.diff.summary', { added: addedCount, removed: removedCount })}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line">
              <button
                type="button"
                onClick={() => setLayout('unified')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] transition-colors cursor-pointer ${
                  layout === 'unified'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconList size={11} />
                <span>{t('studio.diff.unified')}</span>
              </button>
              <button
                type="button"
                onClick={() => setLayout('split')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] transition-colors cursor-pointer ${
                  layout === 'split'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconColumns size={11} />
                <span>{t('studio.diff.split')}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onRollback}
              disabled={!hasChanges}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-medium transition-colors ${
                hasChanges
                  ? 'bg-zv-danger-soft text-zv-danger border border-zv-line-danger/20 hover:bg-zv-danger/20 cursor-pointer'
                  : 'text-zv-disabled border border-transparent opacity-40 cursor-default'
              }`}
            >
              <IconRotateClockwise size={11} />
              <span>{t('studio.diff.rollback')}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 bg-zv-code font-mono text-[11px] leading-relaxed">
          {!hasChanges ? (
            <div className="p-6 text-center text-[12px] text-zv-muted bg-zv-canvas/40 rounded-xl border border-zv-line">
              <IconCheck size={12} className="inline-block mr-1.5 -mt-0.5" aria-hidden="true" />
              {t('studio.diff.clean')}
            </div>
          ) : layout === 'unified' ? (
            <div className="space-y-0.5 select-text">
              {diffLines.map((line, index) => (
                <div
                  key={`${line.oldLineNum ?? 0}-${line.newLineNum ?? 0}-${index}`}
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
              <div className="flex-1 px-3 overflow-x-auto">
                <div className="text-[10px] text-zv-danger uppercase font-bold pb-2 border-b border-zv-line mb-2">
                  {t('studio.diff.baseline')}
                </div>
                <pre className="text-zv-muted whitespace-pre-wrap leading-5">
                  <code>{originalContent}</code>
                </pre>
              </div>
              <div className="flex-1 px-3 overflow-x-auto">
                <div className="text-[10px] text-zv-success uppercase font-bold pb-2 border-b border-zv-line mb-2">
                  {t('studio.diff.current')}
                </div>
                <pre className="text-zv-primary whitespace-pre-wrap leading-5">
                  <code>{currentContent}</code>
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
