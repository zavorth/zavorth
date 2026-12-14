// @vitest-environment node
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import {
  collectRelaunchArgs,
  describeUpdaterHandoffFailure,
  observeUpdaterHandoff,
  resolvePosixScriptHandoff,
  resolveStagedUpdaterBinary,
  resolveUpdateScriptHandoff,
  sandboxFallbackFromEnv,
  stagedUpdaterSupportsPrewrittenMarker,
  windowsUpdatePrerequisiteError,
  wrapHandoffForDetachedConsole,
  MARKER_SELF_ADOPT_EPOCH_MS,
  type UpdaterChild,
} from '../electron/updater/updater-process.js';

class FakeChild extends EventEmitter implements UpdaterChild {
  unref = vi.fn();
  constructor(readonly pid = 4242) {
    super();
  }
}

describe('windows prerequisites', () => {
  it('requires venv python always and the maintained script when its dir exists', () => {
    const exists = (p: string) => p.endsWith('python.exe') || p.endsWith('desktop-update');
    expect(windowsUpdatePrerequisiteError('/root', { fileExists: () => true })).toBeNull();
    expect(windowsUpdatePrerequisiteError('/root', { fileExists: exists })).toContain('windows.ps1');
    expect(windowsUpdatePrerequisiteError('/root', { fileExists: () => false })).toContain('python.exe');
  });
});

describe('handoff resolution', () => {
  it('prefers the maintained Windows script, then the flat path', () => {
    const modern = resolveUpdateScriptHandoff('/root', {
      isWindows: true,
      fileExists: (p) => p.includes('desktop-update') && p.endsWith('windows.ps1'),
    });
    expect(modern?.args[modern.args.length - 1]).toContain('windows.ps1');
    const flat = resolveUpdateScriptHandoff('/root', {
      isWindows: true,
      fileExists: (p) => p.endsWith('desktop-update.ps1') && !p.includes('desktop-update\\') && !p.includes('desktop-update/'),
    });
    expect(flat?.scriptPath).toContain('desktop-update.ps1');
    expect(resolveUpdateScriptHandoff('/root', { isWindows: false, fileExists: () => true })).toBeNull();
    expect(resolveUpdateScriptHandoff('/root', { isWindows: true, fileExists: () => false })).toBeNull();
  });

  it('resolves the POSIX script off Windows only', () => {
    const handoff = resolvePosixScriptHandoff('/root', { isWindows: false, fileExists: () => true });
    expect(handoff?.command).toBe('/bin/bash');
    expect(handoff?.scriptPath).toBe(path.join('/root', 'scripts', 'desktop-update', 'posix.sh'));
    expect(handoff?.args).toEqual([handoff?.scriptPath]);
    expect(resolvePosixScriptHandoff('/root', { isWindows: true, fileExists: () => true })).toBeNull();
  });

  it('wraps PowerShell for a detached console via cmd start', () => {
    const wrapped = wrapHandoffForDetachedConsole(
      { command: 'powershell', args: ['-File', 'x.ps1'], scriptPath: 'x.ps1' },
      ['--extra'],
    );
    expect(wrapped.command).toBe('cmd.exe');
    expect(wrapped.args.slice(0, 5)).toEqual(['/d', '/s', '/c', 'start', '']);
  });

  it('stages the binary on Windows only and gates pre-write by mtime epoch', () => {
    expect(resolveStagedUpdaterBinary('/home', { isWindows: true, fileExists: () => true })).toBe(
      path.join('/home', 'zavorth-setup.exe'),
    );
    expect(resolveStagedUpdaterBinary('/home', { isWindows: false, fileExists: () => true })).toBeNull();
    expect(
      stagedUpdaterSupportsPrewrittenMarker('/x', { stagedMtimeMs: () => MARKER_SELF_ADOPT_EPOCH_MS }),
    ).toBe(true);
    expect(stagedUpdaterSupportsPrewrittenMarker('/x', { stagedMtimeMs: () => MARKER_SELF_ADOPT_EPOCH_MS - 1 })).toBe(
      false,
    );
    expect(stagedUpdaterSupportsPrewrittenMarker('/x', { stagedMtimeMs: () => null })).toBe(false);
  });

  it('keeps user intent in relaunch args and sandbox opt-out', () => {
    expect(
      collectRelaunchArgs(['--type=renderer', 'zavorth://settings', '--lang=pt-BR', '--no-sandbox']),
    ).toEqual(['zavorth://settings', '--no-sandbox']);
    expect(sandboxFallbackFromEnv({ ELECTRON_DISABLE_SANDBOX: '1' }, [])).toBe(true);
    expect(sandboxFallbackFromEnv({}, ['--no-sandbox'])).toBe(true);
    expect(sandboxFallbackFromEnv({}, [])).toBe(false);
  });
});

describe('observeUpdaterHandoff', () => {
  it('fails on spawn error and early non-zero exit', async () => {
    const spawnError = new FakeChild();
    const spawnPromise = observeUpdaterHandoff(spawnError, 1000);
    spawnError.emit('error', Object.assign(new Error('missing'), { code: 'ENOENT' }));
    await expect(spawnPromise).resolves.toMatchObject({ ok: false, reason: 'spawn-error' });

    const earlyExit = new FakeChild();
    const exitPromise = observeUpdaterHandoff(earlyExit, 1000);
    earlyExit.emit('exit', 3, null);
    await expect(exitPromise).resolves.toMatchObject({ ok: false, reason: 'early-exit', code: 3 });
  });

  it('succeeds on exit 0 inside the window and on surviving it', async () => {
    const wrapper = new FakeChild();
    const wrapperPromise = observeUpdaterHandoff(wrapper, 1000);
    wrapper.emit('exit', 0, null);
    await expect(wrapperPromise).resolves.toMatchObject({ ok: true });

    const survivor = new FakeChild();
    await expect(observeUpdaterHandoff(survivor, 5)).resolves.toEqual({ ok: true });
  });

  it('describes failure with the honest lead copy', () => {
    expect(describeUpdaterHandoffFailure({ message: 'updater exited 3' })).toContain("couldn't start");
    expect(describeUpdaterHandoffFailure({})).not.toContain('Details:');
  });
});
