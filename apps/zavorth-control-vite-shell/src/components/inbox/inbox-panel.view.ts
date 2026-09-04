import { escapeHtml } from '../../html-utils.js';
import type { I18nPort } from '../../shell/ports.js';
import type { InboxEntry, InboxSnapshot } from './inbox.types.js';

export interface InboxPanelActions {
  readonly onApprove?: (id: string) => void;
  readonly onDismiss?: (id: string) => void;
  readonly onOpen?: (id: string) => void;
  readonly onRefresh?: () => void;
}

function kindLabel(kind: InboxEntry['kind'], i18n: I18nPort): string {
  switch (kind) {
    case 'approval':
      return i18n.translate('inbox.kind.approval', 'Approval');
    case 'risk':
      return i18n.translate('inbox.kind.risk', 'Risk');
    case 'runtime-error':
      return i18n.translate('inbox.kind.runtime-error', 'Runtime error');
    case 'update':
      return i18n.translate('inbox.kind.update', 'Update');
  }
}

function renderEntry(entry: InboxEntry, i18n: I18nPort): string {
  const approve = entry.kind === 'approval'
    ? `<button type="button" data-zv-inbox-approve="${escapeHtml(entry.id)}">${escapeHtml(i18n.translate('inbox.approve', 'Approve'))}</button>`
    : '';
  const open = entry.actionLabel
    ? `<button type="button" data-zv-inbox-open="${escapeHtml(entry.id)}">${escapeHtml(i18n.translate('inbox.open', 'Open'))}</button>`
    : '';
  return `
    <article class="zv-inbox-item zv-inbox-item--${escapeHtml(entry.kind)}${entry.blocking ? ' is-blocking' : ''}" data-zv-inbox-item="${escapeHtml(entry.id)}">
      <div>
        <strong>${escapeHtml(entry.title)}</strong>
        <span>${escapeHtml(entry.detail)}</span>
        <small>${escapeHtml(kindLabel(entry.kind, i18n))}</small>
      </div>
      <div class="zv-inbox-item__actions">
        ${approve}${open}
        <button type="button" data-zv-inbox-dismiss="${escapeHtml(entry.id)}">${escapeHtml(i18n.translate('inbox.dismiss', 'Dismiss'))}</button>
      </div>
    </article>`;
}

export function renderInboxPanel(snapshot: InboxSnapshot, i18n: I18nPort): string {
  const title = escapeHtml(i18n.translate('inbox.title', 'Needs your attention'));
  const refresh = escapeHtml(i18n.translate('inbox.refresh', 'Refresh'));
  if (snapshot.entries.length === 0) {
    return `
      <section class="zv-inbox" aria-label="${title}">
        <header><strong>${title}</strong><button type="button" data-zv-inbox-refresh>${refresh}</button></header>
        <p>${escapeHtml(i18n.translate('inbox.empty', 'Nothing waiting.'))}</p>
      </section>`;
  }
  const blocking = snapshot.entries.filter((entry) => entry.blocking);
  const other = snapshot.entries.filter((entry) => !entry.blocking);
  const section = (label: string, items: readonly InboxEntry[]): string => {
    if (items.length === 0) return '';
    return `<h4>${escapeHtml(label)}</h4>${items.map((entry) => renderEntry(entry, i18n)).join('')}`;
  };
  return `
    <section class="zv-inbox" aria-label="${title}">
      <header><strong>${title}</strong><small>${snapshot.blockingCount}/${snapshot.totalCount}</small><button type="button" data-zv-inbox-refresh>${refresh}</button></header>
      ${section(i18n.translate('inbox.section.blocking', 'Blocking'), blocking)}
      ${section(i18n.translate('inbox.section.other', 'Other'), other)}
    </section>`;
}

export function bindInboxPanelActions(root: HTMLElement, actions: InboxPanelActions): () => void {
  const onClick = (event: Event): void => {
    const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-zv-inbox-approve],[data-zv-inbox-dismiss],[data-zv-inbox-open],[data-zv-inbox-refresh]') : null;
    if (!target) return;
    if (target.hasAttribute('data-zv-inbox-refresh')) {
      actions.onRefresh?.();
      return;
    }
    const approve = target.getAttribute('data-zv-inbox-approve');
    if (approve) {
      actions.onApprove?.(approve);
      return;
    }
    const dismiss = target.getAttribute('data-zv-inbox-dismiss');
    if (dismiss) {
      actions.onDismiss?.(dismiss);
      return;
    }
    const open = target.getAttribute('data-zv-inbox-open');
    if (open) actions.onOpen?.(open);
  };
  root.addEventListener('click', onClick);
  return (): void => root.removeEventListener('click', onClick);
}
