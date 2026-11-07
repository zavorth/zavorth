import crypto from 'node:crypto';
import { AgentRunLlmRequestBuilder } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder';;
import { ChannelCapabilityEvidenceStore } from '../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import {
  filterToolsByCapabilityContext,
} from '../../../src/shared/runtime/agent/tools/ToolExposureProfile.js';
import type {
  UniversalAgentEvent,
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalToolExposure,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('C1: Capability-Scoped Toolset & Prompt Cache Stability', () => {
  let evidenceStore: ChannelCapabilityEvidenceStore;
  let builder: AgentRunLlmRequestBuilder;

  beforeEach(() => {
    ChannelCapabilityEvidenceStore.resetForTests();
    evidenceStore = ChannelCapabilityEvidenceStore.getInstance({ dbPath: ':memory:' });
    builder = new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => 'Strict honesty policy.',
    }, evidenceStore);
  });

  afterEach(() => {
    evidenceStore.close();
    ChannelCapabilityEvidenceStore.resetForTests();
  });

  function createTestRun(tools: UniversalToolExposure[], events: UniversalAgentEvent[] = []): UniversalAgentRun {
    return {
      id: 'run-test-1',
      sessionId: 'session-123',
      userId: 'user-1',
      workspace: 'ws-1',
      input: 'Please react to this message',
      status: 'running',
      toolExposure: {
        mode: 'standard',
        summary: 'test tools',
        tools,
      },
      approvals: [],
      events,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metadata: {},
    };
  }

  function createTestRequest(channel: string, chatId?: string): UniversalAgentRequest {
    return {
      id: 'req-1',
      userId: 'user-1',
      channel,
      text: 'Please react to this message',
      metadata: chatId ? { chatId } : {},
    };
  }

  it('(a) chat without reactions suppresses "react" from both toolDefinitions and emulated tools text', () => {
    // Record chat evidence where reactions are disabled (e.g. group chat)
    evidenceStore.recordEvidence({
      channelId: 'telegram',
      chatId: 'group-restricted',
      affordanceId: 'reactions',
      source: 'observed',
      available: false,
      reason: 'REACTION_INVALID: chat does not support reactions',
    });

    const candidateTools: UniversalToolExposure[] = [
      { id: 'read_file', label: 'Read File', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'file', requiredTrustLevel: 'read_only', tags: ['file', 'read'], exposure: 'on-demand' } } },
      { id: 'react', label: 'React with Emoji', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'social', requiredTrustLevel: 'read_only', tags: ['reaction', 'reactions', 'react', 'emoji'], exposure: 'on-demand' } } },
      { id: 'get_datetime', label: 'Get DateTime', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'utility', requiredTrustLevel: 'read_only', tags: ['time', 'datetime'], exposure: 'on-demand' } } },
    ];

    const run = createTestRun(candidateTools);
    const request = createTestRequest('telegram', 'group-restricted');

    const messages = builder.buildMessages(run, request);
    const systemMessage = messages.find((m) => m.role === 'system')?.content || '';

    // Verify 'react' is NOT in visible tools
    expect(systemMessage).not.toContain('Visible tools for this step: read_file, react');
    expect(systemMessage).toContain('Visible tools for this step: get_datetime, read_file.');

    // Verify injected motive notice in English
    expect(systemMessage).toContain('reactions unavailable in this chat');
    expect(systemMessage).toContain('use buttons or text fallback');

    // Also check emulated tools specification path
    const emulatedSpecRun: UniversalAgentRun = {
      ...run,
      modelProfile: { providerLabel: 'test-provider', modelLabel: 'emulated-model' },
      metadata: { providerName: 'test-provider', modelName: 'emulated-model' },
    };

    const emulatedMessages = builder.buildMessages(emulatedSpecRun, request);
    const emulatedSys = emulatedMessages.find((m) => m.role === 'system')?.content || '';
    expect(emulatedSys).not.toContain('Available tools: read_file, react');
  });

  it('(b) prompt prefix hash is 100% stable between turns when capability context is unchanged', () => {
    const candidateTools: UniversalToolExposure[] = [
      { id: 'get_datetime', label: 'Get DateTime', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'utility', requiredTrustLevel: 'read_only', tags: ['time', 'datetime'], exposure: 'on-demand' } } },
      { id: 'read_file', label: 'Read File', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'file', requiredTrustLevel: 'read_only', tags: ['file', 'read'], exposure: 'on-demand' } } },
      { id: 'react', label: 'React with Emoji', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'social', requiredTrustLevel: 'read_only', tags: ['reaction', 'reactions', 'react', 'emoji'], exposure: 'on-demand' } } },
    ];

    const runTurn1 = createTestRun(candidateTools, []);
    const requestTurn1 = createTestRequest('telegram', 'normal-chat');

    const messagesTurn1 = builder.buildMessages(runTurn1, requestTurn1);
    const systemPrompt1 = messagesTurn1.find((m) => m.role === 'system')?.content || '';
    const hash1 = crypto.createHash('sha256').update(systemPrompt1).digest('hex');

    // Turn 2 with identical capabilities and toolset
    const runTurn2 = createTestRun(candidateTools, []);
    const requestTurn2 = createTestRequest('telegram', 'normal-chat');

    const messagesTurn2 = builder.buildMessages(runTurn2, requestTurn2);
    const systemPrompt2 = messagesTurn2.find((m) => m.role === 'system')?.content || '';
    const hash2 = crypto.createHash('sha256').update(systemPrompt2).digest('hex');

    expect(hash1).toBe(hash2);
  });

  it('(c) capability change mid-turn is deferred and only applied on the next turn', () => {
    const candidateTools: UniversalToolExposure[] = [
      { id: 'get_datetime', label: 'Get DateTime', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'utility', requiredTrustLevel: 'read_only', tags: ['time', 'datetime'], exposure: 'on-demand' } } },
      { id: 'read_file', label: 'Read File', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'file', requiredTrustLevel: 'read_only', tags: ['file', 'read'], exposure: 'on-demand' } } },
      { id: 'react', label: 'React with Emoji', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'social', requiredTrustLevel: 'read_only', tags: ['reaction', 'reactions', 'react', 'emoji'], exposure: 'on-demand' } } },
    ];

    // Capability context changes mid-turn: reactions become unavailable
    const capabilityContextDisabled = {
      platform: 'telegram',
      chatId: 'active-chat',
      supportsInlineButtons: true,
      supportsSlashCommands: true,
      supportsFreeText: true,
      supportsReactions: false,
      supportsProgressLiveEdit: true,
      supportsVoiceReply: true,
      supportsUrlButton: true,
      evidenceSource: 'observed' as const,
      hints: [],
    };

    // Mid-turn call: isTurnActive is true, previousTools given
    const midTurnResult = filterToolsByCapabilityContext(
      candidateTools,
      capabilityContextDisabled,
      { isTurnActive: true, previousTools: candidateTools },
    );

    // During active turn: change was deferred, visible tools remain identical to previous
    expect(midTurnResult.visibleTools.map((t) => t.id)).toEqual(['get_datetime', 'read_file', 'react']);
    expect(midTurnResult.notices[0]).toContain('Deferred toolset update to next turn');

    // Next turn call: isTurnActive is false
    const nextTurnResult = filterToolsByCapabilityContext(
      candidateTools,
      capabilityContextDisabled,
      { isTurnActive: false },
    );

    // In the new turn: 'react' is removed and notice is emitted
    expect(nextTurnResult.visibleTools.map((t) => t.id)).toEqual(['get_datetime', 'read_file']);
    expect(nextTurnResult.removedTools.some((r) => r.tool.id === 'react')).toBe(true);
    expect(nextTurnResult.notices[0]).toContain('reactions unavailable in this chat');
  });

  it('(d) preserves caller order exactly when capabilityContext is null or undefined', () => {
    const unorderedTools: UniversalToolExposure[] = [
      { id: 'z_tool', label: 'Z Tool', risk: 'safe', requiresApproval: false },
      { id: 'a_tool', label: 'A Tool', risk: 'safe', requiresApproval: false },
      { id: 'm_tool', label: 'M Tool', risk: 'safe', requiresApproval: false },
    ];

    const resNull = filterToolsByCapabilityContext(unorderedTools, null);
    expect(resNull.visibleTools.map((t) => t.id)).toEqual(['z_tool', 'a_tool', 'm_tool']);

    const resUndefined = filterToolsByCapabilityContext(unorderedTools, undefined);
    expect(resUndefined.visibleTools.map((t) => t.id)).toEqual(['z_tool', 'a_tool', 'm_tool']);
  });

  it('(e) filters real tool aliases (send_reaction, progress_live_edit, request_voice_input) based on affordances', () => {
    const aliasTools: UniversalToolExposure[] = [
      { id: 'send_reaction', label: 'Send Reaction', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'social', requiredTrustLevel: 'read_only', tags: ['reaction', 'reactions', 'react', 'emoji'], exposure: 'on-demand' } } },
      { id: 'progress_live_edit', label: 'Live Edit', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'editing', requiredTrustLevel: 'workspace_write', tags: ['live-edit', 'message-edit', 'progress-edit'], exposure: 'on-demand' } } },
      { id: 'request_voice_input', label: 'Voice Input', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'media', requiredTrustLevel: 'workspace_write', tags: ['voice', 'voice-reply', 'tts', 'stt', 'speech'], exposure: 'on-demand' } } },
      { id: 'read_file', label: 'Read File', risk: 'safe', requiresApproval: false, metadata: { declarative: { category: 'file', requiredTrustLevel: 'read_only', tags: ['file', 'read'], exposure: 'on-demand' } } },
    ];

    const context = {
      platform: 'telegram',
      chatId: 'test-chat',
      supportsInlineButtons: true,
      supportsSlashCommands: true,
      supportsFreeText: true,
      supportsReactions: true,
      supportsProgressLiveEdit: false, // disabled
      supportsVoiceReply: false, // disabled
      supportsUrlButton: true,
      evidenceSource: 'observed' as const,
      hints: [],
    };

    const res = filterToolsByCapabilityContext(aliasTools, context);
    const visibleIds = res.visibleTools.map((t) => t.id);

    expect(visibleIds).toContain('read_file');
    expect(visibleIds).toContain('send_reaction');
    expect(visibleIds).not.toContain('progress_live_edit');
    expect(visibleIds).not.toContain('request_voice_input');
    expect(res.removedTools.map((r) => r.tool.id)).toEqual(['progress_live_edit', 'request_voice_input']);
  });
});

