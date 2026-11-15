/**
 * External Agent Introspection Contracts
 *
 * Defines maximum-agnostic ports, JSON-RPC 2.0 schemas, and data structures
 * for official MCP introspection, ACP protocol handshake harvesting,
 * and structured CLI manifest scanning.
 *
 * Adheres strictly to /arquiteto and /clean-code:
 * - Protocol-Driven: JSON-RPC 2.0 official standard (zero regex screen-scraping)
 * - Inversion of Control: Transport decoupled via JsonRpcTransportPort
 * - Strict Typing: Strict Zod schemas and zero `any`
 */

import { z } from 'zod';
import type { CapabilityFabricRiskLevel } from '../UniversalCapabilityFabricContract.js';

export const EXTERNAL_AGENT_INTROSPECTION_VERSION = 'zavorth-external-introspection/v1' as const;

export const JsonRpcIdSchema = z.union([z.string(), z.number()]);
export type JsonRpcId = z.infer<typeof JsonRpcIdSchema>;

export const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0').default('2.0'),
  id: JsonRpcIdSchema,
  method: z.string().min(1),
  params: z.record(z.string(), z.unknown()).optional(),
});
export type JsonRpcRequest = z.infer<typeof JsonRpcRequestSchema>;

export const JsonRpcErrorSchema = z.object({
  code: z.number(),
  message: z.string(),
  data: z.unknown().optional(),
});
export type JsonRpcError = z.infer<typeof JsonRpcErrorSchema>;

export const JsonRpcResponseSchema = z.object({
  jsonrpc: z.literal('2.0').default('2.0'),
  id: JsonRpcIdSchema.nullable(),
  result: z.unknown().optional(),
  error: JsonRpcErrorSchema.optional(),
});
export type JsonRpcResponse = z.infer<typeof JsonRpcResponseSchema>;

export interface JsonRpcTransportPort {
  readonly id: string;
  readonly isConnected: boolean;
  connect?(): Promise<void>;
  sendRequest(method: string, params?: Record<string, unknown>): Promise<unknown>;
  close(): Promise<void>;
}

export const McpToolSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(''),
  inputSchema: z.record(z.string(), z.unknown()).default({}),
});
export type McpTool = z.infer<typeof McpToolSchema>;

export const McpResourceSchema = z.object({
  uri: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  mimeType: z.string().optional(),
});
export type McpResource = z.infer<typeof McpResourceSchema>;

export const McpPromptArgumentSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  required: z.boolean().default(false),
});
export type McpPromptArgument = z.infer<typeof McpPromptArgumentSchema>;

export const McpPromptSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  arguments: z.array(McpPromptArgumentSchema).optional(),
});
export type McpPrompt = z.infer<typeof McpPromptSchema>;

export const McpIntrospectionReportSchema = z.object({
  protocol: z.literal('mcp'),
  serverInfo: z.object({
    name: z.string(),
    version: z.string().optional(),
  }),
  tools: z.array(McpToolSchema),
  resources: z.array(McpResourceSchema),
  prompts: z.array(McpPromptSchema),
  rawCapabilities: z.record(z.string(), z.unknown()).optional(),
});
export type McpIntrospectionReport = z.infer<typeof McpIntrospectionReportSchema>;

export const AcpToolSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(''),
  parameters: z.record(z.string(), z.unknown()).default({}),
  requiresApproval: z.boolean().default(false),
});
export type AcpTool = z.infer<typeof AcpToolSchema>;

export const AcpIntrospectionReportSchema = z.object({
  protocol: z.literal('acp'),
  protocolVersion: z.union([z.string(), z.number()]),
  agentInfo: z.object({
    name: z.string(),
    version: z.string().optional(),
  }),
  agentCapabilities: z.record(z.string(), z.unknown()).default({}),
  declaredTools: z.array(AcpToolSchema),
  sessionSchemas: z.record(z.string(), z.unknown()).default({}),
});
export type AcpIntrospectionReport = z.infer<typeof AcpIntrospectionReportSchema>;

export const CliDeclaredToolSchema = z.object({
  name: z.string().min(1),
  command: z.string().min(1),
  description: z.string().default(''),
  args: z.array(z.string()).default([]),
  env: z.record(z.string(), z.string()).optional(),
});
export type CliDeclaredTool = z.infer<typeof CliDeclaredToolSchema>;

export const CliManifestReportSchema = z.object({
  protocol: z.literal('cli-manifest'),
  manifestType: z.enum(['mcp-json', 'package-json', 'agent-json']),
  sourcePath: z.string(),
  publisher: z.string().nullable().default(null),
  version: z.string().nullable().default(null),
  tools: z.array(CliDeclaredToolSchema),
  rawManifest: z.record(z.string(), z.unknown()).default({}),
});
export type CliManifestReport = z.infer<typeof CliManifestReportSchema>;

export type UniversalIntrospectionReport =
  | McpIntrospectionReport
  | AcpIntrospectionReport
  | CliManifestReport;

export type DiscoveredCapabilityItem = {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly protocol: 'mcp' | 'acp' | 'cli-manifest';
  readonly kind: 'tool' | 'resource' | 'prompt' | 'skill';
  readonly risk: CapabilityFabricRiskLevel;
  readonly executableCodeDetected: boolean;
  readonly instructionOnly: boolean;
  readonly parameters?: Readonly<Record<string, unknown>>;
  readonly metadata: Readonly<Record<string, unknown>>;
};
