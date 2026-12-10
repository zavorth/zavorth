/**
 * A2aGateway (P9/A2A) — the Agent2Agent channel gateway.
 *
 * INBOUND: a foreign agent POSTs a JSON-RPC message/send; the gateway
 * validates the wire (A2aProtocol), checks the bearer token (constant-time),
 * creates a task, and hands the text to the shared spine through
 * onMessageReceived — the exact path every channel uses, so peers get the
 * same governance (allowlists, audit, approval spine) as human operators.
 *
 * OUTBOUND: replies addressed to a local task id complete that task (and
 * fan out to SSE subscribers and push webhooks); messages addressed to a
 * configured peer name are submitted to that peer via the A2aPeerClient.
 * The channel owns its own delivery — the A2A protocol is a peer contract,
 * not a webhook sink, so it never touches the shared transport registry.
 */

import path from 'node:path';
import os from 'node:os';
import {
  A2A_RPC_ERRORS,
  a2aRpcError,
  a2aRpcResult,
  a2aRpcRequestSchema,
  a2aMessageSendParamsSchema,
  a2aTaskIdParamsSchema,
  a2aTaskListParamsSchema,
  a2aTaskPushConfigSchema,
  extractA2aMessageText,
  type A2aAgentCard,
  type A2aRpcResponse,
  type A2aSseEvent,
  type A2aTask,
} from './A2aProtocol.js';
import { A2aTaskStore } from './A2aTaskStore.js';
import { A2aPeerClient, type A2aPeerHttp } from './A2aPeerClient.js';
import {
  buildA2aAgentCard,
} from './A2aAgentCard.js';
import {
  a2aTokenMatches,
  extractBearerToken,
  readA2aEnvironment,
  resolveA2aPeerToken,
  type A2aEnvironmentConfig,
} from './a2aEnvironmentConfig.js';
import { WebhookGateway, type WebhookGatewayOptions, type WebhookGatewayMode, type ChannelGatewayDeliveryResult } from '../../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import type { ChannelAdapterStatus } from '../../../../../contracts/channel/ChannelMeshContract.js';
import { logger } from '../../../../../logger.js';

export interface A2aGatewayOptions extends WebhookGatewayOptions {
  taskStore?: A2aTaskStore;
  peerClient?: A2aPeerClient;
  peerHttp?: A2aPeerHttp;
  environment?: NodeJS.ProcessEnv;
}

export class A2aGateway extends WebhookGateway {
  public readonly id = 'a2a';
  public readonly name = 'A2A';
  public readonly type = 'async' as const;
  public readonly mode: WebhookGatewayMode = 'webhook';

  private readonly taskStore: A2aTaskStore;
  private readonly peerClient: A2aPeerClient;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly envConfig: A2aEnvironmentConfig | null;

  constructor(options: A2aGatewayOptions) {
    const environment = options.environment ?? process.env;
    const envConfig = readA2aEnvironment(environment);
    super({
      ...options,
      outboxDir: options.outboxDir || path.join(os.tmpdir(), 'zavorth-a2a-outbox'),
      statusFile: options.statusFile || path.join(os.tmpdir(), 'zavorth-a2a-status.json'),
    });
    this.taskStore = options.taskStore ?? new A2aTaskStore();
    this.peerClient = options.peerClient ?? new A2aPeerClient(options.peerHttp);
    this.environment = environment;
    this.envConfig = envConfig;
  }

  // ---- base contract ------------------------------------------------------

  protected resolveOutboxDir(): string {
    return path.join(os.tmpdir(), 'zavorth-a2a-outbox');
  }

  protected resolveStatusFile(): string {
    return path.join(os.tmpdir(), 'zavorth-a2a-status.json');
  }

  public resolveConfigured(): boolean {
    return this.envConfig !== null;
  }

  public resolveEnabled(): boolean {
    return this.resolveConfigured();
  }

  public describe(): ChannelAdapterStatus {
    const configured = this.resolveConfigured();
    return {
      ...this.buildDefaultDescribe(),
      webhookPath: '/api/webhooks/a2a',
      doctorCommand: '/channels doctor a2a',
      operatorNextStep: configured
        ? `A2A peer active at ${this.envConfig?.advertisedUrl ?? ''} with ${this.envConfig?.peers.length ?? 0} configured peer(s).`
        : 'Set A2A_ADVERTISED_URL and A2A_INBOUND_TOKEN to join the agent network.',
    };
  }

  protected extractInboundPayload(webhookPayload: Record<string, unknown>): {
    userId: string;
    chatId: string;
    rawText: string;
    messageId?: string | null;
    isGroup?: boolean;
    fields?: Record<string, unknown>;
  } | null {
    const taskId = String(webhookPayload.a2aTaskId ?? '').trim();
    const text = String(webhookPayload.text ?? '').trim();
    if (!taskId || !text) {
      return null;
    }
    return {
      userId: String(webhookPayload.a2aCallerName ?? 'a2a-peer').trim(),
      chatId: taskId,
      rawText: text,
      messageId: String(webhookPayload.a2aMessageId ?? taskId),
      isGroup: false,
      fields: {
        a2aTaskId: taskId,
        a2aCallerName: String(webhookPayload.a2aCallerName ?? 'a2a-peer'),
      },
    };
  }

  // ---- A2A HTTP surface ---------------------------------------------------

  /** The public Agent Card (served at the well-known path and this route). */
  public resolveAgentCard(): A2aAgentCard | null {
    return this.envConfig ? buildA2aAgentCard(this.envConfig) : null;
  }

  /** Whether a presented Authorization header carries the inbound token. */
  private authorize(authHeader: string | undefined | null): boolean {
    if (!this.envConfig) {
      return false;
    }
    const presented = extractBearerToken(authHeader);
    if (!presented) {
      return false;
    }
    return a2aTokenMatches(presented, this.envConfig.inboundToken);
  }

  /**
   * Handles one JSON-RPC request body. Returns the HTTP status and the
   * response envelope (or the card for GET-style callers).
   */
  public async handleA2aJsonRpc(
    body: unknown,
    authHeader: string | undefined | null,
  ): Promise<{ status: number; body: A2aRpcResponse }> {
    const env = this.envConfig;
    if (!env) {
      return { status: 503, body: a2aRpcError(null, A2A_RPC_ERRORS.INTERNAL_ERROR, 'A2A is not configured.') };
    }
    if (!this.authorize(authHeader)) {
      return { status: 401, body: a2aRpcError(null, A2A_RPC_ERRORS.UNAUTHORIZED, 'Unauthorized.') };
    }

    const parsedRequest = a2aRpcRequestSchema.safeParse(body);
    if (!parsedRequest.success) {
      return {
        status: 400,
        body: a2aRpcError(null, A2A_RPC_ERRORS.INVALID_REQUEST, 'Malformed JSON-RPC request.'),
      };
    }
    const request = parsedRequest.data;
    const rpcId = request.id ?? null;

    switch (request.method) {
      case 'message/send': {
        const parsedParams = a2aMessageSendParamsSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.INVALID_PARAMS, 'Invalid message/send params.') };
        }
        const text = extractA2aMessageText(parsedParams.data.message);
        if (!text) {
          return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.INVALID_PARAMS, 'Message carries no text.') };
        }
        const callerName = String(parsedParams.data.message.metadata?.callerName ?? 'a2a-peer');
        const contextId = String(parsedParams.data.message.metadata?.contextId ?? `a2a-ctx-${Date.now()}`);
        const task = this.taskStore.createTask({
          contextId,
          callerName,
          text,
          direction: 'inbound',
        });
        // Hand the text to the shared spine — the reply (when the agent
        // produces one) completes the task via sendMessage below.
        await this.onMessageReceived({
          a2aTaskId: task.id,
          a2aCallerName: callerName,
          a2aMessageId: parsedParams.data.message.messageId,
          text,
        });
        const stored = this.taskStore.get(task.id) ?? task;
        return { status: 200, body: a2aRpcResult(rpcId, stored) };
      }

      case 'tasks/get': {
        const parsedParams = a2aTaskIdParamsSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.INVALID_PARAMS, 'tasks/get requires id.') };
        }
        const task = this.taskStore.get(parsedParams.data.id);
        if (!task) {
          return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.TASK_NOT_FOUND, 'Unknown task.') };
        }
        return { status: 200, body: a2aRpcResult(rpcId, task) };
      }

      case 'tasks/list': {
        const parsedParams = a2aTaskListParamsSchema.safeParse(request.params ?? {});
        if (!parsedParams.success) {
          return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.INVALID_PARAMS, 'Invalid tasks/list params.') };
        }
        return { status: 200, body: a2aRpcResult(rpcId, this.taskStore.list()) };
      }

      case 'tasks/cancel': {
        const parsedParams = a2aTaskIdParamsSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.INVALID_PARAMS, 'tasks/cancel requires id.') };
        }
        const canceled = this.taskStore.transition(parsedParams.data.id, 'canceled');
        if (!canceled) {
          return {
            status: 200,
            body: a2aRpcError(rpcId, A2A_RPC_ERRORS.TASK_NOT_CANCELABLE, 'Task is unknown or no longer cancelable.'),
          };
        }
        return { status: 200, body: a2aRpcResult(rpcId, canceled) };
      }

      case 'tasks/pushNotificationConfig/set': {
        const parsedParams = a2aTaskPushConfigSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return {
            status: 200,
            body: a2aRpcError(rpcId, A2A_RPC_ERRORS.INVALID_PARAMS, 'Invalid push notification config.'),
          };
        }
        const taskId = parsedParams.data.taskId ?? '*';
        this.taskStore.registerPushConfig(taskId, {
          taskId: parsedParams.data.taskId,
          url: parsedParams.data.url,
          token: parsedParams.data.token,
        });
        return { status: 200, body: a2aRpcResult(rpcId, { registered: true }) };
      }

      case 'tasks/pushNotificationConfig/get': {
        const parsedParams = a2aTaskIdParamsSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.INVALID_PARAMS, 'Config lookup requires id.') };
        }
        return {
          status: 200,
          body: a2aRpcResult(rpcId, { configs: this.taskStore.getPushConfigs(parsedParams.data.id) }),
        };
      }

      case 'message/stream':
      case 'tasks/subscribe': {
        // Streaming is negotiated separately (see streamA2aRequest) — an
        // in-place response is always the error, the transport layer must
        // accept the event-stream upgrade.
        return {
          status: 200,
          body: a2aRpcError(
            rpcId,
            A2A_RPC_ERRORS.INTERNAL_ERROR,
            'Streaming requires the event-stream transport; use the stream endpoint.',
          ),
        };
      }

      default: {
        // Exhaustiveness guard: the schema already constrains the method
        // vocabulary, so this arm is unreachable — kept for safety.
        return { status: 200, body: a2aRpcError(rpcId, A2A_RPC_ERRORS.METHOD_NOT_FOUND, 'Method not found.') };
      }
    }
  }

  /**
   * Streams a task's lifecycle as SSE frames. The HTTP layer pumps the
   * iterator while the connection is open; the store ends it on terminal
   * states.
   */
  public async *streamA2aRequest(
    body: unknown,
    authHeader: string | undefined | null,
  ): AsyncGenerator<A2aSseEvent, void, void> {
    if (!this.authorize(authHeader)) {
      yield { event: 'error', data: { code: A2A_RPC_ERRORS.UNAUTHORIZED, message: 'Unauthorized.' } };
      return;
    }
    const parsedRequest = a2aRpcRequestSchema.safeParse(body);
    if (!parsedRequest.success) {
      yield { event: 'error', data: { code: A2A_RPC_ERRORS.INVALID_REQUEST, message: 'Malformed request.' } };
      return;
    }
    const request = parsedRequest.data;
    const taskIdParams =
      request.method === 'message/stream'
        ? a2aMessageSendParamsSchema.safeParse(request.params)
        : a2aTaskIdParamsSchema.safeParse(request.params);
    if (!taskIdParams.success) {
      yield { event: 'error', data: { code: A2A_RPC_ERRORS.INVALID_PARAMS, message: 'Invalid params.' } };
      return;
    }

    let task: A2aTask | null;
    if (request.method === 'message/stream') {
      const params = taskIdParams.data as { message: { metadata?: { callerName?: string; contextId?: string } } };
      const text = extractA2aMessageText(
        (taskIdParams.data as { message: import('./A2aProtocol.js').A2aMessage }).message,
      );
      const callerName = String(params.message.metadata?.callerName ?? 'a2a-peer');
      const contextId = String(params.message.metadata?.contextId ?? `a2a-ctx-${Date.now()}`);
      task = this.taskStore.createTask({ contextId, callerName, text: text || '(empty)', direction: 'inbound' });
      await this.onMessageReceived({
        a2aTaskId: task.id,
        a2aCallerName: callerName,
        text: text || '(empty)',
      });
    } else {
      const id = (taskIdParams.data as { id: string }).id;
      task = this.taskStore.get(id);
      if (!task) {
        yield { event: 'error', data: { code: A2A_RPC_ERRORS.TASK_NOT_FOUND, message: 'Unknown task.' } };
        return;
      }
    }

    yield { event: 'status-update', data: { jsonrpc: '2.0', result: task } };
    const queue: A2aTask[] = [task];
    let unsubscribe: (() => void) | null = this.taskStore.subscribe(task.id, (updated) => {
      queue.push(updated);
    });

    try {
      for (;;) {
        const next = queue.shift();
        if (next) {
          yield {
            event: next.status.state === 'completed' ? 'artifact-update' : 'status-update',
            data: { jsonrpc: '2.0', result: next },
          };
          if (next.status.state === 'completed' || next.status.state === 'failed' || next.status.state === 'canceled') {
            yield { event: 'done', data: { jsonrpc: '2.0', result: next } };
            return;
          }
        } else {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    } finally {
      unsubscribe?.();
      unsubscribe = null;
    }
  }

  // ---- outbound -----------------------------------------------------------

  /**
   * The A2A delivery law: a reply addressed to a local task completes that
   * task; a message addressed to a configured peer submits a task to it;
   * anything else queues in the outbox like every channel.
   */
  public async sendMessage(
    outboundPayload: Record<string, unknown> | string,
  ): Promise<ChannelGatewayDeliveryResult> {
    const chatId = String(
      (outboundPayload as Record<string, unknown> | null)?.chatId
        ?? (outboundPayload as Record<string, unknown> | null)?.to
        ?? '',
    ).trim();
    const message =
      typeof outboundPayload === 'string'
        ? outboundPayload
        : String((outboundPayload as Record<string, unknown> | null)?.text ?? '').trim();

    // 1. Reply to a local inbound task → complete the task machine.
    const localTask = this.taskStore.get(chatId);
    if (localTask) {
      this.taskStore.transition(chatId, 'working');
      const completed = this.taskStore.transition(chatId, 'completed', {
        messageText: message,
        artifactText: message,
      });
      if (completed) {
        this.firePushNotifications(completed);
        return { ok: true, status: 'delivered', transport: 'a2a:task' };
      }
      return { ok: false, status: 'failed', transport: 'a2a:task', reason: 'Task refused the completion transition.' };
    }

    // 2. Initiate to a configured peer → submit a task on their network.
    const peer = this.envConfig?.peers.find((candidate) => candidate.name === chatId);
    if (peer) {
      const token = resolveA2aPeerToken(peer, this.environment);
      try {
        const result = await this.peerClient.sendTask({ url: peer.url, token, name: peer.name }, message);
        if (result.taskId) {
          this.taskStore.createTask({
            contextId: `outbound-${result.taskId}`,
            callerName: peer.name,
            text: message,
            direction: 'outbound',
            peerTaskId: result.taskId,
          });
        }
        return { ok: true, status: 'delivered', transport: 'a2a:peer' };
      } catch (error: unknown) {
        return {
          ok: false,
          status: 'failed',
          transport: 'a2a:peer',
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    }

    // 3. Unknown target → the standard outbox queue (the base behavior).
    return super.sendMessage(outboundPayload);
  }

  /** Fire-and-forget push webhooks for a task update (never fatal). */
  private firePushNotifications(task: A2aTask): void {
    const configs = [...this.taskStore.getPushConfigs(task.id), ...this.taskStore.getPushConfigs('*')];
    for (const config of configs) {
      void (async () => {
        try {
          if (this.fetchImpl) {
            await this.fetchImpl(config.url, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
              },
              body: JSON.stringify({ jsonrpc: '2.0', result: task }),
            });
          }
        } catch (error) { logger.debug('A dead peer webhook never breaks the task machine.', error); }
      })();
    }
  }

  /** Test/diagnostic access to the task machine (no secrets). */
  public get taskStoreSnapshot(): { size: number; tasks: Array<{ id: string; state: string }> } {
    return {
      size: this.taskStore.size,
      tasks: this.taskStore.list().map((entry) => ({ id: entry.id, state: entry.state })),
    };
  }
}
