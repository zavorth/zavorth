/**
 * Context window state for the desktop rail and statusbar.
 *
 * The breakdown is not invented here: the Gateway records one system-prompt
 * report per session, `sessions.usage` hands it over, and `@zavorth/core`
 * projects it into categories. This module owns only the read lifecycle and the
 * two live inputs that make the number current — the last turn's prompt tokens
 * and the model's context length.
 */

import { atom, computed } from 'nanostores';
import {
  buildContextBreakdown,
  buildSessionContextWeight,
  type ContextBreakdown,
  type SessionContextWeight,
} from '@zavorth/core';
import type {
  SessionsUsageParams,
  SessionsUsageResult,
  SessionsUsageRow,
} from '@zavorth/gateway-client-core';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient.js';
import { $providers } from '../providers/ProvidersBus.js';
import type { ProviderRecord } from '../providers/ProviderContracts.js';
import { activeSessionIdStore, botSessionsStore, sessionsStore } from '../session/SessionBus.js';
import type { WorkspaceSession } from '../session/types.js';

export type ContextWindowStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'failed';

export type ContextWindowSnapshot = {
  readonly status: ContextWindowStatus;
  readonly breakdown: ContextBreakdown | null;
  readonly weight: SessionContextWeight | null;
  readonly error: string | null;
};

type ContextWeightState = {
  readonly sessionId: string | null;
  readonly status: ContextWindowStatus;
  readonly weight: SessionContextWeight | null;
  readonly error: string | null;
};

const contextWeightStateStore = atom<ContextWeightState>({
  sessionId: null,
  status: 'idle',
  weight: null,
  error: null,
});

let loadVersion = 0;

/**
 * Live view of the active session's context window.
 *
 * Recomputed whenever the recorded report, the transcript, the foreground
 * session or the provider catalog changes, so a new turn updates the meter
 * without another Gateway read.
 */
export const contextWindowStore = computed(
  [contextWeightStateStore, sessionsStore, botSessionsStore, activeSessionIdStore, $providers],
  (state, sessions, botSessions, activeSessionId, providers): ContextWindowSnapshot => {
    if (state.weight === null || state.sessionId !== activeSessionId) {
      return {
        status: state.sessionId === activeSessionId ? state.status : 'idle',
        breakdown: null,
        weight: null,
        error: state.sessionId === activeSessionId ? state.error : null,
      };
    }
    const session = findSession(sessions, botSessions, activeSessionId);
    return {
      status: 'ready',
      weight: state.weight,
      error: null,
      breakdown: buildContextBreakdown({
        weight: state.weight,
        usedTokens: lastTurnPromptTokens(session),
        contextLimitTokens: resolveModelContextLimit(state.weight.model, state.weight.provider, providers),
      }),
    };
  },
);

/** Whether `loadContextWindow` should skip an already settled read. */
export type ContextWindowLoadOptions = {
  /** Read again even when a report for this session already resolved. */
  readonly reload?: boolean;
};

/**
 * Reads the recorded context weight for one session.
 *
 * `range: all` keeps a session readable regardless of when it last ran, and the
 * report is parsed at the boundary: a Gateway that cannot answer leaves the
 * panel unavailable instead of showing numbers nobody measured.
 *
 * Repeated calls for the same session are idempotent: the first read wins and
 * late callers reuse its result unless they ask for a reload.
 */
export async function loadContextWindow(
  sessionId: string,
  options: ContextWindowLoadOptions = {},
): Promise<void> {
  const current = contextWeightStateStore.get();
  const alreadySettled =
    current.sessionId === sessionId &&
    (current.status === 'loading' || current.status === 'ready');
  if (alreadySettled && options.reload !== true) {
    return;
  }

  const version = ++loadVersion;
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') {
    contextWeightStateStore.set({ sessionId, status: 'unavailable', weight: null, error: null });
    return;
  }

  contextWeightStateStore.set({ sessionId, status: 'loading', weight: null, error: null });
  const params: SessionsUsageParams = {
    key: sessionId,
    range: 'all',
    groupBy: 'instance',
    limit: 1,
    includeContextWeight: true,
  };

  try {
    const result: SessionsUsageResult = await client.getSessionsUsage(params);
    if (version !== loadVersion) {
      return;
    }
    const row = findUsageRow(result.sessions, sessionId);
    const weight = row === undefined ? undefined : buildSessionContextWeight(row.contextWeight);
    contextWeightStateStore.set(
      weight === undefined
        ? { sessionId, status: 'unavailable', weight: null, error: null }
        : { sessionId, status: 'ready', weight, error: null },
    );
  } catch (error) {
    if (version !== loadVersion) {
      return;
    }
    const message = error instanceof Error ? error.message : 'Context read failed';
    contextWeightStateStore.set({ sessionId, status: 'failed', weight: null, error: message });
  }
}

/** Drops the report and invalidates reads already in flight. */
export function resetContextWindow(): void {
  loadVersion += 1;
  contextWeightStateStore.set({ sessionId: null, status: 'idle', weight: null, error: null });
}

/** The foreground session, whether it is a workspace conversation or an agent's own. */
export function findSession(
  sessions: readonly WorkspaceSession[],
  botSessions: readonly WorkspaceSession[],
  activeSessionId: string | null,
): WorkspaceSession | undefined {
  if (activeSessionId === null) {
    return undefined;
  }
  return (
    sessions.find((session) => session.id === activeSessionId) ??
    botSessions.find((session) => session.id === activeSessionId)
  );
}

/** Prompt tokens of the newest completed turn: the context the model just read. */
export function lastTurnPromptTokens(session: WorkspaceSession | undefined): number | null {
  if (session === undefined) {
    return null;
  }
  for (let index = session.messages.length - 1; index >= 0; index -= 1) {
    const tokenomics = session.messages[index].tokenomics;
    const promptTokens = tokenomics?.promptTokens;
    if (typeof promptTokens === 'number' && Number.isFinite(promptTokens) && promptTokens > 0) {
      return promptTokens;
    }
  }
  return null;
}

function findUsageRow(
  rows: readonly SessionsUsageRow[],
  sessionId: string,
): SessionsUsageRow | undefined {
  return rows.find((row) => row.key === sessionId || row.sessionId === sessionId);
}

/**
 * Context length for the model that produced the report.
 *
 * A provider hint narrows the lookup first; when it does not match, the model id
 * alone still decides. An unknown model stays unknown — never a guessed window.
 */
function resolveModelContextLimit(
  model: string | null,
  provider: string | null,
  providers: Readonly<Record<string, ProviderRecord>>,
): number | null {
  if (model === null) {
    return null;
  }
  const wanted = model.trim().toLowerCase();
  const records = Object.values(providers);
  const preferred =
    provider === null
      ? records
      : records.filter((record) => matchesProvider(record, provider));

  const match = findModelIn(preferred, wanted) ?? findModelIn(records, wanted);
  if (match === undefined) {
    return null;
  }
  const contextLength = match.contextLength;
  return typeof contextLength === 'number' && Number.isFinite(contextLength) && contextLength > 0
    ? contextLength
    : null;
}

function matchesProvider(record: ProviderRecord, provider: string): boolean {
  const wanted = provider.trim().toLowerCase();
  return record.id.toLowerCase() === wanted || record.name.toLowerCase() === wanted;
}

function findModelIn(
  records: readonly ProviderRecord[],
  modelId: string,
): ProviderRecord['models'][number] | undefined {
  for (const record of records) {
    const match = record.models.find(
      (item) => item.id.toLowerCase() === modelId || item.name.toLowerCase() === modelId,
    );
    if (match !== undefined) {
      return match;
    }
  }
  return undefined;
}
