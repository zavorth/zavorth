/**
 * Codex Query Tool
 *
 * Exposes grounded search and evidence retrieval over a designated Codex vault to the autonomous agent.
 */

import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import type { CodexFacade } from '../CodexFacade.js';
import { CodexSearchSchema } from '../../../../contracts/codex/CodexMcpContracts.js';

export class CodexQueryTool extends BaseTool {
  public readonly name = 'codex_query';
  public readonly description =
    'Search and retrieve grounded evidence, source excerpts, and citations from a specific MNEMOS Codex vault.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      codexId: {
        type: 'string',
        description: 'The target Codex identifier',
      },
      query: {
        type: 'string',
        description: 'Search keywords, factual question, or semantic query',
      },
      limit: {
        type: 'number',
        description: 'Maximum number of excerpts to return (1-50, default: 5)',
      },
      activeSourcesOnly: {
        type: 'boolean',
        description: 'Whether to restrict query strictly to active sources (default: true)',
      },
    },
    required: ['codexId', 'query'],
  };

  public constructor(private readonly facade: CodexFacade) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    try {
      const parsed = CodexSearchSchema.parse(args);
      const results = this.facade.search(
        parsed.codexId,
        parsed.query,
        parsed.limit,
        parsed.activeSourcesOnly
      );

      if (results.length === 0) {
        return JSON.stringify({
          codexId: parsed.codexId,
          query: parsed.query,
          totalMatches: 0,
          message: 'No matching grounded chunks found in active sources.',
          results: [],
        });
      }

      return JSON.stringify({
        codexId: parsed.codexId,
        query: parsed.query,
        totalMatches: results.length,
        results: results.map((r) => ({
          chunkId: r.chunk.id,
          sourceId: r.chunk.sourceId,
          heading: r.chunk.parentSectionTitle || r.chunk.headingBreadcrumbs.at(-1) || '',
          score: r.score,
          lines: `${r.chunk.startLine}-${r.chunk.endLine}`,
          snippet: r.chunk.content.slice(0, 400),
        })),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ error: `Failed to execute codex_query: ${message}` });
    }
  }
}
