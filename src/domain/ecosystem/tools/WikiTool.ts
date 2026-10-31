import { BaseTool } from './BaseTool.js';
import { buildToolExecutionFailure, serializeToolFailure } from './ToolExecutionFailure.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { GitMarkdownWikiService } from '../../memory/application/GitMarkdownWikiService.js';
import { logger } from '../../../logger.js';

export class WikiTool extends BaseTool {
  public readonly name = 'zavorth_wiki';

  public readonly description =
    'Maintains the sovereign engineering wiki and architecture doctrine in Git-versioned Markdown. Supports creating, updating, searching, reviewing git history, rolling back revisions, and exporting documentation to DOCX, PDF, or Markdown.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'update', 'get', 'list', 'search', 'delete', 'history', 'rollback', 'export'],
        description: 'Wiki action to execute.',
      },
      title: {
        type: 'string',
        description: 'Page title (for create/update).',
      },
      page_id: {
        type: 'string',
        description: 'Unique slug or ID of the wiki page (e.g., architecture-doctrine).',
      },
      body: {
        type: 'string',
        description: 'Markdown content for the page.',
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: 'Tags for classifying and searching the page.',
      },
      query: {
        type: 'string',
        description: 'Search query for finding pages by content or title.',
      },
      commit_hash: {
        type: 'string',
        description: 'Commit hash to revert a page to (for rollback action).',
      },
      format: {
        type: 'string',
        enum: ['markdown', 'pdf', 'docx', 'xlsx', 'html', 'json'],
        description: 'Target export format (for export action).',
      },
      output_dir: {
        type: 'string',
        description: 'Output directory for exported wiki documents.',
      },
    },
    required: ['action'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim().toLowerCase();
    const service = GitMarkdownWikiService.getInstance();

    try {
      switch (action) {
        case 'create':
        case 'update': {
          const title = String(args.title || args.page_id || '').trim();
          const body = String(args.body || '').trim();
          if (!title || !body) {
            throw new Error('"title" and "body" are required for create/update.');
          }
          const tags = Array.isArray(args.tags) ? args.tags.map(String) : [];
          const result = service.upsertPage({ title, body, tags });
          return JSON.stringify(result, null, 2);
        }

        case 'get': {
          const pageId = String(args.page_id || args.title || '').trim();
          if (!pageId) throw new Error('"page_id" is required for get.');
          const page = service.getPage(pageId);
          if (!page) {
            throw new Error(`Wiki page "${pageId}" not found.`);
          }
          return JSON.stringify({ ok: true, page }, null, 2);
        }

        case 'list': {
          const tag = typeof args.tags === 'string' ? args.tags : undefined;
          const pages = service.listPages({ tag });
          return JSON.stringify({ ok: true, count: pages.length, pages }, null, 2);
        }

        case 'search': {
          const query = String(args.query || '').trim();
          const result = service.searchPages({ query });
          return JSON.stringify(result, null, 2);
        }

        case 'delete': {
          const pageId = String(args.page_id || '').trim();
          if (!pageId) throw new Error('"page_id" is required for delete.');
          const deleted = service.deletePage(pageId);
          return JSON.stringify({ ok: deleted, pageId }, null, 2);
        }

        case 'history': {
          const pageId = String(args.page_id || '').trim();
          if (!pageId) throw new Error('"page_id" is required for history.');
          const history = service.getPageHistory(pageId);
          return JSON.stringify(history, null, 2);
        }

        case 'rollback': {
          const pageId = String(args.page_id || '').trim();
          const commitHash = String(args.commit_hash || '').trim();
          if (!pageId || !commitHash) {
            throw new Error('"page_id" and "commit_hash" are required for rollback.');
          }
          const rollback = service.rollbackPage(pageId, commitHash);
          return JSON.stringify(rollback, null, 2);
        }

        case 'export': {
          const format = (String(args.format || 'docx').trim().toLowerCase()) as 'docx';
          const pageId = typeof args.page_id === 'string' ? args.page_id.trim() : undefined;
          const outputDir = typeof args.output_dir === 'string' ? args.output_dir.trim() : undefined;
          const exportRes = await service.exportWiki({ format, pageId, outputDir });
          return JSON.stringify(exportRes, null, 2);
        }

        default:
          throw new Error(`Unknown wiki action: "${action}".`);
      }
    } catch (error: unknown) {
      logger.error('[WikiTool] Action failed', error);
      return serializeToolFailure(
        buildToolExecutionFailure({
          error,
          code: 'VALIDATION_ERROR',
          operation: `wiki ${action}`,
        }),
      );
    }
  }
}
