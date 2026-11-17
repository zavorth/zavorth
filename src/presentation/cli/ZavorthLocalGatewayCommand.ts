import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { ChannelGatewayFactory } from '../../domain/channels/infrastructure/gateway/ChannelGatewayFactory';
import { normalizeChannelId } from '../../domain/channels/domain/normalizeChannelId.js';
import { asErrorLike } from '../../utils/errorLike';

import { CoreOrchestrator } from '../../shared/runtime/core/CoreOrchestrator.js';
import { LogRepository } from '../../shared/infrastructure/storage/LogRepository.js';
import { UnifiedGatewayAdapter } from '../../domain/memory/application/context-engine/UnifiedGatewayAdapter.js';
import { LegacyGatewayEventSink } from './ZavorthCliContract.js';
import { DiscordSurfacePolicyService } from '../../domain/channels/application/DiscordSurfacePolicyService.js';
import { buildCliRuntimeFromOverrides } from './ZavorthCliCommandHelpers.js';
import { ContextEngine } from '../../domain/memory/application/context-engine/ContextEngine.js';
import type { UnifiedGatewayAdapter } from '../../domain/memory/application/context-engine/UnifiedGatewayAdapter.js';
import type { PlatformKey } from '../../contracts/core/PlatformContract.js';

function isUnifiedGatewayAdapter(
  value: unknown,
): value is Pick<UnifiedGatewayAdapter, 'recordEvent' | 'handleEvent'> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  if (!('recordEvent' in value) || !('handleEvent' in value)) {
    return false;
  }
  return typeof value.recordEvent === 'function' && typeof value.handleEvent === 'function';
}

function readStringFlag(args: string[], name: string): string | null {
  const direct = args.find((arg) => arg.startsWith(`--${name}=`));
  if (direct) return direct.slice(name.length + 3);
  const index = args.indexOf(`--${name}`);
  if (index >= 0 && args[index + 1] && !args[index + 1].startsWith('--')) return args[index + 1];
  return null;
}

interface GatewayWithInbox {
  readonly platform: PlatformKey;
  start(): Promise<void>;
  stop(): Promise<void>;
  simulateIncomingMessage(input: { userId: string; chatId: string; text: string; isGroup: boolean }): Promise<void>;
}

class UniversalMockGateway implements GatewayWithInbox {
  public readonly platform: PlatformKey;

  public constructor(
    private readonly orchestrator: CoreOrchestrator,
    platform: string,
  ) {
    this.platform = platform as unknown as PlatformKey;
  }

  public async start(): Promise<void> {
    return;
  }

  public async stop(): Promise<void> {
    return;
  }

  public async simulateIncomingMessage(input: { userId: string; chatId: string; text: string; isGroup: boolean }): Promise<void> {
    await this.orchestrator.processMessage({
      platform: this.platform as unknown as import('../../contracts/core/PlatformContract.js').MessageChannel,
      userId: input.userId,
      chatId: input.chatId,
      channelId: input.chatId,
      threadId: null,
      messageId: null,
      isGroup: input.isGroup,
      rawText: input.text,
      reply: async (): Promise<void> => {},
      editMessage: async (): Promise<void> => {},
    });
  }
}

export async function runZavorthLocalGatewayCommand(rawArgs: string[]): Promise<number> {
  if (rawArgs.includes('--help') || rawArgs.includes('-h')) {
    const supportedHint = ChannelGatewayFactory.listSupportedChannelIds().join(', ');
    process.stdout.write(
      [
        'Offline Gateway Mock REPL',
        'Runs an offline channel gateway dialogue session with local adapters.',
        '',
        'Options:',
        '-h, --help           Display help for command',
        '--channel=<channel>  Channel to run. Any registered channel is accepted and',
        `                     future channels are discovered automatically. Known: ${supportedHint}`,
        '--userId=<userId>    Sender user ID. Default: local-user',
        '--chatId=<chatId>    Conversation/channel ID. Default: local-chat',
        '--isGroup            Run a group message (defaults to false)',
        '',
        'Examples:',
        '  zavorth offline-gateway --channel=telegram',
        '  zavorth offline-gateway --channel=slack',
        '  zavorth offline-gateway --channel=whatsapp --userId=operator',
      ].join('\n') + '\n',
    );
    return 0;
  }

  const args = rawArgs.filter(Boolean);
  const rawChannel = readStringFlag(args, 'channel') || 'slack';
  const channel = normalizeChannelId(rawChannel);
  const userId = readStringFlag(args, 'userId') || 'local-user';
  const chatId = readStringFlag(args, 'chatId') || 'local-chat';
  const isGroup = args.includes('--isGroup');

  if (!channel) {
    process.stderr.write('Error: --channel is required and must not be empty.\n');
    return 1;
  }

  // Resolve runtime to obtain required orchestrator dependencies
  const runtime = await buildCliRuntimeFromOverrides({});

  const logRepo = new LogRepository();
  await logRepo.init();
  const discordSurfacePolicyService = new DiscordSurfacePolicyService();
  const orchestrator = new CoreOrchestrator(logRepo, discordSurfacePolicyService);

  // Wire dependencies
  if (runtime.agentGateway) {
    orchestrator.attachAgentGateway(runtime.agentGateway);
  }
  if (runtime.commandService) {
    orchestrator.attachSharedSurfaceCommandService(runtime.commandService);
  }
  if (runtime.surfaceTaskDispatcher) {
    orchestrator.attachSurfaceTaskDispatcher(runtime.surfaceTaskDispatcher);
  }
  const contextEngine = (runtime as Record<string, unknown>).contextEngine as ContextEngine | undefined;
  if (contextEngine) {
    orchestrator.attachContextEngine(contextEngine);
  }
  if (isUnifiedGatewayAdapter(runtime.legacyUnifiedGateway)) {
    orchestrator.attachUnifiedGatewayAdapter(runtime.legacyUnifiedGateway);
  }

  // Channel-agnostic reply capture: the orchestrator notifies every delivered
  // reply, so local mode works uniformly for all gateways regardless of how
  // each one persists its outbound envelopes. Future channels require no
  // change here; the observer is platform-agnostic by contract.
  orchestrator.onReply((reply) => {
    process.stdout.write(`\n[${reply.platform.toUpperCase()} REPLY] ${reply.text}\n`);
  });

  const gateway: GatewayWithInbox = new UniversalMockGateway(orchestrator, channel);

  orchestrator.registerGateway(channel as unknown as PlatformKey, gateway as unknown as import('../../contracts/core/PlatformContract.js').PlatformGatewayContract);
  await gateway.start();

  const rl = readline.createInterface({ input, output });

  process.stdout.write(`=== Offline Gateway Mock REPL (${channel.toUpperCase()}) ===\n`);
  process.stdout.write(`User ID: ${userId} | Chat ID: ${chatId} | Group: ${isGroup}\n`);
  process.stdout.write('Type your messages below. Type "exit" or "quit" to leave.\n\n');

  const exitWords = new Set(['exit', 'quit']);
  try {
    for (;;) {
      let text: string | null;
      try {
        text = await rl.question(`${channel} (${userId}) > `);
      } catch (error: unknown) {
        // Piped stdin closes after the last line; a closed interface means the
        // session input ended, not a failure. Let in-flight turns finish.
        if (asErrorLike(error)?.message?.includes('readline was closed')) {
          break;
        }
        throw error;
      }
      const normalized = text.trim();
      if (exitWords.has(normalized.toLowerCase())) {
        break;
      }
      if (!normalized) {
        continue;
      }

      try {
        await gateway.simulateIncomingMessage({ userId, chatId, text: normalized, isGroup });
      } catch (error: unknown) {
        const err = asErrorLike(error);
        process.stderr.write(`[ERROR] Failed to process message: ${err?.message || err}\n`);
      }
    }
  } finally {
    rl.close();
    await gateway.stop();
  }

  return 0;
}
