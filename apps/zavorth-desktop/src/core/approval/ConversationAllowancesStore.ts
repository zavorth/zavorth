import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface ConversationAllowance {
  readonly id: string;
  readonly sessionId: string;
  readonly toolName: string;
  readonly scopeLabel: string;
  readonly grantedAtIso: string;
}

const STORAGE_KEY = 'zavorth.conversation.allowances';

function readStoredAllowances(): Record<string, readonly ConversationAllowance[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ConversationAllowance[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistAllowances(state: Record<string, readonly ConversationAllowance[]>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) { rendererLogger.debug('Ignore storage quota errors', error); }
  if (typeof fetch === 'function') {
    void fetch('/api/governance/allowances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowances: state }),
    }).catch((error) => {
      rendererLogger.debug('Failed to sync conversation allowances to backend', error);
    });
  }
}

export const $conversationAllowances = atom<Record<string, readonly ConversationAllowance[]>>(
  readStoredAllowances(),
);

export function grantConversationAllowance(
  sessionId: string,
  toolName: string,
  scopeLabel: string,
): ConversationAllowance {
  const cleanSession = sessionId.trim();
  const cleanTool = toolName.trim();
  const cleanScope = scopeLabel.trim();
  const current = $conversationAllowances.get();
  const list = current[cleanSession] ?? [];
  const existing = list.find(
    (item) => item.toolName === cleanTool && item.scopeLabel === cleanScope,
  );
  if (existing) return existing;

  const entry: ConversationAllowance = {
    id: `allow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sessionId: cleanSession,
    toolName: cleanTool,
    scopeLabel: cleanScope,
    grantedAtIso: new Date().toISOString(),
  };
  const next = {
    ...current,
    [cleanSession]: [...list, entry],
  };
  $conversationAllowances.set(next);
  persistAllowances(next);
  return entry;
}

export function revokeConversationAllowance(sessionId: string, allowanceId: string): void {
  const cleanSession = sessionId.trim();
  const current = $conversationAllowances.get();
  const list = current[cleanSession];
  if (!list) return;
  const filtered = list.filter((item) => item.id !== allowanceId);
  const next = { ...current };
  if (filtered.length === 0) {
    delete next[cleanSession];
  } else {
    next[cleanSession] = filtered;
  }
  $conversationAllowances.set(next);
  persistAllowances(next);
}

export function clearConversationAllowances(sessionId: string): void {
  const cleanSession = sessionId.trim();
  const current = $conversationAllowances.get();
  if (!(cleanSession in current)) return;
  const next = { ...current };
  delete next[cleanSession];
  $conversationAllowances.set(next);
  persistAllowances(next);
}
