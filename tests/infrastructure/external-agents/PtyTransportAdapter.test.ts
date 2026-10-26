import { EventEmitter } from 'node:events';
import {
  PtyTransportAdapter,
  type IPtyModule,
  type IPtyProcess,
  type IPtyForkOptions,
} from '../../../src/shared/infrastructure/external-agents/PtyTransportAdapter.js';
import { ZavorthProcessKillswitch } from '../../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

class MockPtyProcess extends EventEmitter implements IPtyProcess {
  public pid = 65432;
  public cols = 120;
  public rows = 40;
  public process = 'mock-pty';
  public written: string[] = [];

  public write(data: string): void {
    this.written.push(data);
  }

  public kill = jest.fn();

  public simulateData(data: string): void {
    this.emit('data', data);
  }

  public simulateExit(code: number): void {
    this.emit('exit', code);
  }
}

describe('PtyTransportAdapter (PLANO-5 L6 / U4)', () => {
  let mockProcess: MockPtyProcess;
  let mockPtyModule: IPtyModule;
  let killswitch: ZavorthProcessKillswitch;

  beforeEach(() => {
    mockProcess = new MockPtyProcess();
    mockPtyModule = {
      spawn: jest.fn((_file: string, _args: string[] | string, _opts: IPtyForkOptions) => mockProcess),
    };
    killswitch = ZavorthProcessKillswitch.getInstance();
  });

  it('executes in PTY mode with deterministic marker completion and degradation notice', async () => {
    const adapter = new PtyTransportAdapter({
      ptyModule: mockPtyModule,
      killswitch,
    });
    expect(adapter.getIsAvailable()).toBe(true);

    const executePromise = adapter.execute({
      invocationId: 'pty-inv-1',
      profileId: 'agent-tui',
      command: 'tui-agent',
      args: ['start'],
      inputText: 'do work',
      completionStrategy: {
        markerToken: '__DONE_TOKEN__',
      },
    });

    // Verify spawn options
    expect(mockPtyModule.spawn).toHaveBeenCalledWith(
      'tui-agent',
      ['start'],
      expect.objectContaining({ cols: 120, rows: 40 }),
    );

    // Verify stdin write
    expect(mockProcess.written.join('')).toContain('do work\n');

    // Simulate streaming terminal output with sensitive key and marker
    mockProcess.simulateData('\u001b[32mStarting TUI session...\u001b[0m\r\n');
    mockProcess.simulateData('Result: API_KEY=secret-token-1234567890\r\n');
    mockProcess.simulateData('__DONE_TOKEN__');

    const result = await executePromise;

    expect(result.completionMode).toBe('structured-marker');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain('secret-token-1234567890');
    expect(result.stdout).toContain('API_KEY=[redacted]');
    expect(result.stdout).not.toContain('__DONE_TOKEN__');

    // Verify SHA-256 transcript hash
    expect(result.rawTranscriptSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.transcriptBytes).toBeGreaterThan(0);

    // Verify explicit degradation notice
    expect(result.degradationNotice).toBeDefined();
    expect(result.degradationNotice?.to).toBe('pty');
    expect(result.degradationNotice?.classification).toBe('unknown');
    expect(result.degradationNotice?.reason).toContain('Degraded to PTY');
  });

  it('handles process exit detection mode', async () => {
    const adapter = new PtyTransportAdapter({
      ptyModule: mockPtyModule,
      killswitch,
    });

    const executePromise = adapter.execute({
      invocationId: 'pty-inv-exit',
      profileId: 'agent-quick',
      command: 'quick-exit',
      args: [],
    });

    mockProcess.simulateData('quick output\r\n');
    mockProcess.simulateExit(0);

    const result = await executePromise;
    expect(result.completionMode).toBe('exit-code');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('quick output');
  });

  it('fails closed when pty module is unavailable', async () => {
    const adapter = new PtyTransportAdapter({
      ptyModule: undefined,
    });
    // In test environment without forced module, if node-pty isn't injected it should throw or fail
    if (!adapter.getIsAvailable()) {
      await expect(
        adapter.execute({
          invocationId: 'pty-fail',
          profileId: 'agent-pty',
          command: 'cmd',
          args: [],
        }),
      ).rejects.toThrow(/unavailable/);
    }
  });

  it('integrates PTY transport into ZavorthExternalAgentGatewayService', async () => {
    const adapter = new PtyTransportAdapter({
      ptyModule: mockPtyModule,
      killswitch,
    });

    const gateway = new ZavorthExternalAgentGatewayService({
      ptyAdapter: adapter,
    });

    gateway.registerProfile({
      id: 'interactive-agent',
      adapter: 'pty',
      command: 'tui-tool',
      enableLive: true,
      approvalGranted: true,
    });

    const invokePromise = gateway.invoke({
      profileId: 'interactive-agent',
      prompt: 'run terminal tool',
      approvalGranted: true,
    });

    mockProcess.simulateData('Interactive tool finished.\r\n');
    mockProcess.simulateExit(0);

    const receipt = await invokePromise;
    expect(receipt.status).toBe('completed');
    expect(receipt.execution.transportUsed).toBe('pty');
    expect(receipt.output.stdout).toContain('Interactive tool finished');
    expect(receipt.transportNotices).toBeDefined();
    expect(receipt.transportNotices?.some((n) => n.to === 'pty')).toBe(true);
  });
});
