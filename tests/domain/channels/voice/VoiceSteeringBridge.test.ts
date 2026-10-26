import { VoiceSteeringBridge, createVoiceSteeringBridgeFromGateway, type VoiceSteeringGatewayLike } from '../../../../src/domain/channels/voice/VoiceSteeringBridge';

function makeBridge(runs: Array<{ id: string; status: string; sessionId?: string | null }>) {
  const steered: Array<{ runId: string; text: string; source: string }> = [];
  const bridge = new VoiceSteeringBridge({
    listActiveRuns: () => runs
      .filter((run) => ['running', 'pending', 'queued', 'planning'].includes(run.status))
      .map((run) => ({ runId: run.id, sessionId: run.sessionId ?? null, status: run.status, updatedAt: new Date().toISOString() })),
    recordSteering: ({ runId, text, source }) => {
      steered.push({ runId, text, source });
      return { ok: true, steeringId: `steer-${steered.length}` };
    },
  });
  return { bridge, steered };
}

describe('VoiceSteeringBridge', () => {
  it('routes a bound duplex utterance to the active run as steering', async () => {
    const { bridge, steered } = makeBridge([{ id: 'run-1', status: 'running' }]);

    const result = await bridge.steer({
      transcript: 'use the other address instead',
      duplexSessionId: 'duplex-1',
      boundRunId: 'run-1',
    });

    expect(result.steered).toBe(true);
    expect(result.runId).toBe('run-1');
    expect(result.steeringId).toBe('steer-1');
    expect(steered[0]).toEqual(expect.objectContaining({
      runId: 'run-1',
      text: 'use the other address instead',
      source: 'voice-duplex:duplex-1',
    }));
  });

  it('steering mode binds to the single active run', async () => {
    const { bridge } = makeBridge([{ id: 'run-42', status: 'running' }]);

    const result = await bridge.steer({
      transcript: 'add the invoice too',
      duplexSessionId: 'duplex-2',
      steeringMode: true,
    });

    expect(result.steered).toBe(true);
    expect(result.runId).toBe('run-42');
  });

  it('free text alone never activates steering', async () => {
    const { bridge, steered } = makeBridge([{ id: 'run-1', status: 'running' }]);

    const result = await bridge.steer({
      transcript: 'use the other address',
      duplexSessionId: 'duplex-3',
    });

    expect(result.steered).toBe(false);
    expect(result.reason).toContain('No structured binding');
    expect(steered).toHaveLength(0);
  });

  it('falls back to chat when no run is active', async () => {
    const { bridge } = makeBridge([]);

    const result = await bridge.steer({
      transcript: 'anything',
      duplexSessionId: 'duplex-4',
      boundRunId: 'run-x',
    });

    expect(result.steered).toBe(false);
    expect(result.reason).toContain('No active run');
  });

  it('refuses steering mode when multiple runs are active', async () => {
    const { bridge } = makeBridge([
      { id: 'run-a', status: 'running' },
      { id: 'run-b', status: 'running' },
    ]);

    const result = await bridge.steer({
      transcript: 'which one?',
      duplexSessionId: 'duplex-5',
      steeringMode: true,
    });

    expect(result.steered).toBe(false);
    expect(result.reason).toContain('Multiple active runs');
  });

  it('rejects a bound run that is no longer active', async () => {
    const { bridge } = makeBridge([{ id: 'run-live', status: 'running' }]);

    const result = await bridge.steer({
      transcript: 'keep going',
      duplexSessionId: 'duplex-6',
      boundRunId: 'run-finished',
    });

    expect(result.steered).toBe(false);
    expect(result.reason).toContain('not active');
  });

  it('reports honest failure when the run rejects steering', async () => {
    const bridge = new VoiceSteeringBridge({
      listActiveRuns: () => [{ runId: 'run-1', sessionId: null, status: 'running', updatedAt: new Date().toISOString() }],
      recordSteering: () => ({ ok: false, error: 'run_is_terminal' }),
    });

    const result = await bridge.steer({
      transcript: 'stop now',
      duplexSessionId: 'duplex-7',
      boundRunId: 'run-1',
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toContain('run_is_terminal');
  });

  it('ignores terminal runs when listing active targets', () => {
    const { bridge } = makeBridge([
      { id: 'run-done', status: 'completed' },
      { id: 'run-failed', status: 'failed' },
      { id: 'run-live', status: 'running' },
    ]);

    const candidate = bridge.resolveCandidate({
      transcript: 'x',
      duplexSessionId: 'd',
      steeringMode: true,
    });

    expect(candidate.target?.runId).toBe('run-live');
  });
});

describe('createVoiceSteeringBridgeFromGateway', () => {
  it('builds a bridge from a gateway with the required surface', () => {
    const gateway: VoiceSteeringGatewayLike = {
      listRuns: () => [{ id: 'run-1', status: 'running', updatedAt: new Date().toISOString() }],
      steer: ({ text }) => ({ ok: true, run: { id: 'run-1' }, steering: { id: `steer-${text.length}` }, error: null }),
    };

    const bridge = createVoiceSteeringBridgeFromGateway(gateway);
    expect(bridge).not.toBeNull();
  });

  it('returns null for a gateway without the required surface', () => {
    expect(createVoiceSteeringBridgeFromGateway({} as VoiceSteeringGatewayLike)).toBeNull();
  });

  it('filters to active statuses through the gateway adapter', async () => {
    const gateway: VoiceSteeringGatewayLike = {
      listRuns: () => [
        { id: 'run-a', status: 'completed', updatedAt: new Date().toISOString() },
        { id: 'run-b', status: 'running', sessionId: 'sess-b', updatedAt: new Date().toISOString() },
      ],
      steer: () => ({ ok: false, run: null, steering: null, error: 'noop' }),
    };
    const bridge = createVoiceSteeringBridgeFromGateway(gateway);
    expect(bridge).not.toBeNull();

    const candidate = bridge!.resolveCandidate({
      transcript: 'hello',
      duplexSessionId: 'd',
      steeringMode: true,
    });
    expect(candidate.target?.runId).toBe('run-b');
  });
});
