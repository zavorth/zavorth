import { escapeHtml } from '../../html-utils.js';
import type { I18nPort } from '../../shell/ports.js';
import type { InboxEntry, InboxSnapshot } from './inbox.types.js';

export interface InboxPanelActions {
  readonly onApprove?: (id: string) => void;
  readonly onDismiss?: (id: string) => void;
  readonly onOpen?: (id: string) => void;
  readonly onRefresh?: () => void;
}

/**
 * Markup contract: only tags/attributes that survive the shell sanitizer
 * (html-utils sanitizeRenderedHtml with allowTrustedUi) may be used here —
 * div/span/p/strong/button plus class/id/name/value. Actions dispatch on
 * button[name] with the entry id in button[value].
 */
export const INBOX_ACTION_REFRESH = 'zv-inbox-refresh';
export const INBOX_ACTION_APPROVE = 'zv-inbox-approve';
export const INBOX_ACTION_DISMISS = 'zv-inbox-dismiss';
export const INBOX_ACTION_OPEN = 'zv-inbox-open';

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

function actionButton(action: string, entryId: string, label: string): string {
  return `<button type="button" class="zv-inbox-btn" name="${action}" value="${escapeHtml(entryId)}">${escapeHtml(label)}</button>`;
}

function renderEntry(entry: InboxEntry, i18n: I18nPort): string {
  const approve = entry.kind === 'approval'
    ? actionButton(INBOX_ACTION_APPROVE, entry.id, i18n.translate('inbox.approve', 'Approve'))
    : '';
  const open = entry.actionLabel
    ? actionButton(INBOX_ACTION_OPEN, entry.id, i18n.translate('inbox.open', 'Open'))
    : '';
  return `
    <div class="zv-inbox-item zv-inbox-item--${escapeHtml(entry.kind)}${entry.blocking ? ' is-blocking' : ''}">
      <div>
        <strong>${escapeHtml(entry.title)}</strong>
        <span>${escapeHtml(entry.detail)}</span>
        <span class="zv-inbox-kind">${escapeHtml(kindLabel(entry.kind, i18n))}</span>
      </div>
      <div class="zv-inbox-item__actions">
        ${approve}${open}
        ${actionButton(INBOX_ACTION_DISMISS, entry.id, i18n.translate('inbox.dismiss', 'Dismiss'))}
      </div>
    </div>`;
}

export function renderInboxPanel(snapshot: InboxSnapshot, i18n: I18nPort): string {
  const title = escapeHtml(i18n.translate('inbox.title', 'Needs your attention'));
  const refresh = escapeHtml(i18n.translate('inbox.refresh', 'Refresh'));
  const refreshButton = `<button type="button" class="zv-inbox-btn" name="${INBOX_ACTION_REFRESH}" value="">${refresh}</button>`;
  if (snapshot.entries.length === 0) {
    return `
      <div class="zv-inbox" aria-label="${title}">
        <div class="zv-inbox__header"><strong>${title}</strong>${refreshButton}</div>
        <p>${escapeHtml(i18n.translate('inbox.empty', 'Nothing waiting.'))}</p>
      </div>`;
  }
  const blocking = snapshot.entries.filter((entry) => entry.blocking);
  const other = snapshot.entries.filter((entry) => !entry.blocking);
  const section = (label: string, items: readonly InboxEntry[]): string => {
    if (items.length === 0) return '';
    return `<p class="zv-inbox__section"><strong>${escapeHtml(label)}</strong></p>${items.map((entry) => renderEntry(entry, i18n)).join('')}`;
  };
  return `
    <div class="zv-inbox" aria-label="${title}">
      <div class="zv-inbox__header"><strong>${title}</strong><span>${snapshot.blockingCount}/${snapshot.totalCount}</span>${refreshButton}</div>
      ${section(i18n.translate('inbox.section.blocking', 'Blocking'), blocking)}
      ${section(i18n.translate('inbox.section.other', 'Other'), other)}
    </div>`;
}

export function bindInboxPanelActions(root: HTMLElement, actions: InboxPanelActions): () => void {
  const onClick = (event: Event): void => {
    const target = event.target instanceof HTMLElement ? event.target.closest('button.zv-inbox-btn') : null;
    if (!(target instanceof HTMLButtonElement)) return;
    switch (target.name) {
      case INBOX_ACTION_REFRESH:
        actions.onRefresh?.();
        return;
      case INBOX_ACTION_APPROVE:
        actions.onApprove?.(target.value);
        return;
      case INBOX_ACTION_DISMISS:
        actions.onDismiss?.(target.value);
        return;
      case INBOX_ACTION_OPEN:
        actions.onOpen?.(target.value);
        return;
      default:
        return;
    }
  };
  root.addEventListener('click', onClick);
  return (): void => root.removeEventListener('click', onClick);
}
