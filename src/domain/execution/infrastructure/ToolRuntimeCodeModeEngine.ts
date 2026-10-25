import * as vm from 'node:vm';
import { z } from 'zod';
import { ToolRegistry } from '../../../domain/ecosystem/tools/ToolRegistry.js';
import { BaseTool } from '../../../domain/ecosystem/tools/BaseTool.js';
import type { IGrantVaultStore } from '../../../contracts/approval/GrantVaultContract.js';
import { GrantVaultSqliteStore } from '../../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import {
  type UnifiedApprovalHarnessService,
  getUnifiedApprovalHarness,
  matchesNamespacePattern,
} from '../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';

export interface ToolManifestEntry<TInput = unknown, TOutput = unknown> {
  readonly name: string;
  readonly description: string;
  readonly schema: z.ZodType<TInput>;
  execute(args: TInput): Promise<TOutput>;
}

export interface ToolRegistryPort {
  getTool(name: string): ToolManifestEntry | undefined;
  listTools?(): readonly ToolManifestEntry[];
}

export interface IApprovalLeaseGate {
  assertLeaseValid(toolName: string, args: unknown): Promise<void>;
}

export interface GovernedApprovalLeaseGateOptions {
  readonly grantStore?: IGrantVaultStore;
  readonly harness?: UnifiedApprovalHarnessService;
  readonly subjectId?: string;
  readonly workspaceId?: string;
  readonly sessionId?: string;
  readonly requireExplicitGrantOrLease?: boolean;
  readonly now?: () => Date;
}

export class GovernedApprovalLeaseGate implements IApprovalLeaseGate {
  private readonly options: GovernedApprovalLeaseGateOptions;

  constructor(options: GovernedApprovalLeaseGateOptions = {}) {
    this.options = options;
  }

  public async assertLeaseValid(toolName: string, _args: unknown): Promise<void> {
    const normalizedTool = String(toolName || '').trim();
    if (!normalizedTool) {
      throw new Error('Tool name is required for approval lease verification');
    }

    const store =
      this.options.grantStore ??
      this.options.harness?.getGrantStore() ??
      GrantVaultSqliteStore.getDefaultStore();
    const harness = this.options.harness ?? getUnifiedApprovalHarness();
    const nowIso = (this.options.now ? this.options.now() : new Date()).toISOString();

    const activeGrant =
      harness.findActiveGrant(normalizedTool, this.options.sessionId) ??
      store.findActiveGrant({
        actionName: normalizedTool,
        sessionId: this.options.sessionId,
        nowIso,
      });

    if (activeGrant) {
      return;
    }

    const matchingLeases = store.findLeasesForTool(normalizedTool);
    const activeLease = matchingLeases.find(
      (lease) => !lease.revokedAt && (!lease.expiresAt || lease.expiresAt > nowIso),
    );
    if (activeLease) {
      return;
    }

    const allGrantsForTool = store
      .listAllGrants()
      .filter(
        (grant) =>
          grant.actionName.toLowerCase() === normalizedTool.toLowerCase() ||
          matchesNamespacePattern(grant.namespace, normalizedTool),
      );

    if (matchingLeases.length > 0 || allGrantsForTool.length > 0) {
      throw new Error(`Approval lease or grant for tool '${normalizedTool}' is expired or revoked`);
    }

    if (this.options.requireExplicitGrantOrLease) {
      throw new Error(`No active approval lease or standing grant found for tool '${normalizedTool}'`);
    }
  }
}

export function adaptToolRegistryToPort(registry: ToolRegistry): ToolRegistryPort {
  return {
    getTool: (name: string): ToolManifestEntry | undefined => {
      const tool = registry.getTool(name);
      if (!tool) {
        return undefined;
      }
      return adaptBaseToolToManifestEntry(tool);
    },
    listTools: (): readonly ToolManifestEntry[] => {
      return registry.getAllTools().map((tool) => adaptBaseToolToManifestEntry(tool));
    },
  };
}

function adaptBaseToolToManifestEntry(tool: BaseTool): ToolManifestEntry<Record<string, unknown>, unknown> {
  return {
    name: tool.name,
    description: tool.description,
    schema: z.preprocess(
      (val) => (typeof val === 'object' && val !== null ? val : {}),
      z.record(z.string(), z.unknown()),
    ),
    execute: async (args: Record<string, unknown>): Promise<unknown> => {
      const rawResult = await tool.execute(args);
      try {
        return JSON.parse(rawResult);
      } catch {
        return rawResult;
      }
    },
  };
}

export function createGovernedToolProxy(
  registry: ToolRegistryPort,
  allowedTools: Set<string>,
  leaseGate: IApprovalLeaseGate = new GovernedApprovalLeaseGate(),
): Record<string, (args: unknown) => Promise<unknown>> {
  return new Proxy({}, {
    get: (_target: object, prop: string | symbol) => {
      if (typeof prop !== 'string') {
        return undefined;
      }
      if (prop === 'then') {
        return undefined;
      }
      if (!allowedTools.has(prop)) {
        throw new Error(`Tool '${prop}' is not allowed for this persona`);
      }
      return async (args: unknown): Promise<unknown> => {
        const tool = registry.getTool(prop);
        if (!tool) {
          throw new Error(`Tool '${prop}' not found`);
        }
        const validatedArgs = tool.schema.parse(args);
        await leaseGate.assertLeaseValid(prop, validatedArgs);
        return await tool.execute(validatedArgs);
      };
    },
    has: (_target: object, prop: string | symbol) => {
      return typeof prop === 'string' && allowedTools.has(prop);
    },
  });
}

export interface CodeModeExecutionInput {
  readonly script: string;
  readonly timeoutMs?: number;
  readonly toolRegistry?: ToolRegistry | ToolRegistryPort;
  readonly contextVariables?: Record<string, unknown>;
  readonly allowedTools?: Set<string> | readonly string[];
  readonly leaseGate?: IApprovalLeaseGate;
}

export interface CodeModeExecutionResult {
  readonly success: boolean;
  readonly returnValue: unknown;
  readonly logs: readonly string[];
  readonly executedToolCallsCount: number;
  readonly executionTimeMs: number;
  readonly error?: string;
}

function isToolRegistryInstance(target: unknown): target is ToolRegistry {
  return (
    typeof target === 'object' &&
    target !== null &&
    'getAllTools' in target &&
    typeof (target as ToolRegistry).getAllTools === 'function'
  );
}

function resolveRegistryPort(target?: ToolRegistry | ToolRegistryPort): ToolRegistryPort {
  if (!target) {
    return adaptToolRegistryToPort(new ToolRegistry());
  }
  if (isToolRegistryInstance(target)) {
    return adaptToolRegistryToPort(target);
  }
  return target;
}

export class ToolRuntimeCodeModeEngine {
  private readonly defaultToolRegistry: ToolRegistryPort;

  constructor(toolRegistry: ToolRegistry | ToolRegistryPort = new ToolRegistry()) {
    this.defaultToolRegistry = resolveRegistryPort(toolRegistry);
  }

  public async executeScript(input: CodeModeExecutionInput): Promise<CodeModeExecutionResult> {
    const startTime = Date.now();
    const logs: string[] = [];
    let executedToolCallsCount = 0;

    const registryPort: ToolRegistryPort = input.toolRegistry
      ? resolveRegistryPort(input.toolRegistry)
      : this.defaultToolRegistry;

    const timeoutMs = input.timeoutMs || 15000;
    const leaseGate = input.leaseGate ?? new GovernedApprovalLeaseGate();

    let allowedToolsSet: Set<string>;
    if (input.allowedTools) {
      allowedToolsSet = input.allowedTools instanceof Set
        ? input.allowedTools
        : new Set(input.allowedTools);
    } else if (typeof registryPort.listTools === 'function') {
      allowedToolsSet = new Set(registryPort.listTools().map((t) => t.name));
    } else {
      allowedToolsSet = new Proxy(new Set<string>(), {
        get: (target, prop) => {
          if (prop === 'has') {
            return (toolName: string): boolean => {
              return registryPort.getTool(toolName) !== undefined;
            };
          }
          return Reflect.get(target, prop);
        },
      });
    }

    const governedProxy = createGovernedToolProxy(registryPort, allowedToolsSet, leaseGate);

    const toolsBridge = new Proxy(governedProxy, {
      get: (target: Record<string, (args: unknown) => Promise<unknown>>, prop: string | symbol) => {
        if (typeof prop !== 'string') {
          return undefined;
        }
        if (prop === 'then') {
          return undefined;
        }
        if (prop === 'call') {
          return async (toolName: string, params: Record<string, unknown> = {}): Promise<unknown> => {
            const tool = registryPort.getTool(toolName);
            if (!tool) {
              throw new Error(`Tool '${toolName}' is not registered in ToolRegistry.`);
            }
            executedToolCallsCount++;
            const toolFn = target[toolName];
            if (typeof toolFn === 'function') {
              return await toolFn(params);
            }
            throw new Error(`Tool '${toolName}' is not registered in ToolRegistry.`);
          };
        }
        if (prop === 'readFile') {
          return async (filePath: string): Promise<unknown> => {
            return (toolsBridge as { call(name: string, p: unknown): Promise<unknown> }).call('read_file', { path: filePath });
          };
        }
        if (prop === 'writeFile') {
          return async (filePath: string, content: string): Promise<unknown> => {
            return (toolsBridge as { call(name: string, p: unknown): Promise<unknown> }).call('create_file', { path: filePath, content });
          };
        }
        if (prop === 'listDirectory') {
          return async (dirPath = '.'): Promise<unknown> => {
            return (toolsBridge as { call(name: string, p: unknown): Promise<unknown> }).call('list_directory', { path: dirPath });
          };
        }
        if (prop === 'grep') {
          return async (query: string, searchPath = '.'): Promise<unknown> => {
            return (toolsBridge as { call(name: string, p: unknown): Promise<unknown> }).call('deep_search', { query, path: searchPath });
          };
        }

        return async (args: unknown): Promise<unknown> => {
          executedToolCallsCount++;
          const toolFn = target[prop];
          return await toolFn(args);
        };
      },
      has: (target: object, prop: string | symbol) => {
        if (typeof prop === 'string') {
          if (['call', 'readFile', 'writeFile', 'listDirectory', 'grep'].includes(prop)) {
            return true;
          }
        }
        return Reflect.has(target, prop);
      },
    });

    const sandbox = {
      tools: toolsBridge,
      console: {
        log: (...args: unknown[]) => {
          logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
        },
        warn: (...args: unknown[]) => {
          logs.push(`[WARN] ${args.map((a) => String(a)).join(' ')}`);
        },
        error: (...args: unknown[]) => {
          logs.push(`[ERROR] ${args.map((a) => String(a)).join(' ')}`);
        },
      },
      JSON,
      Math,
      Date,
      Array,
      Object,
      String,
      Number,
      Boolean,
      RegExp,
      Map,
      Set,
      Promise,
      ...(input.contextVariables || {}),
    };

    const context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
    });

    const wrappedScript = `(async () => {\n${input.script}\n})()`;

    try {
      const script = new vm.Script(wrappedScript, {
        filename: 'code_mode_runtime.js',
      });

      const promise = script.runInContext(context, {
        timeout: timeoutMs,
        displayErrors: true,
      });

      const returnValue = await promise;
      const executionTimeMs = Date.now() - startTime;

      return {
        success: true,
        returnValue,
        logs,
        executedToolCallsCount,
        executionTimeMs,
      };
    } catch (err: unknown) {
      const executionTimeMs = Date.now() - startTime;
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        returnValue: null,
        logs,
        executedToolCallsCount,
        executionTimeMs,
        error: message,
      };
    }
  }
}
