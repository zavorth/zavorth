// Agnostic Entity Cards for Zavorth Dynamic Island.
// Precision designed according to /arquiteto principles: 100% decoupled from specific vendors.
// Dynamically supports any Subagent, Background Task, MCP Tool, or Integration from the Zavorth harness.

import { clear, dot, h, svg } from './dom';
import { ICONS } from './icons';
import type { AgentTask } from '../core/state';

export function timeAgo(value: unknown): string {
  const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
  const diff = (Date.now() - date.getTime()) / 1000;
  if (!Number.isFinite(diff)) return '';
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function header(color: string, name: string, category: string, extra?: Node): HTMLElement {
  const row = h('div', { class: 'int-head' }, dot(color, 7), h('b', { text: name }), h('span', { text: category }));
  if (extra) row.append(extra);
  return row;
}

function listRow(accent: string, first: boolean, ...children: Node[]): HTMLElement {
  const row = h('div', { class: first ? 'int-row first' : 'int-row' }, dot(accent, 5), ...children);
  if (first) row.style.background = `${accent}14`;
  return row;
}

export interface IntegrationCardHooks {
  detailOpen: boolean;
  openDetail(): void;
  closeDetail(): void;
  openSettings(): void;
}

/**
 * Agnostic Entity Card: Renders any dynamic agent, subagent, task, or integration
 * registered in the Zavorth harness without hardcoded vendor assumptions.
 */
function entityOverviewCard(task: AgentTask, onDetail: () => void): HTMLElement {
  const isWorking = task.state === 'working' || task.state === 'thinking';
  const isFinished = task.state === 'finished';
  const isError = task.state === 'error';
  const statusColor = isError ? '#F4505E' : isFinished ? '#22C55E' : isWorking ? task.color : '#8E939C';

  const category = task.role || (task.source === 'subagent' ? 'Subagent' : task.source === 'zavorth' ? 'Core' : 'Integration');

  const rows = h('div', { class: 'int-rows' });

  if (task.steps && task.steps.length > 0) {
    const recent = task.steps.slice(-3).reverse();
    recent.forEach((step, idx) => {
      const stepName = h('span', { class: 'int-name', text: step });
      if (idx === 0) {
        const more = h(
          'button',
          { class: 'int-more', title: 'Details', onclick: onDetail },
          svg(ICONS.ellipsis, 8),
        );
        rows.append(listRow(statusColor, true, stepName, more));
      } else {
        rows.append(listRow(statusColor, false, stepName));
      }
    });
  } else {
    const statusText = task.statusText || (isWorking ? 'Processing task instructions...' : 'Standby · waiting for dispatch');
    rows.append(
      h('div', { class: 'int-status' }, dot(statusColor, 5), h('span', { text: statusText })),
    );
  }

  const cardEl = h(
    'div',
    { class: 'int-card' },
    header(task.color, task.name, category),
    rows,
  );

  return cardEl;
}

/**
 * Agnostic Drilldown Detail View: Full inspection log and telemetry for the entity.
 */
function entityDetailCard(task: AgentTask, onBack: () => void): HTMLElement {
  const isWorking = task.state === 'working' || task.state === 'thinking';
  const isFinished = task.state === 'finished';
  const isError = task.state === 'error';
  const accent = isError ? '#F4505E' : isFinished ? '#22C55E' : isWorking ? task.color : '#8E939C';
  const statusLabel = isError ? 'Failed' : isFinished ? 'Completed' : isWorking ? 'Running' : 'Standby';

  const logText = task.details || (task.steps.length > 0 ? task.steps.join('\n') : 'No execution log steps recorded yet.');

  return h(
    'div',
    { class: 'int-card detail' },
    h(
      'div',
      { class: 'int-detail-head' },
      h('button', { class: 'int-back', title: 'Back', onclick: onBack }, svg(ICONS.chevronLeft, 10, { stroke: 2.4 })),
      dot(accent, 6),
      h('b', { text: task.name }),
      h('span', {
        class: 'int-badge',
        style: `color:${accent};background:${accent}24`,
        text: statusLabel,
      }),
    ),
    h('pre', { class: 'int-detail-text', text: logText }),
  );
}

export function renderIntegrationCard(task: AgentTask, hooks: IntegrationCardHooks): HTMLElement {
  return hooks.detailOpen
    ? entityDetailCard(task, hooks.closeDetail)
    : entityOverviewCard(task, hooks.openDetail);
}

export { clear };
