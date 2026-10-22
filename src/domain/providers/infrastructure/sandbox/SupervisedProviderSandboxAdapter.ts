/**
 * The supervised provider sandbox adapter.
 *
 * It serves a provider whose code runs in another process: the plugin is
 * spawned as a command and answers over the provider plugin protocol. The
 * adapter owns the session lifecycle — it starts the plugin on the first
 * call, keeps it for the next ones, and replaces it when it dies.
 *
 * A plugin that crashes surfaces as a failed call: the error reaches the
 * caller, the session is discarded, and the next call starts a fresh plugin.
 * The runtime never dies with the plugin.
 */

import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import {
  PROVIDER_PLUGIN_PROTOCOL_VERSION,
  type ProviderPluginRequestFrame,
  type ProviderPluginResponseFrame,
  type ProviderPluginWireOptions,
} from '../../../../contracts/providers/ProviderPluginProtocolContract.js';
import { ProviderCredentialResolver } from '../../application/services/ProviderCredentialResolver.js';
import { logger } from '../../../../logger.js';
import type {
  ZavorthPackagePermission,
  ZavorthPackageSandboxProfile,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';
import type { ProviderSandboxDescription, ProviderSandboxPort } from './ProviderSandboxPort.js';
import { ProviderSandboxExecutionError } from './ProviderSandboxPort.js';
import { ProviderPluginSession } from './ProviderPluginSession.js';
import type { ProviderSandboxRuntimeDecisionService } from './ProviderSandboxRuntimeDecision.js';
import type { ProviderSandboxExecutorRegistry } from './ProviderSandboxExecutorRegistry.js';
import {
  SupervisedProcessProviderExecutor,
} from './SupervisedProcessProviderExecutor.js';
import type { ProviderSandboxExecutor } from './ProviderSandboxExecutorPort.js';
import { ProviderEgressAllowlist, ProviderEgressProxy } from './ProviderEgressProxy.js';

/**
 * The environment the plugin process inherits.
 *
 * The plugin gets a curated environment, never the host one: the credential
 * of another provider must not be readable from inside the sandbox. The
 * entries below are the ones a Node process needs to run at all.
 */
const PASSTHROUGH_ENV_KEYS = [
  'PATH',
  'HOME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'TEMP',
  'TMP',
  'SystemRoot',
  'SystemDrive',
  'ComSpec',
  'PATHEXT',
  'NODE_PATH',
  'LANG',
  'LC_ALL',
  'TZ',
] as const;

export type SupervisedProviderSandboxOptions = {
  providerId: string;
  /** The plugin entrypoint the host loads. */
  pluginPath: string;
  /** The plugin directory, used as the workspace of the execution request. */
  pluginDir: string;
  baseUrl: string | null;
  defaultModel: string;
  /** The env var names that carry the credential inside the plugin process. */
  credentialEnvNames: string[];
  /** The vault reference of the credential (the durable pointer). */
  secretRef?: string | null;
  /** The isolation the plugin declared. */
  isolation: ExecutionIsolationRequirement;
  /** Why the platform chose this runtime. */
  isolationBasis: string;
  /** The capabilities the plugin declared. */
  permissions?: ZavorthPackagePermission[];
  /** The sandbox profile the plugin declared. */
  sandboxProfile?: ZavorthPackageSandboxProfile | null;
  /** The platform's decision service: it says whether the plugin may run. */
  decisionService: ProviderSandboxRuntimeDecisionService;
  /** The runtimes that can serve the plugin; the platform picks the one that fits. */
  executors?: ProviderSandboxExecutorRegistry | null;
  /** The call timeout in milliseconds. */
  timeoutMs?: number;
};

function toWireOptions(options?: ProviderChatOptions): ProviderPluginWireOptions | undefined {
  if (!options) {
    return undefined;
  }
  return {
    ...(options.modelName !== undefined ? { modelName: options.modelName } : {}),
    ...(options.providerNativeTools !== undefined ? { providerNativeTools: options.providerNativeTools } : {}),
    ...(options.reasoningEffort !== undefined ? { reasoningEffort: options.reasoningEffort } : {}),
    ...(options.maxTokens !== undefined ? { maxTokens: options.maxTokens } : {}),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.enablePromptCache !== undefined ? { enablePromptCache: options.enablePromptCache } : {}),
    ...(options.constrainedDecoding !== undefined ? { constrainedDecoding: options.constrainedDecoding } : {}),
    ...(options.sessionId !== undefined ? { sessionId: options.sessionId } : {}),
    ...(options.multimodalFallbackRequired !== undefined
      ? { multimodalFallbackRequired: options.multimodalFallbackRequired }
      : {}),
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
  };
}

export class SupervisedProviderSandboxAdapter implements ProviderSandboxPort {
  public readonly name: string;
  private readonly options: SupervisedProviderSandboxOptions;
  private session: ProviderPluginSession | null = null;
  private starting: Promise<ProviderPluginSession> | null = null;
  private callCounter = 0;
  private approvalId: string | null = null;
  private runtimeId: string | null = null;
  private requirementSatisfied = false;
  private degradationReason: string | null = null;
  private egressProxy: { proxy: ProviderEgressProxy; url: string } | null = null;

  constructor(options: SupervisedProviderSandboxOptions) {
    this.options = options;
    this.name = options.providerId;
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const wireOptions = toWireOptions(options);
    const frame: ProviderPluginRequestFrame = {
      v: 1,
      type: 'chat',
      id: this.nextCallId(),
      payload: {
        messages,
        ...(tools ? { tools } : {}),
        ...(wireOptions ? { options: wireOptions } : {}),
      },
    };
    const response = await this.send(frame, options?.signal);
    if (response.type !== 'chat.result') {
      throw new ProviderSandboxExecutionError(
        'unexpected_frame',
        `The provider plugin answered a chat with an unexpected frame (${response.type}).`,
      );
    }
    return response.payload;
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    const wireOptions = toWireOptions(options);
    const frame: ProviderPluginRequestFrame = {
      v: 1,
      type: 'streamChat',
      id: this.nextCallId(),
      payload: {
        messages,
        ...(tools ? { tools } : {}),
        ...(wireOptions ? { options: wireOptions } : {}),
      },
    };
    const session = await this.ensureSession();
    const abort = this.bindAbort(session, options?.signal);
    try {
      for await (const response of session.stream(frame)) {
        if (response.type === 'stream.event') {
          yield response.payload;
          continue;
        }
        if (response.type === 'stream.batch') {
          for (const event of response.payload) {
            yield event;
          }
        }
      }
    } catch (error: unknown) {
      this.discardIfBroken(session);
      throw error;
    } finally {
      abort.dispose();
    }
  }

  public describe(): ProviderSandboxDescription {
    return {
      runtime: this.runtimeId ?? 'not-started',
      isolation: this.options.isolation,
      requirementSatisfied: this.requirementSatisfied,
      degradationReason: this.degradationReason,
      command: this.runtimeId ? this.options.pluginPath : null,
      pluginDir: this.options.pluginDir,
    };
  }

  /** Ends the session, the gatekeeper and the plugin process. */
  public close(): void {
    const session = this.session;
    this.session = null;
    this.starting = null;
    this.egressProxy?.proxy.close();
    this.egressProxy = null;
    if (!session) {
      return;
    }
    session.close();
    this.logReceipt(session, session.isUsable);
  }

  private nextCallId(): string {
    this.callCounter += 1;
    return `call-${this.callCounter}`;
  }

  /**
   * Starts the egress gatekeeper of this plugin.
   *
   * The plugin's only door is a local proxy that lets through exactly what
   * the plugin declared: the endpoint in its manifest and, when it asked for
   * the local network, the local hosts. The plugin's own `fetch` uses the door
   * through the environment, so no plugin has to change a line.
   */
  private async startEgressProxy(env: NodeJS.ProcessEnv): Promise<void> {
    if (this.egressProxy) {
      env['ZAVORTH_PROVIDER_EGRESS_PROXY'] = this.egressProxy.url;
      return;
    }
    const allowlist = new ProviderEgressAllowlist({
      baseUrl: this.options.baseUrl,
      permissions: this.options.permissions,
    });
    const proxy = new ProviderEgressProxy((host) => allowlist.isAllowedHost(host));
    const url = await proxy.start();
    this.egressProxy = { proxy, url };
    env['ZAVORTH_PROVIDER_EGRESS_PROXY'] = url;
  }

  private async send(
    frame: ProviderPluginRequestFrame,
    signal?: AbortSignal,
  ): Promise<ProviderPluginResponseFrame> {
    const session = await this.ensureSession();
    const abort = this.bindAbort(session, signal);
    try {
      return await session.request(frame);
    } catch (error: unknown) {
      this.discardIfBroken(session);
      throw error;
    } finally {
      abort.dispose();
    }
  }

  private bindAbort(
    session: ProviderPluginSession,
    signal: AbortSignal | undefined,
  ): { dispose: () => void } {
    if (!signal) {
      return { dispose: () => undefined };
    }
    const onAbort = (): void => {
      session.terminate(
        new ProviderSandboxExecutionError('aborted', 'The provider call was aborted by the caller.'),
      );
    };
    if (signal.aborted) {
      onAbort();
      return { dispose: () => undefined };
    }
    signal.addEventListener('abort', onAbort, { once: true });
    return {
      dispose: () => signal.removeEventListener('abort', onAbort),
    };
  }

  private async ensureSession(): Promise<ProviderPluginSession> {
    if (this.session && this.session.isUsable) {
      return this.session;
    }
    if (!this.starting) {
      this.starting = this.startSession().finally(() => {
        this.starting = null;
      });
    }
    this.session = await this.starting;
    return this.session;
  }

  /**
   * Asks the platform whether the plugin may run.
   *
   * The decision is the platform's own: the declared capabilities become an
   * effect, the effect gets a risk, and the posture decides whether the
   * operator has to answer. A plugin that declares nothing outside the
   * ordinary runs without a prompt; anything else waits for the operator, and
   * a standing grant answers for good.
   */
  private assertRuntimeDecision(): void {
    const decision = this.options.decisionService.decide({
      providerId: this.options.providerId,
      sandboxProfile: this.options.sandboxProfile ?? null,
      permissions: this.options.permissions ?? [],
      isolation: this.options.isolation,
      baseUrl: this.options.baseUrl,
      workspaceId: this.options.pluginDir,
      credentialEnvNames: this.options.credentialEnvNames,
      approvalId: this.approvalId,
    });
    this.approvalId = decision.approvalId;
    for (const notice of decision.notices) {
      logger.info(`[ProviderSandbox] ${notice}`);
    }
    if (decision.posture === 'blocked') {
      // The internal reason stays in the log; the operator reads what happened
      // and what to do, not the policy's internal vocabulary.
      logger.warn(
        `[ProviderSandbox] The provider "${this.options.providerId}" is blocked: ${decision.postureReason}`,
      );
      throw new ProviderSandboxExecutionError(
        'sandbox_blocked',
        `The provider "${this.options.providerId}" is blocked by the platform policy. `
        + 'The operator has to review the capabilities it declares.',
      );
    }
    if (decision.approvalRequired) {
      logger.info(
        `[ProviderSandbox] The provider "${this.options.providerId}" waits for a decision: ${decision.postureReason}`,
      );
      throw new ProviderSandboxExecutionError(
        'approval_required',
        `The provider "${this.options.providerId}" waits for an operator decision `
        + `(approval "${decision.approvalId ?? 'unknown'}").`,
      );
    }
    logger.info(
      `[ProviderSandbox] The provider "${this.options.providerId}" runs in the ${decision.runtime} runtime `
      + `(planned ${decision.plannedRuntime}, risk ${decision.risk}, posture ${decision.posture}).`,
    );
  }

  private async startSession(): Promise<ProviderPluginSession> {
    this.assertRuntimeDecision();
    const executor = await this.resolveExecutor();
    this.runtimeId = executor.id;

    const credential = ProviderCredentialResolver.resolve({
      secretRef: this.options.secretRef ?? null,
      envKey: this.options.credentialEnvNames[0] ?? null,
    });
    const env: NodeJS.ProcessEnv = {};
    for (const key of PASSTHROUGH_ENV_KEYS) {
      const value = process.env[key];
      if (value !== undefined) {
        env[key] = value;
      }
    }
    env['ZAVORTH_PROVIDER_BASE_URL'] = this.options.baseUrl ?? '';
    env['ZAVORTH_PROVIDER_MODEL'] = this.options.defaultModel;
    env['ZAVORTH_PROVIDER_PROTOCOL'] = PROVIDER_PLUGIN_PROTOCOL_VERSION;
    for (const name of this.options.credentialEnvNames) {
      env[name] = credential;
    }
    await this.startEgressProxy(env);

    return ProviderPluginSession.start({
      providerId: this.options.providerId,
      pluginPath: this.options.pluginPath,
      pluginDir: this.options.pluginDir,
      executor,
      baseUrl: this.options.baseUrl,
      context: {
        providerName: this.options.providerId,
        baseUrl: this.options.baseUrl,
        credentialEnv: this.options.credentialEnvNames[0] ?? null,
        defaultModel: this.options.defaultModel,
      },
      env,
      isolation: { requirement: this.options.isolation, basis: this.options.isolationBasis },
      requirementSatisfied: this.requirementSatisfied,
      timeoutMs: this.options.timeoutMs ?? 120_000,
    });
  }

  /**
   * Picks the runtime that serves the plugin.
   *
   * The registry owns the choice: the strongest available runtime that
   * satisfies the declared requirement wins, and a runtime that does not
   * satisfy it is said out loud.
   */
  private async resolveExecutor(): Promise<ProviderSandboxExecutor> {
    const registry = this.options.executors;
    if (!registry) {
      return new SupervisedProcessProviderExecutor();
    }
    const selection = await registry.select(this.options.isolation);
    if (!selection) {
      throw new ProviderSandboxExecutionError(
        'no_executor_available',
        `No runtime is available to run the provider "${this.options.providerId}".`,
      );
    }
    this.requirementSatisfied = selection.satisfiesRequirement;
    this.degradationReason = selection.satisfiesRequirement ? null : selection.reason;
    if (!selection.satisfiesRequirement) {
      logger.warn(`[ProviderSandbox] ${selection.reason}`);
    }
    return selection.executor;
  }

  private discardIfBroken(session: ProviderPluginSession): void {
    if (session.isUsable) {
      return;
    }
    if (this.session === session) {
      this.session = null;
    }
    session.close();
    this.logReceipt(session, false);
  }

  /**
   * Records the execution receipt of the session.
   *
   * The receipt is the platform's own vocabulary for "what ran": the command,
   * the timing, the exit code and the stderr of the plugin process.
   */
  private logReceipt(session: ProviderPluginSession, success: boolean): void {
    const receipt = session.buildExecutionResult(success, success ? null : 'the provider plugin session ended.');
    logger.info(
      `[ProviderSandbox] Provider "${this.name}" session ended after ${String(receipt.timing?.durationMs ?? 0)}ms `
      + `(executor ${String(receipt.metadata['executor'])}, exit ${String(receipt.metadata['exitCode'])}, `
      + `requirement ${String(receipt.metadata['requirementSatisfied'])}).`,
    );
  }
}
