import path from 'path';
import { buildRuntimePathConfig } from '../../src/shared/config/sections/runtimePathConfig.js';

describe('phase 1 runtime config', () => {
  const managedEnv = [
    'ZAVORTH_HOME',
    'ZAVORTH_DEBUG_TOOLLOOP',
    'ZAVORTH_HONEYPOT_USER_ALERTS',
    'ZAVORTH_COMPRESS_CONTEXT',
    'ZAVORTH_PROCESS_LOCK_FILE',
  ] as const;
  const originalEnv = new Map<string, string | undefined>(managedEnv.map((name) => [name, process.env[name]]));

  afterEach(() => {
    for (const name of managedEnv) {
      restoreEnv(name, originalEnv.get(name));
    }
  });

  it('places the process lock inside the isolated home runtime dir', () => {
    const projectRoot = path.resolve('C:/example/zavorth');
    const isolatedHome = path.resolve('C:/example/zavorth-home');
    process.env.ZAVORTH_HOME = isolatedHome;
    delete process.env.ZAVORTH_PROCESS_LOCK_FILE;

    const runtime = buildRuntimePathConfig(projectRoot, path.join(projectRoot, 'tunnel.json'));

    expect(runtime.processLockFile).toBe(path.join(isolatedHome, 'runtime', 'zavorth-runtime.lock.json'));
  });

  it('resolves toolloop debug, honeypot alerts and context compression flags from the environment', () => {
    const projectRoot = path.resolve('C:/example/zavorth');
    delete process.env.ZAVORTH_DEBUG_TOOLLOOP;
    delete process.env.ZAVORTH_HONEYPOT_USER_ALERTS;
    delete process.env.ZAVORTH_COMPRESS_CONTEXT;

    const defaults = buildRuntimePathConfig(projectRoot, path.join(projectRoot, 'tunnel.json'));
    expect(defaults.debugToolLoop).toBe(false);
    expect(defaults.honeypotUserAlerts).toBe(false);
    expect(defaults.compressContext).toBe(false);

    process.env.ZAVORTH_DEBUG_TOOLLOOP = '1';
    process.env.ZAVORTH_HONEYPOT_USER_ALERTS = 'true';
    process.env.ZAVORTH_COMPRESS_CONTEXT = '1';
    const enabled = buildRuntimePathConfig(projectRoot, path.join(projectRoot, 'tunnel.json'));
    expect(enabled.debugToolLoop).toBe(true);
    expect(enabled.honeypotUserAlerts).toBe(true);
    expect(enabled.compressContext).toBe(true);
  });
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
