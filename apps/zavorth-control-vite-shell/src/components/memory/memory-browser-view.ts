/**
 * Memory browser view for the Memory sector (OpenClaw memory-page pattern).
 *
 * Lists persisted memory facts from /api/web/zavorthControl/memory with live
 * search, type filters, inline content expansion, inline editing for
 * editable preferences, governed forget with confirmation, and JSON export.
 * All mutations route through the existing API contract so receipts keep
 * flowing to the security audit log.
 */

import { escapeHtml } from '../../html-utils';
import { renderMemorySkeleton } from '../skeleton';
import { computeVirtualWindow } from '../virtual-list';
import {
  MEMORY_TYPE_FILTERS,
  groupFactsByType,
  memoryAgeLabel,
  memoryMatchesQuery,
  parseMemoryResponse,
  type MemoryFact,
} from './memory-browser-model';

export type MemoryBrowserHttp = {
  get: (url: string) => Promise<unknown>;
  post: (url: string, body: Record<string, unknown>) => Promise<unknown>;
};

export type MemoryBrowserOptions = {
  http: MemoryBrowserHttp;
  getSessionId: () => string;
  onNotice: (message: string) => void;
};

const API_BASE = '/api/web/zavorthControl/memory';
const MEMORY_VIRTUALIZATION_THRESHOLD = 40;
const MEMORY_ITEM_HEIGHT = 122;
const MEMORY_VIEWPORT_HEIGHT = 560;

export function createMemoryBrowser(options: MemoryBrowserOptions) {
  let query = '';
  let typeFilter = 'all';
  const expanded = new Set<string>();
  let editing: { id: string; draft: string } | null = null;
  let facts: MemoryFact[] = [];
  let stats = { total: 0, persisted: 0, sourceTotal: 0 };
  let lastError = '';
  let loading = true;
  let virtualScrollTop = 0;
  let virtualWindow = { start: 0, end: 0 };
  let host: HTMLElement | null = null;

  function repaint(): void {
    if (!host) return;
    const doc = host.ownerDocument;
    const active = doc?.activeElement ?? null;
    const searchEl = host.querySelector('[data-zv-mem-search]');
    const searchWasFocused = Boolean(active && searchEl && active === searchEl);
    const selectionStart = active && 'selectionStart' in active ? (active as HTMLInputElement).selectionStart : null;
    paint(host);
    if (searchWasFocused) {
      const search = host.querySelector<HTMLInputElement>('[data-zv-mem-search]');
      if (search) {
        search.focus();
        if (typeof selectionStart === 'number') {
          try {
            search.setSelectionRange(selectionStart, selectionStart);
          } catch {
            /* selection restore is best-effort */
          }
        }
      }
    }
  }

  function buildUrl(): string {
    const url = new URL(API_BASE, 'http://local.invalid');
    const sessionId = options.getSessionId();
    if (sessionId) url.searchParams.set('sessionId', sessionId);
    if (typeFilter !== 'all') url.searchParams.set('type', typeFilter);
    if (query.trim()) url.searchParams.set('query', query.trim());
    url.searchParams.set('limit', '100');
    return `${url.pathname}?${url.searchParams.toString()}`;
  }

  async function refresh(): Promise<void> {
    loading = true;
    repaint();
    try {
      const payload = await options.http.get(buildUrl());
      const parsed = parseMemoryResponse(payload);
      if (parsed.stats.total === 0 && payload && (payload as Record<string, unknown>).ok === false) {
        lastError = String((payload as Record<string, unknown>).error || 'memory facts unavailable');
        facts = [];
        stats = { total: 0, persisted: 0, sourceTotal: 0 };
        return;
      }
      lastError = '';
      facts = parsed.facts;
      stats = parsed.stats;
      editing = null;
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'memory facts unavailable';
      facts = [];
    } finally {
      loading = false;
    }
  }

  function visibleFacts(): MemoryFact[] {
    return facts.filter((fact) => memoryMatchesQuery(fact, query));
  }

  function renderFact(fact: MemoryFact): string {
    const isExpanded = expanded.has(fact.id);
    const isEditing = editing?.id === fact.id;
    const body = isEditing
      ? `<textarea class="zv-mem-item__editor" data-zv-mem-editor aria-label="Edit ${escapeHtml(fact.key)}">${escapeHtml(editing?.draft ?? fact.content)}</textarea>
         <div class="zv-mem-item__edit-actions">
           <button class="zv-mem-action zv-mem-action--save" type="button" data-zv-mem-save data-zv-mem-id="${escapeHtml(fact.id)}">Save</button>
           <button class="zv-mem-action" type="button" data-zv-mem-cancel>Cancel</button>
         </div>`
      : isExpanded
        ? escapeHtml(fact.content)
        : escapeHtml(fact.contentPreview);

    const actions = [
      `<button class="zv-mem-action" type="button" data-zv-mem-toggle data-zv-mem-id="${escapeHtml(fact.id)}" aria-expanded="${isExpanded}">${isExpanded ? 'Collapse' : 'Expand'}</button>`,
      fact.editable && !isEditing
        ? `<button class="zv-mem-action" type="button" data-zv-mem-edit data-zv-mem-id="${escapeHtml(fact.id)}">Edit</button>`
        : '',
      isEditing ? '' : `<button class="zv-mem-action zv-mem-action--danger" type="button" data-zv-mem-forget data-zv-mem-id="${escapeHtml(fact.id)}">Forget</button>`,
    ].filter(Boolean).join('');

    return `
      <li class="zv-mem-item${isExpanded ? ' zv-mem-item--expanded' : ''}" data-zv-mem-item data-zv-mem-id="${escapeHtml(fact.id)}" data-zv-mem-search-text="${escapeHtml(`${fact.key} ${fact.type} ${fact.content}`.toLowerCase())}">
        <div class="zv-mem-item__head">
          <span class="zv-mem-item__key" title="${escapeHtml(fact.key)}">${escapeHtml(fact.key)}</span>
          <span class="zv-mem-item__type">${escapeHtml(fact.type)}</span>
          ${fact.editable ? '<span class="zv-mem-item__editable-badge">editable</span>' : ''}
          <span class="zv-mem-item__age">${escapeHtml(memoryAgeLabel(fact.updatedAt || fact.createdAt))}</span>
        </div>
        <div class="zv-mem-item__body">${body}</div>
        <div class="zv-mem-item__actions">${actions}</div>
      </li>
    `;
  }

  function renderStats(): string {
    const typeCounts = groupFactsByType(facts);
    return `
      <div class="zv-mem-stats">
        <span class="zv-mem-stats__chip">${stats.total} fact${stats.total === 1 ? '' : 's'}</span>
        ${typeCounts
          .map(
            (entry) =>
              `<span class="zv-mem-stats__chip zv-mem-stats__chip--muted">${escapeHtml(entry.type)} · ${entry.count}</span>`,
          )
          .join('')}
        ${stats.sourceTotal > stats.total ? `<span class="zv-mem-stats__chip zv-mem-stats__chip--muted">${stats.sourceTotal} in store</span>` : ''}
      </div>
    `;
  }

  function renderFilters(): string {
    return `
      <div class="zv-mem-filters" role="group" aria-label="Filter by type">
        ${MEMORY_TYPE_FILTERS.map(
          (filter) =>
            `<button class="zv-mem-filter${typeFilter === filter.id ? ' zv-mem-filter--active' : ''}" type="button" data-zv-mem-filter="${filter.id}">${filter.label}</button>`,
        ).join('')}
        <button class="zv-mem-filter zv-mem-filter--export" type="button" data-zv-mem-export title="Download all matching facts as JSON">Export JSON</button>
      </div>
    `;
  }

  function paint(target: HTMLElement): void {
    if (loading) {
      target.innerHTML = renderMemorySkeleton();
      return;
    }
    const visible = visibleFacts();
    const emptyCopy = lastError
      ? lastError
      : visible.length === 0 && facts.length > 0
        ? 'No facts match the current search.'
        : 'No memory facts yet. They appear as Zavorth learns.';

    const useVirtualization = visible.length > MEMORY_VIRTUALIZATION_THRESHOLD && expanded.size === 0;
    const window = useVirtualization
      ? computeVirtualWindow(visible.length, virtualScrollTop, {
        itemHeight: MEMORY_ITEM_HEIGHT,
        viewportHeight: MEMORY_VIEWPORT_HEIGHT,
        overscan: 6,
      })
      : { start: 0, end: visible.length, offsetBefore: 0, offsetAfter: 0 };
    virtualWindow = { start: window.start, end: window.end };
    const renderedFacts = visible.slice(window.start, window.end);

    target.innerHTML = `
      <div class="zv-mem-browser" data-zv-mem-browser>
        <div class="zv-mem-toolbar">
          <input class="zv-mem-search" type="search" placeholder="Search memory facts" aria-label="Search memory facts" data-zv-mem-search value="${escapeHtml(query)}" />
          <button class="zv-mem-refresh" type="button" data-zv-mem-refresh title="Reload facts">Refresh</button>
        </div>
        ${renderFilters()}
        ${lastError ? '' : renderStats()}
        ${visible.length === 0
          ? `<p class="zv-mem-empty">${escapeHtml(emptyCopy)}</p>`
          : `<div class="zv-mem-viewport" data-zv-mem-viewport${useVirtualization ? ' data-zv-mem-virtualized' : ''}>
              <div class="zv-mem-virtual-spacer" style="height:${window.offsetBefore}px" aria-hidden="true"></div>
              <ul class="zv-mem-list">${renderedFacts.map(renderFact).join('')}</ul>
              <div class="zv-mem-virtual-spacer" style="height:${window.offsetAfter}px" aria-hidden="true"></div>
            </div>`}
      </div>
    `;

    if (useVirtualization) {
      const viewport = target.querySelector<HTMLElement>('[data-zv-mem-viewport]');
      if (viewport) viewport.scrollTop = virtualScrollTop;
    }
  }

  function bind(root: HTMLElement): void {
    host = root;
    root.addEventListener('input', (event) => {
      const input = (event.target as HTMLElement | null)?.closest?.('[data-zv-mem-search]') as HTMLInputElement | null;
      if (!input || typeof input.value !== 'string') return;
      query = input.value;
      virtualScrollTop = 0;
      repaint();
    });

    root.addEventListener('scroll', (event) => {
      const viewport = (event.target as HTMLElement | null)?.closest?.('[data-zv-mem-viewport]') as HTMLElement | null;
      if (!viewport || !viewport.hasAttribute('data-zv-mem-virtualized')) return;
      virtualScrollTop = viewport.scrollTop;
      const visible = visibleFacts();
      const nextWindow = computeVirtualWindow(visible.length, virtualScrollTop, {
        itemHeight: MEMORY_ITEM_HEIGHT,
        viewportHeight: MEMORY_VIEWPORT_HEIGHT,
        overscan: 6,
      });
      if (nextWindow.start === virtualWindow.start && nextWindow.end === virtualWindow.end) return;
      repaint();
    }, true);

    root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const filterBtn = target?.closest?.('[data-zv-mem-filter]');
      if (filterBtn) {
        const next = filterBtn.getAttribute('data-zv-mem-filter') || 'all';
        if (next === 'export') {
          void exportJson();
          return;
        }
        typeFilter = next;
        virtualScrollTop = 0;
        void refresh().then(repaint);
        return;
      }
      if (target?.closest?.('[data-zv-mem-refresh]')) {
        options.onNotice('Refreshing memory facts…');
        void refresh().then(repaint);
        return;
      }
      if (target?.closest?.('[data-zv-mem-toggle]')) {
        const id = target?.closest?.('[data-zv-mem-id]')?.getAttribute('data-zv-mem-id') || '';
        if (expanded.has(id)) expanded.delete(id);
        else expanded.add(id);
        repaint();
        return;
      }
      if (target?.closest?.('[data-zv-mem-edit]')) {
        const id = target?.closest?.('[data-zv-mem-id]')?.getAttribute('data-zv-mem-id') || '';
        const fact = facts.find((entry) => entry.id === id);
        if (fact) {
          editing = { id, draft: fact.content };
          repaint();
        }
        return;
      }
      if (target?.closest?.('[data-zv-mem-cancel]')) {
        editing = null;
        repaint();
        return;
      }
      if (target?.closest?.('[data-zv-mem-save]')) {
        const id = target?.closest?.('[data-zv-mem-id]')?.getAttribute('data-zv-mem-id') || '';
        const editor = root.querySelector('[data-zv-mem-editor]') as HTMLTextAreaElement | null;
        if (id && editor) void savePreference(id, editor.value);
        return;
      }
      if (target?.closest?.('[data-zv-mem-forget]')) {
        const id = target?.closest?.('[data-zv-mem-id]')?.getAttribute('data-zv-mem-id') || '';
        if (id) void forgetFact(id);
      }
    });

    root.addEventListener('change', (event) => {
      const editor = (event.target as HTMLElement | null)?.closest?.('[data-zv-mem-editor]');
      if (editor && editing) {
        editing.draft = (editor as HTMLTextAreaElement).value;
      }
    });
  }

  async function savePreference(id: string, content: string): Promise<void> {
    const trimmed = content.trim();
    if (!trimmed) {
      options.onNotice('Preference content is required.');
      return;
    }
    try {
      await options.http.post(API_BASE, {
        action: 'updatePreference',
        id,
        content: trimmed,
        sessionId: options.getSessionId(),
      });
      editing = null;
      options.onNotice('Preference updated. A receipt was recorded.');
      await refresh();
      repaint();
    } catch (error) {
      options.onNotice(error instanceof Error ? error.message : 'Preference update failed.');
    }
  }

  async function forgetFact(id: string): Promise<void> {
    const label = facts.find((fact) => fact.id === id)?.key ?? id;
    if (!window.confirm(`Forget this memory fact?\n\n${label}\n\nThis is governed by a receipt and cannot be undone from the dashboard.`)) {
      return;
    }
    try {
      await options.http.post(API_BASE, {
        action: 'forget',
        id,
        sessionId: options.getSessionId(),
      });
      expanded.delete(id);
      options.onNotice('Memory fact forgotten. A receipt was recorded.');
      await refresh();
      repaint();
    } catch (error) {
      options.onNotice(error instanceof Error ? error.message : 'Forget failed.');
    }
  }

  async function exportJson(): Promise<void> {
    try {
      const payload = await options.http.post(API_BASE, {
        action: 'exportMemory',
        sessionId: options.getSessionId(),
        query: query.trim() || undefined,
        type: typeFilter === 'all' ? undefined : typeFilter,
        limit: 100,
      });
      const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
      const exportPayload = record.export ?? record;
      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `zavorth-memory-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      options.onNotice('Memory export downloaded.');
    } catch (error) {
      options.onNotice(error instanceof Error ? error.message : 'Export failed.');
    }
  }

  return {
    bind,
    paint,
    refresh,
  };
}
