/**
 * External Tool Invoker Port
 *
 * Defines the agnostic boundary port for invoking external capabilities
 * across supported protocol transports (MCP, ACP, and CLI).
 *
 * Adheres to:
 * - /arquiteto: Inversion of Control, zero provider lock-in.
 * - /clean-code: Strict typing, zero 'any', English-first.
 */

export type CliExecutionResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
};

export interface ExternalToolInvokerPort {
  invokeMcp(serverName: string, toolName: string, args: Record<string, unknown>): Promise<unknown>;
  invokeAcp(agentName: string, actionName: string, args: Record<string, unknown>): Promise<unknown>;
  invokeCli(command: string, args: string[], env?: Record<string, string>): Promise<CliExecutionResult>;
}
