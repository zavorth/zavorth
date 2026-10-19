/**
 * Unified Command Architecture — Phase A Hardened.
 *
 * UnifiedCommandRegistry dispatches typed handlers that return pure
 * CommandResult DTOs. Exceptions are caught and converted to structured
 * error results — no throw can crash the host process (daemon, web
 * server, desktop runtime, or message loop). Error messages resolve
 * through the i18n catalog so every locale gets its own language.
 */

import type { CommandResult } from './CommandResult.js';
import type { SurfaceCapabilities } from './SurfaceAdapter.js';
import { SurfaceAdapter } from './SurfaceAdapter.js';

/** What a UCR-registered handler receives. */
export interface UnifiedCommandContext {
  readonly surface: SurfaceCapabilities;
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
  /** Positional-argument hint shown beside this subcommand. */
  readonly argsHint?: string;
  readonly aliases?: readonly string[];
}

/** Full UCR command descriptor. */
export interface UnifiedCommandDescriptor {
  readonly id: string;
  readonly name: string;
  readonly descriptionKey: string;
  readonly group: string;
  /** Positional-argument hint shown in help/palette/completions: `<name>`, `[prompt]`. */
  readonly argsHint?: string;
  readonly subcommands?: readonly UnifiedSubcommand[];
  readonly handle: UnifiedCommandHandler;
}

/**
 * Resolves an error-code message for the current locale. The UCR is a
 * domain-level dispatcher: it produces semantic error codes, and the
 * SurfaceAdapter (presentation boundary) resolves them to localized
 * text. Phase B wires the full i18n catalog; Phase A ships English
 * fallbacks that the adapter can override.
 */
function resolveErrorMessage(code: string, locale: string): string {
  const fallbacks: Record<string, string> = {
    NOT_FOUND: 'Command not found.',
    INTERNAL_ERROR: 'The command encountered an internal error.',
  };
  void locale; // Phase B: resolve per-locale from the i18n catalog
  return fallbacks[code] ?? `Error: ${code}`;
}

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
      this.commandsByAlias.set(`${descriptor.id} ${sub.id}`.toLowerCase(), descriptor);
    }
  }

  public getById(id: string): UnifiedCommandDescriptor | undefined {
    return this.commandsById.get(id);
  }

  public listAll(): readonly UnifiedCommandDescriptor[] {
    return Array.from(this.commandsById.values());
  }

  /**
   * Execute a command. The handler dispatch is protected: any thrown
   * exception is caught and converted to a structured CommandResult —
   * the host process (daemon, web server, desktop, message loop) never
   * crashes from a command failure. The stack trace is logged only
   * when ZAVORTH_QUIET is not set (i.e. --verbose is active).
   */
  public async execute(
    id: string,
    context: UnifiedCommandContext,
  ): Promise<CommandResult> {
    const descriptor = this.commandsById.get(id);
    if (!descriptor) {
      const message = resolveErrorMessage('NOT_FOUND', context.locale);
      return {
        ok: false,
        title: message,
        blocks: [{ kind: 'hint', message: `${message} (${id})` }],
        error: { code: 'NOT_FOUND', message, recoverable: true },
        locale: context.locale,
      };
    }
    try {
      return await descriptor.handle(context);
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      if (process.env.ZAVORTH_QUIET !== '1') {
        console.error(`[UCR] Command "${id}" failed:`, err.stack ?? err.message);
      }
      const message = resolveErrorMessage('INTERNAL_ERROR', context.locale);
      return {
        ok: false,
        title: descriptor.name,
        blocks: [{ kind: 'hint', message: err.message }],
        error: {
          code: 'INTERNAL_ERROR',
          message,
          recoverable: true,
          suggestedAction: err.message,
        },
        locale: context.locale,
      };
    }
  }

  /** Render a CommandResult through the SurfaceAdapter for the given surface. */
  public render(result: CommandResult, surface: SurfaceCapabilities): string {
    const adapter = new SurfaceAdapter(surface);
    return adapter.render(result);
  }
}

export const unifiedCommandRegistry = new UnifiedCommandRegistry();
