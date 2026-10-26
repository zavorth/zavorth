import { randomUUID } from 'node:crypto';
import type {
  BoundingBoxRect,
  DesignAnchorKind,
  DesignSelection,
  TextQuoteAnchor,
} from '../../../contracts/design/DesignSelectionContract.js';
import { deriveOperatorColor } from '../../../application/actors/SessionPresenceService.js';

export interface OperatorCursorPosition {
  readonly x: number;
  readonly y: number;
}

export interface SelectionState {
  readonly actorId: string;
  readonly displayName: string;
  readonly color: string;
  readonly role?: 'owner' | 'operator' | 'guest' | 'agent';
  readonly cursor?: OperatorCursorPosition;
  readonly selection?: DesignSelection | null;
  readonly activeNodeId?: string | null;
  readonly bounds?: BoundingBoxRect | null;
  readonly status?: string;
  readonly isTyping?: boolean;
  readonly lastSeenAt: number;
}

export interface ElementResolutionResult {
  readonly found: boolean;
  readonly outerHtml?: string;
  readonly startOffset?: number;
  readonly endOffset?: number;
  readonly anchorKind: DesignAnchorKind;
  readonly tagName?: string;
}

export interface ElementReplacementResult {
  readonly success: boolean;
  readonly updatedHtml: string;
  readonly previousOuterHtml?: string;
  readonly newOuterHtml?: string;
}

export interface ClientScriptOptions {
  readonly sessionId?: string;
  readonly attemptId?: string;
  readonly round?: number;
}

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function isVoidTag(tagName: string): boolean {
  return VOID_ELEMENTS.has(tagName.toLowerCase());
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class DesignSelectionBridge {
  private readonly selections = new Map<string, DesignSelection>();

  public registerSelection(selection: DesignSelection): void {
    this.selections.set(selection.id, selection);
  }

  public getSelection(id: string): DesignSelection | null {
    return this.selections.get(id) ?? null;
  }

  public listSelections(attemptId?: string): readonly DesignSelection[] {
    const list = Array.from(this.selections.values());
    if (!attemptId) return list;
    return list.filter((selection) => selection.attemptId === attemptId);
  }

  public clearSelections(): void {
    this.selections.clear();
  }

  private readonly operatorSelections = new Map<string, SelectionState>();

  public updateOperatorSelection(
    actorId: string,
    state: Partial<SelectionState> & { displayName?: string; color?: string },
  ): SelectionState {
    const trimmedId = actorId.trim();
    const existing = this.operatorSelections.get(trimmedId);
    const color = state.color || existing?.color || deriveOperatorColor(trimmedId);
    const displayName = state.displayName?.trim() || existing?.displayName || `Operator-${trimmedId.slice(0, 6)}`;
    const now = Date.now();

    const merged: SelectionState = {
      actorId: trimmedId,
      displayName,
      color,
      role: state.role || existing?.role || 'operator',
      cursor: state.cursor !== undefined ? state.cursor : existing?.cursor,
      selection: state.selection !== undefined ? state.selection : existing?.selection,
      activeNodeId: state.activeNodeId !== undefined ? state.activeNodeId : existing?.activeNodeId,
      bounds: state.bounds !== undefined ? state.bounds : existing?.bounds,
      status: state.status !== undefined ? state.status : existing?.status,
      isTyping: state.isTyping !== undefined ? state.isTyping : existing?.isTyping ?? false,
      lastSeenAt: now,
    };

    this.operatorSelections.set(trimmedId, merged);
    return merged;
  }

  public getOperatorSelection(actorId: string): SelectionState | null {
    return this.operatorSelections.get(actorId.trim()) ?? null;
  }

  public listOperatorSelections(maxAgeMs = 60_000): readonly SelectionState[] {
    const now = Date.now();
    const active: SelectionState[] = [];
    for (const [key, state] of this.operatorSelections.entries()) {
      if (now - state.lastSeenAt > maxAgeMs) {
        this.operatorSelections.delete(key);
      } else {
        active.push(state);
      }
    }
    return active;
  }

  public removeOperatorSelection(actorId: string): boolean {
    return this.operatorSelections.delete(actorId.trim());
  }

  public clearOperatorSelections(): void {
    this.operatorSelections.clear();
  }

  public parseSelectionPayload(payload: unknown): DesignSelection {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Selection payload must be a non-null object.');
    }

    const raw = payload as Record<string, unknown>;

    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `sel_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const attemptId = typeof raw.attemptId === 'string' ? raw.attemptId.trim() : '';
    const round = typeof raw.round === 'number' && Number.isFinite(raw.round) ? raw.round : 1;

    const validAnchors: DesignAnchorKind[] = ['stable-id', 'css-path', 'text-quote', 'geometry'];
    const anchor = validAnchors.includes(raw.anchor as DesignAnchorKind)
      ? (raw.anchor as DesignAnchorKind)
      : 'geometry';

    const selector = typeof raw.selector === 'string' ? raw.selector.trim() : '';
    const stableId = typeof raw.stableId === 'string' && raw.stableId.trim() ? raw.stableId.trim() : null;

    let textQuote: TextQuoteAnchor | null = null;
    if (raw.textQuote && typeof raw.textQuote === 'object') {
      const tq = raw.textQuote as Record<string, unknown>;
      textQuote = {
        before: typeof tq.before === 'string' ? tq.before : '',
        match: typeof tq.match === 'string' ? tq.match : '',
        after: typeof tq.after === 'string' ? tq.after : '',
      };
    }

    const rawRect = raw.rect && typeof raw.rect === 'object' ? (raw.rect as Record<string, unknown>) : {};
    const rect: BoundingBoxRect = {
      x: typeof rawRect.x === 'number' ? rawRect.x : 0,
      y: typeof rawRect.y === 'number' ? rawRect.y : 0,
      width: typeof rawRect.width === 'number' ? rawRect.width : 0,
      height: typeof rawRect.height === 'number' ? rawRect.height : 0,
    };

    const tagName = typeof raw.tagName === 'string' && raw.tagName.trim() ? raw.tagName.trim().toLowerCase() : 'div';
    const computedStyles: Record<string, string> = {};
    if (raw.computedStyles && typeof raw.computedStyles === 'object') {
      for (const [key, value] of Object.entries(raw.computedStyles)) {
        if (typeof value === 'string') {
          computedStyles[key] = value;
        }
      }
    }

    const capturedAt = typeof raw.capturedAt === 'string' && raw.capturedAt ? raw.capturedAt : new Date().toISOString();

    const selection: DesignSelection = {
      id,
      attemptId,
      round,
      anchor,
      selector,
      stableId,
      textQuote,
      rect,
      tagName,
      computedStyles,
      capturedAt,
    };

    this.registerSelection(selection);
    return selection;
  }

  public resolveElementInHtml(html: string, selection: DesignSelection): ElementResolutionResult {
    if (!html) {
      return { found: false, anchorKind: selection.anchor };
    }

    if (selection.stableId) {
      const stablePattern = new RegExp(
        `<([a-zA-Z0-9_-]+)\\b[^>]*\\b(?:data-zv-id|data-zv-node-id)=["']${escapeRegExp(selection.stableId)}["'][^>]*>`,
        'i',
      );
      const match = stablePattern.exec(html);
      if (match) {
        const tagName = match[1]!.toLowerCase();
        const startOffset = match.index;
        const openEnd = match.index + match[0].length;

        if (isVoidTag(tagName) || match[0].endsWith('/>')) {
          return {
            found: true,
            outerHtml: html.slice(startOffset, openEnd),
            startOffset,
            endOffset: openEnd,
            anchorKind: 'stable-id',
            tagName,
          };
        }

        const closeEnd = this.scanMatchingClosingTag(html, tagName, openEnd);
        if (closeEnd !== -1) {
          return {
            found: true,
            outerHtml: html.slice(startOffset, closeEnd),
            startOffset,
            endOffset: closeEnd,
            anchorKind: 'stable-id',
            tagName,
          };
        }
      }
    }

    if (selection.selector) {
      const idMatch = selection.selector.match(/#([a-zA-Z0-9_-]+)/);
      if (idMatch && idMatch[1]) {
        const idPattern = new RegExp(
          `<([a-zA-Z0-9_-]+)\\b[^>]*\\bid=["']${escapeRegExp(idMatch[1])}["'][^>]*>`,
          'i',
        );
        const match = idPattern.exec(html);
        if (match) {
          const tagName = match[1]!.toLowerCase();
          const startOffset = match.index;
          const openEnd = match.index + match[0].length;

          if (isVoidTag(tagName) || match[0].endsWith('/>')) {
            return {
              found: true,
              outerHtml: html.slice(startOffset, openEnd),
              startOffset,
              endOffset: openEnd,
              anchorKind: 'css-path',
              tagName,
            };
          }

          const closeEnd = this.scanMatchingClosingTag(html, tagName, openEnd);
          if (closeEnd !== -1) {
            return {
              found: true,
              outerHtml: html.slice(startOffset, closeEnd),
              startOffset,
              endOffset: closeEnd,
              anchorKind: 'css-path',
              tagName,
            };
          }
        }
      }
    }

    if (selection.textQuote?.match) {
      const quoteMatch = selection.textQuote.match.trim();
      if (quoteMatch) {
        const quoteIndex = html.indexOf(quoteMatch);
        if (quoteIndex !== -1) {
          const beforeHtml = html.slice(0, quoteIndex);
          const tagOpenMatch = beforeHtml.match(/<([a-zA-Z0-9_-]+)\b[^>]*>$/);
          const lastOpenIdx = beforeHtml.lastIndexOf('<');
          if (lastOpenIdx !== -1) {
            const candidateOpen = html.slice(lastOpenIdx);
            const openTagMatch = candidateOpen.match(/^<([a-zA-Z0-9_-]+)\b[^>]*>/);
            if (openTagMatch && openTagMatch[1]) {
              const tagName = openTagMatch[1].toLowerCase();
              const startOffset = lastOpenIdx;
              const openEnd = lastOpenIdx + openTagMatch[0].length;

              if (isVoidTag(tagName) || openTagMatch[0].endsWith('/>')) {
                return {
                  found: true,
                  outerHtml: html.slice(startOffset, openEnd),
                  startOffset,
                  endOffset: openEnd,
                  anchorKind: 'text-quote',
                  tagName,
                };
              }

              const closeEnd = this.scanMatchingClosingTag(html, tagName, openEnd);
              if (closeEnd !== -1 && closeEnd >= quoteIndex + quoteMatch.length) {
                return {
                  found: true,
                  outerHtml: html.slice(startOffset, closeEnd),
                  startOffset,
                  endOffset: closeEnd,
                  anchorKind: 'text-quote',
                  tagName,
                };
              }
            }
          }
        }
      }
    }

    if (selection.tagName && selection.tagName !== 'pin') {
      const tagPattern = new RegExp(`<(${escapeRegExp(selection.tagName)})\\b[^>]*>`, 'i');
      const match = tagPattern.exec(html);
      if (match) {
        const tagName = match[1]!.toLowerCase();
        const startOffset = match.index;
        const openEnd = match.index + match[0].length;
        if (isVoidTag(tagName) || match[0].endsWith('/>')) {
          return { found: true, outerHtml: html.slice(startOffset, openEnd), startOffset, endOffset: openEnd, anchorKind: selection.anchor, tagName };
        }
        const closeEnd = this.scanMatchingClosingTag(html, tagName, openEnd);
        if (closeEnd !== -1) {
          return { found: true, outerHtml: html.slice(startOffset, closeEnd), startOffset, endOffset: closeEnd, anchorKind: selection.anchor, tagName };
        }
      }
    }

    for (const fallbackTag of ['main', 'section', 'article', 'header', 'div', 'body']) {
        const fallbackPattern = new RegExp(`<(${fallbackTag})\\b[^>]*>`, 'i');
        const match = fallbackPattern.exec(html);
        if (match) {
          const tagName = match[1]!.toLowerCase();
          const startOffset = match.index;
          const openEnd = match.index + match[0].length;
          const closeEnd = this.scanMatchingClosingTag(html, tagName, openEnd);
          if (closeEnd !== -1) {
            return {
              found: true,
              outerHtml: html.slice(startOffset, closeEnd),
              startOffset,
              endOffset: closeEnd,
              anchorKind: 'geometry',
              tagName,
            };
          }
        }
      }

    return { found: false, anchorKind: selection.anchor };
  }

  public replaceElementInHtml(
    html: string,
    selection: DesignSelection,
    newOuterHtml: string,
  ): ElementReplacementResult {
    const resolution = this.resolveElementInHtml(html, selection);
    if (!resolution.found || resolution.startOffset === undefined || resolution.endOffset === undefined) {
      return {
        success: false,
        updatedHtml: html,
      };
    }

    let replacement = newOuterHtml.trim();
    if (
      selection.stableId &&
      !newOuterHtml.includes(`data-zv-id="${selection.stableId}"`) &&
      !newOuterHtml.includes(`data-zv-node-id="${selection.stableId}"`)
    ) {
      const isNodeId = resolution.outerHtml?.includes('data-zv-node-id') || false;
      const attrName = isNodeId ? 'data-zv-node-id' : 'data-zv-id';
      replacement = replacement.replace(/<([a-zA-Z0-9_-]+)/, (match) => {
        return `${match} ${attrName}="${selection.stableId}"`;
      });
    }

    const updatedHtml =
      html.slice(0, resolution.startOffset) +
      replacement +
      html.slice(resolution.endOffset);

    return {
      success: true,
      updatedHtml,
      previousOuterHtml: resolution.outerHtml,
      newOuterHtml: replacement,
    };
  }

  private scanMatchingClosingTag(html: string, tagName: string, openEnd: number): number {
    const escaped = escapeRegExp(tagName);
    const tagRegex = new RegExp(`</?${escaped}(\\s[^>]*)?>`, 'gi');
    tagRegex.lastIndex = openEnd;
    let depth = 1;
    let match: RegExpExecArray | null;

    while ((match = tagRegex.exec(html)) !== null) {
      const fullTag = match[0];
      if (fullTag.startsWith('</')) {
        depth--;
        if (depth === 0) {
          return match.index + fullTag.length;
        }
      } else if (!fullTag.endsWith('/>')) {
        depth++;
      }
    }

    return -1;
  }

  public static getClientScript(options?: ClientScriptOptions): string {
    const sessionId = options?.sessionId ? JSON.stringify(options.sessionId) : '""';
    const attemptId = options?.attemptId ? JSON.stringify(options.attemptId) : '""';
    const round = options?.round ?? 1;

    return `(() => {
  if (window.__zvSelectionBridgeInitialized) return;
  window.__zvSelectionBridgeInitialized = true;

  const currentSessionId = ${sessionId};
  const currentAttemptId = ${attemptId};
  const currentRound = ${round};
  let inspectActive = true;
  let selectedElement = null;

  const overlay = document.createElement('div');
  overlay.id = 'zv-selection-overlay';
  overlay.setAttribute('style', 'position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;overflow:hidden;margin:0;padding:0;');

  const hoverBox = document.createElement('div');
  hoverBox.id = 'zv-hover-box';
  hoverBox.setAttribute('style', 'display:none;position:fixed;pointer-events:none;border:2px dashed #00e88f;background:rgba(0,232,143,0.08);box-sizing:border-box;transition:top 0.04s ease,left 0.04s ease,width 0.04s ease,height 0.04s ease;');

  const hoverBadge = document.createElement('div');
  hoverBadge.id = 'zv-hover-badge';
  hoverBadge.setAttribute('style', 'position:absolute;top:-22px;left:0;background:#07140f;color:#00e88f;border:1px solid #00e88f;border-radius:4px;font:11px monospace;padding:2px 6px;white-space:nowrap;pointer-events:none;box-shadow:0 2px 6px rgba(0,0,0,0.4);');
  hoverBox.appendChild(hoverBadge);

  const selectBox = document.createElement('div');
  selectBox.id = 'zv-select-box';
  selectBox.setAttribute('style', 'display:none;position:fixed;pointer-events:none;border:2px solid #38bdf8;background:rgba(56,189,248,0.12);box-sizing:border-box;');

  const selectBadge = document.createElement('div');
  selectBadge.id = 'zv-select-badge';
  selectBadge.setAttribute('style', 'position:absolute;top:-22px;left:0;background:#07140f;color:#38bdf8;border:1px solid #38bdf8;border-radius:4px;font:11px monospace;padding:2px 6px;white-space:nowrap;pointer-events:none;box-shadow:0 2px 6px rgba(0,0,0,0.4);');
  selectBox.appendChild(selectBadge);

  function setupHandleDrag(handle, pos) {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!selectedElement) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const initialRect = selectedElement.getBoundingClientRect();
      const initialWidth = initialRect.width;
      const initialHeight = initialRect.height;
      const targetAnchor = selectedElement.getAttribute('data-zv-node-id') || selectedElement.getAttribute('data-zv-id') || buildSelector(selectedElement);

      let pendingRaf = null;
      let lastDispatchedDelta = null;

      function onPointerMove(moveEvent) {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;

        let newWidth = initialWidth;
        let newHeight = initialHeight;

        if (pos.includes('e')) newWidth = Math.max(16, Math.round(initialWidth + dx));
        if (pos.includes('w')) newWidth = Math.max(16, Math.round(initialWidth - dx));
        if (pos.includes('s')) newHeight = Math.max(16, Math.round(initialHeight + dy));
        if (pos.includes('n')) newHeight = Math.max(16, Math.round(initialHeight - dy));

        const delta = {
          width: newWidth,
          height: newHeight,
        };

        if (!pendingRaf) {
          pendingRaf = requestAnimationFrame(() => {
            pendingRaf = null;
            lastDispatchedDelta = delta;

            selectedElement.style.width = delta.width + 'px';
            selectedElement.style.height = delta.height + 'px';
            updateSelectBox(selectedElement);

            const payload = {
              type: 'zavorth:design:patch-geometry',
              sessionId: currentSessionId,
              attemptId: currentAttemptId,
              round: currentRound,
              targetAnchor: targetAnchor,
              delta: delta,
              commit: false,
            };
            if (window.parent && window.parent !== window) {
              window.parent.postMessage(payload, '*');
            }
            try {
              window.dispatchEvent(new CustomEvent('zavorth:design:patch-geometry', { detail: payload }));
            } catch (err) {
              console.debug('[DesignSelectionBridge:geometry-delta]', err);
            }
          });
        }
      }

      function onPointerUp() {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        if (pendingRaf) {
          cancelAnimationFrame(pendingRaf);
          pendingRaf = null;
        }

        if (lastDispatchedDelta) {
          const finalPayload = {
            type: 'zavorth:design:patch-geometry',
            sessionId: currentSessionId,
            attemptId: currentAttemptId,
            round: currentRound,
            targetAnchor: targetAnchor,
            delta: lastDispatchedDelta,
            commit: true,
          };
          if (window.parent && window.parent !== window) {
            window.parent.postMessage(finalPayload, '*');
          }
          try {
            window.dispatchEvent(new CustomEvent('zavorth:design:patch-geometry', { detail: finalPayload }));
          } catch (err) {
            console.debug('[DesignSelectionBridge:geometry-commit]', err);
          }
        }
      }

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    });
  }

  const handlePositions = ['nw', 'ne', 'se', 'sw'];
  for (const pos of handlePositions) {
    const handle = document.createElement('div');
    handle.className = 'zv-resize-handle zv-handle-' + pos;
    const top = pos.includes('n') ? '-4px' : 'calc(100% - 4px)';
    const left = pos.includes('w') ? '-4px' : 'calc(100% - 4px)';
    const cursor = (pos === 'nw' || pos === 'se') ? 'nwse-resize' : 'nesw-resize';
    handle.setAttribute('style', 'position:absolute;top:' + top + ';left:' + left + ';width:8px;height:8px;background:#38bdf8;border:1px solid #07140f;border-radius:2px;pointer-events:auto;cursor:' + cursor + ';');
    setupHandleDrag(handle, pos);
    selectBox.appendChild(handle);
  }

  overlay.appendChild(hoverBox);
  overlay.appendChild(selectBox);

  function mountOverlay() {
    if (!document.body) {
      setTimeout(mountOverlay, 30);
      return;
    }
    if (!document.getElementById('zv-selection-overlay')) {
      document.body.appendChild(overlay);
    }
  }
  mountOverlay();

  function isIgnored(el) {
    if (!el || el === document.body || el === document.documentElement) return true;
    if (el.id === 'zv-selection-overlay' || el.closest('#zv-selection-overlay')) return true;
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    return tag === 'script' || tag === 'style' || tag === 'link' || tag === 'meta' || tag === 'head';
  }

  function getComputedStylesSubset(el) {
    const computed = window.getComputedStyle(el);
    return {
      color: computed.color || '',
      backgroundColor: computed.backgroundColor || '',
      fontSize: computed.fontSize || '',
      fontFamily: computed.fontFamily || '',
      padding: computed.padding || '',
      margin: computed.margin || '',
      display: computed.display || '',
      borderRadius: computed.borderRadius || '',
      borderColor: computed.borderColor || '',
      borderWidth: computed.borderWidth || ''
    };
  }

  function buildSelector(el) {
    const zvId = el.getAttribute('data-zv-node-id') || el.getAttribute('data-zv-id');
    if (zvId) {
      const attr = el.hasAttribute('data-zv-node-id') ? 'data-zv-node-id' : 'data-zv-id';
      return '[' + attr + '="' + zvId + '"]';
    }
    if (el.id) return '#' + el.id;

    const path = [];
    let curr = el;
    while (curr && curr.nodeType === 1 && curr !== document.body && curr !== document.documentElement) {
      const tag = curr.tagName.toLowerCase();
      const currentZvId = curr.getAttribute('data-zv-node-id') || curr.getAttribute('data-zv-id');
      if (currentZvId) {
        const attr = curr.hasAttribute('data-zv-node-id') ? 'data-zv-node-id' : 'data-zv-id';
        path.unshift('[' + attr + '="' + currentZvId + '"]');
        break;
      }
      let siblingIndex = 1;
      let sibling = curr.previousElementSibling;
      while (sibling) {
        if (sibling.tagName.toLowerCase() === tag) siblingIndex++;
        sibling = sibling.previousElementSibling;
      }
      path.unshift(tag + ':nth-of-type(' + siblingIndex + ')');
      curr = curr.parentElement;
    }
    return path.join(' > ');
  }

  function getTextQuote(el) {
    const text = (el.textContent || '').trim();
    if (!text) return null;
    const match = text.slice(0, 100);
    const parentText = el.parentElement ? (el.parentElement.textContent || '') : '';
    const idx = parentText.indexOf(match);
    const before = idx > 0 ? parentText.slice(Math.max(0, idx - 40), idx).trim() : '';
    const after = idx !== -1 ? parentText.slice(idx + match.length, idx + match.length + 40).trim() : '';
    return { before, match, after };
  }

  function determineAnchorKind(el, stableId, textQuote) {
    if (stableId) return 'stable-id';
    if (el.id || el.getAttribute('class')) return 'css-path';
    if (textQuote && textQuote.match) return 'text-quote';
    return 'geometry';
  }

  function updateHoverBox(el) {
    if (!el || isIgnored(el)) {
      hoverBox.style.display = 'none';
      return;
    }
    const rect = el.getBoundingClientRect();
    hoverBox.style.display = 'block';
    hoverBox.style.top = rect.top + 'px';
    hoverBox.style.left = rect.left + 'px';
    hoverBox.style.width = rect.width + 'px';
    hoverBox.style.height = rect.height + 'px';

    const zvId = el.getAttribute('data-zv-node-id') || el.getAttribute('data-zv-id');
    const label = el.tagName.toLowerCase() + (zvId ? ' #' + zvId : '') + ' (' + Math.round(rect.width) + 'x' + Math.round(rect.height) + ')';
    hoverBadge.textContent = label;
  }

  function updateSelectBox(el) {
    if (!el || isIgnored(el)) {
      selectBox.style.display = 'none';
      return;
    }
    const rect = el.getBoundingClientRect();
    selectBox.style.display = 'block';
    selectBox.style.top = rect.top + 'px';
    selectBox.style.left = rect.left + 'px';
    selectBox.style.width = rect.width + 'px';
    selectBox.style.height = rect.height + 'px';

    const zvId = el.getAttribute('data-zv-node-id') || el.getAttribute('data-zv-id');
    const label = 'Selected: ' + el.tagName.toLowerCase() + (zvId ? ' [' + zvId + ']' : '');
    selectBadge.textContent = label;
  }

  function captureSelection(el) {
    const rect = el.getBoundingClientRect();
    const stableId = el.getAttribute('data-zv-node-id') || el.getAttribute('data-zv-id') || null;
    const selector = buildSelector(el);
    const textQuote = getTextQuote(el);
    const anchor = determineAnchorKind(el, stableId, textQuote);

    const selection = {
      id: 'sel_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      attemptId: currentAttemptId,
      round: currentRound,
      anchor: anchor,
      selector: selector,
      stableId: stableId,
      textQuote: textQuote,
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      tagName: el.tagName.toLowerCase(),
      computedStyles: getComputedStylesSubset(el),
      capturedAt: new Date().toISOString()
    };

    selectedElement = el;
    updateSelectBox(el);

    if (window.parent && window.parent !== window) {
      window.parent.postMessage({
        type: 'zavorth:design:selection',
        sessionId: currentSessionId,
        selection: selection
      }, '*');
    }

    try {
      window.dispatchEvent(new CustomEvent('zavorth:design:selection', { detail: selection }));
    } catch (err) {
      console.debug('[DesignSelectionBridge:selection]', err);
    }

    return selection;
  }

  document.addEventListener('pointermove', (e) => {
    if (!inspectActive) return;
    const target = document.elementFromPoint(e.clientX, e.clientY);
    updateHoverBox(target);
  }, { passive: true });

  function sanitizePlainText(raw) {
    if (!raw) return '';
    return raw
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
      .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/javascript:/gi, '')
      .replace(/vbscript:/gi, '')
      .replace(/data:text\/html/gi, '')
      .replace(/on\w+\s*=/gi, '')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      .trim();
  }

  function startInlineTextEdit(el) {
    if (!el || isIgnored(el)) return;
    const originalText = (el.textContent || '').trim();
    el.contentEditable = 'true';
    el.focus();

    function onPaste(e) {
      e.preventDefault();
      const clipboard = (e.clipboardData || window.clipboardData);
      const rawText = clipboard ? clipboard.getData('text/plain') : '';
      const clean = sanitizePlainText(rawText);
      if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
        document.execCommand('insertText', false, clean);
      } else {
        const sel = window.getSelection();
        if (sel && sel.rangeCount) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(clean));
        }
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finishEdit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        el.textContent = originalText;
        el.contentEditable = 'false';
        cleanup();
      }
    }

    function finishEdit() {
      el.contentEditable = 'false';
      cleanup();
      const rawUpdated = (el.textContent || '').trim();
      const updatedText = sanitizePlainText(rawUpdated);
      if (updatedText !== originalText) {
        const elementId = el.getAttribute('data-zv-node-id') || el.getAttribute('data-zv-id') || null;
        const selector = buildSelector(el);
        const payload = {
          type: 'zavorth:design:direct-edit',
          elementId,
          selector,
          newText: updatedText,
          previousText: originalText,
          sessionId: currentSessionId,
          attemptId: currentAttemptId,
          round: currentRound,
          targetAnchor: elementId || selector,
          textQuote: getTextQuote(el),
        };
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(payload, '*');
          window.parent.postMessage({ ...payload, type: 'zavorth:design:text-edit' }, '*');
        }
        try {
          window.dispatchEvent(new CustomEvent('zavorth:design:direct-edit', { detail: payload }));
          window.dispatchEvent(new CustomEvent('zavorth:design:text-edit', { detail: payload }));
        } catch (err) {
          console.debug('[DesignSelectionBridge:direct-edit]', err);
        }
      }
    }

    function cleanup() {
      el.removeEventListener('keydown', onKeyDown);
      el.removeEventListener('paste', onPaste);
      el.removeEventListener('blur', finishEdit);
      if (selectedElement) updateSelectBox(selectedElement);
    }

    el.addEventListener('keydown', onKeyDown);
    el.addEventListener('paste', onPaste);
    el.addEventListener('blur', finishEdit, { once: true });
  }

  document.addEventListener('dblclick', (e) => {
    const target = e.target;
    if (!target || isIgnored(target)) return;
    startInlineTextEdit(target);
  }, true);

  document.addEventListener('click', (e) => {
    if (!inspectActive) return;
    const target = e.target;
    if (isIgnored(target)) return;
    captureSelection(target);
  }, true);

  window.addEventListener('scroll', () => {
    if (selectedElement) updateSelectBox(selectedElement);
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (selectedElement) updateSelectBox(selectedElement);
  }, { passive: true });

  window.addEventListener('message', (e) => {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'zavorth:design:select-element') {
      const query = e.data.selector || (e.data.stableId ? ('[data-zv-node-id="' + e.data.stableId + '"], [data-zv-id="' + e.data.stableId + '"]') : null);
      if (query) {
        const el = document.querySelector(query);
        if (el) captureSelection(el);
      }
    } else if (e.data.type === 'zavorth:design:clear-selection') {
      selectedElement = null;
      selectBox.style.display = 'none';
      hoverBox.style.display = 'none';
    } else if (e.data.type === 'zavorth:design:set-mode') {
      inspectActive = Boolean(e.data.active);
      if (!inspectActive) {
        hoverBox.style.display = 'none';
      }
    } else if (e.data.type === 'zavorth:design:apply-text-edit') {
      const query = e.data.selector || (e.data.stableId ? ('[data-zv-node-id="' + e.data.stableId + '"], [data-zv-id="' + e.data.stableId + '"]') : null);
      if (query && typeof e.data.newText === 'string') {
        const el = document.querySelector(query);
        if (el) {
          el.textContent = e.data.newText;
          if (selectedElement === el) updateSelectBox(el);
        }
      }
    } else if (e.data.type === 'zavorth:design:set-geometry') {
      const query = e.data.selector || (e.data.stableId ? ('[data-zv-node-id="' + e.data.stableId + '"], [data-zv-id="' + e.data.stableId + '"]') : null);
      if (query && e.data.styles && typeof e.data.styles === 'object') {
        const el = document.querySelector(query);
        if (el) {
          for (const [k, v] of Object.entries(e.data.styles)) {
            el.style[k] = v;
          }
          if (selectedElement === el) updateSelectBox(el);
        }
      }
    } else if (e.data.type === 'zavorth:collab:remote-cursors') {
      const cursors = Array.isArray(e.data.cursors) ? e.data.cursors : [];
      let remoteLayer = document.getElementById('zv-remote-cursors-layer');
      if (!remoteLayer) {
        remoteLayer = document.createElement('div');
        remoteLayer.id = 'zv-remote-cursors-layer';
        remoteLayer.setAttribute('style', 'position:fixed;inset:0;pointer-events:none;z-index:999997;overflow:hidden;');
        overlay.appendChild(remoteLayer);
      }
      remoteLayer.innerHTML = '';
      for (const cur of cursors) {
        if (!cur || typeof cur.x !== 'number' || typeof cur.y !== 'number') continue;
        const cColor = cur.color || '#38bdf8';
        const cName = cur.displayName || 'Operator';
        const curEl = document.createElement('div');
        curEl.setAttribute('style', 'position:absolute;left:' + cur.x + 'px;top:' + cur.y + 'px;display:flex;align-items:center;gap:4px;pointer-events:none;transition:transform 0.08s ease-out;');
        curEl.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 1L10 5L6 6.5L4.5 10.5L1 1Z" fill="' + cColor + '" stroke="#09090b" stroke-width="1"/></svg>'
          + '<span style="background:rgba(9,9,11,0.85);color:' + cColor + ';font-size:9px;font-family:monospace;padding:1px 4px;border-radius:3px;border:1px solid rgba(255,255,255,0.1);white-space:nowrap;">' + cName + '</span>';
        remoteLayer.appendChild(curEl);
      }
    }
  });

  window.__zvSelectionBridge = {
    captureSelection,
    startInlineTextEdit,
    clearSelection: () => {
      selectedElement = null;
      selectBox.style.display = 'none';
      hoverBox.style.display = 'none';
    },
    setInspectActive: (active) => {
      inspectActive = Boolean(active);
      if (!inspectActive) hoverBox.style.display = 'none';
    },
  };
})();`;
  }
}

let defaultSelectionBridge: DesignSelectionBridge | null = null;

export function getDefaultDesignSelectionBridge(): DesignSelectionBridge {
  if (!defaultSelectionBridge) {
    defaultSelectionBridge = new DesignSelectionBridge();
  }
  return defaultSelectionBridge;
}
