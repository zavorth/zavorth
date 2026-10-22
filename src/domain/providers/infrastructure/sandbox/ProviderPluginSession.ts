/**
 * The supervised provider plugin session.
 *
 * A session is one plugin process that serves the provider plugin protocol on
 * stdio. The parent writes request frames and reads response frames; the
 * plugin's code never enters the runtime process.
 *
 * The session is the platform's execution seam for the plugin: it builds the
 * `ExecutionRequest` that describes what the plugin may touch, it enforces the
 * call timeout, and it produces the `ExecutionResult` receipt when the session
 * ends.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { killChildProcess, spawnCommand } from '../../../../shared/runtime/core/CommandSpawn.js';
import type { ExecutionRequest, ExecutionResult } from '../../../../contracts/runtime/ExecutionContract.js';
import {
  encodeProviderPluginFrame,
  providerPluginResponseFrameSchema,
  splitProviderPluginLines,
  type ProviderPluginInitPayload,
  type ProviderPluginRequestFrame,
  type ProviderPluginResponseFrame,
} from '../../../../contracts/providers/ProviderPluginProtocolContract.js';
import { ProviderSandboxExecutionError } from './ProviderSandboxPort.js';
import { ProviderPluginFrameChannel } from './ProviderPluginFrameChannel.js';
import {
  buildProviderPluginExecutionRequest,
  buildProviderPluginExecutionResult,
  type ProviderPluginExecutionEnvelope,
} from './ProviderPluginExecutionEnvelope.js';

/** A typed failure of the supervised session, in the sandbox's vocabulary. */
export class ProviderPluginExecutionError extends ProviderSandboxExecutionError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = 'ProviderPluginExecutionError';
  }
}

export type ProviderPluginSessionOptions = {
  providerId: string;
  pluginPath: string;
  pluginDir: string;
  context: ProviderPluginInitPayload;
  /** The environment handed to the plugin process. Never the whole host env. */
  env: NodeJS.ProcessEnv;
  /** The isolation the plugin declared, recorded in the execution request. */
  isolation: ExecutionRequest['metadata']['isolation'];
  /** Default call timeout in milliseconds. */
  timeoutMs: number;
};

/**
 * The live sessions of this process.
 *
 * A plugin process must never outlive the runtime that started it: the
 * registry lets the process teardown terminate every session it still owns.
 */
const liveSessions = new Set<ProviderPluginSession>();

process.once('exit', () => {
  for (const session of Array.from(liveSessions)) {
    session.close();
  }
});

/**
 * Resolves the plugin host entry point.
 *
 * The compiled host ships with the application; a source checkout runs the
 * TypeScript host through tsx. When neither is available the session fails
 * loudly: running the plugin in this process would give it the runtime's
 * authority, which is exactly what the session exists to prevent.
 */
export function resolvePluginHost(): { hostPath: string; execArgs: string[] } {
  const compiledHost = path.join(__dirname, 'ProviderPluginHostRunner.js');
  if (fs.existsSync(compiledHost)) {
    return { hostPath: compiledHost, execArgs: [] };
  }
  const sourceHost = path.join(__dirname, 'ProviderPluginHostRunner.ts');
  if (fs.existsSync(sourceHost)) {
    // tsx in its CommonJS mode: the workspace compiles to CommonJS, and the
    // ESM loader cannot read the named exports of a CommonJS module.
    return { hostPath: sourceHost, execArgs: ['--import', 'tsx'] };
  }
  throw new Error(
    'The provider plugin host is missing. Build the application or install tsx to run a plugin in an isolated process.',
  );
}

export class ProviderPluginSession {
  private readonly child: ChildProcess;
  private readonly envelope: ProviderPluginExecutionEnvelope;
  private readonly context: ProviderPluginInitPayload;
  private readonly env: NodeJS.ProcessEnv;
  private readonly timeoutMs: number;
  private readonly channels = new Map<string, ProviderPluginFrameChannel>();
  private readonly startedAt: string;
  private readonly startTimestamp: number;
  private stdoutRest = '';
  private stderr = '';
  private closed = false;
  private exitCode: number | null = null;
  private failure: ProviderSandboxExecutionError | null = null;

  private constructor(child: ChildProcess, options: ProviderPluginSessionOptions) {
    this.child = child;
    this.context = options.context;
    this.env = options.env;
    this.timeoutMs = options.timeoutMs;
    this.envelope = {
      providerId: options.providerId,
      pluginPath: options.pluginPath,
      pluginDir: options.pluginDir,
      isolation: options.isolation,
      timeoutMs: options.timeoutMs,
    };
    this.startedAt = new Date().toISOString();
    this.startTimestamp = Date.now();
    this.attachStreams();
    liveSessions.add(this);
  }

  public static async start(options: ProviderPluginSessionOptions): Promise<ProviderPluginSession> {
    const host = resolvePluginHost();
    const child = spawnCommand(
      process.execPath,
      [...host.execArgs, host.hostPath, options.pluginPath],
      {
        env: options.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    const session = new ProviderPluginSession(child, options);

    const started = await session.initialize();
    if (!started) {
      session.close();
      throw session.failure
        ?? new ProviderPluginExecutionError(
          'session_start_failed',
          `The provider plugin "${options.providerId}" did not start.`,
        );
    }
    return session;
  }

  /** Whether the session can still serve a call. */
  public get isUsable(): boolean {
    return !this.closed && !this.failure;
  }

  /** Sends a request frame and waits for the first response frame. */
  public async request(frame: ProviderPluginRequestFrame): Promise<ProviderPluginResponseFrame> {
    const channel = this.openChannel(frame.id);
    const timer = this.startCallTimer(channel);
    try {
      this.write(frame);
      const response = await channel.next();
      if (response.type === 'error') {
        throw new ProviderPluginExecutionError(response.payload.code, response.payload.message);
      }
      return response;
    } finally {
      clearTimeout(timer);
      this.channels.delete(frame.id);
    }
  }

  /** Sends a request frame and yields the response frames as they arrive. */
  public async *stream(
    frame: ProviderPluginRequestFrame,
  ): AsyncGenerator<ProviderPluginResponseFrame> {
    const channel = this.openChannel(frame.id);
    const timer = this.startCallTimer(channel);
    try {
      this.write(frame);
      while (true) {
        const response = await channel.next();
        if (response.type === 'error') {
          throw new ProviderPluginExecutionError(response.payload.code, response.payload.message);
        }
        if (response.type === 'chat.result') {
          return;
        }
        yield response;
      }
    } finally {
      clearTimeout(timer);
      this.channels.delete(frame.id);
    }
  }

  /** The execution request that describes what this session may touch. */
  public buildExecutionRequest(): ExecutionRequest {
    return buildProviderPluginExecutionRequest(this.envelope);
  }

  /** The receipt of the session, in the platform's execution vocabulary. */
  public buildExecutionResult(success: boolean, errorMessage: string | null): ExecutionResult {
    const finishedAt = new Date().toISOString();
    return buildProviderPluginExecutionResult({
      envelope: this.envelope,
      success,
      errorMessage,
      startedAt: this.startedAt,
      finishedAt,
      durationMs: Date.now() - this.startTimestamp,
      exitCode: this.exitCode,
      stderr: this.stderr.trim() || null,
    });
  }

  /** Ends the session and terminates the plugin process. */
  public close(): void {
    liveSessions.delete(this);
    if (this.closed) {
      return;
    }
    this.closed = true;
    try {
      this.child.stdin?.end();
    } catch {
      // The pipe may already be closed; the kill below is the real teardown.
    }
    killChildProcess(this.child);
    this.failAll(new ProviderPluginExecutionError('session_closed', 'The provider plugin session was closed.'));
  }

  /** Terminates the plugin process and fails the pending calls. */
  public terminate(error: ProviderPluginExecutionError): void {
    if (!this.failure) {
      this.failure = error;
    }
    try {
      this.child.stdin?.end();
    } catch {
      // The pipe may already be closed; the kill below is the real teardown.
    }
    killChildProcess(this.child);
    this.failAll(error);
  }

  private openChannel(id: string): ProviderPluginFrameChannel {
    const channel = new ProviderPluginFrameChannel();
    this.channels.set(id, channel);
    return channel;
  }

  private write(frame: ProviderPluginRequestFrame): void {
    if (this.closed) {
      throw this.failure ?? new ProviderPluginExecutionError(
        'session_closed',
        'The provider plugin session is closed.',
      );
    }
    this.child.stdin?.write(encodeProviderPluginFrame(frame));
  }

  private async initialize(): Promise<boolean> {
    try {
      const response = await this.request({
        v: 1,
        type: 'init',
        id: 'init',
        payload: this.context,
      });
      return response.type === 'ready';
    } catch (error: unknown) {
      this.failure = error instanceof ProviderPluginExecutionError
        ? error
        : new ProviderPluginExecutionError(
          'session_start_failed',
          error instanceof Error ? error.message : String(error),
        );
      return false;
    }
  }

  /**
   * Bounds a call. When the plugin does not answer in time the session is
   * terminated: a plugin that ignored a deadline cannot be trusted with the
   * next one, and the caller gets a failed call instead of a hung runtime.
   */
  private startCallTimer(channel: ProviderPluginFrameChannel): NodeJS.Timeout {
    const timer = setTimeout(() => {
      const error = new ProviderPluginExecutionError(
        'call_timeout',
        `The provider plugin did not answer within ${this.timeoutMs}ms.`,
      );
      channel.fail(error);
      this.terminate(error);
    }, this.timeoutMs);
    timer.unref?.();
    return timer;
  }

  private attachStreams(): void {
    this.child.stdout?.on('data', (chunk: unknown) => {
      this.consumeStdout(String(chunk || ''));
    });
    this.child.stderr?.on('data', (chunk: unknown) => {
      this.stderr += String(chunk || '');
    });
    this.child.on('error', (error: Error) => {
      this.failAll(new ProviderPluginExecutionError('spawn_failed', error.message));
    });
    this.child.on('close', (code: number | null) => {
      this.exitCode = code;
      this.failAll(
        new ProviderPluginExecutionError(
          'plugin_process_exited',
          `The provider plugin process exited with code ${String(code)}.`,
        ),
      );
    });
  }

  private consumeStdout(chunk: string): void {
    const { lines, rest } = splitProviderPluginLines(this.stdoutRest + chunk);
    this.stdoutRest = rest;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length === 0) {
        continue;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(trimmed);
      } catch (error: unknown) {
        this.failAll(
          new ProviderPluginExecutionError('malformed_frame', 'The plugin answered with a frame that is not JSON.'),
        );
        return;
      }
      const parsed = providerPluginResponseFrameSchema.safeParse(raw);
      if (!parsed.success) {
        this.failAll(
          new ProviderPluginExecutionError(
            'invalid_frame',
            parsed.error.issues[0]?.message ?? 'The plugin answered with an invalid frame.',
          ),
        );
        return;
      }
      this.deliver(parsed.data);
    }
  }

  private deliver(frame: ProviderPluginResponseFrame): void {
    this.channels.get(frame.id)?.push(frame);
  }

  private failAll(error: ProviderPluginExecutionError): void {
    if (!this.failure) {
      this.failure = error;
    }
    for (const channel of this.channels.values()) {
      channel.fail(error);
    }
  }
}
