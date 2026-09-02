import React, { useState } from 'react';

export interface ZavorthSwarmAgentNode {
  id: string;
  role: string;
  name: string;
  status: 'idle' | 'working' | 'waiting_approval' | 'done' | 'failed';
  currentPhase?: string;
  runtimeDuration?: string;
  lastActivity?: string;
}

export interface ZavorthSwarmTopology {
  swarmId: string;
  label: string;
  orchestratorId: string;
  activeAgents: ZavorthSwarmAgentNode[];
  overallStatus: 'running' | 'idle' | 'completed' | 'error';
}

export function ZavorthControlSwarmVisualizer({
  swarm,
  selectedAgentId,
  onSelectAgent,
}: {
  swarm?: ZavorthSwarmTopology | null;
  selectedAgentId?: string | null;
  onSelectAgent?: (agentId: string | null) => void;
}) {
  const [activeTab, setActiveTab] = useState<string | null>(selectedAgentId ?? null);

  if (!swarm || !swarm.activeAgents || swarm.activeAgents.length === 0) {
    return null;
  }

  const handleSelect = (agentId: string | null) => {
    setActiveTab(agentId);
    onSelectAgent?.(agentId);
  };

  return (
    <div className="zv-swarm-visualizer" data-testid="zv-swarm-visualizer">
      <header className="zv-swarm-visualizer__header">
        <div className="zv-swarm-visualizer__title-cluster">
          <span className={`zv-swarm-pulse-dot zv-swarm-pulse-dot--${swarm.overallStatus}`} />
          <span className="zv-swarm-visualizer__label">{swarm.label}</span>
          <span className="zv-badge zv-badge--dark">{swarm.activeAgents.length} Agents</span>
        </div>

        {/* Tab Switcher between Orchestrator and Dedicated Subagents */}
        <nav className="zv-swarm-tabs" aria-label="Swarm Subagent Views">
          <button
            type="button"
            className={`zv-swarm-tab ${activeTab === null ? 'zv-swarm-tab--active' : ''}`}
            onClick={() => handleSelect(null)}
          >
            All Swarm
          </button>
          {swarm.activeAgents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              className={`zv-swarm-tab ${activeTab === agent.id ? 'zv-swarm-tab--active' : ''}`}
              onClick={() => handleSelect(agent.id)}
            >
              <span className={`zv-agent-dot zv-agent-dot--${agent.status}`} />
              {agent.role || agent.name}
            </button>
          ))}
        </nav>
      </header>

      {/* Swarm Agents Grid */}
      <div className="zv-swarm-visualizer__grid">
        {swarm.activeAgents.map((agent) => {
          const isSelected = activeTab === agent.id;
          return (
            <div
              key={agent.id}
              className={`zv-swarm-agent-card ${isSelected ? 'zv-swarm-agent-card--selected' : ''}`}
              onClick={() => handleSelect(agent.id)}
              role="button"
              tabIndex={0}
            >
              <div className="zv-swarm-agent-card__top">
                <div className="zv-agent-avatar">
                  {agent.role ? agent.role.slice(0, 2).toUpperCase() : 'AG'}
                </div>
                <div className="zv-agent-info">
                  <strong className="zv-agent-name">{agent.name}</strong>
                  <span className="zv-agent-role">{agent.role}</span>
                </div>
                <span className={`zv-status-badge zv-status-badge--${agent.status}`}>
                  {agent.status}
                </span>
              </div>

              {agent.lastActivity ? (
                <p className="zv-agent-activity" title={agent.lastActivity}>
                  {agent.lastActivity}
                </p>
              ) : null}

              <div className="zv-swarm-agent-card__footer">
                {agent.currentPhase ? (
                  <span className="zv-agent-phase">Phase: {agent.currentPhase}</span>
                ) : <span />}
                {agent.runtimeDuration ? (
                  <span className="zv-agent-duration">{agent.runtimeDuration}</span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
