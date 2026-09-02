import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ZavorthControlGoalsTracker,
  type ZavorthGoalModel,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlGoalsTracker.js';
import {
  ZavorthControlSwarmVisualizer,
  type ZavorthSwarmTopology,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSwarmVisualizer.js';
import {
  ZavorthControlInteractiveWidget,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlInteractiveWidget.js';
import {
  ZavorthControlThinkingIndicator,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlThinkingIndicator.js';
import {
  ZavorthControlChatSurface,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.js';

describe('Zavorth 2.0 Modern Codex-Grade UI Components', () => {
  it('renders ZavorthControlGoalsTracker with active subtasks and progress bar', () => {
    const goal: ZavorthGoalModel = {
      id: 'goal-1',
      title: 'Deploy Multi-Agent Pipeline',
      status: 'executing',
      progressPercentage: 66,
      subtasks: [
        { id: 't1', title: 'Compile contracts', status: 'done', duration: '12s' },
        { id: 't2', title: 'Provision workers', status: 'running', agentRole: 'Lead Architect' },
        { id: 't3', title: 'Verify health matrix', status: 'queued' },
      ],
    };

    const html = renderToStaticMarkup(React.createElement(ZavorthControlGoalsTracker, { goal }));
    expect(html).toContain('Deploy Multi-Agent Pipeline');
    expect(html).toContain('1/3 completed (66%)');
    expect(html).toContain('Compile contracts');
    expect(html).toContain('Lead Architect');
  });

  it('renders ZavorthControlSwarmVisualizer with agent roles and phase dots', () => {
    const swarm: ZavorthSwarmTopology = {
      swarmId: 'swarm-alpha',
      label: 'Alpha Swarm Cluster',
      orchestratorId: 'orch-main',
      overallStatus: 'running',
      activeAgents: [
        {
          id: 'ag-1',
          name: 'Alex',
          role: 'Pricing Analyst',
          status: 'working',
          currentPhase: 'market-scrape',
          runtimeDuration: '45s',
          lastActivity: 'Analyzing competitor matrix',
        },
        {
          id: 'ag-2',
          name: 'Morgan',
          role: 'Security Auditor',
          status: 'idle',
        },
      ],
    };

    const html = renderToStaticMarkup(React.createElement(ZavorthControlSwarmVisualizer, { swarm }));
    expect(html).toContain('Alpha Swarm Cluster');
    expect(html).toContain('Pricing Analyst');
    expect(html).toContain('Security Auditor');
    expect(html).toContain('Analyzing competitor matrix');
  });

  it('renders ZavorthControlInteractiveWidget for approval cards and metrics', () => {
    const html = renderToStaticMarkup(
      React.createElement(ZavorthControlInteractiveWidget, {
        id: 'widget-app-1',
        kind: 'approval',
        title: 'Deploy to Staging',
        summary: 'Requesting approval for cloud deployment',
        data: { command: 'zavorth deploy --staging' },
      }),
    );

    expect(html).toContain('Deploy to Staging');
    expect(html).toContain('zavorth deploy --staging');
    expect(html).toContain('Approve Once');
  });

  it('renders ZavorthControlThinkingIndicator with animated aura and token count', () => {
    const html = renderToStaticMarkup(
      React.createElement(ZavorthControlThinkingIndicator, {
        active: true,
        thinkingText: 'Evaluating database schema migrations...',
        tokensCount: 420,
        elapsedSeconds: 3,
      }),
    );

    expect(html).toContain('Thinking &amp; Orchestrating...');
    expect(html).toContain('420 tokens');
    expect(html).toContain('3s');
  });

  it('renders ZavorthControlChatSurface mounting goals, widgets and fork triggers', () => {
    const viewModel = {
      messages: [
        {
          id: 'm1',
          role: 'user',
          text: 'Can you analyze the pricing model?',
        },
        {
          id: 'm2',
          role: 'assistant',
          text: 'Here is the preliminary report.',
          agentRole: 'Pricing Analyst',
          widget: {
            id: 'w-metric-1',
            kind: 'metric',
            title: 'Projected MRR',
            data: { value: '$45,000', label: 'Monthly Recurring Revenue', trend: '+18%' },
          },
        },
      ],
      activeGoal: {
        id: 'g-1',
        title: 'Q3 Financial Analysis',
        status: 'executing',
        progressPercentage: 50,
        subtasks: [{ id: 'st1', title: 'Data gather', status: 'done' }],
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(ZavorthControlChatSurface, {
        viewModel,
      }),
    );

    expect(html).toContain('Q3 Financial Analysis');
    expect(html).toContain('Pricing Analyst');
    expect(html).toContain('Projected MRR');
    expect(html).toContain('Fork from here');
  });
});
