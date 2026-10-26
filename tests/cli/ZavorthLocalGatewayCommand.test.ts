import readline from 'readline/promises';
import { runZavorthLocalGatewayCommand } from '../../src/presentation/cli/ZavorthLocalGatewayCommand.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

jest.mock('../../src/shared/infrastructure/storage/Database.js', () => ({
  Database: {
    getInstance: jest.fn().mockResolvedValue({
      run: jest.fn(),
      prepare: jest.fn().mockReturnValue({ run: jest.fn(), get: jest.fn(), all: jest.fn() }),
    }),
    getActiveInstance: jest.fn().mockReturnValue({
      run: jest.fn(),
      prepare: jest.fn().mockReturnValue({ run: jest.fn(), get: jest.fn(), all: jest.fn() }),
    }),
  },
}));

jest.mock('../../src/presentation/cli/ZavorthCliCommandHelpers.js', () => ({
  buildCliRuntimeFromOverrides: jest.fn().mockResolvedValue({
    agentGateway: {
      handle: jest.fn().mockResolvedValue({ ok: true, output: 'Mocked reply' }),
    },
    commandService: {
      handleCommand: jest.fn().mockResolvedValue({ status: 'not_handled' }),
    },
    surfaceTaskDispatcher: {
      dispatchTaskMessage: jest.fn().mockResolvedValue(undefined),
    },
  }),
}));

describe('runZavorthLocalGatewayCommand', () => {
  let stdoutWriteSpy: jest.SpyInstance;
  let createInterfaceSpy: jest.SpyInstance;

  beforeEach(() => {
    stdoutWriteSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    if (createInterfaceSpy) createInterfaceSpy.mockRestore();
    jest.restoreAllMocks();
  });

  it('runs the channel-agnostic offline gateway REPL and exits cleanly', async () => {
    const questionMock = jest.fn()
      .mockResolvedValueOnce('hello sovereign')
      .mockResolvedValueOnce('exit');
    const closeMock = jest.fn();
    createInterfaceSpy = jest.spyOn(readline, 'createInterface').mockReturnValue(asPartial({
      question: questionMock,
      close: closeMock,
    }));

    const exitCode = await runZavorthLocalGatewayCommand(['--channel=slack', '--userId=tester']);

    expect(exitCode).toBe(0);
    expect(questionMock).toHaveBeenCalledTimes(2);
    expect(closeMock).toHaveBeenCalled();

    // Verify printed outputs
    const printed = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(printed).toContain('Offline Gateway Mock REPL');
    expect(printed).toContain('SLACK');
  });

  it('accepts unknown channels as future mesh surfaces (auto-discovery)', async () => {
    const questionMock = jest.fn().mockResolvedValueOnce('exit');
    const closeMock = jest.fn();
    createInterfaceSpy = jest.spyOn(readline, 'createInterface').mockReturnValue(asPartial({
      question: questionMock,
      close: closeMock,
    }));

    const exitCode = await runZavorthLocalGatewayCommand(['--channel=unsupported_channel']);

    expect(exitCode).toBe(0);
    const printed = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(printed).toContain('UNSUPPORTED-CHANNEL');
  });
});
