import React, { useMemo } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconCheck, IconX } from '@tabler/icons-react';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import { isRecord, parseTimelineItems, type TimelineItem } from '@/core/prism/specs';
import type { NativeRendererProps } from './types';

export const TimelineRenderer: React.FC<NativeRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const items = useMemo(() => parseTimelineItems(report.items), [report.items]);

  const handleSelectItem = (item: TimelineItem): void => {
    setDesktopWidgetState(widget.id, { activeMilestone: item.id });
    onSendIntent(t('prism.widget.intent.milestoneSelected', { title: item.title }));
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="pr-24 text-[13px] font-semibold text-zv-primary">{widget.title}</div>

      {items.length === 0 ? (
        <div className="py-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>
      ) : (
        <div className="flex flex-col">
          {items.map((item, index) => {
            const isLast = index === items.length - 1;
            const status = (item.status ?? 'pending').toLowerCase();
            const isCompleted = status === 'completed' || status === 'done';
            const isInProgress = status === 'in_progress' || status === 'active';
            const isFailed = status === 'failed' || status === 'error';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectItem(item)}
                className="group flex min-h-11 cursor-pointer gap-3 text-left"
              >
                <div className="flex w-5 shrink-0 flex-col items-center">
                  <span
                    className={`mt-0.5 flex size-4 items-center justify-center rounded-full text-[9px] font-bold transition-colors ${
                      isCompleted
                        ? 'bg-zv-primary text-zv-canvas'
                        : isInProgress
                          ? 'border-2 border-zv-primary bg-zv-overlay text-zv-primary'
                          : isFailed
                            ? 'border border-zv-line bg-zv-sunken text-zv-warning'
                            : 'border border-zv-line-subtle bg-zv-sunken text-zv-muted'
                    }`}
                  >
                    {isCompleted ? (
                      <IconCheck size={10} stroke={2.5} />
                    ) : isFailed ? (
                      <IconX size={10} stroke={2.5} />
                    ) : isInProgress ? (
                      <span className="size-1.5 rounded-full bg-zv-primary" />
                    ) : null}
                  </span>
                  {!isLast && (
                    <span
                      className={`my-1 w-px flex-1 ${
                        isCompleted ? 'bg-zv-primary/50' : 'bg-zv-line-subtle'
                      }`}
                    />
                  )}
                </div>

                <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-3.5'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-zv-primary group-hover:underline">
                      {item.title}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {item.actor && (
                        <span className="rounded border border-zv-line-subtle bg-zv-overlay px-1.5 py-0.5 text-[10px] font-semibold text-zv-secondary">
                          {item.actor}
                        </span>
                      )}
                      {item.timestamp && (
                        <span className="font-mono text-[11px] text-zv-muted">
                          {item.timestamp}
                        </span>
                      )}
                    </span>
                  </div>
                  {item.description && (
                    <div className="mt-0.5 text-[12px] text-zv-muted">{item.description}</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
