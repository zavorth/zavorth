import fs from 'fs';
import os from 'os';
import path from 'path';
import { expandNameVariants, registerDiscoverySource, unregisterDiscoverySource } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoverySources.js';
import {
  parseCargoInstallList,
  parsePipxList,
  parseUvToolList,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryPackageSources.js';
import { osSourceDiscover } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryOsSource.js';
import {
  mergeEvidences,
  searchCliToolCandidates,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryOrchestrator.js';
import type { DiscoveryEvidence } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoverySources.js';

const isWindows = process.platform === 'win32';

function writePlatformScript(fileBase: string, windowsLines: string[], posixLines: string[]): void {
  if (isWindows) {
    fs.writeFileSync(`${fileBase}.cmd`, `@echo off\r\n${windowsLines.join('\r\n')}\r\n`, 'utf8');
    return;
  }
  fs.writeFileSync(fileBase, `#!/bin/sh\n${posixLines.join('\n')}\n`, 'utf8');
  fs.chmodSync(fileBase, 0o755);
}

function writePlatformBinary(dir: string, name: string): void {
  writePlatformScript(path.join(dir, name), [`echo ${name}`], [`echo ${name}`]);
}

describe('P2 deterministic name-variant expansion', () => {
  it('expands a base name with generic suffixes', () => {
    const variants = expandNameVariants('aider');
    expect(variants[0]).toBe('aider');
    expect(variants).toContain('aider-cli');
    expect(variants).toContain('aider-tool');
  });

  it('also strips known suffixes back to the base', () => {
    const variants = expandNameVariants('aider-cli');
    expect(variants).toContain('aider-cli');
    expect(variants).toContain('aider');
  });

  it('returns empty for blank input', () => {
    expect(expandNameVariants('')).toEqual([]);
    expect(expandNameVariants('   ')).toEqual([]);
  });

  it('stays bounded', () => {
    expect(expandNameVariants('some-very-long-tool-name-here').length).toBeLessThanOrEqual(9);
  });
});

describe('P2 package-manager output parsers (pure)', () => {
  it('parses pipx list text', () => {
    const parsed = parsePipxList('venvs are in /tmp/x\n   package aider-chat 0.86.1, installed using Python\n    - aider\n');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].packageName).toBe('aider-chat');
    expect(parsed[0].binaries).toEqual(['aider']);
  });

  it('parses cargo install --list text', () => {
    const parsed = parseCargoInstallList('aider-chat v0.1.0:\n    aider\n    aider-tui\n');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].packageName).toBe('aider-chat');
    expect(parsed[0].binaries).toEqual(['aider', 'aider-tui']);
  });

  it('parses uv tool list text', () => {
    const parsed = parseUvToolList('ruff v0.9.0:\n    ruff\n');
    expect(parsed[0].packageName).toBe('ruff');
    expect(parsed[0].binaries).toEqual(['ruff']);
  });

  it('returns empty on garbage', () => {
    expect(parsePipxList('nothing here\n')).toEqual([]);
    expect(parseCargoInstallList('')).toEqual([]);
  });
});

describe('P2 OS source never throws', () => {
  it('returns empty for absent names on any platform', async () => {
    const result = await osSourceDiscover({
      toolId: 'definitely-not-a-real-cli-xyz',
      variants: ['definitely-not-a-real-cli-xyz'],
      env: process.env as Record<string, string | undefined>,
      homeDir: os.homedir(),
      timeoutMs: 8000,
    });
    expect(result).toEqual([]);
  });
});

describe('P2 orchestrator merge, early-exit and gating', () => {
  const stubIds = ['p2-stub-a', 'p2-stub-b', 'p2-stub-thrower'];

  afterEach(() => {
    for (const id of stubIds) unregisterDiscoverySource(id);
    delete process.env.ZAVORTH_DISCOVERY_SOURCES;
  });

  function evidence(sourceId: string, candidatePath: string, observedName: string, matchKind: DiscoveryEvidence['matchKind'] = 'exact'): DiscoveryEvidence {
    return { sourceId, candidatePath, observedName, matchKind, hint: null };
  }

  it('dedupes the same binary seen by two sources, keeping the best score', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p2-dedup-'));
    const target = path.join(dir, 'shared-tool');
    try {
      fs.writeFileSync(target, 'x', 'utf8');
      const merged = mergeEvidences(
        [evidence('path', target, 'shared-tool', 'exact'), evidence('npm', target, 'shared-tool', 'variant')],
        new Map([['path', 0.9], ['npm', 0.75]]),
      );
    expect(merged).toHaveLength(1);
    expect(merged[0].evidences).toHaveLength(2);
    // exact base 0.9 + reliability 0.9 × 0.09 = 0.981
    expect(merged[0].score).toBeCloseTo(0.981, 5);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ranks exact above variant above alias', () => {
    const merged = mergeEvidences(
      [
        evidence('s', '/tmp/a', 'x', 'alias'),
        evidence('s', '/tmp/b', 'x', 'variant'),
        evidence('s', '/tmp/c', 'x', 'exact'),
      ],
      new Map([['s', 1]]),
    );
    expect(merged.map((candidate) => candidate.candidatePath)).toEqual(['/tmp/c', '/tmp/b', '/tmp/a']);
  });

  it('early-exits the slow tier on a fast exact hit', async () => {
    let slowCalls = 0;
    registerDiscoverySource({
      id: 'p2-stub-a', reliability: 0.9, tier: 'fast',
      discover: async () => [evidence('p2-stub-a', 'C:/tools/aider.exe', 'aider', 'exact')],
    });
    registerDiscoverySource({
      id: 'p2-stub-b', reliability: 0.7, tier: 'slow',
      discover: async () => { slowCalls += 1; return [evidence('p2-stub-b', 'C:/other.exe', 'aider')]; },
    });
    const result = await searchCliToolCandidates('aider', { budgetMs: 10000 });
    expect(result.earlyExit).toBe(true);
    expect(slowCalls).toBe(0);
    expect(result.candidates[0].candidatePath).toBe('C:/tools/aider.exe');
  });

  it('runs the slow tier when there is no exact hit', async () => {
    registerDiscoverySource({
      id: 'p2-stub-a', reliability: 0.9, tier: 'fast',
      discover: async () => [evidence('p2-stub-a', 'C:/tools/aider-helper.exe', 'aider-helper', 'variant')],
    });
    registerDiscoverySource({
      id: 'p2-stub-b', reliability: 0.7, tier: 'slow',
      discover: async () => [evidence('p2-stub-b', 'C:/tools/aider.exe', 'aider', 'exact')],
    });
    const result = await searchCliToolCandidates('aider', { budgetMs: 10000 });
    expect(result.earlyExit).toBe(false);
    expect(result.candidates[0].candidatePath).toBe('C:/tools/aider.exe');
  });

  it('ignores throwing sources and respects the env allowlist', async () => {
    registerDiscoverySource({
      id: 'p2-stub-thrower', reliability: 0.9, tier: 'fast',
      discover: async () => { throw new Error('boom'); },
    });
    registerDiscoverySource({
      id: 'p2-stub-a', reliability: 0.9, tier: 'fast',
      discover: async () => [evidence('p2-stub-a', 'C:/tools/aider.exe', 'aider')],
    });
    process.env.ZAVORTH_DISCOVERY_SOURCES = 'p2-stub-thrower,p2-stub-a';
    const result = await searchCliToolCandidates('aider', { budgetMs: 10000 });
    expect(result.sourcesQueried.sort()).toEqual(['p2-stub-a', 'p2-stub-thrower']);
    expect(result.candidates).toHaveLength(1);
  });
});

describe('P2 hermetic manager fixtures (no real managers required)', () => {
  let root: string;
  let binDir: string;
  let fixtureEnv: Record<string, string | undefined>;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p2-pkg-'));
    binDir = path.join(root, 'shims');
    fs.mkdirSync(binDir, { recursive: true });
    // Fake package managers first on PATH so the host resolves them hermetically.
    writePlatformScript(
      path.join(binDir, 'npm'),
      ['echo {"dependencies":{"p2-npm-tool":{"version":"1.2.3"}}}'],
      ['echo \'{"dependencies":{"p2-npm-tool":{"version":"1.2.3"}}}\''],
    );
    writePlatformScript(
      path.join(binDir, 'cargo'),
      ['echo p2-cargo-tool v0.4.0:', 'echo     p2-cargo-tool'],
      ['echo \'p2-cargo-tool v0.4.0:\'', 'echo \'    p2-cargo-tool\''],
    );
    const npmRoot = path.join(root, 'npmroot');
    fs.mkdirSync(path.join(npmRoot, 'node_modules', 'p2-npm-tool'), { recursive: true });
    fs.writeFileSync(path.join(npmRoot, 'node_modules', 'p2-npm-tool', 'package.json'), '{"name":"p2-npm-tool"}', 'utf8');
    const npmBinDir = isWindows ? npmRoot : path.join(npmRoot, 'bin');
    fs.mkdirSync(npmBinDir, { recursive: true });
    writePlatformBinary(npmBinDir, 'p2-npm-tool');
    const cargoHome = path.join(root, 'cargo');
    fs.mkdirSync(path.join(cargoHome, 'bin'), { recursive: true });
    writePlatformBinary(path.join(cargoHome, 'bin'), 'p2-cargo-tool');
    const gopath = path.join(root, 'gopath');
    fs.mkdirSync(path.join(gopath, 'bin'), { recursive: true });
    writePlatformBinary(path.join(gopath, 'bin'), 'p2gotool');
    fixtureEnv = {
      ...(process.env as Record<string, string | undefined>),
      PATH: `${binDir}${path.delimiter}${process.env.PATH || ''}`,
      NPM_CONFIG_PREFIX: npmRoot,
      CARGO_HOME: cargoHome,
      GOPATH: gopath,
    };
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('finds an npm package binary through the npm source', async () => {
    const result = await searchCliToolCandidates('p2-npm-tool', { env: fixtureEnv, budgetMs: 20000 });
    const npmHit = result.candidates.find((candidate) =>
      candidate.evidences.some((item) => item.sourceId === 'npm'),
    );
    expect(npmHit?.observedName).toBe('p2-npm-tool');
  });

  it('finds a cargo binary through the cargo source', async () => {
    const result = await searchCliToolCandidates('p2-cargo-tool', { env: fixtureEnv, budgetMs: 20000 });
    const cargoHit = result.candidates.find((candidate) =>
      candidate.evidences.some((item) => item.sourceId === 'cargo'),
    );
    expect(cargoHit?.observedName).toBe('p2-cargo-tool');
  });

  it('finds a go binary by scanning GOPATH/bin without any subprocess', async () => {
    const result = await searchCliToolCandidates('p2gotool', { env: fixtureEnv, budgetMs: 20000 });
    const goHit = result.candidates.find((candidate) =>
      candidate.evidences.some((item) => item.sourceId === 'go'),
    );
    expect(goHit?.observedName).toBe('p2gotool');
  });
});
