/**
 * MNEMOS Codex MCP Tool Contracts & Schemas
 *
 * Defines the public tool specifications exposed via JSON-RPC 2.0 to the MCP ecosystem.
 */

import { z } from 'zod';

export const CodexListSchema = z.object({});
export type CodexListParams = z.infer<typeof CodexListSchema>;

export const CodexCreateSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().default(''),
  scopeMode: z.enum(['strict_sources', 'sources_and_agent_web']).default('strict_sources'),
  tags: z.array(z.string()).default([]),
});
export type CodexCreateParams = z.infer<typeof CodexCreateSchema>;

export const CodexIngestSchema = z.object({
  codexId: z.string().uuid().or(z.string().min(1)),
  title: z.string().min(1),
  content: z.string().min(1),
  originalFilename: z.string().default('document.txt'),
  mimeType: z.string().default('text/plain'),
});
export type CodexIngestParams = z.infer<typeof CodexIngestSchema>;

export const CodexSearchSchema = z.object({
  codexId: z.string().uuid().or(z.string().min(1)),
  query: z.string().min(1),
  limit: z.number().int().min(1).max(50).default(10),
  activeSourcesOnly: z.boolean().default(true),
});
export type CodexSearchParams = z.infer<typeof CodexSearchSchema>;

export const CodexVerifyClaimSchema = z.object({
  codexId: z.string().uuid().or(z.string().min(1)),
  claimText: z.string().min(1),
  sourceIds: z.array(z.string()).optional(),
});
export type CodexVerifyClaimParams = z.infer<typeof CodexVerifyClaimSchema>;

export const CodexSynthesizeSchema = z.object({
  codexId: z.string().uuid().or(z.string().min(1)),
  artifactType: z.enum([
    'audio_overview',
    'slide_deck',
    'mind_map',
    'report',
    'flashcards',
    'quiz',
    'data_table',
  ]),
  title: z.string().min(1),
  instructions: z.string().optional(),
});
export type CodexSynthesizeParams = z.infer<typeof CodexSynthesizeSchema>;

export const CodexRenderAudioSchema = z.object({
  codexId: z.string().uuid().or(z.string().min(1)),
  title: z.string().optional(),
  instructions: z.string().optional(),
  speakers: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        role: z.string().optional(),
        style: z.string().optional(),
        personality: z.string().optional(),
      })
    )
    .optional(),
});
export type CodexRenderAudioParams = z.infer<typeof CodexRenderAudioSchema>;

export interface McpJsonRpcRequest {
  readonly jsonrpc: '2.0';
  readonly id: string | number;
  readonly method: string;
  readonly params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  readonly jsonrpc: '2.0';
  readonly id: string | number | null;
  readonly result?: Record<string, unknown>;
  readonly error?: {
    readonly code: number;
    readonly message: string;
    readonly data?: unknown;
  };
}

export interface McpToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}
