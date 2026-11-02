/**
 * Codex Ingest Tool
 *
 * Ingests a new document, text snippet, or URL into a Codex vault with automatic AST parsing and indexing.
 */

import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import type { CodexFacade } from '../CodexFacade.js';
import { CodexIngestSchema } from '../../../../contracts/codex/CodexMcpContracts.js';

export class CodexIngestTool extends BaseTool {
  public readonly name = 'codex_ingest';
  public readonly description =
    'Ingest a new document, notes, code, or article into a MNEMOS Codex vault with deterministic AST parsing and indexing.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      codexId: {
        type: 'string',
        description: 'The target Codex identifier',
      },
      title: {
        type: 'string',
        description: 'Document title or name',
      },
      content: {
        type: 'string',
        description: 'Text content or URL to ingest',
      },
      originalFilename: {
        type: 'string',
        description: 'Optional filename (e.g. guide.md, api.ts, notes.txt)',
      },
      mimeType: {
        type: 'string',
        description: 'Mime type of the content (default: text/plain)',
      },
    },
    required: ['codexId', 'title', 'content'],
  };

  public constructor(private readonly facade: CodexFacade) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    try {
      const parsed = CodexIngestSchema.parse(args);
      const source = await this.facade.ingestDocument({
        codexId: parsed.codexId,
        title: parsed.title,
        content: parsed.content,
        originalFilename: parsed.originalFilename,
        mimeType: parsed.mimeType,
      });

      return JSON.stringify({
        success: true,
        sourceId: source.id,
        codexId: source.codexId,
        title: source.title,
        chunkCount: source.chunkCount,
        totalTokens: source.totalTokens,
        status: source.status,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ error: `Failed to execute codex_ingest: ${message}` });
    }
  }
}
