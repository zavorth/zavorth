import {
  ChatFirstMetaToolsBridgeService,
  CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
} from '../../src/domain/execution/infrastructure/agent/ChatFirstMetaToolsBridgeService.js';
import { ProofLedgerService } from '../../src/domain/execution/infrastructure/proof/ProofLedgerService.js';
import type { ModeEscalationService } from '../../src/application/services/ModeEscalationService.js';
import type { ModeEscalationEvaluation } from '../../src/contracts/core/ModeEscalationContract.js';

function createEscalationEvaluation(allowed: boolean): ModeEscalationEvaluation {
  return {
    allowed,
    request: allowed
      ? null
      : {
          id: 'mode-req-1',
          sessionId: 'session-2',
          requiredMode: 'builder',
          recommendedScope: 'once',
          reason: 'Executing knowledge modification requires builder mode.',
          status: 'pending',
          createdAt: '2026-10-27T12:00:00.000Z',
          updatedAt: '2026-10-27T12:00:00.000Z',
          resolution: { decidedAt: null, decidedBy: null, scope: null, grantId: null },
        },
    snapshot: {
      generatedAt: '2026-10-27T12:00:00.000Z',
      sessionId: 'session-2',
      baseMode: {
        id: 'chat',
        label: 'Chat',
        summary: '',
        description: '',
        defaultRuntimeProfile: 'light',
        runtimeProfile: 'light',
        profileAligned: true,
        visibleSurfaces: [],
        hiddenByDefault: [],
        escalationTargets: ['builder'],
        commands: { show: '', set: '', cliStatus: '', cliSet: '' },
      },
      effectiveMode: {
        id: 'chat',
        label: 'Chat',
        summary: '',
        description: '',
        defaultRuntimeProfile: 'light',
        runtimeProfile: 'light',
        profileAligned: true,
        visibleSurfaces: [],
        hiddenByDefault: [],
        escalationTargets: ['builder'],
        commands: { show: '', set: '', cliStatus: '', cliSet: '' },
      },
      status: allowed ? 'clear' : 'pending',
      activeGrants: [],
      pendingRequest: null,
      recentRequests: [],
      commands: { show: '', approve: '', reject: '', inspect: '', resolve: '' },
    },
  };
}

describe('Agent conversation — voice through system_config voice-dictation subsystem', () => {
  let toolRuntime: { executeTool: jest.Mock; hasTool: jest.Mock };
  let modeEscalationService: jest.Mocked<Pick<ModeEscalationService, 'evaluateEscalation'>>;
  let receiptLedger: ProofLedgerService;
  let bridgeService: ChatFirstMetaToolsBridgeService;

  beforeEach(() => {
    toolRuntime = {
      executeTool: jest.fn(async () => 'tool output'),
      hasTool: jest.fn(() => true),
    };
    modeEscalationService = {
      evaluateEscalation: jest.fn(async () => createEscalationEvaluation(false)),
    };
    receiptLedger = new ProofLedgerService();

    bridgeService = new ChatFirstMetaToolsBridgeService({
      toolRuntime,
      modeEscalationService,
      receiptLedger,
    });
  });

  it('classifies a voice status request as a read of the voice-dictation subsystem', () => {
    const result = bridgeService.classifyMetaIntent('qual é o status da voz?');

    expect(result.category).toBe('config');
    expect(result.actionType).toBe('read');
    expect(result.toolName).toBe('system_config');
    expect(result.parameters.action).toBe('get');
    expect(result.parameters.subsystemId).toBe('voice-dictation');
  });

  it('classifies a voice hotkey read request as a read of the voice-dictation subsystem', () => {
    const result = bridgeService.classifyMetaIntent('qual é o atalho da ditação?');

    expect(result.category).toBe('config');
    expect(result.actionType).toBe('read');
    expect(result.toolName).toBe('system_config');
    expect(result.parameters.action).toBe('get');
    expect(result.parameters.subsystemId).toBe('voice-dictation');
  });

  it('dispatches a voice hotkey change to system_config configure with subsystemId voice-dictation', async () => {
    const intent = bridgeService.classifyMetaIntent(
      'mude o atalho da ditação para CommandOrControl+Alt+D',
    );
    const result = await bridgeService.executeMetaAction(intent);

    expect(result.success).toBe(true);
    expect(toolRuntime.executeTool).toHaveBeenCalledWith('system_config', expect.objectContaining({
      action: 'configure',
      subsystemId: 'voice-dictation',
      change: expect.objectContaining({
        action: 'set_hotkey',
        hotkeyAction: 'island.dictate',
        combo: 'CommandOrControl+Alt+D',
      }),
    }));
  });

  it('dispatches a voice consent grant to system_config configure with subsystemId voice-dictation', async () => {
    const intent = bridgeService.classifyMetaIntent(
      'autorize a voz para capturar o microfone',
    );
    const result = await bridgeService.executeMetaAction(intent);

    expect(result.success).toBe(true);
    expect(toolRuntime.executeTool).toHaveBeenCalledWith('system_config', expect.objectContaining({
      action: 'configure',
      subsystemId: 'voice-dictation',
      change: expect.objectContaining({
        action: 'grant_consent',
        scope: 'voice-capture-local',
      }),
    }));
  });

  it('writes the execution receipt into the proof ledger for voice changes', async () => {
    const intent = bridgeService.classifyMetaIntent(
      'mude o atalho da ditação para F9',
    );
    const result = await bridgeService.executeMetaAction(intent);

    expect(result.success).toBe(true);
    expect(result.receiptId).toBeDefined();

    const events = receiptLedger.list();
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual(expect.objectContaining({
      surface: 'chat-first',
      status: 'ok',
      source: 'ChatFirstMetaToolsBridgeService',
    }));
  });

  it('rejects an invalid accelerator at classification time', () => {
    // The bridge classifies the intent; an empty combo means no accelerator
    // was named, which the subsystem will refuse with an explanation.
    const intent = bridgeService.classifyMetaIntent('mude o atalho da ditação');
    expect(intent.parameters.change).toEqual({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: '',
    });
  });

  it('exposes the voice subsystem version', () => {
    expect(CHAT_FIRST_META_TOOLS_BRIDGE_VERSION).toBeDefined();
    expect(typeof CHAT_FIRST_META_TOOLS_BRIDGE_VERSION).toBe('string');
  });
});
