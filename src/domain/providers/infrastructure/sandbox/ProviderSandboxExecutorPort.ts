/**
 * The executor port of a provider plugin.
 *
 * An executor is the "mind" that runs the plugin: a child process today, a
 * container tomorrow, a microvm, a private runtime, an enterprise one. The
 * provider domain knows only this port, so the runtime can be replaced
 * without touching the protocol, the session or the domain.
 *
 * The executor owns two things the session must not care about: how the
 * plugin process is started, and what isolation that start actually provides.
 */

import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';

/** What the session needs from the process the executor started. */
export type ProviderSandboxProcess = {
  stdin: NodeJS.WritableStream | null;
  stdout: NodeJS.ReadableStream | null;
  stderr: NodeJS.ReadableStream | null;
  /** Terminates the plugin process (and whatever it started). */
  kill(): void;
  /** Notifies the session when the process ends. */
  onExit(listener: (code: number | null) => void): void;
};

export type ProviderSandboxSpawnRequest = {
  /** The plugin entrypoint on the host filesystem. */
  pluginPath: string;
  /** The plugin directory on the host filesystem. */
  pluginDir: string;
  /** The endpoint the plugin calls, when the executor needs it (the network scope). */
  baseUrl?: string | null;
  /** The environment handed to the plugin process. Never the whole host env. */
  env: NodeJS.ProcessEnv;
};

export interface ProviderSandboxExecutor {
  /** The identity of the executor, recorded in the receipt. */
  readonly id: string;
  /** The isolation this executor actually provides. */
  readonly isolation: ExecutionIsolationRequirement;
  /** Whether the executor can run right now. */
  isAvailable(): Promise<boolean>;
  /** Starts the plugin and returns the handles the protocol session needs. */
  spawn(request: ProviderSandboxSpawnRequest): Promise<ProviderSandboxProcess>;
}
