import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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
import {
  CODE_MODE_REPEAT_THRESHOLDS,
  type CodeModeRepeatThreshold,
  type CodeModeRepeatVerdict,
  type CodeModeSpillResult,
  type ICodeModeSecurityGuard,
  type ICodeModeSpillStore,
} from '../../shared/ports/executionPorts.js';
import { PtcRpcWorkerRuntime } from './PtcRpcWorkerRuntime.js';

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

const DEFAULT_SPILL_MAX_BYTES = 32 * 1024;
const DEFAULT_SPILL_MAX_LINES = 400;
const DEFAULT_SPILL_PREVIEW_LINES = 40;
const MAX_SANDBOX_LOG_ENTRIES = 500;
const MAX_SANDBOX_LOG_CHARS = 4096;
const PROTOTYPE_HAZARD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface CodeModeSpillMetadata extends CodeModeSpillResult {
  toolName: string;
}

export interface CodeModeProxyPipelineOptions {
  readonly securityGuard?: ICodeModeSecurityGuard;
  readonly repeatDetector?: CodeModeRepeatLoopDetector;
  readonly spillStore?: ICodeModeSpillStore;
  readonly maxOutputBytes?: number;
  readonly maxOutputLines?: number;
  readonly deadlineAtMs?: number;
  readonly onRepeatVerdict?: (verdict: CodeModeRepeatVerdict) => void;
  readonly onToolExecuted?: (toolName: string) => void;
  readonly onOutputSpilled?: (spill: CodeModeSpillMetadata) => void;
  readonly onEscalate?: (
    verdict: CodeModeRepeatVerdict,
    toolName: string,
    args: unknown,
  ) => Promise<{ allowed: boolean; reason?: string } | void> | { allowed: boolean; reason?: string } | void;
}

/**
 * Recursively canonicalizes JSON-compatible values by sorting object keys
 * lexicographically so equivalent tool arguments hash identically.
 */
export function canonicalizeJsonValue(
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    return value.map((item) => canonicalizeJsonValue(item, seen));
  }
  if (typeof value === 'object') {
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    const out: Record<string, unknown> = {};
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry !== undefined && typeof entry !== 'function' && typeof entry !== 'symbol') {
        out[key] = canonicalizeJsonValue(entry, seen);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Computes a deterministic SHA-256 canonical hash over tool name and key-sorted arguments.
 */
export function computeCanonicalToolCallHash(toolName: string, args: unknown): string {
  const canonicalPayload = JSON.stringify({
    tool: toolName.trim(),
    args: canonicalizeJsonValue(args),
  });
  return createHash('sha256').update(canonicalPayload).digest('hex');
}

/**
 * Tracks repeated canonical tool sub-calls across [3, 5, 8] thresholds:
 * 3 -> warn, 5 -> escalate, 8 -> hard circuit block.
 */
export class CodeModeRepeatLoopDetector {
  private readonly thresholds: readonly [number, number, number];
  private readonly counts = new Map<string, number>();

  constructor(thresholds: readonly [number, number, number] = CODE_MODE_REPEAT_THRESHOLDS) {
    this.thresholds = thresholds;
  }

  public recordInvocation(toolName: string, args: unknown): CodeModeRepeatVerdict {
    const hash = computeCanonicalToolCallHash(toolName, args);
    const nextCount = (this.counts.get(hash) ?? 0) + 1;
    this.counts.set(hash, nextCount);

    const [warnAt, escalateAt, blockAt] = this.thresholds;
    if (nextCount >= blockAt) {
      return {
        hash,
        count: nextCount,
        thresholdHit: blockAt as CodeModeRepeatThreshold,
        action: 'block',
        reason: `Tool '${toolName}' repeated ${nextCount} times with identical canonical arguments (hard block at ${blockAt}).`,
      };
    }
    if (nextCount >= escalateAt) {
      return {
        hash,
        count: nextCount,
        thresholdHit: escalateAt as CodeModeRepeatThreshold,
        action: 'escalate',
        reason: `Tool '${toolName}' repeated ${nextCount} times with identical canonical arguments (escalation threshold ${escalateAt}).`,
      };
    }
    if (nextCount >= warnAt) {
      return {
        hash,
        count: nextCount,
        thresholdHit: warnAt as CodeModeRepeatThreshold,
        action: 'warn',
        reason: `Tool '${toolName}' repeated ${nextCount} times with identical canonical arguments (warning threshold ${warnAt}).`,
      };
    }
    return {
      hash,
      count: nextCount,
      thresholdHit: null,
      action: 'allow',
    };
  }

  public getCount(toolName: string, args: unknown): number {
    return this.counts.get(computeCanonicalToolCallHash(toolName, args)) ?? 0;
  }
}

const STANDARD_OBJECT_PROTO_KEYS = new Set(Object.getOwnPropertyNames(Object.prototype));

function hasCustomPrototypeProperties(proto: object): boolean {
  if (proto === Object.prototype) {
    return false;
  }
  const ctorName = (proto as { constructor?: { name?: string } }).constructor?.name;
  if (ctorName && ctorName !== 'Object') {
    return true;
  }
  return Object.getOwnPropertyNames(proto).some((key) => !STANDARD_OBJECT_PROTO_KEYS.has(key));
}

function hasPrototypeHazard(value: unknown, seen: WeakSet<object> = new WeakSet()): boolean {
  if (!value || typeof value !== 'object') {
    return false;
  }
  if (seen.has(value)) {
    return false;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.some((item) => hasPrototypeHazard(item, seen));
  }
  const proto = Object.getPrototypeOf(value) as object | null;
  if (proto !== null && !(value instanceof Date) && !(value instanceof RegExp)) {
    if (hasCustomPrototypeProperties(proto)) {
      return true;
    }
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (PROTOTYPE_HAZARD_KEYS.has(key)) {
      return true;
    }
    const nested = (value as Record<string, unknown>)[key];
    if (hasPrototypeHazard(nested, seen)) {
      return true;
    }
  }
  return false;
}

class TempFileCodeModeSpillStore implements ICodeModeSpillStore {
  private readonly directory: string;

  constructor(directory = path.join(os.tmpdir(), 'zavorth-codemode-spill')) {
    this.directory = directory;
  }

  public async writeSpill(input: {
    toolName: string;
    payloadText: string;
    totalBytes: number;
    totalLines: number;
  }): Promise<string> {
    await fs.mkdir(this.directory, { recursive: true });
    const digest = createHash('sha256').update(input.payloadText).digest('hex').slice(0, 12);
    const safeToolName = input.toolName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(this.directory, `${Date.now()}-${safeToolName}-${digest}.log`);
    await fs.writeFile(filePath, input.payloadText, 'utf8');
    return filePath;
  }
}

async function applyOutputSpillIfOversized(
  toolName: string,
  output: unknown,
  options: CodeModeProxyPipelineOptions,
): Promise<unknown> {
  if (output === null || output === undefined) {
    return output;
  }
  const isStringOutput = typeof output === 'string';
  const serialized = isStringOutput ? output : JSON.stringify(output, null, 2);
  if (typeof serialized !== 'string') {
    return output;
  }

  const maxBytes = options.maxOutputBytes ?? DEFAULT_SPILL_MAX_BYTES;
  const maxLines = options.maxOutputLines ?? DEFAULT_SPILL_MAX_LINES;
  const totalBytes = Buffer.byteLength(serialized, 'utf8');
  const lines = serialized.split('\n');
  const totalLines = lines.length;

  if (totalBytes <= maxBytes && totalLines <= maxLines) {
    return output;
  }

  const spillStore = options.spillStore ?? new TempFileCodeModeSpillStore();
  const spillPath = await spillStore.writeSpill({
    toolName,
    payloadText: serialized,
    totalBytes,
    totalLines,
  });

  const previewLines = lines.slice(0, DEFAULT_SPILL_PREVIEW_LINES).join('\n');
  const preview =
    previewLines.length > 2048 ? `${previewLines.slice(0, 2048)}...` : previewLines;

  options.onOutputSpilled?.({
    toolName,
    spilled: true,
    preview,
    totalBytes,
    totalLines,
    spillPath,
  });

  if (isStringOutput) {
    return `${preview}\n\n[Output truncated (${totalBytes} bytes, ${totalLines} lines); full output spilled to: ${spillPath}]`;
  }

  return {
    spilled: true,
    preview,
    totalBytes,
    totalLines,
    spillPath,
  };
}

function createMulberry32Prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createDeterministicDateConstructor(fixedNowMs: number): DateConstructor {
  const RealDate = Date;
  class DeterministicDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        super(fixedNowMs);
      } else {
        super(...(args as [string | number | Date]));
      }
    }
    public static override now(): number {
      return fixedNowMs;
    }
  }
  return DeterministicDate as unknown as DateConstructor;
}

export function createGovernedToolProxy(
  registry: ToolRegistryPort,
  allowedTools: Set<string>,
  leaseGate: IApprovalLeaseGate = new GovernedApprovalLeaseGate(),
  pipelineOptions: CodeModeProxyPipelineOptions = {},
): Record<string, (args: unknown) => Promise<unknown>> {
  const repeatDetector = pipelineOptions.repeatDetector ?? new CodeModeRepeatLoopDetector();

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
        if (pipelineOptions.deadlineAtMs && Date.now() > pipelineOptions.deadlineAtMs) {
          throw new Error(`Code-mode execution deadline exceeded before invoking '${prop}'`);
        }

        const tool = registry.getTool(prop);
        if (!tool) {
          throw new Error(`Tool '${prop}' not found`);
        }

        if (hasPrototypeHazard(args)) {
          throw new Error(`Security guard blocked tool '${prop}': prototype hazard key rejected.`);
        }
        const validatedArgs = tool.schema.parse(args);
        if (hasPrototypeHazard(validatedArgs)) {
          throw new Error(`Security guard blocked tool '${prop}': prototype hazard key rejected.`);
        }

        const repeatVerdict = repeatDetector.recordInvocation(prop, validatedArgs);
        pipelineOptions.onRepeatVerdict?.(repeatVerdict);

        if (repeatVerdict.action === 'block') {
          throw new Error(repeatVerdict.reason ?? `Repeat-loop blocked for tool '${prop}'.`);
        }
        if (repeatVerdict.action === 'escalate' && pipelineOptions.onEscalate) {
          const escalation = await pipelineOptions.onEscalate(repeatVerdict, prop, validatedArgs);
          if (escalation && !escalation.allowed) {
            throw new Error(
              escalation.reason ?? `Escalation rejected repeated tool call '${prop}'.`,
            );
          }
        }

        await leaseGate.assertLeaseValid(prop, validatedArgs);

        if (pipelineOptions.securityGuard) {
          const normalizedArgs =
            validatedArgs && typeof validatedArgs === 'object' && !Array.isArray(validatedArgs)
              ? (validatedArgs as Record<string, unknown>)
              : {};
          const verdict = await pipelineOptions.securityGuard.evaluateToolCall({
            toolName: prop,
            args: normalizedArgs,
            canonicalHash: repeatVerdict.hash,
            count: repeatVerdict.count,
          });
          if (!verdict.allowed) {
            throw new Error(
              `Security guard blocked tool '${prop}': ${verdict.reason ?? 'policy denied'}`,
            );
          }
        }

        const rawResult = await tool.execute(validatedArgs);
        pipelineOptions.onToolExecuted?.(prop);
        return applyOutputSpillIfOversized(prop, rawResult, pipelineOptions);
      };
    },
    has: (_target: object, prop: string | symbol) => {
      return typeof prop === 'string' && allowedTools.has(prop);
    },
  });
}

export interface CodeModeDeterministicConfig {
  readonly seed?: number;
  readonly fixedNowMs?: number;
}

export interface CodeModeExecutionInput {
  readonly script: string;
  readonly timeoutMs?: number;
  readonly toolRegistry?: ToolRegistry | ToolRegistryPort;
  readonly contextVariables?: Record<string, unknown>;
  readonly allowedTools?: Set<string> | readonly string[];
  readonly leaseGate?: IApprovalLeaseGate;
  readonly securityGuard?: ICodeModeSecurityGuard;
  readonly spillStore?: ICodeModeSpillStore;
  readonly maxOutputBytes?: number;
  readonly maxOutputLines?: number;
  readonly repeatThresholds?: readonly [number, number, number];
  readonly deterministic?: CodeModeDeterministicConfig;
  readonly onRepeatVerdict?: (verdict: CodeModeRepeatVerdict) => void;
  readonly onEscalate?: CodeModeProxyPipelineOptions['onEscalate'];
  /** Execution isolation mode: in-process `vm` (default) or isolated `worker` RPC thread. */
  readonly isolation?: 'vm' | 'worker';
}

export interface CodeModeExecutionResult {
  readonly success: boolean;
  readonly returnValue: unknown;
  readonly logs: readonly string[];
  readonly executedToolCallsCount: number;
  readonly executionTimeMs: number;
  readonly error?: string;
  readonly repeatVerdicts?: readonly CodeModeRepeatVerdict[];
  readonly spilledOutputs?: readonly CodeModeSpillMetadata[];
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
    if (input.isolation === 'worker') {
      return this.executeScriptIsolated(input);
    }
    const startTime = Date.now();
    const logs: string[] = [];
    let executedToolCallsCount = 0;

    const registryPort: ToolRegistryPort = input.toolRegistry
      ? resolveRegistryPort(input.toolRegistry)
      : this.defaultToolRegistry;

    const timeoutMs = input.timeoutMs || 15000;
    const leaseGate = input.leaseGate ?? new GovernedApprovalLeaseGate();
    const repeatDetector = new CodeModeRepeatLoopDetector(
      input.repeatThresholds ?? CODE_MODE_REPEAT_THRESHOLDS,
    );
    const repeatVerdicts: CodeModeRepeatVerdict[] = [];
    const spilledOutputs: CodeModeSpillMetadata[] = [];

    const appendBoundedLog = (line: string): void => {
      if (logs.length >= MAX_SANDBOX_LOG_ENTRIES) {
        return;
      }
      const bounded =
        line.length > MAX_SANDBOX_LOG_CHARS
          ? `${line.slice(0, MAX_SANDBOX_LOG_CHARS)}...[truncated]`
          : line;
      logs.push(bounded);
    };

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

    const governedProxy = createGovernedToolProxy(registryPort, allowedToolsSet, leaseGate, {
      securityGuard: input.securityGuard,
      repeatDetector,
      spillStore: input.spillStore,
      maxOutputBytes: input.maxOutputBytes,
      maxOutputLines: input.maxOutputLines,
      deadlineAtMs: startTime + timeoutMs,
      onRepeatVerdict: (verdict) => {
        if (verdict.action !== 'allow') {
          repeatVerdicts.push(verdict);
          appendBoundedLog(
            `[LOOP:${verdict.action.toUpperCase()}:${verdict.thresholdHit}] ${verdict.reason ?? verdict.hash}`,
          );
        }
        input.onRepeatVerdict?.(verdict);
      },
      onEscalate: input.onEscalate,
      onToolExecuted: () => {
        executedToolCallsCount += 1;
      },
      onOutputSpilled: (spill) => {
        spilledOutputs.push(spill);
      },
    });

    const invokeCanonicalTool = async (
      toolName: string,
      params: unknown = {},
    ): Promise<unknown> => {
      const toolFn = governedProxy[toolName];
      if (typeof toolFn !== 'function') {
        throw new Error(`Tool '${toolName}' is not available.`);
      }
      return await toolFn(params);
    };

    const toolsBridge = new Proxy(governedProxy, {
      get: (_target: Record<string, (args: unknown) => Promise<unknown>>, prop: string | symbol) => {
        if (typeof prop !== 'string') {
          return undefined;
        }
        if (prop === 'then') {
          return undefined;
        }
        if (prop === 'call') {
          return async (toolName: string, params: Record<string, unknown> = {}): Promise<unknown> => {
            return invokeCanonicalTool(toolName, params);
          };
        }
        if (prop === 'readFile') {
          return async (filePath: string): Promise<unknown> => {
            return invokeCanonicalTool('read_file', { path: filePath });
          };
        }
        if (prop === 'writeFile') {
          return async (filePath: string, content: string): Promise<unknown> => {
            return invokeCanonicalTool('create_file', { path: filePath, content });
          };
        }
        if (prop === 'listDirectory') {
          return async (dirPath = '.'): Promise<unknown> => {
            return invokeCanonicalTool('list_directory', { path: dirPath });
          };
        }
        if (prop === 'grep') {
          return async (query: string, searchPath = '.'): Promise<unknown> => {
            return invokeCanonicalTool('deep_search', { query, path: searchPath });
          };
        }

        return async (args: unknown): Promise<unknown> => {
          return invokeCanonicalTool(prop, args);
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

    const sandboxMath =
      input.deterministic?.seed !== undefined
        ? Object.freeze({
            ...Math,
            random: createMulberry32Prng(input.deterministic.seed),
          })
        : Math;
    const sandboxDate =
      input.deterministic?.fixedNowMs !== undefined
        ? createDeterministicDateConstructor(input.deterministic.fixedNowMs)
        : Date;

    const sandbox = {
      tools: toolsBridge,
      console: Object.freeze({
        log: (...args: unknown[]) => {
          appendBoundedLog(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
        },
        warn: (...args: unknown[]) => {
          appendBoundedLog(`[WARN] ${args.map((a) => String(a)).join(' ')}`);
        },
        error: (...args: unknown[]) => {
          appendBoundedLog(`[ERROR] ${args.map((a) => String(a)).join(' ')}`);
        },
      }),
      JSON,
      Math: sandboxMath,
      Date: sandboxDate,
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
    new vm.Script('delete globalThis.WeakRef; delete globalThis.FinalizationRegistry;').runInContext(
      context,
    );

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
        ...(repeatVerdicts.length > 0 ? { repeatVerdicts } : {}),
        ...(spilledOutputs.length > 0 ? { spilledOutputs } : {}),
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
        ...(repeatVerdicts.length > 0 ? { repeatVerdicts } : {}),
        ...(spilledOutputs.length > 0 ? { spilledOutputs } : {}),
      };
    }
  }

  /**
   * Executes a code-mode script inside an isolated `node:worker_threads` PTC worker
   * communicating with the host `ToolRegistryPort` over an authenticated RPC bridge.
   */
  public async executeScriptIsolated(input: CodeModeExecutionInput): Promise<CodeModeExecutionResult> {
    const startTime = Date.now();
    const registryPort: ToolRegistryPort = input.toolRegistry
      ? resolveRegistryPort(input.toolRegistry)
      : this.defaultToolRegistry;
    const allowedSet = input.allowedTools ? new Set(input.allowedTools) : null;
    let executedToolCallsCount = 0;
    const runtime = new PtcRpcWorkerRuntime({
      toolCaller: {
        callTool: async (toolName, args) => {
          if (allowedSet && !allowedSet.has(toolName)) {
            throw new Error(`Tool "${toolName}" is not permitted in this sandbox.`);
          }
          const entry = registryPort.getTool(toolName);
          if (!entry) {
            throw new Error(`Unknown tool "${toolName}".`);
          }
          executedToolCallsCount += 1;
          return entry.execute(args);
        },
      },
    });
    try {
      const result = await runtime.executeCode(input.script, input.timeoutMs ?? 15000);
      return {
        success: result.ok,
        returnValue: result.output,
        logs: [...result.logs],
        executedToolCallsCount,
        executionTimeMs: Date.now() - startTime,
        ...(result.error ? { error: result.error } : {}),
      };
    } finally {
      await runtime.dispose();
    }
  }
}
