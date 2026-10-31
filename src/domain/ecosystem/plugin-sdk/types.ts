/**
 * Zavorth Plugin SDK - Core Contracts and Runtime Context Types.
 * Strictly typed (Zero any) and EN-First.
 */

import type { BaseTool } from '../tools/BaseTool.js';
import type { MiddlewareHandler } from '../../../contracts/middleware/ZavorthMiddlewareChainContract.js';
import type { PluginManifest, PluginPermission } from './manifest.js';
import type { PluginSandboxExecResult } from './sandbox.js';
import type { ILlmProvider } from '../../providers/domain/ports/ILanguageModelProvider.js';
import type { ProviderPlugin, ProviderPluginMetadata } from '../../providers/infrastructure/plugin/ProviderPluginSeam.js';

export interface PluginLogger {
  debug(message: string, ...args: unknown[]): void;
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
}

export interface PluginStorage {
  get<T = unknown>(key: string): Promise<T | null>;
  set<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  clear(): Promise<void>;
  listKeys(): Promise<string[]>;
}

export interface PluginEventBus {
  on(event: string, handler: (payload: unknown) => void | Promise<void>): () => void;
  emit(event: string, payload: unknown): void;
}

export interface PluginLifecycleHooks {
  onBeforeExecute?(context: { toolName: string; args: Record<string, unknown> }): Promise<void | boolean>;
  onAfterExecute?(context: { toolName: string; result: string; durationMs: number }): Promise<void>;
  onTurnStart?(context: { sessionId: string; prompt: string }): Promise<void>;
  onTurnEnd?(context: { sessionId: string; output: string }): Promise<void>;
  onTransformPrompt?(prompt: string, context?: { sessionId?: string }): Promise<string> | string;
  onTransformToolResult?(result: string, context?: { toolName?: string }): Promise<string> | string;
}

export interface PluginFileSystemGuard {
  readFile(target: string, encoding?: BufferEncoding): Promise<string>;
  writeFile(target: string, content: string | Uint8Array): Promise<void>;
}

export type PluginExecOptions = { timeoutMs?: number };

export interface PluginContext {
  pluginId: string;
  manifest: PluginManifest;
  logger: PluginLogger;
  storage: PluginStorage;
  events: PluginEventBus;
  config: Record<string, unknown>;
  registerTool(tool: BaseTool): () => void;
  unregisterTool(toolName: string): boolean;
  registerHook(hooks: PluginLifecycleHooks): () => void;
  hasPermission(permission: PluginPermission): boolean;
  fetch(url: string, init?: RequestInit): Promise<Response>;
  /** Guarded filesystem (filesystem.read/write), confined to the plugin root. */
  fs: PluginFileSystemGuard;
  /** Guarded process spawn (shell.exec), shell-free argv execution. */
  exec(command: string, argv?: string[], options?: PluginExecOptions): Promise<PluginSandboxExecResult>;
  /** Cooperative websocket check (network.websocket + egress policy). */
  assertWebSocket(url: string): Promise<void>;
  /**
   * Registers an interceptor on the governed middleware chain. The tier is
   * pinned to `'plugin'` — a plugin can never escalate itself into the
   * security, admin, or core tiers, and no tier parameter is accepted.
   */
  registerMiddleware(input: { handlerName: string; handler: MiddlewareHandler }): void;
  /**
   * Registers an LLM provider exposed by this plugin.
   * Can be an ILlmProvider instance or a full ProviderPlugin with metadata.
   */
  registerProvider(provider: ProviderPlugin | ILlmProvider, metadata?: Partial<ProviderPluginMetadata>): () => void;
}

export interface ZavorthPlugin {
  readonly id: string;
  readonly manifest: PluginManifest;
  initialize(context: PluginContext): Promise<void> | void;
  shutdown?(): Promise<void> | void;
}
