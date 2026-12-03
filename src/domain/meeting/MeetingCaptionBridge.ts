import type { MeetingProviderProfile } from './MeetingProviderCatalog.js';
import { createMeetingOwnershipPrelude } from './MeetingPageOwnership.js';
import type { CanonicalMeetingTranscriptLine } from './MeetingRuntimeContract.js';

export const MEETING_CAPTION_SINK = '__zavorthMeetingCaptionSink';
export const MEETING_CAPTION_GLOBAL = '__zavorthMeetingCaptions';

export interface MeetingCaptionEvent extends CanonicalMeetingTranscriptLine {
  readonly sessionId: string;
  readonly epoch: string;
  readonly lineId: string;
}

export function normalizeMeetingCaptionParts(
  input: { readonly full: string; readonly speaker?: string; readonly text?: string },
  inferLeadingSpeaker = false,
): { readonly speaker?: string; readonly text: string } | undefined {
  const clean = (value: unknown): string => String(value || '').replace(/\s+/gu, ' ').trim();
  const full = clean(input.full);
  const pieces = String(input.full || '').split(/\n+/u).map(clean).filter(Boolean);
  let speaker = clean(input.speaker);
  let text = clean(input.text);
  if (inferLeadingSpeaker && !speaker && pieces.length > 1) {
    speaker = pieces[0] || '';
    text = pieces.slice(1).join(' ');
  }
  if (!text) text = pieces.length > 1 && speaker ? pieces.slice(1).join(' ') : full;
  if (speaker && text.startsWith(speaker)) text = clean(text.slice(speaker.length).replace(/^[\s:–—-]+/u, ''));
  if (!speaker && /^(?:turn (?:on|off) captions|show captions|hide captions|captions|(?:live )?captions are (?:on|off))[.!]?$/iu.test(text)) {
    return undefined;
  }
  if (!text || text === speaker || text.length > 16_384) return undefined;
  return { ...(speaker ? { speaker } : {}), text };
}

export function createMeetingCaptionInitScript(
  profile: MeetingProviderProfile,
  sessionId: string,
  meetingUrl?: string,
): string {
  return `() => {
    const sessionId = ${JSON.stringify(sessionId)};
    const globalName = ${JSON.stringify(MEETING_CAPTION_GLOBAL)};
    const sinkName = ${JSON.stringify(MEETING_CAPTION_SINK)};
    if (window[globalName]?.sessionId === sessionId) return;
    const rowSelectors = ${JSON.stringify(profile.selectors.captionRows)};
    const authorSelectors = ${JSON.stringify(profile.selectors.captionAuthor ?? [])};
    const textSelectors = ${JSON.stringify(profile.selectors.captionText ?? [])};
    const normalizeCaption = ${normalizeMeetingCaptionParts.toString()};
    const inferLeadingSpeaker = ${JSON.stringify(profile.id === 'google-meet')};
    const epoch = globalThis.crypto?.randomUUID?.() || String(Date.now()) + '-' + Math.random();
    const state = {
      sessionId,
      epoch,
      rows: new Map(),
      nodeIds: new WeakMap(),
      recent: [],
      errors: [],
      nextNodeId: 0,
      observer: undefined,
      flush: undefined,
    };
    window[globalName] = state;
    ${createMeetingOwnershipPrelude(profile, sessionId, meetingUrl)}
    const clean = (value) => String(value || '').replace(/\\s+/gu, ' ').trim();
    const visible = (node) => Boolean(
      node?.isConnected !== false &&
      !node.hidden &&
      node.getAttribute?.('aria-hidden') !== 'true' &&
      (node.getClientRects?.().length || node === document.body)
    );
    const firstText = (root, selectors) => {
      for (const selector of selectors) {
        const node = root.querySelector?.(selector);
        const value = clean(node?.innerText || node?.textContent);
        if (value) return value;
      }
      return '';
    };
    const caption = (row) => normalizeCaption({
      full: row.innerText || row.textContent,
      speaker: firstText(row, authorSelectors),
      text: firstText(row, textSelectors),
    }, inferLeadingSpeaker);
    const nodeId = (node) => {
      let id = state.nodeIds.get(node);
      if (!id) {
        state.nextNodeId += 1;
        id = String(state.nextNodeId);
        state.nodeIds.set(node, id);
      }
      return id;
    };
    const emit = (entry) => {
      const payload = {
        sessionId,
        epoch,
        lineId: epoch + ':' + entry.id + ':' + entry.revision,
        at: new Date().toISOString(),
        ...(entry.speaker ? { speaker: entry.speaker } : {}),
        text: entry.text,
      };
      state.recent.push(payload);
      if (state.recent.length > 100) state.recent.splice(0, state.recent.length - 100);
      const sink = window[sinkName];
      if (typeof sink !== 'function') {
        state.errors.push('Caption sink is unavailable.');
        return;
      }
      Promise.resolve(sink(payload)).catch((error) => {
        state.errors.push(String(error?.message || error));
        if (state.errors.length > 20) state.errors.shift();
      });
    };
    const commit = (id) => {
      const entry = state.rows.get(id);
      if (!entry || !entry.text || entry.dirty !== true) return;
      entry.dirty = false;
      entry.timer = undefined;
      entry.revision += 1;
      entry.committedText = entry.text;
      emit(entry);
    };
    const scrape = () => {
      if (!meetingPageOwned()) return;
      const rows = [];
      for (const selector of rowSelectors) {
        for (const row of document.querySelectorAll(selector)) {
          if (visible(row) && !rows.includes(row)) rows.push(row);
        }
      }
      const present = new Set();
      for (const row of rows) {
        const value = caption(row);
        if (!value) continue;
        const id = nodeId(row);
        present.add(id);
        const previous = state.rows.get(id);
        if (previous?.text === value.text && previous.speaker === value.speaker) continue;
        if (previous?.timer) clearTimeout(previous.timer);
        const entry = {
          id,
          node: row,
          text: value.text,
          speaker: value.speaker,
          revision: previous?.revision || 0,
          committedText: previous?.committedText,
          dirty: true,
          timer: undefined,
        };
        state.rows.set(id, entry);
        entry.timer = setTimeout(() => commit(id), 900);
      }
      for (const [id, entry] of state.rows) {
        if (present.has(id)) continue;
        if (entry.timer) clearTimeout(entry.timer);
        commit(id);
        if (!entry.dirty) state.rows.delete(id);
      }
    };
    state.flush = () => {
      scrape();
      for (const [id, entry] of state.rows) {
        if (entry.timer) clearTimeout(entry.timer);
        commit(id);
      }
      return { recent: state.recent.slice(-20), errors: state.errors.slice() };
    };
    const start = () => {
      if (state.observer) return;
      state.observer = new MutationObserver(scrape);
      state.observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      scrape();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }
    window.addEventListener('pagehide', () => state.flush(), { once: true });
  }`;
}

export function meetingCaptionFlushScript(): string {
  return `() => window[${JSON.stringify(MEETING_CAPTION_GLOBAL)}]?.flush?.() || { recent: [], errors: [] }`;
}
