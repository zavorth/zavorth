/**
 * Bridges every CLI command declared in the LazyCommandRegistry into the
 * global UniversalCommandRegistry so the universal slash-command surface
 * (agent chat, desktop, CLI fast path) can reach all product commands.
 *
 * Ownership rules:
 * - ids and toolNames are namespaced (`cli.<id>`, `cli_<id>`) so they can
 *   never collide with wave/agent commands;
 * - aliases already claimed by the registry keep their existing owner — the
 *   bridge only registers aliases nobody claimed yet, and a command with no
 *   free alias stays reachable through its original CLI path only.
 *
 * The bridge is safe against import cycles: the LazyCommandRegistry's
 * static graph is type-only (its loaders are deferred dynamic imports).
 */

import type {
  UniversalCommandDescriptor,
  CommandExecutionContext,
  CommandExecutionResult,
} from '../../../../contracts/commands/UniversalCommandContract.js';
import type { RuntimeAgentToolGroup } from '../../../../shared/runtime/agent/tools/ToolGroupCatalog.js';
import { UniversalCommandRegistry, globalCommandRegistry } from './UniversalCommandRegistry.js';
import type { CommandSchemaExport } from '../../../../presentation/cli/descriptor/CommandDescriptorContract.js';

// Lazy-loaded LazyCommandRegistry (may not exist in all deployments).
//
// The load is synchronous on purpose: the universal command surface is built
// synchronously by its consumers (the test contract calls the registration
// and reads the count in the same tick), so an async loader would hand them a
// Promise where a number is due. It uses the guarded require the repo already
// uses for optional modules — absent deployment stays a null registry, never
// a thrown load.
let LazyCommandRegistry: typeof import('../../../../presentation/cli/registry/LazyCommandRegistry.js').LazyCommandRegistry | null = null;

function loadLazyCommandRegistry() {
  if (!LazyCommandRegistry) {
    try {
      const dynamicRequire: NodeRequire | undefined = typeof require === 'function' ? require : undefined;
      if (!dynamicRequire) {
        LazyCommandRegistry = null;
        return;
      }
      const mod = dynamicRequire('../../../../presentation/cli/registry/LazyCommandRegistry.js') as {
        LazyCommandRegistry?: typeof LazyCommandRegistry;
      };
      LazyCommandRegistry = mod.LazyCommandRegistry ?? null;
    } catch {
      LazyCommandRegistry = null;
    }
  }
}

const GROUP_BY_CATEGORY: Record<string, RuntimeAgentToolGroup> = {
  core: 'general',
  system: 'general',
  config: 'general',
  channels: 'network',
  ai: 'general',
  operations: 'workspace',
  runtime: 'workspace',
  tools: 'workspace',
  security: 'local_control',
  plugins: 'general',
  skills: 'general',
};

function freeAliases(command: CommandSchemaExport, target: UniversalCommandRegistry): string[] {
  const candidates = [command.id, ...(command.aliases || [])];
  const seen = new Set<string>();
  const free: string[] = [];
  for (const raw of candidates) {
    const alias = String(raw || '').trim().replace(/^\//, '').toLowerCase();
    if (!alias || alias.startsWith('-') || seen.has(alias)) continue;
    if (target.hasAlias(alias)) continue;
    seen.add(alias);
    free.push(alias);
  }
  return free;
}

function toUniversalDescriptor(
  command: CommandSchemaExport,
  target: UniversalCommandRegistry,
): UniversalCommandDescriptor | null {
  const aliases = freeAliases(command, target);
  if (aliases.length === 0) return null;
  const sanitizedId = command.id.replace(/[^a-z0-9_]/g, '_');

  return {
    id: `cli.${command.id}`,
    name: command.id,
    description: command.summary,
    toolName: `cli_${sanitizedId}`,
    slashAliases: aliases,
    group: GROUP_BY_CATEGORY[String(command.category || '')] ?? 'general',
    riskLevel: 'safe_mutation',
    requiresApproval: false,
    execute: async (args, context): Promise<CommandExecutionResult> => {
      const positional = Array.isArray(args._)
        ? args._.map((item) => String(item))
        : [];
      const lines: string[] = [];
      const writer = {
        line: (text: string) => { lines.push(text); },
        error: (text: string) => { lines.push(text); },
      };
      const result = await LazyCommandRegistry.getInstance().dispatch({
        rawInput: [command.id, ...positional].join(' '),
        commandName: command.id,
        args: positional,
        flags: {
          command: command.id,
          repl: false,
          json: args.json === true,
          live: false,
          userId: context?.userId || 'cli',
          platform: 'web',
          chatId: context?.userId || 'cli',
          sessionId: context?.sessionId || 'cli',
          workspaceHint: null,
          commandText: null,
          headless: false,
          approvalMode: null,
        },
        writer,
        // Bridged commands execute headlessly from the universal registry.
        // Runtime-hosted handlers stay reachable through the zavorth CLI
        // entry; asking for the runtime here fails loud, never silent.
        resolveRuntime: async () => {
          throw new Error(
            `Command '${command.id}' requested the CLI runtime through the universal registry; bridged commands execute headlessly. Use the zavorth CLI entry for runtime-hosted execution.`,
          );
        },
      });
      if (!result) {
        return {
          success: false,
          message: `Command '${command.id}' did not handle the request.`,
          error: 'NOT_HANDLED',
        };
      }
      return {
        success: result.ok,
        message: result.ok ? 'Command completed.' : (result.error || 'Command failed.'),
        formattedOutput: lines.length > 0 ? lines.join('\n') : undefined,
        error: result.error ?? undefined,
      };
    },
  };
}

let bridged = false;

/**
 * Registers every CLI command into the target universal registry (defaults
 * to the global singleton). Idempotent for the singleton; a fresh registry
 * can be bridged independently for tests. Returns the number of commands
 * registered.
 */
export function registerCliCommandsInUniversalRegistry(
  target: UniversalCommandRegistry = globalCommandRegistry,
): Promise<number> {
  if (target === globalCommandRegistry && bridged) {
    return 0;
  }
  loadLazyCommandRegistry();
  if (!LazyCommandRegistry) {
    return 0; // CLI registry not available in this deployment
  }
  let registered = 0;
  for (const schema of LazyCommandRegistry.getInstance().exportSchema()) {
    const descriptor = toUniversalDescriptor(schema, target);
    if (!descriptor) continue;
    target.register(descriptor);
    registered += 1;
  }
  if (target === globalCommandRegistry) {
    bridged = true;
  }
  return registered;
}

/** Test hook: allows re-bridging the singleton after a registry clear. */
export function resetCliCommandBridgeForTests(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetCliCommandBridgeForTests is only allowed in test environment');
  }
  bridged = false;
}
