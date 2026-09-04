import type { PtyOutputChunk, PtyTransportPort, PtyWriteReceipt } from './terminal-session.port.js';
import type { PtyRegistryEntry } from './isolated-terminal.element.js';

export interface HttpPtyTransportOptions {
  readonly workspaceId: string;
  readonly readAuthHeaders?: () => Record<string, string>;
}

/**
 * HTTP transport over the governed PTY backend (PtySessionService via
 * /api/v2/workspace/pty/*). Output polling and registry listing are real;
 * direct input writes are intentionally unavailable — backend governance
 * requires input proposals to pass approval first, so writeInput reports
 * non-acceptance and the UI points at Approvals instead of failing loudly.
 */
export function createHttpPtyTransport(options: HttpPtyTransportOptions): PtyTransportPort & {
  listSessions(): Promise<readonly PtyRegistryEntry[]>;
} {
  const headers = (): Record<string, string> => {
    try {
      return options.readAuthHeaders?.() ?? {};
    } catch {
      return {};
    }
  };

  const readJson = async (url: string): Promise<Record<string, unknown>> => {
    const response = await fetch(url, { headers: headers() });
    if (!response.ok) throw new Error(`pty-request-failed:${response.status}`);
    const payload = (await response.json()) as unknown;
    return typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  };

  return {
    fetchOutput: async (sessionId: string, afterSeq: number): Promise<readonly PtyOutputChunk[]> => {
      const payload = await readJson(
        `/api/v2/workspace/pty/output?workspaceId=${encodeURIComponent(options.workspaceId)}&sessionId=${encodeURIComponent(sessionId)}&afterSeq=${afterSeq}`,
      );
      const chunks = Array.isArray(payload['chunks']) ? payload['chunks'] : [];
      const mapped: PtyOutputChunk[] = [];
      for (const chunk of chunks) {
        if (typeof chunk !== 'object' || chunk === null) continue;
        const record = chunk as Record<string, unknown>;
        const seq = typeof record['seq'] === 'number' ? record['seq'] : -1;
        const data = typeof record['data'] === 'string' ? record['data'] : '';
        if (seq >= 0 && data) mapped.push({ seq, data });
      }
      return mapped;
    },
    writeInput: async (): Promise<PtyWriteReceipt> => ({ accepted: false }),
    listSessions: async (): Promise<readonly PtyRegistryEntry[]> => {
      const payload = await readJson(
        `/api/v2/workspace/pty/registry?workspaceId=${encodeURIComponent(options.workspaceId)}`,
      );
      const entries = Array.isArray(payload['sessions']) ? payload['sessions'] : Array.isArray(payload['entries']) ? payload['entries'] : [];
      const mapped: PtyRegistryEntry[] = [];
      for (const entry of entries) {
        if (typeof entry !== 'object' || entry === null) continue;
        const record = entry as Record<string, unknown>;
        const sessionId = typeof record['sessionId'] === 'string' ? record['sessionId'] : '';
        if (!sessionId) continue;
        const label = typeof record['label'] === 'string' && record['label'] ? record['label'] : sessionId;
        mapped.push({ sessionId, label });
      }
      return mapped;
    },
  };
}
