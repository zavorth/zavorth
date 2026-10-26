import {
  matchesIntentTools,
  resolveIntentToolNames,
} from '../../../../src/shared/runtime/agent/tools/IntentDrivenExposure.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

function baseRun(): UniversalAgentRun {
  return {
    id: 'run-1',
    traceId: 'trace-1',
    requestId: 'request-1',
    sessionId: 'session-1',
    userId: 'user-1',
    channel: 'cli',
    title: 'intent',
    input: 'intent',
    status: 'running',
    createdAt: '2026-05-21T00:00:00.000Z',
    updatedAt: '2026-05-21T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: { mode: 'safe', summary: '', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'test', modelLabel: 'test-model', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
  };
}

function baseRequest(): UniversalAgentRequest {
  return { userId: 'user-1', channel: 'cli', text: 'call the external agent', requestedTools: [] };
}

describe('IntentDrivenExposure', () => {
  it('returns empty when no structured intent signals exist', () => {
    expect(resolveIntentToolNames({ request: baseRequest(), run: baseRun() })).toEqual([]);
    expect(resolveIntentToolNames({})).toEqual([]);
  });

  it('collects explicit caller requests case-insensitively without duplicates', () => {
    const request = { ...baseRequest(), requestedTools: ['Zavorth_Delegate', 'zavorth_delegate'] };
    expect(resolveIntentToolNames({ request, run: baseRun() })).toEqual(['zavorth_delegate']);
  });

  it('collects discovery recommendations and hint names', () => {
    const run = {
      ...baseRun(),
      metadata: {
        naturalCapabilityDiscovery: {
          recommendedToolNames: ['Agent_Manager'],
          recommendations: [{ toolIds: ['zavorth_delegate', 'agent_manager'] }],
          toolHintProfile: { recommendedToolNames: ['plugin_suggest'] },
        },
      },
    };
    expect(resolveIntentToolNames({ request: baseRequest(), run }).sort()).toEqual(
      ['agent_manager', 'plugin_suggest', 'zavorth_delegate'],
    );
  });

  it('never returns quarantined tools even when named', () => {
    const run = {
      ...baseRun(),
      metadata: {
        naturalCapabilityDiscovery: {
          recommendedToolNames: ['zavorth_delegate'],
          recommendations: [],
          toolHintProfile: {},
          quarantine: { blockedToolIds: ['zavorth_delegate'] },
        },
      },
    };
    expect(resolveIntentToolNames({ request: baseRequest(), run })).toEqual([]);
  });

  it('matches aliases case-insensitively', () => {
    const intent = new Set(['zavorth_delegate']);
    expect(matchesIntentTools(['delegate', 'zavorth_delegate'], intent)).toBe(true);
    expect(matchesIntentTools(['ZAVORTH_DELEGATE'], intent)).toBe(true);
    expect(matchesIntentTools(['read_file'], intent)).toBe(false);
    expect(matchesIntentTools([], intent)).toBe(false);
  });
});
