/**
 * Unified Command Architecture — Phase A Foundation.
 *
 * UnifiedCommandDescriptor extends the wave-era UniversalCommandDescriptor
 * with CommandResult support: handlers registered through the UCR return
 * pure typed data, and the caller renders through the SurfaceAdapter.
 * Thin dispatcher — business logic stays in domain services that the LLM
 * also consumes, so slash commands and natural language share parity.
 */

import type { CommandResult } from './CommandResult.js';
import type { SurfaceContext } from './SurfaceAdapter.js';
import { SurfaceAdapter } from './SurfaceAdapter.js';

/** What a UCR-registered handler receives. */
export interface UnifiedCommandContext {
  readonly surface: SurfaceContext;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string | boolean>>;
  readonly locale: string;
  readonly userId: string;
  readonly sessionId: string;
}

/** A handler registered in the UCR: produces pure data, never strings. */
export type UnifiedCommandHandler = (context: UnifiedCommandContext) => Promise<CommandResult>;

/** Subcommand metadata (loaded lazily, i18n-aware). */
export interface UnifiedSubcommand {
  readonly id: string;
  readonly descriptionKey: string;
  readonly aliases?: readonly string[];
  readonly requiresSurfaceModality?: keyof SurfaceContext['modality'];
}

/** Full UCR command descriptor. */
export interface UnifiedCommandDescriptor {
  readonly id: string;
  readonly name: string;
  readonly descriptionKey: string;
  readonly group: string;
  readonly subcommands?: readonly UnifiedSubcommand[];
  readonly handle: UnifiedCommandHandler;
}

/**
 * Registry for commands that follow the unified architecture:
 * handlers → CommandResult (pure data) → SurfaceAdapter (visual).
 * Extends the wave-era registry's lookup semantics (id, alias, list)
 * while replacing the string-based CommandExecutionResult with the
 * typed CommandResult DTO.
 */
export class UnifiedCommandRegistry {
  private readonly commandsById = new Map<string, UnifiedCommandDescriptor>();
  private readonly commandsByAlias = new Map<string, UnifiedCommandDescriptor>();

  public register(descriptor: UnifiedCommandDescriptor): void {
    if (!descriptor.id || !descriptor.handle) {
      throw new Error(`UnifiedCommandDescriptor must provide id and handle: ${descriptor.id}`);
    }
    if (this.commandsById.has(descriptor.id)) {
      throw new Error(`Duplicate UCR command id: ${descriptor.id}`);
    }
    this.commandsById.set(descriptor.id, descriptor);
    this.commandsByAlias.set(descriptor.id.toLowerCase(), descriptor);
    for (const sub of descriptor.subcommands ?? []) {
      const key = `${descriptor.id} ${sub.id}`.toLowerCase();
      this.commandsByAlias.set(key, descriptor);
    }
  }

  public getById(id: string): UnifiedCommandDescriptor | undefined {
    return this.commandsById.get(id);
  }

  public listAll(): readonly UnifiedCommandDescriptor[] {
    return Array.from(this.commandsById.values());
  }

  /**
   * Execute a command and render through the SurfaceAdapter.
   * The handler returns pure data; the adapter produces the visual output
   * appropriate for the current surface's sensory modalities.
   */
  public async execute(
    id: string,
    context: UnifiedCommandContext,
  ): Promise<CommandResult> {
    const descriptor = this.getById(id);
    if (!descriptor) {
      return {
        ok: false,
        title: 'Command not found',
        blocks: [{ kind: 'hint', message: `No command registered for "${id}".` }],
        error: { code: 'NOT_FOUND', message: `Unknown command: ${id}`, recoverable: true },
        locale: context.locale,
      };
    }
    return descriptor.handle(context);
  }

  /** Render a CommandResult through the SurfaceAdapter for the given surface. */
  public render(result: CommandResult, surface: SurfaceContext): string {
    const adapter = new SurfaceAdapter(surface);
    return adapter.render(result);
  }
}

export const unifiedCommandRegistry = new UnifiedCommandRegistry();
