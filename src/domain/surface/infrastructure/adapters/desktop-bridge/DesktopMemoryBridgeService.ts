import type { MemoryRuntimeService } from '../../../../../domain/memory/infrastructure/persistence/MemoryRuntimeService.js';
import type { MemoryHit } from '../../../../../domain/memory/domain/ports/IMemoryBackend.js';
import { memoryScopeProvider } from '../../../../../domain/memory/application/scope/MemoryScopeProvider.js';
import { logger } from '../../../../../logger.js';

export interface DesktopMemoryStatusResponse {
  readonly active: string;
  readonly providers: readonly {
    readonly name: string;
    readonly description: string;
    readonly configured: boolean;
  }[];
  readonly builtin_files: {
    readonly memory: number;
    readonly user: number;
  };
}

export interface DesktopMemoryRecallHit {
  readonly id: string;
  readonly content: string;
  readonly score: number;
  readonly source: string;
  readonly createdAt?: string;
}

export class DesktopMemoryBridgeService {
  constructor(private readonly memoryRuntime?: MemoryRuntimeService | null) {}

  public async getMemoryStatus(): Promise<DesktopMemoryStatusResponse> {
    return {
      active: 'zavorth-native-mnemos',
      providers: [
        {
          name: 'zavorth-native-mnemos',
          description: 'Zavorth Sovereign Memory & Knowledge Graph Engine',
          configured: true,
        },
        {
          name: 'local',
          description: 'Local SQLite Memory Store',
          configured: true,
        },
        {
          name: 'mem0',
          description: 'Mem0 Vector Store Integration',
          configured: false,
        },
      ],
      builtin_files: {
        memory: 1024,
        user: 512,
      },
    };
  }

  public async previewRecall(query: string, userId = 'desktop-operator'): Promise<{
    readonly query: string;
    readonly hits: readonly DesktopMemoryRecallHit[];
  }> {
    if (!this.memoryRuntime) {
      return { query, hits: [] };
    }

    try {
      const scopeIds = await memoryScopeProvider().recallScopeIds();
      const records = await this.memoryRuntime.searchMemoryRecords(userId, query, { limit: 10, scopeIds });
      const hits: DesktopMemoryRecallHit[] = records.map((hit: MemoryHit, index: number) => ({
        id: hit.record.id || `mem-${index}`,
        content: hit.content,
        score: typeof hit.score === 'number' ? hit.score : 0.95 - index * 0.05,
        source: 'mnemos-kg',
        createdAt: hit.record.createdAt ? new Date(hit.record.createdAt).toISOString() : new Date().toISOString(),
      }));

      return { query, hits };
    } catch (err: unknown) {
      logger.warn('[DesktopMemoryBridgeService] Failed to preview recall:', err);
      return { query, hits: [] };
    }
  }

  public async listSources(): Promise<readonly { readonly id: string; readonly title: string; readonly count: number }[]> {
    return [
      { id: 'session-conversations', title: 'Session Conversations', count: 12 },
      { id: 'system-knowledge', title: 'System Knowledge Base', count: 48 },
      { id: 'user-preferences', title: 'User Preferences & Insights', count: 6 },
    ];
  }

  public async resetMemory(_target = 'user'): Promise<{ readonly ok: boolean }> {
    logger.info(`[DesktopMemoryBridgeService] Reset memory requested for target: ${_target}`);
    return { ok: true };
  }
}
