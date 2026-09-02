import React, { useState } from 'react';

export interface ZavorthThinkingIndicatorProps {
  thinkingText?: string;
  active?: boolean;
  tokensCount?: number | null;
  elapsedSeconds?: number;
  onStop?: () => void;
}

export function ZavorthControlThinkingIndicator({
  thinkingText = '',
  active = true,
  tokensCount = null,
  elapsedSeconds = 0,
  onStop,
}: ZavorthThinkingIndicatorProps) {
  const [expanded, setExpanded] = useState(false);

  if (!active && !thinkingText) {
    return null;
  }

  return (
    <aside
      className={`zv-thinking-indicator ${active ? 'zv-thinking-indicator--active' : ''}`}
      data-testid="zv-thinking-indicator"
      role="status"
      aria-live="polite"
    >
      <div className="zv-thinking-indicator__aura" aria-hidden="true" />
      <div className="zv-thinking-indicator__bar">
        <div className="zv-thinking-indicator__left">
          <span className="zv-thinking-indicator__pulse-dot" />
          <span className="zv-thinking-indicator__status-label">
            {active ? 'Thinking & Orchestrating...' : 'Reasoning complete'}
          </span>
          {elapsedSeconds > 0 ? (
            <span className="zv-thinking-indicator__elapsed">{elapsedSeconds}s</span>
          ) : null}
          {tokensCount !== null && tokensCount !== undefined ? (
            <>
              <span className="zv-thinking-indicator__sep">·</span>
              <span className="zv-thinking-indicator__tokens">{tokensCount} tokens</span>
            </>
          ) : null}
        </div>

        <div className="zv-thinking-indicator__right">
          {thinkingText ? (
            <button
              type="button"
              className="zv-btn zv-btn--xs zv-btn--ghost"
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
            >
              {expanded ? 'Hide reasoning' : 'View reasoning'}
            </button>
          ) : null}
          {active && onStop ? (
            <button
              type="button"
              className="zv-btn zv-btn--xs zv-btn--danger zv-btn--stop"
              onClick={onStop}
            >
              ■ Stop
            </button>
          ) : null}
        </div>
      </div>

      {/* Collapsible reasoning / chain-of-thought drawer */}
      {expanded && thinkingText ? (
        <div className="zv-thinking-indicator__drawer">
          <pre className="zv-thinking-indicator__thought-stream">{thinkingText}</pre>
        </div>
      ) : null}
    </aside>
  );
}
