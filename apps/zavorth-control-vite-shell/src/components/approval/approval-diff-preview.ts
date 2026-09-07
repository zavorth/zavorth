/**
 * Inline diff preview for approval cards (OpenClaw exec-approval pattern).
 *
 * When a pending approval carries a unified-diff payload (preview, diff,
 * patch, or content), the card renders a compact colored preview with
 * +added/-removed stats and a "Review hunks" action that feeds the existing
 * diff-review rail for hunk-by-hunk decisions.
 */

import { escapeHtml } from '../../html-utils';
import { setDiffReviewContent } from '../../diff-review-rail';
import {
  countDiffLines,
  diffFileLabel,
  extractApprovalDiff,
  looksLikeDiffText,
} from './diff-text-utils';

const PREVIEW_LINE_LIMIT = 12;

export type ApprovalDiffPreview = {
  text: string;
  addedLines: number;
  removedLines: number;
  fileLabel: string;
};

export {
  countDiffLines,
  extractApprovalDiff,
  extractDiffCandidate,
  DIFF_CANDIDATE_FIELDS,
  looksLikeDiffText,
} from './diff-text-utils';

function previewLines(text: string): string[] {
  return text.replace(/\r\n/g, '\n').split('\n').slice(0, PREVIEW_LINE_LIMIT);
}

function renderPreviewLine(line: string): string {
  const cls = line.startsWith('+') && !line.startsWith('+++')
    ? 'zavorth-diff-preview__line--add'
    : line.startsWith('-') && !line.startsWith('---')
      ? 'zavorth-diff-preview__line--del'
      : line.startsWith('@@')
        ? 'zavorth-diff-preview__line--hunk'
        : '';
  const marker = cls === 'zavorth-diff-preview__line--add' ? '+'
    : cls === 'zavorth-diff-preview__line--del' ? '-'
    : ' ';
  return `<span class="zavorth-diff-preview__line ${cls}"><i aria-hidden="true">${marker}</i><code>${escapeHtml(line)}</code></span>`;
}

export function buildApprovalDiffPreview(approval: Record<string, unknown> = {}): string {
  const diffText = extractApprovalDiff(approval);
  if (!diffText) return '';

  const { added, removed } = countDiffLines(diffText);
  const fileLabel = diffFileLabel(diffText, String(approval.scope || 'workspace'));
  const lines = previewLines(diffText);
  const totalLines = diffText.split('\n').length;
  const overflow = totalLines > PREVIEW_LINE_LIMIT ? totalLines - PREVIEW_LINE_LIMIT : 0;

  return `
    <div class="zavorth-diff-preview" data-zavorth-approval-diff aria-label="Diff preview for ${escapeHtml(fileLabel)}">
      <div class="zavorth-diff-preview__head">
        <span class="zavorth-diff-preview__file">${escapeHtml(fileLabel)}</span>
        <span class="zavorth-diff-preview__stats">
          <span class="zavorth-diff-preview__stat zavorth-diff-preview__stat--add">+${added}</span>
          <span class="zavorth-diff-preview__stat zavorth-diff-preview__stat--del">-${removed}</span>
        </span>
      </div>
      <pre class="zavorth-diff-preview__body">${lines.map(renderPreviewLine).join('')}${overflow > 0 ? `<span class="zavorth-diff-preview__more">… ${overflow} more ${overflow === 1 ? 'line' : 'lines'}</span>` : ''}</pre>
      <button class="zavorth-diff-preview__review" type="button" data-zavorth-approval-diff-review>Review hunks</button>
    </div>
  `;
}

function extractDiffFromCard(card: HTMLElement): string | null {
  const holder = card.querySelector<HTMLElement>('[data-zavorth-approval-diff-text]');
  const raw = holder?.textContent ?? '';
  return raw.trim() && looksLikeDiffText(raw) ? raw : null;
}

export function bindApprovalDiffPreview(card: HTMLElement): void {
  const trigger = card.querySelector<HTMLElement>('[data-zavorth-approval-diff-review]');
  if (!trigger || trigger.dataset.bound === 'true') return;
  trigger.dataset.bound = 'true';

  trigger.addEventListener('click', () => {
    const diffText = extractDiffFromCard(card);
    if (!diffText) return;

    const approvalId = card.getAttribute('data-zavorth-approval-id') || '';
    const runId = card.getAttribute('data-run-id') || '';
    const sessionId = card.getAttribute('data-session-id') || '';
    setDiffReviewContent(diffText, {
      title: 'Approval diff',
      runId: runId || undefined,
      sessionId: sessionId || undefined,
      artifactId: approvalId || 'approval-diff',
    });
  });
}

/** Stores the raw diff on the card so the review trigger needs no closure state. */
export function stashApprovalDiff(card: HTMLElement, approval: Record<string, unknown> = {}): void {
  const diffText = extractApprovalDiff(approval);
  if (!diffText) return;
  let holder = card.querySelector<HTMLElement>('[data-zavorth-approval-diff-text]');
  if (!holder) {
    holder = document.createElement('span');
    holder.setAttribute('data-zavorth-approval-diff-text', '');
    holder.style.display = 'none';
    card.appendChild(holder);
  }
  holder.textContent = diffText;
}
