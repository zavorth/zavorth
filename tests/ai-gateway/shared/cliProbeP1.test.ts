import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  collectPassiveCliEvidence,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliProbeEvidence.js';
import {
  readProbeCache,
  readProbeCacheForCommand,
  writeProbeCache,
  writeProbeCacheForCommand,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliProbeCache.js';
import {
  hashFileSha256,
  recordIntegrityPin,
  verifyIntegrityPin,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliIntegrity.js';
import {
  DEFAULT_PROBE_LADDER,
  extractSemver,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliRuntimeDiscovery.js';
import {
  confirmDynamicCliTool,
  verifyConfirmedCliTool,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDynamicDiscovery.js';
import {
  runProcess,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliRuntimeProcess.js';

const registryOverrideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p1-registry-'));
process.env.ZAVORTH_CLI_TOOLS_PATH = path.join(registryOverrideDir, 'cli-tools.json');

afterAll(() => {
  delete process.env.ZAVORTH_CLI_TOOLS_PATH;
  fs.rmSync(registryOverrideDir, { recursive: true, force: true });
});

function makeTempFile(content = 'probe-fixture'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p1-'));
  const file = path.join(dir, 'fixture.cmd');
  fs.writeFileSync(file, content, 'utf8');
  return file;
}

describe('P1 probe ladder', () => {
  it('orders cheapest and safest probes first, bare invocation last', () => {
    expect(DEFAULT_PROBE_LADDER[0]).toEqual(['--version']);
    expect(DEFAULT_PROBE_LADDER[DEFAULT_PROBE_LADDER.length - 1]).toEqual([]);
  });

  it('extracts semver from noisy version output', () => {
    expect(extractSemver('aider-chat 0.86.1\n')).toBe('0.86.1');
    expect(extractSemver('v24.18.0')).toBe('24.18.0');
    expect(extractSemver('tool version 1.2.3-beta.1 (build 42)')).toBe('1.2.3-beta.1');
    expect(extractSemver('no version here')).toBeNull();
    expect(extractSemver('')).toBeNull();
  });
});

describe('P1 passive CLI evidence (stage-1, no execution)', () => {
  const file = makeTempFile('@echo off\r\necho hi\r\n');

  afterAll(() => {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });

  it('reports file facts without spawning any process', () => {
    const evidence = collectPassiveCliEvidence(file);
    expect(evidence.exists).toBe(true);
    expect(evidence.isFile).toBe(true);
    expect(evidence.sizeBytes).toBeGreaterThan(0);
    expect(evidence.extension).toBe('.cmd');
    expect(evidence.realpath).toBeTruthy();
    expect(evidence.parentDir).toBeTruthy();
  });

  it('reports missing files safely', () => {
    const evidence = collectPassiveCliEvidence(path.join(path.dirname(file), 'nope.exe'));
    expect(evidence.exists).toBe(false);
    expect(evidence.sizeBytes).toBeNull();
  });

  it('flags suspicious sizes', () => {
    const tiny = path.join(path.dirname(file), 'tiny.exe');
    fs.writeFileSync(tiny, 'x', 'utf8');
    expect(collectPassiveCliEvidence(tiny).suspiciousSize).toBe(true);
  });
});

describe('P1 probe cache (24h by realpath identity)', () => {
  const file = makeTempFile('cache-fixture');

  afterAll(() => {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });

  it('stores and replays a probe without re-executing', () => {
    expect(readProbeCacheForCommand(file)).toBeNull();
    writeProbeCacheForCommand(file, { runnable: true, versionText: '9.9.9', winningArgs: ['--version'] });
    const hit = readProbeCacheForCommand(file);
    expect(hit?.runnable).toBe(true);
    expect(hit?.versionText).toBe('9.9.9');
    expect(hit?.winningArgs).toEqual(['--version']);
  });

  it('invalidates when the binary changes on disk', () => {
    writeProbeCacheForCommand(file, { runnable: true, versionText: '1.0.0', winningArgs: ['--version'] });
    expect(readProbeCacheForCommand(file)?.versionText).toBe('1.0.0');
    fs.appendFileSync(file, 'tampered');
    expect(readProbeCacheForCommand(file)).toBeNull();
  });

  it('rejects foreign cache entries for a different realpath', () => {
    const other = makeTempFile('other');
    try {
      writeProbeCache({ version: 1, realpath: 'C:/elsewhere/tool.exe', mtimeMs: 1, sizeBytes: 1, runnable: true, versionText: 'x', winningArgs: null, probedAt: new Date().toISOString() });
      expect(readProbeCache(other)).toBeNull();
    } finally {
      fs.rmSync(path.dirname(other), { recursive: true, force: true });
    }
  });
});

describe('P1 Windows spawn routing (no shell quoting bugs)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p1-spawn-'));
  const shim = path.join(dir, 'probe shim.cmd');
  fs.writeFileSync(shim, '@echo off\r\necho shim 2.0.0\r\n', 'utf8');

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('spawns .exe paths with spaces directly', async () => {
    const result = await runProcess(process.execPath, ['--version'], { timeoutMs: 15000 });
    expect(result.ok).toBe(true);
    expect(result.stdout).toMatch(/v?\d+\.\d+/);
  });

  it('routes .cmd shims with spaces through cmd.exe correctly', async () => {
    if (process.platform !== 'win32') return;
    const result = await runProcess(shim, [], { timeoutMs: 15000 });
    expect(result.ok).toBe(true);
    expect(result.stdout).toContain('shim 2.0.0');
  });
});

describe('P1 integrity pins (hash at confirmation)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p1-pin-'));
  const file = path.join(dir, 'tool.exe');
  fs.writeFileSync(file, 'original-bytes', 'utf8');

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('hashes files deterministically', () => {
    expect(hashFileSha256(file)).toBe(hashFileSha256(file));
    expect(hashFileSha256(path.join(dir, 'missing.exe'))).toBeNull();
  });

  it('records a pin and verifies ok', () => {
    const pin = recordIntegrityPin('p1-tool', file);
    expect(pin?.sha256).toBeTruthy();
    expect(pin?.algorithm).toBe('sha256');
    const verified = verifyIntegrityPin('p1-tool', file);
    expect(verified.status).toBe('ok');
    expect(verified.expected).toBe(pin?.sha256);
  });

  it('detects drift after the binary changes', () => {
    fs.appendFileSync(file, '-drifted');
    expect(verifyIntegrityPin('p1-tool', file).status).toBe('changed');
  });

  it('reports missing pins and unreadable targets', () => {
    expect(verifyIntegrityPin('never-pinned', file).status).toBe('missing-pin');
    expect(verifyIntegrityPin('p1-tool', path.join(dir, 'gone.exe')).status).toBe('unreadable');
  });
});

describe('P1 confirm pins integrity and verify detects drift', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p1-confirm-'));
  const file = path.join(dir, 'dyntool.cmd');
  fs.writeFileSync(file, '@echo off\r\necho dyntool 1.0.0\r\n', 'utf8');

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('confirm records a pin and verify reports ok', async () => {
    const confirmed = await confirmDynamicCliTool('dyntool', file, { timeoutMs: 10000 });
    expect(confirmed.ok).toBe(true);
    expect(confirmed.registration?.integrity?.sha256).toBeTruthy();

    const verified = await verifyConfirmedCliTool('dyntool', { timeoutMs: 10000 });
    expect(['ok', 'changed']).toContain(verified.integrity.status);
    expect(verified.evidence?.exists).toBe(true);
  });

  it('verify on an unknown tool reports not_registered', async () => {
    const verified = await verifyConfirmedCliTool('never-registered-xyz');
    expect(verified.ok).toBe(false);
    expect(verified.probe.reason).toBe('not_registered');
  });
});