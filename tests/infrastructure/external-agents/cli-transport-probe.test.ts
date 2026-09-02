import { describe, it, expect } from 'vitest';
import { CliTransportProbe } from '../../../src/infrastructure/external-agents/CliTransportProbe.js';
import type { TransportProbeRequest } from '../../../src/domain/external-agents/TransportProbeResult.js';

function requestFor(overrides: Partial<TransportProbeRequest> = {}): TransportProbeRequest {
  return { kind: 'cli', command: null, args: null, endpoint: null, cwd: null, ...overrides };
}

describe('CliTransportProbe', () => {
  it('is unavailable when no command is declared', async () => {
    const probe = new CliTransportProbe();
    const detail = await probe.probe(requestFor({ command: null }));
    expect(detail.kind).toBe('cli');
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('No command declared');
  });

  it('is unavailable when the binary is not found on PATH', async () => {
    const probe = new CliTransportProbe({
      locateBinaries: async () => [],
    });
    const detail = await probe.probe(requestFor({ command: 'missing-agent' }));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('Command not found on PATH: missing-agent');
  });

  it('is unavailable when locating the binary fails with permission denied', async () => {
    const probe = new CliTransportProbe({
      locateBinaries: async () => {
        throw new Error('EACCES: permission denied');
      },
    });
    const detail = await probe.probe(requestFor({ command: 'locked-agent' }));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('not executable (permission denied)');
  });

  it('is unavailable when locating the binary fails for another reason', async () => {
    const probe = new CliTransportProbe({
      locateBinaries: async () => {
        throw new Error('locator exploded');
      },
    });
    const detail = await probe.probe(requestFor({ command: 'anything' }));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('locator exploded');
  });

  it('is ok when --help exits 0', async () => {
    const seenArgs: string[][] = [];
    const probe = new CliTransportProbe({
      locateBinaries: async () => ['C:/tools/agent.exe'],
      runProcess: async (_command, args) => {
        seenArgs.push([...args]);
        return { exitCode: 0, output: 'usage: agent [--flag]' };
      },
    });
    const detail = await probe.probe(requestFor({ command: 'agent' }));
    expect(detail.status).toBe('ok');
    expect(detail.error).toBeNull();
    expect(detail.metadata.helpFlag).toBe('--help');
    expect(detail.metadata.path).toBe('C:/tools/agent.exe');
    expect(seenArgs).toEqual([['--help']]);
  });

  it('falls back to -h when --help exits non-zero, then succeeds', async () => {
    const seenFlags: string[] = [];
    const probe = new CliTransportProbe({
      locateBinaries: async () => ['/usr/bin/agent'],
      runProcess: async (_command, args) => {
        seenFlags.push(args[0]);
        if (args[0] === '--help') {
          return { exitCode: 1, output: 'unknown option --help' };
        }
        return { exitCode: 0, output: 'usage: agent' };
      },
    });
    const detail = await probe.probe(requestFor({ command: 'agent' }));
    expect(detail.status).toBe('ok');
    expect(detail.metadata.helpFlag).toBe('-h');
    expect(seenFlags).toEqual(['--help', '-h']);
  });

  it('skips a broken first candidate and succeeds on the next', async () => {
    const probedPaths: string[] = [];
    const probe = new CliTransportProbe({
      locateBinaries: async () => ['C:/Windows/broken-alias.exe', 'C:/tools/real-agent.exe'],
      runProcess: async (command) => {
        probedPaths.push(command);
        if (command.includes('broken-alias')) {
          return { exitCode: null, output: '' };
        }
        return { exitCode: 0, output: 'usage: agent' };
      },
    });
    const detail = await probe.probe(requestFor({ command: 'agent' }));
    expect(detail.status).toBe('ok');
    expect(detail.metadata.path).toBe('C:/tools/real-agent.exe');
    expect(probedPaths[0]).toContain('broken-alias');
  });

  it('is unavailable when both help flags exit non-zero (crash case)', async () => {
    const probe = new CliTransportProbe({
      locateBinaries: async () => ['/usr/bin/broken-agent'],
      runProcess: async () => ({ exitCode: 9, output: 'bad option' }),
    });
    const detail = await probe.probe(requestFor({ command: 'broken-agent' }));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('neither --help nor -h answered');
    expect(detail.error).toContain('exit code: 9');
  });

  it('is unavailable when the binary hangs past the timeout on both flags', async () => {
    const probe = new CliTransportProbe({
      locateBinaries: async () => ['/usr/bin/tty-only-agent'],
      runProcess: async () => new Promise((resolve) => setTimeout(() => resolve({ exitCode: null, output: '' }), 500)),
    });
    const detail = await probe.probe(requestFor({ command: 'tty-only-agent' }), 10);
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('exit code: timeout');
  }, 15_000);

  it('is degraded when skipHelpProbe is set (presence verified only)', async () => {
    const probe = new CliTransportProbe({
      locateBinaries: async () => ['/usr/bin/agent'],
      runProcess: async () => {
        throw new Error('should not run the binary');
      },
    });
    const detail = await probe.probe(requestFor({ command: 'agent' }), 8_000, { skipHelpProbe: true });
    expect(detail.status).toBe('degraded');
    expect(detail.error).toContain('help probe skipped');
    expect(detail.metadata.path).toBe('/usr/bin/agent');
  });

  it('passes the declared cwd to the process runner', async () => {
    let receivedCwd: string | null = null;
    const probe = new CliTransportProbe({
      locateBinaries: async () => ['/usr/bin/agent'],
      runProcess: async (_command, _args, _timeout, cwd) => {
        receivedCwd = cwd;
        return { exitCode: 0, output: '' };
      },
    });
    await probe.probe(requestFor({ command: 'agent', cwd: 'C:/work' }));
    expect(receivedCwd).toBe('C:/work');
  });

  it('integrates with the real node binary answering --help', async () => {
    const probe = new CliTransportProbe();
    const detail = await probe.probe(requestFor({ command: process.execPath }));
    expect(detail.status).toBe('ok');
    expect(detail.error).toBeNull();
  }, 30_000);
});
