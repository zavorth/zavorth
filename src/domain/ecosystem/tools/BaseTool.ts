import { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import { resolveToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import type { TrustedToolExecutionContext } from '../tool-runtime/types/IZavorthTool.js';

/**
 * BaseTool — Abstract base class for all agent tools.
 * Each tool must implement name, description, parameters, and execute().
 */
export abstract class BaseTool {
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly parameters: ToolDefinition['parameters'];
  public readonly metadata?: ToolDefinition['metadata'];

  constructor() {
    if (new.target === BaseTool) {
      throw new Error('Cannot instantiate abstract class BaseTool directly.');
    }
  }

  /**
   * Executes the tool with the provided arguments. The optional context is the
   * trusted execution context resolved by the executor (acting identity from
   * invocation metadata); tools that do not consume it simply ignore it.
   * @returns String with the execution result.
   */
  abstract execute(
    args: Record<string, unknown>,
    context?: Record<string, unknown> | TrustedToolExecutionContext,
  ): Promise<string>;

  /** Optional lifecycle teardown hook executed on unregister or disposal. */
  public dispose?(): void | Promise<void>;

  /**
   * Declarative self-description (F3 contract) carried under
   * `metadata.declarative`, or null when the tool has not declared it yet.
   */
  public getDeclarativeMetadata(): ToolDeclarativeMetadata | null {
    return resolveToolDeclarativeMetadata(this.metadata);
  }

  /**
   * Returns the tool definition in JSON Schema format for the LLM.
   */
  public getDefinition(): ToolDefinition {
    return {
      name: this.name,
      description: this.description,
      ...(this.metadata ? { metadata: { ...this.metadata } } : {}),
      parameters: this.parameters,
    };
  }
}
