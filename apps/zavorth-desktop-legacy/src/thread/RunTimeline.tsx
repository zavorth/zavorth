import { useMemo, useState } from 'react';
import { t } from '../i18n';
import {
  buildRunTimeline,
  compactRunTimeline,
  type RunTimelineInput,
  type TimelineItem,
} from './runTimeline';

export type RunTimelineProps = {
  messages?: RunTimelineInput['messages'];
  approvals?: RunTimelineInput['approvals'];
  receipts?: RunTimelineInput['receipts'];
  agents?: RunTimelineInput['agents'];
  busy?: boolean;
  /** When provided, skip rebuild and use these items. */
  items?: TimelineItem[];
  compactLimit?: number;
  /** Optional external step selection callback */
  onSelectStep?: (item: TimelineItem, index: number) => void;
};

function statusLabel(item: TimelineItem): string {
  switch (item.status) {
    case 'running':
      return t('thread.timeline.running');
    case 'pending':
      return t('thread.timeline.pending');
    case 'approved':
      return t('thread.timeline.approved');
    case 'rejected':
      return t('thread.timeline.rejected');
    case 'failed':
      return t('thread.timeline.failed');
    case 'success':
      return t('thread.timeline.success');
    default:
      return t('thread.timeline.info');
  }
}

function kindLabel(item: TimelineItem): string {
  switch (item.kind) {
    case 'tool':
      return t('thread.timeline.tool');
    case 'approval':
      return t('thread.timeline.approval');
    case 'receipt':
      return t('thread.timeline.receipt');
    case 'agent':
      return t('thread.timeline.agent');
    default:
      return t('thread.timeline.message');
  }
}

export function RunTimeline(props: RunTimelineProps) {
  const built = useMemo(() => {
    if (props.items) return props.items;
    return buildRunTimeline({
      messages: props.messages,
      approvals: props.approvals,
      receipts: props.receipts,
      agents: props.agents,
    });
  }, [props.items, props.messages, props.approvals, props.receipts, props.agents]);

  const limit = props.compactLimit ?? 8;
  const compact = useMemo(() => compactRunTimeline(built, limit), [built, limit]);
  const [expanded, setExpanded] = useState(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const activeIndex = scrubIndex !== null ? Math.min(Math.max(0, scrubIndex), built.length - 1) : null;
  const activeItem = activeIndex !== null ? built[activeIndex] : null;

  const handleStepChange = (newIndex: number) => {
    const clamped = Math.max(0, Math.min(built.length - 1, newIndex));
    setScrubIndex(clamped);
    if (props.onSelectStep && built[clamped]) {
      props.onSelectStep(built[clamped], clamped);
    }
  };

  const handleScrubberKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      handleStepChange((activeIndex !== null ? activeIndex : built.length - 1) - 1);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      handleStepChange((activeIndex !== null ? activeIndex : 0) + 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      handleStepChange(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      handleStepChange(built.length - 1);
    }
  };

  const visible = expanded ? built : compact.visible;

  if (!built.length) return null;

  return (
    <div
      className={`zvd-run-timeline${props.busy ? ' is-busy' : ''}`}
      role="region"
      aria-label={t('thread.timeline.title')}
    >
      <div className="zvd-run-timeline__head">
        <strong className="zvd-run-timeline__title">{t('thread.timeline.title')}</strong>
        {compact.hiddenCount > 0 ? (
          <button
            type="button"
            className="zvd-run-timeline__toggle"
            onClick={() => setExpanded(value => !value)}
          >
            {expanded
              ? t('thread.timeline.collapse')
              : t('thread.timeline.expand').replace('{count}', String(compact.hiddenCount))}
          </button>
        ) : null}
      </div>

      {/* Trajectory Scrubber (16.1.5) */}
      {built.length > 1 ? (
        <div
          className="zvd-run-timeline__scrubber flex flex-col gap-1.5 p-2 mb-2.5 bg-[#161b22] border border-[#30363d] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#3fb950]"
          aria-label={t('thread.timeline.scrubber')}
          tabIndex={0}
          onKeyDown={handleScrubberKeyDown}
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
            <span>{t('thread.timeline.scrubber')}</span>
            <span>
              {t('thread.timeline.step')
                .replace('{current}', String((activeIndex !== null ? activeIndex : built.length - 1) + 1))
                .replace('{total}', String(built.length))}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleStepChange(0)}
              disabled={activeIndex === 0}
              title={t('thread.timeline.firstStep')}
              className="px-1.5 py-0.5 text-xs bg-[#21262d] hover:bg-[#30363d] disabled:opacity-40 rounded text-slate-300 transition-colors"
            >
              |◀
            </button>
            <button
              type="button"
              onClick={() => handleStepChange((activeIndex !== null ? activeIndex : built.length - 1) - 1)}
              disabled={activeIndex === 0}
              title={t('thread.timeline.prevStep')}
              className="px-2 py-0.5 text-xs bg-[#21262d] hover:bg-[#30363d] disabled:opacity-40 rounded text-slate-300 transition-colors"
            >
              ◀
            </button>

            <input
              type="range"
              min={0}
              max={built.length - 1}
              value={activeIndex !== null ? activeIndex : built.length - 1}
              onChange={(e) => handleStepChange(Number(e.target.value))}
              className="flex-1 accent-[#238636] cursor-pointer h-1.5 bg-[#21262d] rounded-lg appearance-none"
            />

            <button
              type="button"
              onClick={() => handleStepChange((activeIndex !== null ? activeIndex : 0) + 1)}
              disabled={activeIndex === built.length - 1}
              title={t('thread.timeline.nextStep')}
              className="px-2 py-0.5 text-xs bg-[#21262d] hover:bg-[#30363d] disabled:opacity-40 rounded text-slate-300 transition-colors"
            >
              ▶
            </button>
            <button
              type="button"
              onClick={() => handleStepChange(built.length - 1)}
              disabled={activeIndex === built.length - 1}
              title={t('thread.timeline.latestStep')}
              className="px-1.5 py-0.5 text-xs bg-[#21262d] hover:bg-[#30363d] disabled:opacity-40 rounded text-slate-300 transition-colors"
            >
              ▶|
            </button>
          </div>

          {activeItem ? (
            <div
              className="mt-1 p-1.5 text-xs rounded bg-[#0d1117] border border-[#21262d] flex items-center justify-between gap-2"
              style={{ borderLeft: '2px solid #3fb950' }}
            >
              <span className="font-semibold text-slate-200 truncate">{activeItem.title}</span>
              <span className="text-[10px] text-slate-500 font-mono shrink-0">
                {new Date(activeItem.at).toLocaleTimeString()}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <ol className="zvd-run-timeline__list">
        {visible.map((item, idx) => {
          const isSelected = activeIndex !== null && built[activeIndex]?.id === item.id;
          return (
            <li
              key={item.id}
              className={`zvd-run-timeline__item is-${item.kind} is-${item.status || 'info'}${isSelected ? ' is-scrubbed-active' : ''}`}
              data-timeline-id={item.id}
              onClick={() => handleStepChange(idx)}
              style={
                isSelected
                  ? {
                      backgroundColor: 'rgba(63, 185, 80, 0.08)',
                      borderLeft: '3px solid #3fb950',
                      borderRadius: '4px',
                      paddingLeft: '4px',
                    }
                  : { cursor: 'pointer' }
              }
            >
              <span className="zvd-run-timeline__dot" aria-hidden="true" />
              <div className="zvd-run-timeline__body">
                <div className="zvd-run-timeline__row">
                  <span className="zvd-run-timeline__kind">{kindLabel(item)}</span>
                  <strong className="zvd-run-timeline__item-title">{item.title}</strong>
                  {item.status ? (
                    <span className="zvd-run-timeline__status">{statusLabel(item)}</span>
                  ) : null}
                </div>
                {item.detail ? (
                  <p className="zvd-run-timeline__detail">{item.detail}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
