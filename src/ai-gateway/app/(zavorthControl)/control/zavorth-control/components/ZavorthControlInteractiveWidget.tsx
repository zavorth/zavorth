import React, { useState } from 'react';
import { IconCheck, IconFileText, IconX } from '@tabler/icons-react';

export type ZavorthWidgetKind = 'metric' | 'approval' | 'code-exec' | 'artifact' | 'table';

export interface ZavorthWidgetProps {
  id: string;
  kind: ZavorthWidgetKind;
  title: string;
  summary?: string;
  data?: Record<string, unknown>;
  onApprove?: (id: string) => void;
  onDeny?: (id: string) => void;
  onAction?: (actionName: string, payload?: unknown) => void;
}

export function ZavorthControlInteractiveWidget({
  id,
  kind,
  title,
  summary,
  data = {},
  onApprove,
  onDeny,
  onAction,
}: ZavorthWidgetProps) {
  const [resolvedStatus, setResolvedStatus] = useState<'pending' | 'approved' | 'denied'>('pending');
  const [copied, setCopied] = useState(false);

  const handleApprove = () => {
    setResolvedStatus('approved');
    onApprove?.(id);
    onAction?.('approve', { id });
  };

  const handleDeny = () => {
    setResolvedStatus('denied');
    onDeny?.(id);
    onAction?.('deny', { id });
  };

  const handleCopy = (textToCopy: string) => {
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`zv-widget-card zv-widget-card--${kind}`} data-testid={`zv-widget-${id}`}>
      <header className="zv-widget-card__header">
        <div className="zv-widget-card__badge-cluster">
          <span className={`zv-widget-badge zv-widget-badge--${kind}`}>{kind.toUpperCase()}</span>
          <strong className="zv-widget-card__title">{title}</strong>
        </div>
      </header>

      {summary ? <p className="zv-widget-card__summary">{summary}</p> : null}

      <div className="zv-widget-card__body">
        {/* Kind: Metric */}
        {kind === 'metric' ? (
          <div className="zv-widget-metric">
            <span className="zv-widget-metric__value">{String(data.value ?? '—')}</span>
            <span className="zv-widget-metric__label">{String(data.label ?? '')}</span>
            {data.trend ? (
              <span className={`zv-widget-metric__trend zv-widget-metric__trend--${String(data.trendDirection ?? 'up')}`}>
                {String(data.trend)}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Kind: Approval Flow */}
        {kind === 'approval' ? (
          <div className="zv-widget-approval">
            <div className="zv-widget-approval__details">
              <strong>Action:</strong> {String(data.command || data.action || 'System modification')}
            </div>
            {resolvedStatus === 'pending' ? (
              <div className="zv-widget-approval__controls">
                <button
                  type="button"
                  className="zv-btn zv-btn--sm zv-btn--success"
                  onClick={handleApprove}
                >
                  <IconCheck size={14} className="inline mr-1" /> Approve Once
                </button>
                <button
                  type="button"
                  className="zv-btn zv-btn--sm zv-btn--danger"
                  onClick={handleDeny}
                >
                  <IconX size={14} className="inline mr-1" /> Deny
                </button>
              </div>
            ) : (
              <div className={`zv-approval-resolution zv-approval-resolution--${resolvedStatus}`}>
                {resolvedStatus === 'approved' ? (<><IconCheck size={14} className="inline mr-1" /> Approved by operator</>) : (<><IconX size={14} className="inline mr-1" /> Denied by operator</>)}
              </div>
            )}
          </div>
        ) : null}

        {/* Kind: IconCode Execution */}
        {kind === 'code-exec' ? (
          <div className="zv-widget-code">
            <div className="zv-widget-code__meta">
              <span>{String(data.language || 'bash')}</span>
              <button
                type="button"
                className="zv-btn zv-btn--xs zv-btn--ghost"
                onClick={() => handleCopy(String(data.code || ''))}
              >
                {copied ? 'Copied!' : 'IconCopy IconCode'}
              </button>
            </div>
            <pre className="zv-widget-code__content">
              <code>{String(data.code || '')}</code>
            </pre>
            {data.output ? (
              <div className="zv-widget-code__output">
                <strong>Output:</strong>
                <pre>{String(data.output)}</pre>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Kind: Artifact */}
        {kind === 'artifact' ? (
          <div className="zv-widget-artifact">
            <div className="zv-artifact-icon">
              <IconFileText className="zv-artifact-icon-svg" />
            </div>
            <div className="zv-artifact-details">
              <strong>{String(data.fileName || 'artifact.md')}</strong>
              <span>{String(data.fileSize || 'Text file')}</span>
            </div>
            <button
              type="button"
              className="zv-btn zv-btn--sm zv-btn--secondary"
              onClick={() => onAction?.('download', data)}
            >
              Download
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
