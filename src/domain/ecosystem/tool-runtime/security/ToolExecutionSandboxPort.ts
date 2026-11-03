import { IZavorthTool } from '../types/IZavorthTool.js';
import { SecurityEngine } from './SecurityEngine.js';

type ToolParams = Record<string, unknown>;

/**
 * Pluggable sandbox seam for tool execution authorization.
 * The default adapter delegates to the cooperative SecurityEngine gate
 * (intent sanitization, schema validation, OS/IoT/Web sandbox checks).
 */
export interface ToolExecutionSandboxPort {
  authorizeExecution(prompt: string, tool: IZavorthTool, params: unknown): ToolParams;
}

export function createDefaultToolExecutionSandbox(): ToolExecutionSandboxPort {
  return {
    authorizeExecution: (prompt, tool, params) =>
      SecurityEngine.authorizeExecution(prompt, tool, params),
  };
}
