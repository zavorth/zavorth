/**
 * MNEMOS Codex Native MCP Server
 *
 * Implements native Model Context Protocol (JSON-RPC 2.0) exposure for MNEMOS Codex.
 * Provides deterministic, schema-validated tool endpoints for agentic and client invocation.
 */

import { z } from 'zod';
import { logger } from '../../../../logger.js';
import type { CodexFacade } from '../../../memory/codex/CodexFacade.js';
import {
  CodexCreateSchema,
  CodexIngestSchema,
  CodexSearchSchema,
  CodexVerifyClaimSchema,
  CodexSynthesizeSchema,
  type McpJsonRpcRequest,
  type McpJsonRpcResponse,
  type McpToolDefinition,
} from '../../../../contracts/codex/CodexMcpContracts.js';

export interface MnemosMcpServerOptions {
  readonly serverName?: string;
  readonly serverVersion?: string;
}

export interface McpToolCallResult {
  readonly content: ReadonlyArray<{ readonly type: 'text'; readonly text: string }>;
  readonly isError?: boolean;
}

export class MnemosMcpServer {
  private readonly serverName: string;
  private readonly serverVersion: string;

  public constructor(
    private readonly facade: CodexFacade,
    options: MnemosMcpServerOptions = {}
  ) {
    this.serverName = options.serverName ?? 'mnemos-codex-mcp-server';
    this.serverVersion = options.serverVersion ?? '1.0.0';
  }

  public getToolDefinitions(): readonly McpToolDefinition[] {
    return [
      {
        name: 'codex_list',
        description: 'List all Codex workspaces with metadata, scope modes, and source counts.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'codex_create',
        description: 'Create a new Codex workspace with grounded scope mode, tags, and description.',
        inputSchema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Title of the Codex workspace' },
            description: { type: 'string', description: 'Optional purpose description' },
            scopeMode: {
              type: 'string',
              enum: ['strict_sources', 'sources_and_agent_web'],
              description: 'Grounding boundary mode',
            },
            tags: { type: 'array', items: { type: 'string' }, description: 'Categorization tags' },
          },
          required: ['title'],
        },
      },
      {
        name: 'codex_ingest',
        description: 'Ingest a source document or textual content into a Codex with AST chunking.',
        inputSchema: {
          type: 'object',
          properties: {
            codexId: { type: 'string', description: 'The target Codex ID' },
            title: { type: 'string', description: 'Source document title' },
            content: { type: 'string', description: 'Raw document text or content' },
            originalFilename: { type: 'string', description: 'Original filename for mime detection' },
            mimeType: { type: 'string', description: 'Mime type of content' },
          },
          required: ['codexId', 'title', 'content'],
        },
      },
      {
        name: 'codex_search',
        description: 'Search grounded sources in a Codex using hybrid FTS5 BM25 lexical retrieval.',
        inputSchema: {
          type: 'object',
          properties: {
            codexId: { type: 'string', description: 'The target Codex ID' },
            query: { type: 'string', description: 'Search keywords or natural query' },
            limit: { type: 'number', description: 'Max excerpts to return (1-50, default 10)' },
            activeSourcesOnly: { type: 'boolean', description: 'Only query active/selected sources' },
          },
          required: ['codexId', 'query'],
        },
      },
      {
        name: 'codex_verify_claim',
        description: 'Verify factual claims against Codex sources using Natural Language Inference (NLI) gate.',
        inputSchema: {
          type: 'object',
          properties: {
            codexId: { type: 'string', description: 'The target Codex ID' },
            claimText: { type: 'string', description: 'Statement or assertion to fact-check' },
            sourceIds: {
              type: 'array',
              items: { type: 'string' },
              description: 'Optional subset of source IDs to evaluate against',
            },
          },
          required: ['codexId', 'claimText'],
        },
      },
      {
        name: 'codex_synthesize',
        description: 'Synthesize high-order knowledge artifacts (reports, slide decks, mind maps, audio podcasts) from Codex sources.',
        inputSchema: {
          type: 'object',
          properties: {
            codexId: { type: 'string', description: 'The target Codex ID' },
            artifactType: {
              type: 'string',
              enum: [
                'audio_overview',
                'slide_deck',
                'mind_map',
                'report',
                'flashcards',
                'quiz',
                'data_table',
              ],
              description: 'Desired synthesis artifact format',
            },
            title: { type: 'string', description: 'Title of the synthesized artifact' },
            instructions: { type: 'string', description: 'Custom domain prompt or guidelines' },
          },
          required: ['codexId', 'artifactType', 'title'],
        },
      },
    ];
  }

  public async executeTool(name: string, rawArgs: Record<string, unknown> = {}): Promise<McpToolCallResult> {
    try {
      switch (name) {
        case 'codex_list': {
          const codices = this.facade.listCodices();
          const items = codices.map((c) => {
            const sources = this.facade.listSources(c.id);
            const artifacts = this.facade.listArtifacts(c.id);
            return {
              id: c.id,
              title: c.title,
              description: c.description,
              scopeMode: c.scopeMode,
              tags: c.tags,
              sourceCount: sources.length,
              activeSourceCount: sources.filter((source) => source.active).length,
              artifactCount: artifacts.length,
              createdAt: c.createdAt,
              updatedAt: c.updatedAt,
            };
          });
          return {
            content: [{ type: 'text', text: JSON.stringify({ codices: items, count: items.length }, null, 2) }],
          };
        }

        case 'codex_create': {
          const parsed = CodexCreateSchema.parse(rawArgs);
          const workspace = this.facade.createCodex({
            title: parsed.title,
            description: parsed.description,
            scopeMode: parsed.scopeMode,
            tags: parsed.tags,
          });
          return {
            content: [{ type: 'text', text: JSON.stringify(workspace, null, 2) }],
          };
        }

        case 'codex_ingest': {
          const parsed = CodexIngestSchema.parse(rawArgs);
          const source = await this.facade.ingestDocument({
            codexId: parsed.codexId,
            title: parsed.title,
            content: parsed.content,
            originalFilename: parsed.originalFilename,
            mimeType: parsed.mimeType,
          });
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    sourceId: source.id,
                    codexId: source.codexId,
                    title: source.title,
                    chunkCount: source.chunkCount,
                    totalTokens: source.totalTokens,
                    status: source.status,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case 'codex_search': {
          const parsed = CodexSearchSchema.parse(rawArgs);
          const results = this.facade.search(
            parsed.codexId,
            parsed.query,
            parsed.limit,
            parsed.activeSourcesOnly
          );
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    codexId: parsed.codexId,
                    query: parsed.query,
                    totalMatches: results.length,
                    results: results.map((r) => ({
                      chunkId: r.chunk.id,
                      sourceId: r.chunk.sourceId,
                      heading: r.chunk.parentSectionTitle || r.chunk.headingBreadcrumbs.at(-1) || '',
                      score: r.score,
                      startLine: r.chunk.startLine,
                      endLine: r.chunk.endLine,
                      snippet: r.chunk.content.slice(0, 300),
                    })),
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case 'codex_verify_claim': {
          const parsed = CodexVerifyClaimSchema.parse(rawArgs);
          const audit = await this.facade.verifyClaims(
            parsed.codexId,
            parsed.claimText,
            parsed.sourceIds
          );
          const isGrounded = audit.contradictedCount === 0 && audit.insufficientCount === 0;
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    isGrounded,
                    codexId: audit.codexId,
                    totalClaims: audit.totalClaims,
                    supportedCount: audit.supportedCount,
                    contradictedCount: audit.contradictedCount,
                    insufficientCount: audit.insufficientCount,
                    reports: audit.reports,
                    annotatedResponse: audit.annotatedResponse,
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        case 'codex_synthesize': {
          const parsed = CodexSynthesizeSchema.parse(rawArgs);
          if (parsed.artifactType === 'audio_overview') {
            const podcast = await this.facade.synthesizePodcast({
              codexId: parsed.codexId,
              title: parsed.title,
              userInstructions: parsed.instructions,
            });
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    {
                      artifactId: podcast.artifact.id,
                      title: podcast.artifact.title,
                      format: podcast.artifact.format,
                      durationSeconds: podcast.overviewSpec.totalDurationSeconds,
                      turnCount: podcast.overviewSpec.segments.length,
                      speakers: podcast.overviewSpec.cast.map((s) => ({
                        name: s.name,
                        role: s.role,
                      })),
                    },
                    null,
                    2
                  ),
                },
              ],
            };
          }

          const artifact = await this.facade.synthesizeArtifact({
            codexId: parsed.codexId,
            artifactType: parsed.artifactType,
            title: parsed.title,
            instructions: parsed.instructions,
          });
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    artifactId: artifact.id,
                    codexId: artifact.codexId,
                    artifactType: artifact.artifactType,
                    title: artifact.title,
                    format: artifact.format,
                    contentLength: artifact.content.length,
                    preview: artifact.content.slice(0, 500),
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        default:
          return {
            content: [{ type: 'text', text: `Unknown tool: ${name}` }],
            isError: true,
          };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[MnemosMcpServer] execution error in tool '${name}': ${message}`);
      return {
        content: [{ type: 'text', text: `Tool '${name}' failed: ${message}` }],
        isError: true,
      };
    }
  }

  public async handleJsonRpc(request: McpJsonRpcRequest): Promise<McpJsonRpcResponse> {
    if (request.jsonrpc !== '2.0') {
      return {
        jsonrpc: '2.0',
        id: request.id ?? null,
        error: {
          code: -32600,
          message: 'Invalid Request: jsonrpc must be "2.0"',
        },
      };
    }

    try {
      switch (request.method) {
        case 'tools/list':
          return {
            jsonrpc: '2.0',
            id: request.id,
            result: {
              tools: this.getToolDefinitions(),
            },
          };

        case 'tools/call': {
          const params = request.params as { name?: string; arguments?: Record<string, unknown> } | undefined;
          const toolName = params?.name;
          if (!toolName) {
            return {
              jsonrpc: '2.0',
              id: request.id,
              error: {
                code: -32602,
                message: 'Invalid params: tool name is required',
              },
            };
          }
          const result = await this.executeTool(toolName, params?.arguments ?? {});
          return {
            jsonrpc: '2.0',
            id: request.id,
            result: {
              content: result.content,
              isError: result.isError ?? false,
            },
          };
        }

        default:
          return {
            jsonrpc: '2.0',
            id: request.id,
            error: {
              code: -32601,
              message: `Method not found: ${request.method}`,
            },
          };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32603,
          message: `Internal error: ${message}`,
        },
      };
    }
  }

  public getServerInfo(): { readonly name: string; readonly version: string } {
    return {
      name: this.serverName,
      version: this.serverVersion,
    };
  }
}
