import React from 'react';

export interface SwarmLiveCaretProps {
  readonly agentName: string;
  readonly color?: string;
  readonly className?: string;
}

/**
 * Real collaborative streaming caret anchored directly at the live edge of
 * incoming LLM tokens — zero fake timers, moves at true token cadence.
 */
export const SwarmLiveCaret: React.FC<SwarmLiveCaretProps> = ({
  agentName,
  color = '#3b82f6',
  className = '',
}) => (
  <span
    data-testid="swarm-live-caret"
    aria-hidden="true"
    className={`zv-swarm-caret-wrap ${className}`}
    style={{ backgroundColor: color }}
  >
    <span className="zv-swarm-caret-flag" style={{ backgroundColor: color }}>
      {agentName}
    </span>
  </span>
);
