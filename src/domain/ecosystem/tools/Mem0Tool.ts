import { createHash } from 'node:crypto';

import { BaseTool } from './BaseTool.js';
import { buildToolExecutionFailure, serializeToolFailure } from './ToolExecutionFailure.js';
import { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { MemoryRuntimeService } from '../../../domain/memory/infrastructure/persistence/MemoryRuntimeService.js';
import { memoryScopeProvider } from '../../../domain/memory/application/scope/MemoryScopeProvider.js';
import { createMemoryCitation } from '../../../domain/memory/domain/MemoryCitation.js';
import { logger } from '../../../logger.js';

/**
 * The key of a fact written by this tool. It is derived from the content, so
 * the same fact keeps the same key in every project: that is what lets the
 * scope classifier see that the operator reuses it, and what keeps the same
 * fact from piling up as duplicates.
 */
const contentKey = (content: string): string => {
  const normalized = String(content ?? '').trim().toLowerCase();
  return `fato_${createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 16)}`;
};

export class Mem0Tool extends BaseTool {
  public readonly name = 'semantic_memory';
  public readonly description =
    'Queries or writes durable user memories. local memory is canonical; when the Mem0 backend is available, it is used as optional enrichment.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['search', 'add'],
        description: 'Memory action: search existing facts or save a new fact.',
      },
      content: {
        type: 'string',
        description: 'Query to search or fact to save.',
      },
      user_id: {
        type: 'string',
        description: 'User isolation context.',
      },
      backend: {
        type: 'string',
        enum: ['auto', 'local', 'mem0'],
        description: 'Desired backend. "auto" uses local memory as the base and Mem0 only when available.',
      },
    },
    required: ['action', 'content'],
  };

  constructor(private readonly memoryRuntime: MemoryRuntimeService = new MemoryRuntimeService()) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = args.action as 'search' | 'add';
    const content = String(args.content || '');
    const userId = String(args.user_id || '1');
    const backend = String(args.backend || 'auto') as 'auto' | 'local' | 'mem0';

    try {
      if (action === 'add') {
        const key = contentKey(content);
        const decision = await memoryScopeProvider().writeScopeFor({
          userId,
          key,
          value: content,
          category: 'general',
        });
        return this.memoryRuntime.addMemory(userId, content, {
          backend,
          write: {
            scopeId: decision.scopeId,
            key,
            metadata: { scopeDecision: decision },
            // The model chose this content in this turn. The executor exposes
            // no turn id, so the write cites the exact fact it produced: the
            // content hash is stable, unlike a clock reading.
            citation: createMemoryCitation({
              origin: 'agent',
              eventIds: [`semantic_memory:${key}`],
              references: [`tool:semantic_memory`, `user:${userId}`],
            }),
          },
        });
      }

      const scopeIds = await memoryScopeProvider().recallScopeIds();
      const results = await this.memoryRuntime.searchMemory(userId, content, { backend, limit: 5, scopeIds });
      if (results.length === 0) {
        return '[MemoryRuntime] No memories found for this query.';
      }

      return results.map((entry) => `- ${entry}`).join('\n');
    } catch (error: unknown) {
      logger.warn('[Mem0] search failed', error);
      return serializeToolFailure(buildToolExecutionFailure({ error, operation: 'Mem0 semantic memory search or add' }));
    }
  }
}
