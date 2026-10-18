import {
  RunningDaemonDiscoverySource,
  parsePsOutput,
  parseTasklistOutput,
} from '../../../src/infrastructure/discovery/RunningDaemonDiscoverySource.js';

describe('RunningDaemonDiscoverySource (discovery P1.b.3)', () => {
  it('maps running processes to raw candidates without any classification', async () => {
    const source = new RunningDaemonDiscoverySource({
      listProcesses: () => [
        { pid: '123', name: 'zavorth-daemon', command: 'zavorth-daemon --serve' },
        { pid: '456', name: 'git' },
      ],
    });

    const result = await source.collect();
    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(2);
    // Deterministic order: sorted by name then pid — stable across runs.
    expect(result.candidates.map((c) => (c.rawManifest as Record<string, unknown>).name)).toEqual(['git', 'zavorth-daemon']);
    expect(result.candidates[0]?.sourceKind).toBe('running-daemon');
    expect(result.candidates[0]?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(result.candidates[0]?.evidence[0]).toContain('reported running process "git" (pid 456)');
    expect(result.candidates[0]?.rawManifest).toEqual({ pid: '456', name: 'git' });
    expect(result.candidates[1]?.evidence[0]).toContain('reported running process "zavorth-daemon" (pid 123)');
    expect(result.candidates[1]?.rawManifest).toEqual({ pid: '123', name: 'zavorth-daemon', command: 'zavorth-daemon --serve' });
    // Different pids keep different identities even with identical names.
    expect(result.candidates[0]?.fingerprint).not.toBe(result.candidates[1]?.fingerprint);
  });

  it('sorts deterministically and bounds the batch to the configured limit', async () => {
    const source = new RunningDaemonDiscoverySource({
      limit: 2,
      listProcesses: () => [
        { pid: '300', name: 'zulu' },
        { pid: '100', name: 'alpha' },
        { pid: '200', name: 'alpha' },
      ],
    });

    const result = await source.collect();
    expect(result.candidates).toHaveLength(2);
    const names = result.candidates.map((candidate) => (candidate.rawManifest as Record<string, unknown>).name);
    expect(names).toEqual(['alpha', 'alpha']);
    expect(result.warnings.join(' ')).toContain('bounded to 2 of 3');
  });

  it('skips records without a usable anchor, with a counted receipt', async () => {
    const source = new RunningDaemonDiscoverySource({
      listProcesses: () => [{ pid: '', name: '' }, { pid: '77', name: 'keeper' }],
    });
    const result = await source.collect();
    expect(result.candidates).toHaveLength(1);
    expect(result.warnings).toEqual(['process listing skipped 1 record(s) without a usable anchor']);
  });

  it('degrades a failing process listing into a warning, never a rejection', async () => {
    const source = new RunningDaemonDiscoverySource({
      listProcesses: () => {
        throw new Error('tasklist unavailable');
      },
    });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('process listing failed: tasklist unavailable');
  });

  it('tokenizes tasklist CSV output mechanically', () => {
    const records = parseTasklistOutput('"chrome.exe","1234","Console","1","45,678 K"\n"git.exe","999","Console","1","2,048 K"');
    expect(records).toEqual([
      { pid: '1234', name: 'chrome.exe' },
      { pid: '999', name: 'git.exe' },
    ]);
    expect(parseTasklistOutput('')).toEqual([]);
  });

  it('tokenizes ps output mechanically', () => {
    const records = parsePsOutput(' 123 /usr/bin/node\n 456 /usr/local/bin/demo-agent\n\njunk');
    expect(records).toEqual([
      { pid: '123', name: '/usr/bin/node' },
      { pid: '456', name: '/usr/local/bin/demo-agent' },
    ]);
  });
});
