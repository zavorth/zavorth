/**
 * Universal Semantic Tool Synthesizer Contracts (F18.1).
 *
 * Defines the public interfaces and data contracts for synthesizing tools
 * dynamically from arbitrary sources (Python/Bash scripts, OpenAPI, cURL, natural language)
 * without rigid file-profile constraints.
 */

export type ToolSynthesisSourceKind =
  | 'raw_script'
  | 'openapi_spec'
  | 'curl_command'
  | 'natural_language'
  | 'unstructured_doc';

export type SupportedScriptLanguage = 'python' | 'bash' | 'typescript' | 'javascript' | 'go' | 'rust';

export interface RawScriptSynthesisInput {
  readonly kind: 'raw_script';
  readonly language: SupportedScriptLanguage;
  readonly code: string;
  readonly name?: string;
  readonly description?: string;
}

export interface OpenApiSynthesisInput {
  readonly kind: 'openapi_spec';
  readonly spec: string | Record<string, unknown>;
  readonly targetOperationId?: string;
  readonly targetPath?: string;
  readonly targetMethod?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
}

export interface CurlSynthesisInput {
  readonly kind: 'curl_command';
  readonly command: string;
  readonly name?: string;
  readonly description?: string;
}

export interface NaturalLanguageSynthesisInput {
  readonly kind: 'natural_language';
  readonly prompt: string;
  readonly targetSystem?: string;
}

export interface UnstructuredDocSynthesisInput {
  readonly kind: 'unstructured_doc';
  readonly content: string;
  readonly sourceUrl?: string;
}

export type ToolSynthesisInput =
  | RawScriptSynthesisInput
  | OpenApiSynthesisInput
  | CurlSynthesisInput
  | NaturalLanguageSynthesisInput
  | UnstructuredDocSynthesisInput;

export interface ToolParameterProperty {
  readonly type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  readonly description: string;
  readonly required?: boolean;
  readonly default?: unknown;
  readonly enum?: readonly string[];
}

export interface SynthesizedToolSchema {
  readonly type: 'object';
  readonly properties: Readonly<Record<string, ToolParameterProperty>>;
  readonly required: readonly string[];
}

export interface SynthesizedToolDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly runtime: 'node' | 'python' | 'shell' | 'http';
  readonly parametersSchema: SynthesizedToolSchema;
  readonly executionWrapper: string;
  readonly sourceKind: ToolSynthesisSourceKind;
  readonly allowedDomains: readonly string[];
  readonly requiresSandbox: boolean;
  readonly timeoutMs: number;
}

export interface SynthesizedToolReceipt {
  readonly receiptId: string;
  readonly toolId: string;
  readonly contentHash: string;
  readonly synthesizedAt: string;
  readonly sourceKind: ToolSynthesisSourceKind;
  readonly verificationStatus: 'verified' | 'unverified' | 'quarantined';
  readonly iterationsCount: number;
  readonly rollbackKey: string;
}

export interface ToolSynthesisResult {
  readonly ok: boolean;
  readonly tool?: SynthesizedToolDefinition;
  readonly receipt?: SynthesizedToolReceipt;
  readonly error?: string;
  readonly iterationsRun: number;
  readonly securityChecksPassed: boolean;
}
