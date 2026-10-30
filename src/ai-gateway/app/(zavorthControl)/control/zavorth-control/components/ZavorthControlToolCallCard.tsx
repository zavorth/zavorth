import React, { useState } from 'react';
import {
  Terminal,
  FileCode,
  Search,
  Eye,
  Database,
  Palette,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
} from '@/shared/lib/icons';

import type { ToolCallStatus, ToolCallModel } from '../../../../../../domain/surface/application/services/ChatStreamSessionService.js';
export type { ToolCallStatus, ToolCallModel };

export interface ZavorthControlToolCallCardProps {
  toolCall: ToolCallModel;
  defaultExpanded?: boolean;
}

function getToolIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes('terminal') || lower.includes('command') || lower.includes('shell') || lower.includes('exec')) {
    return <Terminal size={14} strokeWidth={1.5} className="zv-tool-icon" />;
  }
  if (lower.includes('write') || lower.includes('edit') || lower.includes('patch') || lower.includes('file_content')) {
    return <FileCode size={14} strokeWidth={1.5} className="zv-tool-icon" />;
  }
  if (lower.includes('read') || lower.includes('view') || lower.includes('cat')) {
    return <Eye size={14} strokeWidth={1.5} className="zv-tool-icon" />;
  }
  if (lower.includes('search') || lower.includes('grep') || lower.includes('find') || lower.includes('web')) {
    return <Search size={14} strokeWidth={1.5} className="zv-tool-icon" />;
  }
  if (lower.includes('db') || lower.includes('database') || lower.includes('memory') || lower.includes('graph')) {
    return <Database size={14} strokeWidth={1.5} className="zv-tool-icon" />;
  }
  if (lower.includes('design') || lower.includes('canvas') || lower.includes('pin') || lower.includes('comment')) {
    return <Palette size={14} strokeWidth={1.5} className="zv-tool-icon" />;
  }
  return <Wrench size={14} strokeWidth={1.5} className="zv-tool-icon" />;
}

function getStatusBadge(status: ToolCallStatus) {
  switch (status) {
    case 'running':
      return (
        <span className="zv-tool-status-badge zv-tool-status--running">
          <Loader2 size={12} strokeWidth={1.5} className="zv-spin" />
          <span>Running</span>
        </span>
      );
    case 'success':
      return (
        <span className="zv-tool-status-badge zv-tool-status--success">
          <CheckCircle2 size={12} strokeWidth={1.5} />
          <span>Success</span>
        </span>
      );
    case 'error':
      return (
        <span className="zv-tool-status-badge zv-tool-status--error">
          <AlertCircle size={12} strokeWidth={1.5} />
          <span>Error</span>
        </span>
      );
    case 'pending':
    default:
      return (
        <span className="zv-tool-status-badge zv-tool-status--pending">
          <Clock size={12} strokeWidth={1.5} />
          <span>Queued</span>
        </span>
      );
  }
}

function formatPayload(payload: Record<string, unknown> | string | undefined): string {
  if (payload === undefined || payload === null) return '';
  if (typeof payload === 'string') return payload;
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
}

export function ZavorthControlToolCallCard({
  toolCall,
  defaultExpanded = false,
}: ZavorthControlToolCallCardProps) {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [copied, setCopied] = useState<boolean>(false);

  const formattedArgs = formatPayload(toolCall.args);
  const formattedResult = formatPayload(toolCall.result);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const textToCopy = formattedResult || formattedArgs;
    if (textToCopy && typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div
      className={`zv-tool-call-card zv-tool-call-card--${toolCall.status}`}
      data-testid={`zv-tool-card-${toolCall.name}`}
      data-tool-id={toolCall.id}
      data-tool-status={toolCall.status}
    >
      {/* Header / Summary Bar */}
      <button
        type="button"
        className="zv-tool-card-header"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
      >
        <div className="zv-tool-card-header__left">
          {getToolIcon(toolCall.name)}
          <span className="zv-tool-name">{toolCall.name}</span>
          {typeof toolCall.durationMs === 'number' && (
            <span className="zv-tool-latency">{toolCall.durationMs}ms</span>
          )}
        </div>

        <div className="zv-tool-card-header__right">
          {getStatusBadge(toolCall.status)}
          <span className="zv-tool-chevron">
            {expanded ? <ChevronDown size={14} strokeWidth={1.5} /> : <ChevronRight size={14} strokeWidth={1.5} />}
          </span>
        </div>
      </button>

      {/* Expanded Details Section */}
      {expanded && (
        <div className="zv-tool-card-body">
          {/* Arguments / Parameters */}
          {formattedArgs && (
            <div className="zv-tool-payload-section">
              <div className="zv-tool-payload-title">
                <span>Arguments</span>
                <button
                  type="button"
                  className="zv-tool-copy-btn"
                  onClick={handleCopy}
                  title="Copy payload"
                >
                  {copied ? <Check size={11} strokeWidth={1.5} /> : <Copy size={11} strokeWidth={1.5} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="zv-tool-code-preview">{formattedArgs}</pre>
            </div>
          )}

          {/* Execution Result */}
          {formattedResult && (
            <div className="zv-tool-payload-section">
              <div className="zv-tool-payload-title">
                <span>Output</span>
              </div>
              <pre className="zv-tool-code-preview zv-tool-output-preview">{formattedResult}</pre>
            </div>
          )}

          {/* Execution Error Banner */}
          {toolCall.error && (
            <div className="zv-tool-error-banner">
              <AlertCircle size={13} strokeWidth={1.5} />
              <span>{toolCall.error}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
