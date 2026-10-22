/**
 * Provider plugin host — the process side of the provider plugin protocol.
 *
 * The host loads the plugin module and serves the protocol on stdio. It is
 * the only code of the platform that runs inside the plugin's process, and it
 * holds no policy: it forwards a request frame to the plugin and returns what
 * the plugin answers.
 *
 * The host is spawned by the platform, never imported: importing it would
 * put the plugin back into the runtime process.
 *
 * Usage: node <host> <pluginPath>
 */

import readline from 'node:readline';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  encodeProviderPluginFrame,
  providerPluginRequestFrameSchema,
  type ProviderPluginCallPayload,
  type ProviderPluginInitPayload,
  type ProviderPluginRequestFrame,
  type ProviderPluginResponseFrame,
} from '../../../../contracts/providers/ProviderPluginProtocolContract.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';

type PluginFactoryContext = {
  providerName: string;
  baseUrl: string;
  apiKeyEnv: string;
  defaultModel: string;
};

type PluginFactory = (context: PluginFactoryContext) => ILlmProvider;

function writeFrame(frame: ProviderPluginResponseFrame): void {
  process.stdout.write(encodeProviderPluginFrame(frame));
}

function writeError(id: string, code: string, message: string): void {
  writeFrame({ v: 1, type: 'error', id, payload: { code, message } });
}

/**
 * Resolves the plugin factory.
 *
 * Three shapes are accepted, in this order: the seam shape (`createProvider`),
 * the legacy shape (`create`) and the wrapped shape (`default`/`plugin`
 * holding either of them). The order matches the platform's own plugin
 * loaders, so a plugin behaves the same in-process and supervised.
 */
export function resolvePluginFactory(moduleNamespace: unknown): PluginFactory {
  const root = moduleNamespace && typeof moduleNamespace === 'object'
    ? (moduleNamespace as Record<string, unknown>)
    : {};
  const candidates = [root, root['default'], root['plugin']];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') {
      continue;
    }
    const holder = candidate as Record<string, unknown>;
    const createProvider = holder['createProvider'];
    if (typeof createProvider === 'function') {
      return (context) => (createProvider as (ctx: unknown) => ILlmProvider)({
        baseUrl: context.baseUrl || null,
        credentialEnv: context.apiKeyEnv || null,
      });
    }
    const create = holder['create'];
    if (typeof create === 'function') {
      return (context) => (create as (ctx: unknown) => ILlmProvider)({
        providerName: context.providerName,
        baseUrl: context.baseUrl || '',
        apiKeyEnv: context.apiKeyEnv || '',
        defaultModel: context.defaultModel,
      });
    }
  }
  throw new Error('Provider plugin module must export createProvider or create.');
}

function toFactoryContext(payload: ProviderPluginInitPayload): PluginFactoryContext {
  return {
    providerName: payload.providerName,
    baseUrl: payload.baseUrl ?? '',
    apiKeyEnv: payload.credentialEnv ?? '',
    defaultModel: payload.defaultModel,
  };
}

function toCallArguments(payload: ProviderPluginCallPayload): {
  messages: ChatMessage[];
  tools: ToolDefinition[] | undefined;
  options: ProviderPluginCallPayload['options'];
} {
  return {
    messages: payload.messages as ChatMessage[],
    tools: payload.tools as ToolDefinition[] | undefined,
    options: payload.options,
  };
}

function buildFinalResponse(events: LlmStreamEvent[]): LlmResponse {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const response = events[index]?.response;
    if (response) {
      return response;
    }
  }
  const accumulated = events
    .map((event) => event.accumulated ?? event.delta ?? '')
    .join('');
  return { content: accumulated, toolCalls: [], finishReason: 'stop' };
}

async function serveStream(
  provider: ILlmProvider,
  id: string,
  payload: ProviderPluginCallPayload,
): Promise<void> {
  const { messages, tools, options } = toCallArguments(payload);
  if (typeof provider.streamChat !== 'function') {
    writeError(id, 'streaming_unsupported', 'The plugin provider does not implement streamChat.');
    return;
  }

  // The events are batched per tick: the pipe is the expensive part of the
  // hop, and a provider answers in bursts. One frame per tick keeps the
  // latency of the first token without paying the hop for every chunk.
  const pending: LlmStreamEvent[] = [];
  let flushScheduled = false;
  const flush = (): void => {
    flushScheduled = false;
    if (pending.length === 0) {
      return;
    }
    const batch = pending.splice(0, pending.length);
    writeFrame({ v: 1, type: 'stream.batch', id, payload: batch });
  };

  const events: LlmStreamEvent[] = [];
  try {
    for await (const event of provider.streamChat(messages, tools, options)) {
      events.push(event);
      pending.push(event);
      if (!flushScheduled) {
        flushScheduled = true;
        setImmediate(flush);
      }
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    writeError(id, 'stream_failed', message);
    return;
  }
  flush();
  writeFrame({ v: 1, type: 'chat.result', id, payload: buildFinalResponse(events) });
}

async function handleFrame(
  frame: ProviderPluginRequestFrame,
  state: { provider: ILlmProvider | null; moduleNamespace: unknown },
): Promise<void> {
  if (frame.type === 'init') {
    try {
      const factory = resolvePluginFactory(state.moduleNamespace);
      state.provider = factory(toFactoryContext(frame.payload));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      writeError(frame.id, 'plugin_init_failed', message);
      return;
    }
    writeFrame({
      v: 1,
      type: 'ready',
      id: frame.id,
      payload: {
        name: state.provider.name,
        supportsStreaming: typeof state.provider.streamChat === 'function',
      },
    });
    return;
  }

  if (frame.type === 'describe') {
    const provider = state.provider;
    if (!provider) {
      writeError(frame.id, 'plugin_not_initialized', 'The plugin session was not initialized.');
      return;
    }
    writeFrame({
      v: 1,
      type: 'ready',
      id: frame.id,
      payload: {
        name: provider.name,
        supportsStreaming: typeof provider.streamChat === 'function',
      },
    });
    return;
  }

  const provider = state.provider;
  if (!provider) {
    writeError(frame.id, 'plugin_not_initialized', 'The plugin session was not initialized.');
    return;
  }

  if (frame.type === 'chat') {
    const { messages, tools, options } = toCallArguments(frame.payload);
    try {
      const response = await provider.chat(messages, tools, options);
      writeFrame({ v: 1, type: 'chat.result', id: frame.id, payload: response });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      writeError(frame.id, 'chat_failed', message);
    }
    return;
  }

  await serveStream(provider, frame.id, frame.payload);
}

async function main(): Promise<void> {
  const pluginPath = process.argv[2];
  if (!pluginPath) {
    writeError('startup', 'plugin_path_missing', 'The plugin host requires the plugin path.');
    process.exitCode = 1;
    return;
  }

  const state: { provider: ILlmProvider | null; moduleNamespace: unknown } = {
    provider: null,
    moduleNamespace: null,
  };

  try {
    // The plugin is CommonJS on purpose: the authoring loop compiles it that
    // way, and `require` is the only loader available in every runtime the
    // platform runs in.
    const requirePlugin = createRequire(path.join(process.cwd(), 'package.json'));
    state.moduleNamespace = requirePlugin(pluginPath);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    writeError('startup', 'plugin_load_failed', message);
    process.exitCode = 1;
    return;
  }

  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(trimmed);
    } catch (error: unknown) {
      writeError('unknown', 'malformed_frame', 'The host received a frame that is not valid JSON.');
      continue;
    }
    const parsed = providerPluginRequestFrameSchema.safeParse(raw);
    if (!parsed.success) {
      writeError('unknown', 'invalid_frame', parsed.error.issues[0]?.message ?? 'Unknown protocol violation.');
      continue;
    }
    await handleFrame(parsed.data, state);
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  writeError('fatal', 'host_failed', message);
  process.exitCode = 1;
});
