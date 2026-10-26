import { AgentRunLlmRuntimeExecutor } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRuntimeExecutor.js';
import { withLlmAbortSource } from '../../../src/domain/execution/infrastructure/agent/flows/LlmAbortSource.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function abortError(): Error {
  const error = new Error('This operation was aborted');
  error.name = 'AbortError';
  return error;
}

function request(): UniversalAgentRequest {
  return { userId: 'user-1', channel: 'cli', text: 'Hello.', requestedTools: [] };
}

function run(): UniversalAgentRun {
  return {
    id: 'run-abort-1',
    traceId: 'trace-1',
    requestId: 'request-1',
    sessionId: 'session-1',
    userId: 'user-1',
    channel: 'cli',
    title: 'Hello.',
    input: 'Hello.',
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

function route() {
  return {
    source: 'LlmRuntimeService',
    requestedProviderName: 'test',
    primaryProviderName: 'test',
    providerName: 'test',
    modelName: 'test-model',
    fallbackAllowed: false,
    fallbackUsed: false,
  };
}

describe('AgentRunLlmRuntimeExecutor abort attribution', () => {
  it('names an unknown source when the provider aborts without steering or voice', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => {
        throw abortError();
      }),
      getPreferredProviderName: jest.fn(() => 'test'),
    };
    const steeringStream = {
      snapshot: jest.fn(() => ({ sequence: 0, frames: [] })),
      waitForNewerThan: jest.fn(async () => undefined),
    };
    const executor = new AgentRunLlmRuntimeExecutor({
      llmRuntime: asPartial(llmRuntime),
      steeringStream: asPartial(steeringStream),
    });

    await expect(executor.executeIfAvailable(run(), request())).rejects.toThrow(
      /LLM call aborted \(source: unknown/,
    );
  });

  it('names live-steering when an interrupt preceded the abort', async () => {
    let calls = 0;
    const llmRuntime = {
      chatDetailed: jest.fn((): Promise<never> => {
        calls += 1;
        if (calls === 1) {
          return new Promise<never>(() => undefined);
        }
        return Promise.reject(abortError());
      }),
      getPreferredProviderName: jest.fn(() => 'test'),
    };
    const frame = {
      sequence: 1,
      steeringId: 'st-1',
      ackId: 'ack-1',
      source: 'operator',
      action: 'accepted',
      status: 'accepted',
      text: 'be brief',
    };
    let snapshotCalls = 0;
    const steeringStream = {
      snapshot: jest.fn(() => {
        snapshotCalls += 1;
        // Cursor init plus the first collect see the frame; later collects see none.
        return snapshotCalls <= 2
          ? { sequence: 0, frames: [frame] }
          : { sequence: 1, frames: [] };
      }),
      waitForNewerThan: jest.fn(async () => undefined),
    };
    const executor = new AgentRunLlmRuntimeExecutor({
      llmRuntime: asPartial(llmRuntime),
      steeringStream: asPartial(steeringStream),
    });

    await expect(executor.executeIfAvailable(run(), request())).rejects.toThrow(
      /LLM call aborted \(source: live-steering/,
    );
  });

  it('passes non-abort errors through untouched', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => {
        throw new Error('provider exploded');
      }),
      getPreferredProviderName: jest.fn(() => 'test'),
    };
    const executor = new AgentRunLlmRuntimeExecutor({ llmRuntime: asPartial(llmRuntime) });

    await expect(executor.executeIfAvailable(run(), request())).rejects.toThrow('provider exploded');
  });
});

describe('withLlmAbortSource', () => {
  it('keeps AbortError identity while naming the source', () => {
    const attributed = withLlmAbortSource(abortError(), { externalSignalAborted: true });
    expect(attributed.name).toBe('AbortError');
    expect(attributed.message).toMatch(/source: external-signal/);
    expect(attributed.cause).toBeInstanceOf(Error);
  });

  it('returns non-abort errors unchanged', () => {
    const original = new Error('boom');
    expect(withLlmAbortSource(original, {})).toBe(original);
  });
});
