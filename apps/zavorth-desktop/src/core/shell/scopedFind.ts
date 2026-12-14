/**
 * Renderer-side find that searches the surface the user is reading, not the
 * whole document.
 *
 * Electron's native find walks every mounted node: background chat surfaces,
 * sidebars, and hidden panes all match. The shell marks a transcript with
 * `data-find-scope`; this module wraps matches inside that subtree, steps
 * between them, and falls back to the document body when no surface claims the
 * scope (settings, onboarding, empty shell).
 *
 * Highlighting is intentionally DOM-level: each match becomes a
 * `<mark class="zv-find-hit">` and the active one carries `data-zv-find-active`.
 * React owns the transcript and re-renders while a query is open (streaming
 * markdown, appended turns), so a MutationObserver re-wraps only when an
 * unmarked occurrence of the current query appears — a render that left every
 * mark in place costs nothing.
 */

const SCOPE_SELECTOR = '[data-find-scope]';
const HIT_CLASS = 'zv-find-hit';
const ACTIVE_ATTR = 'data-zv-find-active';
const ROOT_ATTR = 'data-zv-find-root';

let observer: MutationObserver | null = null;
let trackedRoot: Element | null = null;
let trackedQuery = '';
let trackedOrdinal = 0;
let applying = false;
let pending = false;
let scheduled = false;

function hiddenByAncestor(element: Element): boolean {
  return Boolean(
    element.closest('[hidden],[data-pane-hidden],[aria-hidden="true"]'),
  );
}

function isUsableScope(element: Element | null): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.isConnected &&
    !hiddenByAncestor(element)
  );
}

/** The first visible surface claiming find scope, or the document body. */
export function resolveFindScope(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const candidates = document.querySelectorAll<HTMLElement>(SCOPE_SELECTOR);
  for (const candidate of candidates) {
    if (isUsableScope(candidate)) return candidate;
  }
  return document.body ?? null;
}

/** Reuse the captured root while it is alive; otherwise resolve the current one. */
export function currentFindScope(): HTMLElement | null {
  if (isUsableScope(trackedRoot)) return trackedRoot;
  return resolveFindScope();
}

/** Capture the current reading surface for the lifetime of an open find bar. */
export function captureFindScope(): HTMLElement | null {
  const root = resolveFindScope();
  resetState();
  if (!root) return null;
  trackedRoot = root;
  root.setAttribute(ROOT_ATTR, '');
  return root;
}

function resetState(): void {
  observer?.disconnect();
  observer = null;
  trackedRoot = null;
  trackedQuery = '';
  trackedOrdinal = 0;
  applying = false;
  pending = false;
  scheduled = false;
}

function shouldSkip(element: Element): boolean {
  const tag = element.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') {
    return true;
  }
  if (element.closest(`mark.${HIT_CLASS}`)) return true;
  if (element.closest('[role="search"]')) return true;
  return false;
}

function collectTextNodes(root: Element): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.nodeValue) continue;
    const parent = node.parentElement;
    if (parent && shouldSkip(parent)) continue;
    nodes.push(node);
  }
  return nodes;
}

function wrapTextNode(node: Text, lowerQuery: string): HTMLElement[] {
  const text = node.nodeValue ?? '';
  const lower = text.toLowerCase();
  if (!lower.includes(lowerQuery)) return [];

  const parent = node.parentNode;
  if (!parent) return [];

  const marks: HTMLElement[] = [];
  const pieces: Node[] = [];
  let cursor = 0;

  while (true) {
    const index = lower.indexOf(lowerQuery, cursor);
    if (index === -1) break;
    if (index > cursor) {
      pieces.push(document.createTextNode(text.slice(cursor, index)));
    }
    const mark = document.createElement('mark');
    mark.className = HIT_CLASS;
    mark.textContent = text.slice(index, index + lowerQuery.length);
    pieces.push(mark);
    marks.push(mark);
    cursor = index + lowerQuery.length;
  }

  if (marks.length === 0) return [];
  if (cursor < text.length) {
    pieces.push(document.createTextNode(text.slice(cursor)));
  }

  for (const piece of pieces) parent.insertBefore(piece, node);
  parent.removeChild(node);
  return marks;
}

function wrapMatches(root: Element, query: string): HTMLElement[] {
  const lowerQuery = query.toLowerCase();
  if (!lowerQuery) return [];
  const marks: HTMLElement[] = [];
  for (const node of collectTextNodes(root)) {
    marks.push(...wrapTextNode(node, lowerQuery));
  }
  return marks;
}

function hasUnmarkedMatch(root: Element, query: string): boolean {
  const lowerQuery = query.toLowerCase();
  if (!lowerQuery) return false;
  for (const node of collectTextNodes(root)) {
    if (node.nodeValue?.toLowerCase().includes(lowerQuery)) return true;
  }
  return false;
}

/** Unwrap our marks, restoring the original text nodes. */
export function clearFindHighlights(root: Element): void {
  const marks = root.querySelectorAll<HTMLElement>(`mark.${HIT_CLASS}`);
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  }
}

function setActiveMark(mark: HTMLElement | null): void {
  document.querySelectorAll(`[${ACTIVE_ATTR}]`).forEach((element) => {
    element.removeAttribute(ACTIVE_ATTR);
  });
  if (!mark) return;
  mark.setAttribute(ACTIVE_ATTR, '');
  if (typeof mark.scrollIntoView === 'function') {
    mark.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

export interface ScopedFindResult {
  readonly count: number;
  readonly activeOrdinal: number;
}

export interface ScopedFindOptions {
  readonly forward: boolean;
  /** True when only stepping between existing matches (query unchanged). */
  readonly findNext: boolean;
}

const EMPTY_RESULT: ScopedFindResult = { count: 0, activeOrdinal: 0 };

/**
 * Search `root` for `query`. With `findNext`, step from the current active
 * mark without re-wrapping unless the marks no longer cover the match set.
 */
export function performScopedFind(
  root: Element,
  query: string,
  options: ScopedFindOptions,
): ScopedFindResult {
  if (!query) {
    applying = true;
    try {
      clearFindHighlights(root);
    } finally {
      applying = false;
    }
    setActiveMark(null);
    stopObserver();
    trackedQuery = '';
    trackedOrdinal = 0;
    return EMPTY_RESULT;
  }

  const existing = [...root.querySelectorAll<HTMLElement>(`mark.${HIT_CLASS}`)];
  const sameQuery =
    options.findNext &&
    existing.length > 0 &&
    existing.every((mark) => mark.textContent?.toLowerCase() === query.toLowerCase()) &&
    !hasUnmarkedMatch(root, query);

  let marks = existing;
  if (!sameQuery) {
    applying = true;
    try {
      clearFindHighlights(root);
      marks = wrapMatches(root, query);
    } finally {
      applying = false;
    }
  }

  if (marks.length === 0) {
    setActiveMark(null);
    stopObserver();
    trackedQuery = '';
    trackedOrdinal = 0;
    return EMPTY_RESULT;
  }

  const previous = root.querySelector<HTMLElement>(`mark[${ACTIVE_ATTR}]`);
  let nextIndex = 0;
  if (previous) {
    const index = marks.indexOf(previous);
    if (index !== -1) {
      nextIndex = options.forward
        ? (index + 1) % marks.length
        : (index - 1 + marks.length) % marks.length;
    }
  } else if (!options.forward) {
    nextIndex = marks.length - 1;
  }

  setActiveMark(marks[nextIndex] ?? null);
  trackedRoot = root;
  trackedQuery = query;
  trackedOrdinal = nextIndex + 1;
  ensureObserver(root);

  return { count: marks.length, activeOrdinal: nextIndex + 1 };
}

function ensureObserver(root: Element): void {
  if (observer && trackedRoot === root) return;
  stopObserver();
  observer = new MutationObserver(() => scheduleReapply());
  observer.observe(root, { childList: true, characterData: true, subtree: true });
}

function stopObserver(): void {
  observer?.disconnect();
  observer = null;
}

function scheduleReapply(): void {
  if (applying) {
    pending = true;
    return;
  }
  if (scheduled || !trackedRoot || !trackedQuery) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    if (applying || !trackedRoot || !trackedQuery) return;
    if (!hasUnmarkedMatch(trackedRoot, trackedQuery)) return;
    reapplyMatches(trackedRoot);
  });
}

function reapplyMatches(root: Element): void {
  const restoreOrdinal = trackedOrdinal;
  applying = true;
  try {
    clearFindHighlights(root);
    const marks = wrapMatches(root, trackedQuery);
    if (marks.length === 0) return;
    const index = Math.min(Math.max(0, restoreOrdinal - 1), marks.length - 1);
    setActiveMark(marks[index] ?? null);
    trackedOrdinal = index + 1;
  } finally {
    applying = false;
  }
  if (pending) {
    pending = false;
    scheduleReapply();
  }
}

/** Tear down highlights, the scope marker, and the re-render watcher. */
export function releaseFindScope(): void {
  if (typeof document === 'undefined') return;
  stopObserver();
  const roots = document.querySelectorAll<HTMLElement>(`[${ROOT_ATTR}]`);
  for (const root of roots) {
    clearFindHighlights(root);
    root.removeAttribute(ROOT_ATTR);
  }
  setActiveMark(null);
  resetState();
}
