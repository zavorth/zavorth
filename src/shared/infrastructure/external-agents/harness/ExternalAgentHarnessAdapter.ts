/**
 * Domain & Infrastructure Contract: External Agent Harness Adapter.
 *
 * Implements an Open/Closed extensible interface for running, observing,
 * and governing external coding and subagent runtimes over pluggable protocols
 * (ACP, MCP, CLI/PTY, HTTP).
 */

export type HarnessProbeResult = {
  protocolKind: string;
  reachable: boolean;
  latencyMs: number;
  capabilities: string[];
  metadata?: Record<string, unknown>;
};

export type HarnessSessionEvent =
  | { kind: 'thought'; thought: string; timestampIso: string }
  | { kind: 'tool_call'; toolCallId: string; toolName: string; args: Record<string, unknown>; timestampIso: string }
  | { kind: 'tool_result'; toolCallId: string; toolName: string; result: unknown; timestampIso: string }
  | { kind: 'output_chunk'; text: string; timestampIso: string }
  | { kind: 'status'; status: 'connecting' | 'running' | 'paused' | 'interjected' | 'completed' | 'failed'; message?: string; timestampIso: string }
  | { kind: 'error'; error: string; timestampIso: string };

export type HarnessSessionInput = {
  sessionId: string;
  prompt: string;
  workspaceRoot: string;
  timeoutMs?: number;
  steeringDirectives?: string[];
  signal?: AbortSignal;
};

export type HarnessConnection = {
  sessionId: string;
  protocolKind: string;
  connectedAt: string;
  disconnect(): Promise<void>;
};

export type HarnessToolDefinition = {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
};

export interface ExternalAgentHarnessAdapter {
  readonly protocolKind: string;
  probe(target: { command?: string; endpoint?: string; cwd?: string }): Promise<HarnessProbeResult>;
  connect(session: { sessionId: string; target: unknown }): Promise<HarnessConnection>;
  runSession(input: HarnessSessionInput): AsyncIterable<HarnessSessionEvent>;
  injectZavorthTools(tools: HarnessToolDefinition[]): Promise<void>;
}
