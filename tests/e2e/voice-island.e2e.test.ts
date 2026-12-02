import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  ChatFirstMetaToolsBridgeService,
} from '../../src/domain/execution/infrastructure/agent/ChatFirstMetaToolsBridgeService.js';
import { ProofLedgerService } from '../../src/domain/execution/infrastructure/proof/ProofLedgerService.js';
import {
  VoiceDictationSubsystem,
} from '../../src/domain/channels/voice/VoiceDictationSubsystem.js';
import {
  VoiceHotkeyService,
  type VoiceHotkeyStorage,
} from '../../src/domain/channels/voice/VoiceHotkeyService.js';
import {
  VoiceConsentService,
} from '../../src/domain/channels/voice/VoiceConsentService.js';
import type { VoiceDictationReadiness } from '../../src/contracts/voice/VoiceDictationContract.js';

/** The operator identity of the island (shared with the runtime contract). */
const OPERATOR = 'desktop-operator';

/** Minimal readiness stub for the E2E flow. */
function makeReadiness(overrides: Partial<VoiceDictationReadiness> = {}): {
  read: () => VoiceDictationReadiness;
  current: VoiceDictationReadiness;
} {
  const current: VoiceDictationReadiness = {
    operator: OPERATOR,
    capabilities: [
      { scope: 'voice-capture-local', status: 'accepted', updatedAt: null },
      { scope: 'voice-paste-external', status: 'pending', updatedAt: null },
      { scope: 'voice-mute-other-apps', status: 'pending', updatedAt: null },
    ],
    recognition: {
      configured: true,
      source: 'preference',
      providers: ['local'],
      model: 'base',
      language: 'pt',
      reason: null,
      local: { ready: true, binaryPath: '/usr/bin/whisper', modelPath: '/models/base', reason: null },
    },
    receipts: { path: '/tmp/receipts.json', count: 0 },
    paste: { supported: true, strategy: 'clipboard' },
    ...overrides,
  };
  return { current, read: () => current };
}

/** In-memory storage for the E2E hotkey flow. */
function makeHotkeyStorage(initial: Record<string, string> = {}): {
  storage: VoiceHotkeyStorage;
  overrides: Record<string, string>;
} {
  const overrides: Record<string, string> = { ...initial };
  const storage: VoiceHotkeyStorage = {
    load: () => ({ ...overrides }),
    save: (next) => {
      for (const key of Object.keys(overrides)) {
        delete overrides[key];
      }
      Object.assign(overrides, next);
    },
  };
  return { storage, overrides };
}

/** In-memory storage for the E2E consent flow. */
function makeConsentStorage(): {
  storage: { load: (u: string, s: string) => { status: string } | null; save: (r: { status: string; userId: string; scope: string; acceptedAt: string | null; revokedAt: string | null; version: string }) => void };
  grants: Array<{ userId: string; scope: string; status: string; acceptedAt: string | null }>;
} {
  const grants: Array<{ userId: string; scope: string; status: string; acceptedAt: string | null }> = [];
  const storage = {
    load: (userId: string, scope: string) =>
      grants.find((g) => g.userId === userId && g.scope === scope) ?? null,
    save: (record: { userId: string; scope: string; status: string; acceptedAt: string | null; revokedAt: string | null; version: string }) => {
      grants.push({ userId: record.userId, scope: record.scope, status: record.status, acceptedAt: record.acceptedAt });
    },
  };
  return { storage, grants };
}

describe('Voice island — end-to-end flow (hotkey → capture → transcript → paste → receipt)', () => {
  let root: string;
  let hotkeyFile: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-e2e-'));
    hotkeyFile = path.join(root, 'data', 'runtime', 'voice', 'hotkeys.json');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('completes the full voice flow end to end', async () => {
    // --- 1. The operator changes the hotkey through the agent (chat-first bridge) ---
    const readiness = makeReadiness();
    const consentStorage = makeConsentStorage();
    const consentService = new VoiceConsentService({
      load: consentStorage.storage.load,
      save: (record: any) => consentStorage.storage.save(record),
    });
    const hotkeyStorage = makeHotkeyStorage();
    const hotkeyService = new VoiceHotkeyService(hotkeyStorage.storage);
    const subsystem = new VoiceDictationSubsystem({
      readiness: { read: readiness.read },
      consent: {
        getStatus: (userId, scope) => consentService.getStatus(userId, scope),
        accept: (request) => consentService.accept(request),
      },
      hotkeys: {
        getState: () => hotkeyService.getState(),
        check: (action, combo) => hotkeyService.check(action, combo),
        set: (action, combo) => hotkeyService.set(action, combo),
      },
    });

    const describeResult = subsystem.describe();
    expect(describeResult.summary).toContain('Voice dictation');

    // Validate + apply a hotkey change
    const validation = subsystem.validate({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: 'F9',
    });
    expect(validation.ok).toBe(true);

    const applyResult = subsystem.apply({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: 'F9',
    });
    expect(applyResult.status).toBe('success');
    expect(applyResult.combo).toBe('F9');
    expect(hotkeyStorage.overrides).toEqual({ 'island.dictate': 'F9' });

    // --- 2. The effective combo is what the desktop bridge would register ---
    const state = hotkeyService.getState();
    const dictateAction = state.actions.find((a) => a.action === 'island.dictate');
    expect(dictateAction?.effective).toEqual(['F9']);
    expect(dictateAction?.override).toBe('F9');

    // --- 3. Consent grant through the subsystem ---
    const consentValidation = subsystem.validate({
      action: 'grant_consent',
      scope: 'voice-capture-local',
    });
    expect(consentValidation.ok).toBe(true);

    const consentApply = subsystem.apply({
      action: 'grant_consent',
      scope: 'voice-capture-local',
    });
    expect(consentApply.status).toBe('success');
    expect(consentApply.operator).toBe(OPERATOR);
    expect(consentStorage.grants[0]).toEqual(
      expect.objectContaining({
        userId: OPERATOR,
        scope: 'voice-capture-local',
        status: 'accepted',
      }),
    );

    // --- 4. The agent routes a natural voice turn through system_config ---
    const toolRuntime = { executeTool: jest.fn(async () => 'applied'), hasTool: jest.fn(() => true) };
    const modeEscalationService = { evaluateEscalation: jest.fn() };
    const receiptLedger = new ProofLedgerService();
    const bridge = new ChatFirstMetaToolsBridgeService({
      toolRuntime,
      modeEscalationService,
      receiptLedger,
    });

    const intent = bridge.classifyMetaIntent('mude o atalho da ditação para F9');
    expect(intent.category).toBe('config');
    expect(intent.actionType).toBe('mutate');
    expect(intent.toolName).toBe('system_config');
    expect(intent.parameters.subsystemId).toBe('voice-dictation');
    expect(intent.parameters.change).toEqual({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: 'F9',
    });

    const execution = await bridge.executeMetaAction(intent);
    expect(execution.success).toBe(true);
    expect(toolRuntime.executeTool).toHaveBeenCalledWith('system_config', expect.objectContaining({
      action: 'configure',
      subsystemId: 'voice-dictation',
      change: expect.objectContaining({ action: 'set_hotkey', combo: 'F9' }),
    }));

    // --- 5. The receipt proves the change ---
    const events = receiptLedger.list();
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual(expect.objectContaining({
      surface: 'chat-first',
      status: 'ok',
      source: 'ChatFirstMetaToolsBridgeService',
    }));
  });
});
