import { CoreOrchestrator } from '../../../../../../src/shared/runtime/core/CoreOrchestrator.js';
import type { IMessageBroker, IMessageContext } from '../../../../../../src/contracts/core/IMessageBroker.js';
import type {
  SurfaceApprovalDecisionOutcome,
  SurfaceApprovalDecisionRequest,
} from '../../../../../../src/contracts/core/SurfaceApprovalDecisionContract.js';
import type { ActionAdmission } from '../../../../../../src/domain/agent-control/AgentActionBarrier.js';
import type { ChannelSemanticInteractionEvent } from '../../../../../../src/domain/channels/application/surface-ports/ChannelSurfaceOpsPort.js';
import {
  DiscordChannel,
  type DiscordChannelDeps,
} from '../../../../../../src/domain/channels/infrastructure/plugins/discord/DiscordChannel.js';
// Conformance fixture: this Discord-subject suite also proves the CENTRAL
// numbered-approval ingress through a real simple-family gateway.
import { MatrixGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/simple/registerChannelGateways.js';
import type { LogRepository } from '../../../../../../src/shared/infrastructure/storage/LogRepository.js';
import { registerPendingSurfaceApproval, resetPendingSurfaceApprovalIndexForTests } from '../../../../../../src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.js';

/**
 * Discord surface approval decision ingress (Phase C4.4 retarget).
 *
 * The dead DiscordGatewayInboundService was incinerated; the approval /
 * decision ingress flow is now exercised through the canonical DiscordChannel
 * (mocked surfaceOps / centralRuntime / barrier / runtimeEventBus, per the
 * canonical construction standard). The CoreOrchestrator equivalence suite
 * below is unchanged: it never depended on the dead gateway block.
 */

const TASK_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const CHAT_ID = 'discord:guild:guild-ok:channel:channel-ok';
/** Canonical channel session id for the guild channel used by the tap flows. */
const SESSION_ID = 'discord:channel-ok';
const NUMBERED_OPTIONS = [
  'agent-perm-once',
  'agent-perm-session',
  'agent-perm-always',
  'agent-perm-deny',
];

function createSilentLogRepo(): LogRepository {
  return {
    log: () => undefined,
  } as unknown as LogRepository;
}

type DecisionRecordingBroker = IMessageBroker & {
  decisions: SurfaceApprovalDecisionRequest[];
  processMessageCalls: IMessageContext[];
};

function createDecisionBroker(): DecisionRecordingBroker {
  const broker: DecisionRecordingBroker = {
    decisions: [],
    processMessageCalls: [],
    registerGateway: () => undefined,
    broadcast: async () => undefined,
    async processMessage(ctx: IMessageContext) {
      broker.processMessageCalls.push(ctx);
    },
    async resolveSurfaceApprovalDecision(
      request: SurfaceApprovalDecisionRequest,
    ): Promise<SurfaceApprovalDecisionOutcome> {
      broker.decisions.push(request);
      await request.reply(`decision:${request.action}:${request.ref}:${request.scope || 'deny'}`);
      return {
        status: 'executed',
        action: request.action,
        ref: request.ref,
        scope: request.scope ?? null,
        replies: [],
        reason: null,
      };
    },
  };
  return broker;
}

function createAdmission(): ActionAdmission {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    toolName: 'discord_ingress',
    surface: 'discord',
    release: jest.fn(),
  };
}

type ParseInput = {
  raw: string;
  kindHint: string;
  sessionId: string;
  actorId: string | null;
};

/** Parses approval card taps (`task:<scope>:<ref>`) into semantic decisions. */
function parseTapDecision(input: ParseInput): ChannelSemanticInteractionEvent | null {
  const match = /^task:(once|session|always|deny):(.+)$/.exec(input.raw);
  if (!match) return null;
  const [, scope, ref] = match;
  return {
    version: 'semantic-interaction/v1',
    surface: 'discord',
    kind: input.kindHint === 'callback' ? 'callback' : 'command',
    controlId: 'approval_card',
    optionId: null,
    approvalId: ref,
    choice: scope === 'deny' ? null : scope,
    action: scope === 'deny' ? 'deny' : 'approve',
    raw: input.raw,
    actorId: input.actorId,
    sessionId: input.sessionId,
  };
}

/** Parses a numbered text reply (option `1`) into the pending decision. */
function parseNumberedReply(input: ParseInput): ChannelSemanticInteractionEvent | null {
  if (input.raw !== '1') return null;
  return {
    version: 'semantic-interaction/v1',
    surface: 'discord',
    kind: 'command',
    controlId: null,
    optionId: 'agent-perm-once',
    approvalId: TASK_ID,
    choice: 'once',
    action: 'approve',
    raw: input.raw,
    actorId: input.actorId,
    sessionId: input.sessionId,
  };
}

function buildTapInteraction(
  options: {
    userId?: string;
    customId?: string;
    channelId?: string;
  } = {},
): Record<string, unknown> {
  return {
    id: 'interaction-1',
    channel_id: options.channelId ?? 'channel-ok',
    guild_id: 'guild-ok',
    user: { id: options.userId ?? 'user-ok' },
    data: { custom_id: options.customId ?? `task:once:${TASK_ID}`, values: null },
    message: { id: 'card-message-1', content: '' },
  };
}

function createCanonicalChannel(options: {
  allowedUserIds?: string[];
  admitResult?: ActionAdmission | null;
  parseImpl?: (input: ParseInput) => ChannelSemanticInteractionEvent | null;
} = {}) {
  const parseSurfaceInteraction = jest.fn(
    (input: ParseInput) => (options.parseImpl ?? parseTapDecision)(input),
  );
  const receiveCanonicalEvent = jest.fn(async () => ({ handled: true, status: 'success' }));
  const admit = jest.fn(async () =>
    options.admitResult === undefined ? createAdmission() : options.admitResult,
  );
  const emit = jest.fn();
  const sendMessage = jest.fn(async () => ({ messageId: 'reply-1' }));
  const deps = {
    surfaceOps: { parseSurfaceInteraction },
    centralRuntime: { receiveCanonicalEvent, sendReply: jest.fn() },
    barrier: { admit },
    runtimeEventBus: { emit },
    transport: { sendMessage, updateMessage: jest.fn(), uploadFile: jest.fn() },
  } as unknown as DiscordChannelDeps;
  const channel = new DiscordChannel(
    {
      botToken: 'discord-bot-token',
      ...(options.allowedUserIds ? { allowedUserIds: options.allowedUserIds } : {}),
    },
    deps,
  );
  return { channel, parseSurfaceInteraction, receiveCanonicalEvent, admit, emit, sendMessage };
}

/**
 * Mirrors the canonical reply spine: ingest normalizes the tap into a semantic
 * event, the central runtime dispatches it, and progress flows back through
 * the shared runtime event bus.
 */
async function dispatchInbound(
  harness: ReturnType<typeof createCanonicalChannel>,
  payload: unknown,
): Promise<{
  event: ChannelSemanticInteractionEvent | null;
  dispatch: { handled?: boolean } | null;
}> {
  const event = await harness.channel.ingest(payload);
  if (!event) return { event: null, dispatch: null };
  const dispatch = (await harness.receiveCanonicalEvent(event)) as { handled?: boolean } | null;
  harness.channel.emitRuntimeEvent('channel.decision.dispatched', {
    handled: Boolean(dispatch?.handled),
  });
  return { event, dispatch };
}

describe('Discord surface approval decision ingress', () => {
  afterEach(() => {
    resetPendingSurfaceApprovalIndexForTests();
  });

  describe('canonical channel tap path gates', () => {
    it('routes a permission tap through the canonical runtime without touching the transport', async () => {
      const harness = createCanonicalChannel();

      const { event } = await dispatchInbound(harness, buildTapInteraction());

      expect(event).not.toBeNull();
      expect(event).toMatchObject({
        surface: 'discord',
        kind: 'callback',
        approvalId: TASK_ID,
        action: 'approve',
        choice: 'once',
        actorId: 'user-ok',
        sessionId: SESSION_ID,
      });
      expect(harness.parseSurfaceInteraction).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'discord',
          raw: `task:once:${TASK_ID}`,
          kindHint: 'callback',
          actorId: 'user-ok',
          sessionId: SESSION_ID,
        }),
      );
      expect(harness.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
      expect(harness.receiveCanonicalEvent.mock.calls[0]?.[0]).toMatchObject({
        surface: 'discord',
        approvalId: TASK_ID,
        action: 'approve',
        sessionId: SESSION_ID,
      });
      expect(harness.emit).toHaveBeenCalledWith(
        'channel.decision.dispatched',
        expect.objectContaining({ channel: 'discord', surface: 'discord', handled: true }),
      );
      expect(harness.sendMessage).not.toHaveBeenCalled();
    });

    it('routes denial taps through the canonical runtime identically', async () => {
      const harness = createCanonicalChannel();

      const { event } = await dispatchInbound(
        harness,
        buildTapInteraction({ customId: `task:deny:${TASK_ID}` }),
      );

      expect(event).not.toBeNull();
      expect(event).toMatchObject({
        action: 'deny',
        choice: null,
        approvalId: TASK_ID,
      });
      expect(harness.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
      expect(harness.receiveCanonicalEvent.mock.calls[0]?.[0]).toMatchObject({
        action: 'deny',
      });
    });

    it('blocks unauthorized users before touching the barrier or the runtime', async () => {
      const harness = createCanonicalChannel({ allowedUserIds: ['user-ok'] });

      const { event } = await dispatchInbound(
        harness,
        buildTapInteraction({ userId: 'user-other' }),
      );

      expect(event).toBeNull();
      expect(harness.admit).not.toHaveBeenCalled();
      expect(harness.parseSurfaceInteraction).not.toHaveBeenCalled();
      expect(harness.receiveCanonicalEvent).not.toHaveBeenCalled();
    });

    it('blocks the decision at the barrier when admit returns null (fail-closed)', async () => {
      const harness = createCanonicalChannel({ admitResult: null });

      const { event } = await dispatchInbound(harness, buildTapInteraction());

      expect(event).toBeNull();
      expect(harness.admit).toHaveBeenCalledTimes(1);
      expect(harness.admit).toHaveBeenCalledWith(SESSION_ID, {
        toolName: 'discord_ingress',
        surface: 'discord',
      });
      expect(harness.parseSurfaceInteraction).not.toHaveBeenCalled();
      expect(harness.receiveCanonicalEvent).not.toHaveBeenCalled();
    });

    it('releases the barrier admission even when no semantic event resolves', async () => {
      const admission = createAdmission();
      const harness = createCanonicalChannel({
        admitResult: admission,
        parseImpl: () => null,
      });

      const { event } = await dispatchInbound(harness, buildTapInteraction());

      expect(event).toBeNull();
      expect(admission.release).toHaveBeenCalledTimes(1);
      expect(harness.receiveCanonicalEvent).not.toHaveBeenCalled();
    });

    it('consumes numbered text replies through the canonical runtime with text transport', async () => {
      const harness = createCanonicalChannel({ parseImpl: parseNumberedReply });

      const { event } = await dispatchInbound(harness, {
        id: 'msg-2',
        channel_id: 'channel-ok',
        guild_id: 'guild-ok',
        author: { id: 'user-ok' },
        content: '1',
      });

      expect(event).not.toBeNull();
      expect(event).toMatchObject({
        kind: 'command',
        optionId: 'agent-perm-once',
        approvalId: TASK_ID,
        action: 'approve',
        choice: 'once',
        raw: '1',
      });
      expect(harness.parseSurfaceInteraction).toHaveBeenCalledWith(
        expect.objectContaining({
          raw: '1',
          kindHint: 'text',
          sessionId: SESSION_ID,
        }),
      );
      expect(harness.receiveCanonicalEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe('webhook-surface numbered replies parity', () => {
    it('routes webhook-surface numbered replies through the typed decision broker as well', async () => {
      const matrixRoom = '!room:example.test';
      registerPendingSurfaceApproval({
        approvalId: TASK_ID,
        surface: 'matrix',
        chatId: matrixRoom,
        messageId: null,
        numberedOptions: NUMBERED_OPTIONS,
      });
      const broker = createDecisionBroker();
      const gateway = new MatrixGateway({
        eventBus: { emit: jest.fn() } as unknown as never,
        policyManager: { verifyAccess: jest.fn(async () => true) } as unknown as never,
      });
      (gateway as unknown as { broker: unknown }).broker = broker;

      const accepted = await gateway.onMessageReceived({
        sender: '@user:example.test',
        room_id: matrixRoom,
        content: { body: '1' },
      });

      expect(accepted).toBe(true);
      expect(broker.decisions).toHaveLength(1);
      expect(broker.decisions[0]).toMatchObject({
        platform: 'matrix',
        chatId: matrixRoom,
        userId: '@user:example.test',
        ref: TASK_ID,
        action: 'approve',
        scope: 'once',
        transport: 'text',
      });
      expect(broker.processMessageCalls).toHaveLength(0);
    });
  });

  describe('broker delegation equivalence with the typed /approve path', () => {
    type BoundaryCall = {
      commandType: string | null;
      commandArgs: string | null;
      userId: string;
      chatId: string;
      platform: string;
    };

    function createEquivalenceHarness() {
      const boundaryCalls: BoundaryCall[] = [];
      const orchestrator = new CoreOrchestrator(createSilentLogRepo());
      orchestrator.attachSharedSurfaceCommandService({
        handleCommand: async ({ context, parsedCommand }) => {
          boundaryCalls.push({
            commandType: parsedCommand?.command_type ?? null,
            commandArgs: parsedCommand?.command_args ?? null,
            userId: context.userId,
            chatId: context.chatId,
            platform: context.platform,
          });
          const receipt = `receipt:${parsedCommand?.command_type}:${parsedCommand?.command_args}`;
          await context.reply(receipt);
          return {
            ok: true,
            handled: true,
            status: 'ok' as const,
            summary: 'handled',
            messages: [receipt],
            correlation: null,
            error: null,
            metadata: {},
          };
        },
      });
      return { orchestrator, boundaryCalls };
    }

    async function runTypedTextApproval(
      orchestrator: CoreOrchestrator,
      rawText: string,
    ): Promise<string[]> {
      const replies: string[] = [];
      await orchestrator.processMessage({
        platform: 'discord',
        userId: 'user-ok',
        chatId: CHAT_ID,
        isGroup: true,
        rawText,
        transport: 'text',
        reply: async (text: string) => {
          replies.push(text);
        },
        editMessage: async () => undefined,
      });
      return replies;
    }

    async function runTypedDecision(
      orchestrator: CoreOrchestrator,
      request: Omit<SurfaceApprovalDecisionRequest, 'reply'>,
    ): Promise<{ replies: string[]; outcome: SurfaceApprovalDecisionOutcome }> {
      const replies: string[] = [];
      const outcome = await orchestrator.resolveSurfaceApprovalDecision({
        ...request,
        reply: async (text: string) => {
          replies.push(text);
        },
      });
      return { replies, outcome };
    }

    it('produces byte-equal receipts for approve decisions on both ingress paths', async () => {
      const typed = createEquivalenceHarness();
      const tap = createEquivalenceHarness();

      const textReplies = await runTypedTextApproval(typed.orchestrator, `/approve ${TASK_ID} once`);
      const decision = await runTypedDecision(tap.orchestrator, {
        platform: 'discord',
        chatId: CHAT_ID,
        userId: 'user-ok',
        ref: TASK_ID,
        action: 'approve',
        scope: 'once',
      });

      expect(decision.outcome.status).toBe('executed');
      expect(decision.replies).toEqual(textReplies);
      expect(tap.boundaryCalls[0]?.commandType).toBe(typed.boundaryCalls[0]?.commandType);
      expect(tap.boundaryCalls[0]?.commandArgs).toBe(typed.boundaryCalls[0]?.commandArgs);
      expect(tap.boundaryCalls[0]?.userId).toBe('user-ok');
      expect(tap.boundaryCalls[0]?.platform).toBe('discord');
    });

    it('produces byte-equal receipts for deny decisions on both ingress paths', async () => {
      const typed = createEquivalenceHarness();
      const tap = createEquivalenceHarness();

      const textReplies = await runTypedTextApproval(typed.orchestrator, `/reject ${TASK_ID}`);
      const decision = await runTypedDecision(tap.orchestrator, {
        platform: 'discord',
        chatId: CHAT_ID,
        userId: 'user-ok',
        ref: TASK_ID,
        action: 'deny',
      });

      expect(decision.outcome.status).toBe('executed');
      expect(decision.replies).toEqual(textReplies);
      expect(tap.boundaryCalls[0]?.commandType).toBe('/reject');
      expect(tap.boundaryCalls[0]?.commandType).toBe(typed.boundaryCalls[0]?.commandType);
      expect(tap.boundaryCalls[0]?.commandArgs).toBe(typed.boundaryCalls[0]?.commandArgs);
    });

    it('keeps the actor identity intact so spine-level admin and host gates evaluate identically', async () => {
      const harness = createEquivalenceHarness();

      await runTypedDecision(harness.orchestrator, {
        platform: 'discord',
        chatId: CHAT_ID,
        userId: 'operator-42',
        ref: TASK_ID,
        action: 'approve',
        scope: 'session',
      });

      expect(harness.boundaryCalls[0]).toMatchObject({
        userId: 'operator-42',
        chatId: CHAT_ID,
        platform: 'discord',
      });
    });
  });
});
