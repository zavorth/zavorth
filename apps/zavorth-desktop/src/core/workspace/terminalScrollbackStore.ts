import { rendererLogger } from '../logging/rendererLogger.js';
export const MAX_TERMINAL_SCROLLBACK_CHARS = 96_000;
export const DEFAULT_SCROLLBACK_FLUSH_MS = 400;

const STORAGE_KEY_PREFIX = 'zavorth.terminal.scrollback.v1.';

type ScrollbackStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const memoryBuffers = new Map<string, string>();
const flushTimers = new Map<string, ReturnType<typeof setTimeout>>();

function resolveDefaultStorage(): ScrollbackStorage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getTerminalScrollbackKey(tabId: string): string {
  return `${STORAGE_KEY_PREFIX}${tabId}`;
}

export function trimScrollbackBuffer(buffer: string, maxChars = MAX_TERMINAL_SCROLLBACK_CHARS): string {
  if (buffer.length <= maxChars) {
    return buffer;
  }
  const sliced = buffer.slice(buffer.length - maxChars);
  const newlineIndex = sliced.indexOf('\n');
  if (newlineIndex >= 0 && newlineIndex < Math.min(256, sliced.length - 1)) {
    return sliced.slice(newlineIndex + 1);
  }
  return sliced;
}

function persistBufferNow(
  tabId: string,
  buffer: string,
  storage: ScrollbackStorage | null,
  maxChars: number,
): void {
  if (!storage || !tabId) return;
  try {
    storage.setItem(getTerminalScrollbackKey(tabId), buffer);
  } catch {
    const compact = trimScrollbackBuffer(buffer, Math.floor(maxChars / 2));
    memoryBuffers.set(tabId, compact);
    try {
      storage.setItem(getTerminalScrollbackKey(tabId), compact);
    } catch (error) { rendererLogger.debug('Storage quota exhausted; retain in-memory buffer only.', error); }
  }
}

export function flushTerminalScrollback(
  tabId: string,
  storage?: ScrollbackStorage | null,
  maxChars = MAX_TERMINAL_SCROLLBACK_CHARS,
): void {
  const existingTimer = flushTimers.get(tabId);
  if (existingTimer !== undefined) {
    clearTimeout(existingTimer);
    flushTimers.delete(tabId);
  }
  if (!memoryBuffers.has(tabId)) return;
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  persistBufferNow(tabId, memoryBuffers.get(tabId) ?? '', target, maxChars);
}

export function readTerminalScrollback(tabId: string, storage?: ScrollbackStorage | null): string {
  if (!tabId) return '';
  if (memoryBuffers.has(tabId)) {
    return memoryBuffers.get(tabId) ?? '';
  }
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) return '';
  try {
    const restored = target.getItem(getTerminalScrollbackKey(tabId)) ?? '';
    if (restored) {
      memoryBuffers.set(tabId, restored);
    }
    return restored;
  } catch {
    return '';
  }
}

/**
 * Appends a PTY/SSE output chunk to an in-memory ring buffer and schedules a
 * debounced write to sessionStorage so high-throughput terminal logs never
 * block the Electron renderer main thread.
 */
export function appendTerminalScrollback(
  tabId: string,
  chunk: string,
  storage?: ScrollbackStorage | null,
  maxChars = MAX_TERMINAL_SCROLLBACK_CHARS,
  flushDelayMs = DEFAULT_SCROLLBACK_FLUSH_MS,
): string {
  if (!chunk || !tabId) {
    return readTerminalScrollback(tabId, storage);
  }
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  const previous = readTerminalScrollback(tabId, target);
  const next = trimScrollbackBuffer(previous + chunk, maxChars);
  memoryBuffers.set(tabId, next);

  if (flushDelayMs <= 0) {
    flushTerminalScrollback(tabId, target, maxChars);
    return next;
  }

  if (!flushTimers.has(tabId)) {
    const timer = setTimeout(() => {
      flushTimers.delete(tabId);
      persistBufferNow(tabId, memoryBuffers.get(tabId) ?? '', target, maxChars);
    }, flushDelayMs);
    flushTimers.set(tabId, timer);
  }

  return next;
}

export function clearTerminalScrollback(tabId: string, storage?: ScrollbackStorage | null): void {
  const existingTimer = flushTimers.get(tabId);
  if (existingTimer !== undefined) {
    clearTimeout(existingTimer);
    flushTimers.delete(tabId);
  }
  memoryBuffers.delete(tabId);
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target || !tabId) {
    return;
  }
  try {
    target.removeItem(getTerminalScrollbackKey(tabId));
  } catch (error) { rendererLogger.debug('Ignore storage errors to keep terminal interactive.', error); }
}

export function resetTerminalScrollbackMemoryForTests(): void {
  for (const timer of flushTimers.values()) {
    clearTimeout(timer);
  }
  flushTimers.clear();
  memoryBuffers.clear();
}
