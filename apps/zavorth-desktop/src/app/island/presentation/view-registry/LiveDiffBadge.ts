import type { LiveDiffSample } from '../../domain/DockStateStore';
import { createElement } from '../components/ElementBuilder';
import { renderDiffSnippetLines } from './DiffLines';

const THROTTLE_MS = 200;

export interface LiveDiffBadgeHost {
  element: HTMLElement;
  /**
   * Offers a diff sample to the badge. Repaints immediately when the throttle
   * window is open; otherwise the sample stays pending until the window
   * elapses so token-by-token streams never trigger per-token renders.
   */
  syncSample(sample: LiveDiffSample | null, nowMs?: number): void;
  /** Flushes a pending sample once the throttle window has elapsed. */
  updateSampleWindow(nowMs?: number): void;
}

export function buildLiveDiffBadge(): LiveDiffBadgeHost {
  const addedLabel = createElement('span', { class: 'z-dock-livediff-added' });
  const removedLabel = createElement('span', { class: 'z-dock-livediff-removed' });
  const toggleButton = createElement(
    'button',
    { class: 'z-dock-livediff-btn', title: 'Live changes — click to inspect the snippet' },
    addedLabel,
    removedLabel,
  );
  const snippetPanel = createElement('pre', {
    class: 'z-dock-diff z-dock-livediff-snippet',
    style: 'display:none;',
  });
  const element = createElement(
    'div',
    { class: 'z-dock-livediff', style: 'display:none;' },
    toggleButton,
    snippetPanel,
  );

  let lastSample: LiveDiffSample | null = null;
  let pendingSample: LiveDiffSample | null = null;
  let lastPaintMs = Number.NEGATIVE_INFINITY;
  // Snippet cycle: 0 = closed, 1 = preview, 2 = expanded (near-full card).
  let snippetState: 0 | 1 | 2 = 0;

  function applySnippetState(): void {
    snippetPanel.style.display = snippetState === 0 ? 'none' : '';
    snippetPanel.classList.toggle('is-expanded', snippetState === 2);
  }

  function hideBadge(): void {
    pendingSample = null;
    snippetState = 0;
    applySnippetState();
    element.style.display = 'none';
  }

  function paint(sample: LiveDiffSample): void {
    addedLabel.textContent = `+${sample.added}`;
    removedLabel.textContent = `−${sample.removed}`;

    const snippet = sample.snippet ?? '';
    toggleButton.classList.toggle('is-expandable', snippet.length > 0);
    if (snippet.length === 0 && snippetState > 0) {
      snippetState = 0;
      applySnippetState();
    }
    if (snippet.length > 0 && snippetState > 0) {
      renderDiffSnippetLines(snippetPanel, snippet);
    }
    element.style.display = '';
  }

  toggleButton.addEventListener('click', () => {
    const snippet = lastSample?.snippet ?? '';
    if (snippet.length === 0) return;
    snippetState = ((snippetState + 1) % 3) as 0 | 1 | 2;
    applySnippetState();
    if (snippetState > 0) {
      renderDiffSnippetLines(snippetPanel, snippet);
    }
  });

  return {
    element,
    syncSample(sample: LiveDiffSample | null, nowMs?: number): void {
      lastSample = sample;
      if (!sample) {
        hideBadge();
        return;
      }
      const now = nowMs ?? performance.now();
      if (now - lastPaintMs >= THROTTLE_MS) {
        pendingSample = null;
        lastPaintMs = now;
        paint(sample);
      } else {
        pendingSample = sample;
      }
    },
    updateSampleWindow(nowMs?: number): void {
      if (!pendingSample) return;
      const now = nowMs ?? performance.now();
      if (now - lastPaintMs < THROTTLE_MS) return;
      const sample = pendingSample;
      pendingSample = null;
      lastPaintMs = now;
      paint(sample);
    },
  };
}
