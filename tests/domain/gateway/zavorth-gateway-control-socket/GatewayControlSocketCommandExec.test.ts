import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch';
import {
  GATEWAY_CONTROL_SOCKET_METHODS,
  buildGatewayControlReadyEvent,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketProtocol';

type DispatchHarness = {
  responses: Array<{ id: string | null; result: unknown }>;
  errors: Array<{ id: string | null; code: string; message: string }>;
  deps: Record<string, unknown>;
  send: (payload: unknown) => Promise<void>;
};

function createHarness(overrides: Record<string, unknown> = {}): DispatchHarness {
  const responses: Array<{ id: string | null; result: unknown }> = [];
  const errors: Array<{ id: string | null; code: string; message: string }> = [];
  const deps = {
    resolveSessionId: () => 'session-1',
    createSession: () => 'session-1',
    getChatId: () => 'web:session-1',
    getUserId: () => 'owner-1',
    ensureSession: () => undefined,
    captureBaseline: async () => undefined,
    subscribeRealtime: () => () => undefined,
    buildCanonicalState: async () => ({}),
    buildCanonicalHistory: async () => ({}),
    patchSession: async () => ({}),
    listApprovals: async () => ({}),
    resolveApproval: async () => ({}),
    listArtifacts: async () => ({}),
    readArtifactDiff: async () => ({}),
    previewMemoryRecall: async () => ({}),
    listMemorySources: async () => ({}),
    getProductMode: async () => ({}),
    getModeEscalation: async () => ({}),
    setProductMode: async () => ({}),
    resolveModeEscalation: async () => ({}),
    listCapabilities: async () => ({}),
    enableCapability: async () => ({}),
    disableCapability: async () => ({}),
    previewSelfmod: async () => ({}),
    applySelfmod: async () => ({}),
    rollbackSelfmod: async () => ({}),
    abortChat: async () => ({}),
    buildRuntime: async () => ({}),
    processChatSend: async () => ({}),
    spawnSession: async () => ({}),
    ...overrides,
  };
  const state = { sessionId: 'session-1', heartbeat: null, unsubscribe: null };
  const send = async (payload: unknown): Promise<void> => {
    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify(payload),
      state: state as never,
      deps: deps as never,
      activateSession: async () => undefined,
      sendResponse: (id, result) => {
        responses.push({ id, result });
      },
      sendError: (id, code, message) => {
        errors.push({ id, code, message });
      },
    });
  };
  return { responses, errors, deps, send };
}

describe('command.exec on the gateway control socket', () => {
  it('announces command.exec in the methods list and ready event', () => {
    expect(GATEWAY_CONTROL_SOCKET_METHODS).toContain('command.exec');
    const ready = buildGatewayControlReadyEvent({
      sessionId: 's1',
      chatId: 'c1',
      controlPlane: {} as never,
    });
    expect(ready.methods).toContain('command.exec');
  });

  it('rejects text that is not a slash command', async () => {
    const harness = createHarness();
    await harness.send({ id: 'req-1', method: 'command.exec', params: { text: 'hello' } });
    expect(harness.responses).toHaveLength(0);
    expect(harness.errors).toHaveLength(1);
    expect(harness.errors[0].code).toBe('invalid_params');
  });

  it('replies with a typed error when the surface command bridge is not composed', async () => {
    const harness = createHarness();
    await harness.send({ id: 'req-2', method: 'command.exec', params: { text: '/selfmod history' } });
    expect(harness.errors).toHaveLength(1);
    expect(harness.errors[0].code).toBe('command_unavailable');
    expect(harness.responses).toHaveLength(0);
  });

  it('delegates slash text to the shared surface boundary', async () => {
    const executeSurfaceCommand = jest.fn(async () => ({
      handled: true,
      ok: true,
      summary: 'done',
      messages: ['ok'],
    }));
    const harness = createHarness({ executeSurfaceCommand });
    await harness.send({
      id: 'req-3',
      method: 'command.exec',
      params: { text: '/selfmod preview docs/note.md -- ajuste' },
    });
    expect(harness.errors).toHaveLength(0);
    expect(harness.responses).toHaveLength(1);
    expect(executeSurfaceCommand).toHaveBeenCalledWith({
      text: '/selfmod preview docs/note.md -- ajuste',
      sessionId: 'session-1',
      requestedBy: 'owner-1',
    });
  });
});
