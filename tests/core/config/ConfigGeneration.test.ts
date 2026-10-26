import os from 'node:os';
import path from 'node:path';
import {
  getConfig,
  getConfigSnapshot,
  loadConfig,
  peekConfigGeneration,
} from '../../../src/shared/runtime/core/config/ConfigLoader.js';

const MISSING_CONFIG_PATH = path.join(os.tmpdir(), `zavorth-configgen-missing-${process.pid}.toml`);

function loadHermetic(): void {
  loadConfig({ userConfigPath: MISSING_CONFIG_PATH, projectConfigPath: MISSING_CONFIG_PATH });
}

describe('config generation snapshots', () => {
  it('peeks null before the first load', () => {
    expect(peekConfigGeneration()).toBeNull();
  });

  it('each load bumps a monotonic generation and returns a fresh object', () => {
    const first = loadConfig({
      userConfigPath: MISSING_CONFIG_PATH,
      projectConfigPath: MISSING_CONFIG_PATH,
    });
    expect(peekConfigGeneration()).toBe(1);

    const second = loadConfig({
      userConfigPath: MISSING_CONFIG_PATH,
      projectConfigPath: MISSING_CONFIG_PATH,
    });
    expect(second).not.toBe(first);
    expect(peekConfigGeneration()).toBe(2);
  });

  it('a snapshot captured at generation N keeps its birth config after generation N+1 loads', () => {
    const runSnapshot = getConfigSnapshot();
    loadHermetic();
    const after = getConfigSnapshot();

    expect(runSnapshot.generation).toBe(2);
    expect(after.generation).toBe(runSnapshot.generation + 1);
    expect(after.config).not.toBe(runSnapshot.config);
    expect(Object.isFrozen(runSnapshot.config)).toBe(true);
  });

  it('configs are deeply immutable', () => {
    const config = getConfig();
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.agent)).toBe(true);
    expect(Object.isFrozen(config.security.blockedCommandPatterns)).toBe(true);

    const mutable = config as unknown as { agent: { maxTurns: number } };
    expect(() => {
      mutable.agent.maxTurns = 1;
    }).toThrow();
  });

  it('getConfig mirrors the current snapshot config', () => {
    expect(getConfig()).toBe(getConfigSnapshot().config);
  });
});
