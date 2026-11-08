import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { getUniversalRetrievalEngine } from '../../retrieval/services/UniversalEpistemicRetrievalEngine.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

export class EpistemicWebExtractTool extends BaseTool {
  public readonly name: string = 'web_extract';

  public readonly description: string =
    'Fetches and extracts high-density semantic Markdown from a web URL using an adaptive poly-transport (static DOM vs headless browser CDP) with an integrated 95% token diet synthesizer, SSRF protection, and anti-bot inspection.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'web-extract',
      requiredTrustLevel: 'workspace_write',
      tags: ['web', 'extract', 'readability', 'token-diet', 'crawler'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'The target web page URL to extract (must be valid http/https).',
      },
      mode: {
        type: 'string',
        enum: ['auto', 'fast_dom', 'headless_cdp'],
        description: 'Extraction mode. "auto" adaptively detects SPAs and routes to headless browser when needed.',
      },
      max_tokens: {
        type: 'number',
        description: 'Maximum token ceiling for the synthesized Markdown body (default 4000).',
      },
    },
    required: ['url'],
  };

  public async execute(args: { url: string; mode?: 'auto' | 'fast_dom' | 'headless_cdp'; max_tokens?: number }): Promise<string> {
    const engine = getUniversalRetrievalEngine();
    try {
      const doc = await engine.extract({
        url: args.url,
        mode: args.mode,
        maxContentTokens: args.max_tokens,
      });

      return JSON.stringify({
        success: true,
        url: doc.url,
        title: doc.title,
        transportUsed: doc.transportUsed,
        compressionRatio: `${Math.round(doc.compressionRatio * 100)}% tokens saved`,
        tokenCount: doc.tokenCount,
        durationMs: doc.durationMs,
        fromCache: doc.fromCache,
        content: doc.contentMarkdown,
      }, null, 2);
    } catch (err) {
      return JSON.stringify({
        success: false,
        url: args.url,
        error: err instanceof Error ? err.message : String(err),
      }, null, 2);
    }
  }
}
