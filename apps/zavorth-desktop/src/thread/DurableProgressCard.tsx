import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button } from '../primitives/ui';
import { t } from '../i18n';
import type {
  DurableProgressCardModel,
  DurableProgressStep,
  DurableTouchedFile,
} from './durableProgressModel';
import {
  loadDurableProgressState,
  saveDurableProgressState,
} from './durableProgressModel';

export interface DurableProgressCardProps {
  model: DurableProgressCardModel;
  onPause?(): void;
  onResume?(): void;
  onCancel?(): void;
}

function statusTone(status: DurableProgressCardModel['status']): 'ready' | 'warning' | 'danger' | 'muted' {
  switch (status) {
    case 'running':
      return 'ready';
    case 'completed':
      return 'ready';
    case 'paused':
      return 'warning';
    case 'failed':
      return 'danger';
    default:
      return 'muted';
  }
}

function stepIcon(status: DurableProgressStep['status']): string {
  switch (status) {
    case 'done':
      return '✓';
    case 'active':
      return '●';
    case 'failed':
      return '✕';
    case 'skipped':
      return '↷';
    default:
      return '○';
  }
}

function fileActionTone(action: DurableTouchedFile['action']): 'ready' | 'warning' | 'danger' | 'muted' {
  switch (action) {
    case 'created':
      return 'ready';
    case 'modified':
      return 'warning';
    case 'deleted':
      return 'danger';
    default:
      return 'muted';
  }
}

export function DurableProgressCard({
  model: initialModel,
  onPause,
  onResume,
  onCancel,
}: DurableProgressCardProps) {
  const [model, setModel] = useState<DurableProgressCardModel>(() => {
    const cached = loadDurableProgressState(initialModel.taskId);
    return cached && cached.updatedAt >= initialModel.updatedAt ? cached : initialModel;
  });

  const stepsListRef = useRef<HTMLUListElement | null>(null);
  const [isDraggingSteps, setIsDraggingSteps] = useState(false);
  const dragStartYRef = useRef(0);
  const dragScrollTopRef = useRef(0);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLUListElement>) => {
    if (!stepsListRef.current) return;
    setIsDraggingSteps(true);
    dragStartYRef.current = e.clientY;
    dragScrollTopRef.current = stepsListRef.current.scrollTop;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLUListElement>) => {
    if (!isDraggingSteps || !stepsListRef.current) return;
    const deltaY = e.clientY - dragStartYRef.current;
    stepsListRef.current.scrollTop = dragScrollTopRef.current - deltaY;
  }, [isDraggingSteps]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLUListElement>) => {
    setIsDraggingSteps(false);
    try {
      (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    setModel(initialModel);
    saveDurableProgressState(initialModel);
  }, [initialModel]);

  const percentage = Math.min(100, Math.max(0, Math.round(model.progressPercentage)));

  return (
    <div
      className="zvd-durable-progress-card"
      role="region"
      aria-label={model.title || t('thread.progressTitle')}
      data-task-id={model.taskId}
      data-status={model.status}
      style={{
        backgroundColor: '#0d1117',
        border: '1px solid #30363d',
        borderRadius: '8px',
        padding: '16px',
        marginBottom: '12px',
        color: '#e6edf3',
      }}
    >
      <div
        className="zvd-durable-progress-card__header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}
      >
        <div>
          <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#8b949e' }}>
            {t('thread.durableProgressTask')} • #{model.taskId.slice(0, 8)}
          </span>
          <h4 style={{ margin: '2px 0 0 0', fontSize: '15px', fontWeight: 600, color: '#f0f6fc' }}>
            {model.title}
          </h4>
        </div>
        <Badge tone={statusTone(model.status)}>
          {model.status.toUpperCase()}
        </Badge>
      </div>

      {model.pauseReason ? (
        <div
          style={{
            backgroundColor: 'rgba(210, 153, 34, 0.15)',
            border: '1px solid rgba(210, 153, 34, 0.4)',
            borderRadius: '6px',
            padding: '8px 12px',
            fontSize: '12px',
            color: '#e3b341',
            marginBottom: '12px',
          }}
        >
          <strong>{t('thread.pausedNotice')}:</strong> {model.pauseReason}
        </div>
      ) : null}

      {model.errorSummary ? (
        <div
          style={{
            backgroundColor: 'rgba(248, 81, 73, 0.15)',
            border: '1px solid rgba(248, 81, 73, 0.4)',
            borderRadius: '6px',
            padding: '8px 12px',
            fontSize: '12px',
            color: '#f85149',
            marginBottom: '12px',
          }}
        >
          <strong>{t('thread.errorNotice')}:</strong> {model.errorSummary}
        </div>
      ) : null}

      <div className="zvd-durable-progress-card__bar-wrap" style={{ marginBottom: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#8b949e', marginBottom: '4px' }}>
          <span>{model.currentStep || t('thread.executing')}</span>
          <span>{percentage}%</span>
        </div>
        <div style={{ height: '6px', backgroundColor: '#21262d', borderRadius: '3px', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${percentage}%`,
              backgroundColor: model.status === 'paused' ? '#d29922' : model.status === 'failed' ? '#f85149' : '#00e88f',
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      </div>

      {model.steps.length > 0 ? (
        <div className="zvd-durable-progress-card__steps" style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '11px', textTransform: 'uppercase', color: '#8b949e', marginBottom: '6px' }}>
            {t('thread.stepsProgress')} ({model.steps.filter((s) => s.status === 'done').length}/{model.steps.length})
          </div>
          <ul
            ref={stepsListRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              maxHeight: '160px',
              overflowY: 'auto',
              cursor: isDraggingSteps ? 'grabbing' : 'grab',
              userSelect: 'none',
              touchAction: 'none',
            }}
          >
            {model.steps.map((step) => (
              <li
                key={step.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: '12px',
                  color: step.status === 'done' ? '#8b949e' : step.status === 'active' ? '#00e88f' : '#c9d1d9',
                  gap: '8px',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '16px',
                    height: '16px',
                    borderRadius: '50%',
                    backgroundColor: step.status === 'done' ? 'rgba(0, 232, 143, 0.2)' : step.status === 'active' ? '#00e88f' : '#21262d',
                    color: step.status === 'active' ? '#0d1117' : step.status === 'done' ? '#00e88f' : '#8b949e',
                    fontSize: '10px',
                    fontWeight: 'bold',
                  }}
                >
                  {stepIcon(step.status)}
                </span>
                <span style={{ textDecoration: step.status === 'done' ? 'line-through' : 'none' }}>
                  {step.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {model.touchedFiles.length > 0 ? (
        <div className="zvd-durable-progress-card__files" style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '11px', textTransform: 'uppercase', color: '#8b949e', marginBottom: '6px' }}>
            {t('thread.touchedFiles')} ({model.touchedFiles.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {model.touchedFiles.map((file) => (
              <span
                key={file.path}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  backgroundColor: '#161b22',
                  border: '1px solid #30363d',
                  borderRadius: '4px',
                  padding: '2px 6px',
                  fontSize: '11px',
                  fontFamily: 'monospace',
                }}
              >
                <Badge tone={fileActionTone(file.action)}>
                  {file.action[0]?.toUpperCase()}
                </Badge>
                <span>{file.path}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {model.subagents && model.subagents.length > 0 ? (
        <div className="zvd-durable-progress-card__subagents" style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '11px', textTransform: 'uppercase', color: '#8b949e', marginBottom: '6px' }}>
            {t('thread.activeSubagents')} ({model.subagents.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {model.subagents.map((subagent) => (
              <div
                key={subagent.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  backgroundColor: '#161b22',
                  borderRadius: '4px',
                  padding: '6px 10px',
                  fontSize: '12px',
                }}
              >
                <strong>{subagent.role}</strong>
                <span style={{ color: '#8b949e' }}>{subagent.taskSummary}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {(onPause || onResume || onCancel) ? (
        <div style={{ display: 'flex', gap: '8px', marginTop: '12px', borderTop: '1px solid #21262d', paddingTop: '10px' }}>
          {model.status === 'running' && onPause ? (
            <Button size="sm" variant="secondary" onClick={onPause}>
              {t('thread.pauseTask')}
            </Button>
          ) : null}
          {model.status === 'paused' && onResume ? (
            <Button size="sm" variant="default" onClick={onResume}>
              {t('thread.resumeTask')}
            </Button>
          ) : null}
          {onCancel && model.status !== 'completed' && model.status !== 'failed' ? (
            <Button size="sm" variant="destructive" onClick={onCancel}>
              {t('thread.cancelTask')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
