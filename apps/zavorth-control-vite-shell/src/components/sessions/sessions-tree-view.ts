/**
 * DOM renderer for the sessions tree hub (OpenClaw pattern).
 *
 * Paints owner-grouped, collapsible session nodes with stable session colors
 * and per-run rows. Reuses the runtime bridge's existing trace-link flow so
 * "View trace" keeps working unchanged. All interaction (search, expand,
 * collapse) is delegated so the host only re-renders on data change.
 */

import { escapeHtml } from '../../html-utils';
import { renderSessionsSkeleton } from '../skeleton';
import {
  buildSessionsTree,
  formatSessionTimestamp,
  type SessionTreeNode,
} from './sessions-tree';

export type SessionsHubOptions = {
  getRuns: () => Array<Record<string, unknown>>;
};

const STATUS_LABELS: Record<SessionTreeNode['status'], string> = {
  running: 'Running',
  waiting: 'Waiting',
  done: 'Done',
  error: 'Error',
  unknown: 'Idle',
};

function statusChipClass(status: SessionTreeNode['status']): string {
  switch (status) {
    case 'running': return 'zv-session-chip zv-session-chip--running';
    case 'waiting': return 'zv-session-chip zv-session-chip--waiting';
    case 'done': return 'zv-session-chip zv-session-chip--done';
    case 'error': return 'zv-session-chip zv-session-chip--error';
    default: return 'zv-session-chip';
  }
}

function runRowClass(status: string): string {
  switch (status) {
    case 'running': return 'zv-session-run__status zv-session-run__status--running';
    case 'waiting': return 'zv-session-run__status zv-session-run__status--waiting';
    case 'done': return 'zv-session-run__status zv-session-run__status--done';
    case 'error': return 'zv-session-run__status zv-session-run__status--error';
    default: return 'zv-session-run__status';
  }
}

function matchesQuery(node: SessionTreeNode, query: string): boolean {
  if (!query) return true;
  const haystack = [
    node.title,
    node.owner,
    node.id,
    ...node.children.map((child) => child.title),
  ].join(' ').toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}

function matchesFilter(node: SessionTreeNode, status: string, owner: string): boolean {
  return (status === 'all' || node.status === status)
    && (owner === 'all' || node.owner.toLowerCase() === owner);
}

function renderRunRow(child: SessionTreeNode['children'][number]): string {
  const traceButton = child.traceId
    ? `<button class="bcc-trace-link" type="button" data-zavorth-trace-action="open" data-run-id="${escapeHtml(child.runId)}" data-trace-id="${escapeHtml(child.traceId)}" data-session-id="">View trace</button>`
    : '';
  return `
    <li class="zv-session-run" data-zavorth-run-id="${escapeHtml(child.runId)}">
      <span class="zv-session-run__title" title="${escapeHtml(child.title)}">${escapeHtml(child.title)}</span>
      <span class="zv-session-run__meta">${child.events} ev · ${child.artifacts} art · ${escapeHtml(formatSessionTimestamp(child.updatedAt))}</span>
      <span class="${runRowClass(child.status)}">${escapeHtml(STATUS_LABELS[child.status])}</span>
      ${traceButton}
    </li>
  `;
}

function renderSessionNode(node: SessionTreeNode, index: number, isCollapsed: boolean): string {
  return `
    <li class="zv-session-node" data-zavorth-session-id="${escapeHtml(node.id)}">
      <button class="zv-session-node__head" type="button" data-zv-session-toggle aria-expanded="${isCollapsed ? 'false' : 'true'}" aria-controls="zv-session-children-${index}">
        <svg class="zv-session-node__chevron${isCollapsed ? ' zv-session-node__chevron--collapsed' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
        <span class="zv-session-node__color" style="background: var(${node.colorToken})" aria-hidden="true"></span>
        <span class="zv-session-node__title" title="${escapeHtml(node.title)}">${escapeHtml(node.title)}</span>
        <span class="zv-owner-chip"><span class="zv-owner-chip__dot" style="background: var(${node.colorToken})" aria-hidden="true"></span>${escapeHtml(node.owner)}</span>
        <span class="${statusChipClass(node.status)}">${escapeHtml(STATUS_LABELS[node.status])}</span>
        <span class="zv-session-node__count">${node.runCount}</span>
        <span class="zv-session-node__time">${escapeHtml(formatSessionTimestamp(node.updatedAt))}</span>
      </button>
      <ul class="zv-session-node__children${isCollapsed ? ' zv-session-node__children--collapsed' : ''}" id="zv-session-children-${index}">
        ${node.children.map(renderRunRow).join('')}
      </ul>
    </li>
  `;
}

function renderEmpty(authRequired: boolean): string {
  return `
    <li class="zv-session-empty">
      <span class="zv-session-empty__dot" aria-hidden="true"></span>
      <strong>${authRequired ? 'Runtime locked' : 'No sessions yet'}</strong>
      <small>${authRequired ? 'Unlock the runtime to see live sessions.' : 'Sessions appear here after the first run completes.'}</small>
    </li>
  `;
}

export function createSessionsHub(options: SessionsHubOptions) {
  let query = '';
  let statusFilter = 'all';
  let ownerFilter = 'all';
  const collapsed = new Set<string>();
  let repaint: (() => void) | null = null;
  let lastContext = { authRequired: false };

  function paint(target: HTMLElement, context: { authRequired: boolean; loading?: boolean }) {
    lastContext = { authRequired: context.authRequired };
    if (context.loading) {
      target.innerHTML = renderSessionsSkeleton();
      return;
    }
    const tree = buildSessionsTree(options.getRuns());
    const owners = Array.from(new Set(tree.map((node) => node.owner.toLowerCase())));
    const visible = tree.filter((node) => matchesQuery(node, query) && matchesFilter(node, statusFilter, ownerFilter));

    target.innerHTML = `
      <div class="zv-sessions-tree" data-sessions-tree-root>
        <div class="zv-sessions-tree__filters" role="group" aria-label="Session filters">
          <select data-session-status-filter aria-label="Filter sessions by status">
            ${['all', 'running', 'waiting', 'done', 'error'].map((value) => `<option value="${value}"${statusFilter === value ? ' selected' : ''}>${value}</option>`).join('')}
          </select>
          <select data-session-owner-filter aria-label="Filter sessions by owner">
            <option value="all">all owners</option>
            ${owners.map((value) => `<option value="${value}"${ownerFilter === value ? ' selected' : ''}>${escapeHtml(value)}</option>`).join('')}
          </select>
        </div>
        <ul class="zv-sessions-tree__list">
          ${visible.length === 0
            ? renderEmpty(context.authRequired)
            : visible
                .map((node, index) => renderSessionNode(node, index, collapsed.has(node.id)))
                .join('')}
        </ul>
      </div>
    `;
  }

  function bind(root: HTMLElement) {
    repaint = () => paint(root, lastContext);
    root.addEventListener('input', (event) => {
      const input = (event.target as HTMLElement | null)?.closest?.('[data-session-search]') as HTMLInputElement | null;
      if (!input || typeof input.value !== 'string') return;
      query = input.value;
      repaint?.();
    });
    root.addEventListener('change', (event) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('[data-session-status-filter]')) statusFilter = (target as HTMLSelectElement).value;
      if (target?.matches('[data-session-owner-filter]')) ownerFilter = (target as HTMLSelectElement).value;
      repaint?.();
    });

    root.addEventListener('click', (event) => {
      const toggle = (event.target as HTMLElement | null)?.closest?.('[data-zv-session-toggle]');
      if (!toggle || toggle.tagName !== 'BUTTON') return;
      const node = toggle.closest<HTMLElement>('.zv-session-node');
      if (!node) return;
      const sessionId = node.getAttribute('data-zavorth-session-id') || '';
      const isExpanded = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', isExpanded ? 'false' : 'true');
      const children = node.querySelector('.zv-session-node__children');
      if (children) children.classList.toggle('zv-session-node__children--collapsed', isExpanded);
      if (isExpanded) collapsed.add(sessionId);
      else collapsed.delete(sessionId);
    });
  }

  return {
    paint,
    bind,
  };
}
