import {
  bindSessionForkRuntime,
  requireSessionForkRuntime,
  resolveSessionForkRuntime,
  SessionForkRuntimeUnavailableError,
  type SessionForkPort,
} from '../../src/shared/infrastructure/storage/SessionForkRuntime.js';

function owner(): SessionForkPort {
  return {
    forkFromTurn: () => ({
      ok: false,
      newSessionId: '',
      parentSessionId: '',
      retainedTurns: 0,
      title: '',
      forkedAt: '',
      surface: 'test',
      error: 'not used',
      reason: 'not-found',
    }),
    forkWholeSession: () => ({
      ok: false,
      newSessionId: '',
      parentSessionId: '',
      retainedTurns: 0,
      title: '',
      forkedAt: '',
      surface: 'test',
      error: 'not used',
      reason: 'not-found',
    }),
  };
}

describe('SessionForkRuntime binding', () => {
  afterEach(() => {
    bindSessionForkRuntime(null);
  });

  it('binds one owner idempotently', () => {
    const runtime = owner();
    bindSessionForkRuntime(runtime);
    bindSessionForkRuntime(runtime);

    expect(resolveSessionForkRuntime()).toBe(runtime);
    expect(requireSessionForkRuntime()).toBe(runtime);
  });

  it('refuses a competing owner', () => {
    bindSessionForkRuntime(owner());

    expect(() => bindSessionForkRuntime(owner())).toThrow(
      'A different session fork runtime is already bound',
    );
  });

  it('fails closed when no owner is bound', () => {
    expect(resolveSessionForkRuntime()).toBeNull();
    expect(() => requireSessionForkRuntime()).toThrow(SessionForkRuntimeUnavailableError);
  });
});
