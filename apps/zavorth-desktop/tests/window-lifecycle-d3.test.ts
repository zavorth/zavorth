// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { createWindowRevealController } from '../electron/window-reveal.js';
import {
  describeRendererLifecycleEvent,
  pruneReloadTimes,
  shouldReloadAfterFailedLoad,
  shouldReloadAfterRendererGone,
  installWindowRendererLifecycle,
} from '../electron/window-renderer-lifecycle.js';
import {
  decideWindowsSandboxLaunch,
  markerAfterSuccessfulBoot,
  parseSandboxMarker,
  shouldAttemptAclRepair,
  shouldRelaunchForGpuSandboxCrash,
  buildNoSandboxRelaunchArgs,
} from '../electron/windows-sandbox-fallback.js';
import { createTerminalOutputGate, terminalLcCtype } from '../electron/bridge/TerminalOutputGate.js';
import { createNotificationRegistry, type RetainedNotification } from '../electron/bridge/NotificationRegistry.js';
import { EventEmitter } from 'node:events';
import { requestHudClose } from '../electron/bridge/HudClose.js';
import {
  browserWindowMaterialOptions,
  readPersistedWindowMaterial,
  persistWindowMaterial,
} from '../electron/window-material.js';
import { loopbackTarget, rewriteToLocalPort, PreviewReachRegistry, openPreviewReach } from '../electron/bridge/PreviewReach.js';
import { buildTerminalScript, resolveTerminalLaunch, terminalScriptEnv, tuiResumeArgs } from '../electron/bridge/ExternalTerminal.js';
import {
  coversDisplay,
  detectFullscreenApp,
  gameOverlayStateFor,
  watchGameOverlay,
} from '../electron/bridge/HudGameOverlay.js';
import {
  applyZoomLevel,
  clampZoomLevel,
  percentToZoomLevel,
  restorePersistedZoomLevel,
  zoomLevelToPercent,
  zoomWiringForWindowKind,
} from '../electron/zoom.js';

describe('window reveal controller', () => {
  it('reveals once and cancels the fallback', () => {
    const callbacks: Array<() => void> = [];
    const target = { isDestroyed: () => false, isVisible: () => false, show: vi.fn() };
    const controller = createWindowRevealController(target, {
      setTimer: (cb) => {
        callbacks.push(cb);
        return setTimeout(cb, 10_000);
      },
      clearTimer: (t) => clearTimeout(t),
    });
    controller.scheduleFallback();
    expect(controller.reveal()).toBe(true);
    expect(controller.reveal()).toBe(false);
    expect(target.show).toHaveBeenCalledOnce();
    controller.dispose();
  });

  it('fallback reveals when ready-to-show never fires', () => {
    vi.useFakeTimers();
    const target = { isDestroyed: () => false, isVisible: () => false, show: vi.fn() };
    const controller = createWindowRevealController(target, { delayMs: 50 });
    controller.scheduleFallback();
    vi.advanceTimersByTime(60);
    expect(target.show).toHaveBeenCalledOnce();
    controller.dispose();
    vi.useRealTimers();
  });
});

describe('renderer lifecycle policy', () => {
  it('reloads only crashed/oom within budget', () => {
    expect(shouldReloadAfterRendererGone({ reason: 'crashed', recentReloadTimes: [] })).toEqual({ reload: true });
    expect(shouldReloadAfterRendererGone({ reason: 'killed', recentReloadTimes: [] }).reload).toBe(false);
    expect(shouldReloadAfterRendererGone({ reason: 'crashed', isDestroyed: true, recentReloadTimes: [] }).suppressedReason).toBe(
      'expected-teardown',
    );
    expect(
      shouldReloadAfterRendererGone({ reason: 'oom', recentReloadTimes: [1, 2, 3], now: () => 10 }),
    ).toMatchObject({ reload: false, suppressedReason: 'crash-loop' });
  });

  it('failed-load reloads main-frame only, never ERR_ABORTED, surfaces on exhaustion', () => {
    expect(shouldReloadAfterFailedLoad({ errorCode: -106, isMainFrame: true, recentReloadTimes: [] })).toEqual({ reload: true });
    expect(shouldReloadAfterFailedLoad({ errorCode: -3, isMainFrame: true, recentReloadTimes: [] }).reload).toBe(false);
    expect(shouldReloadAfterFailedLoad({ errorCode: -106, isMainFrame: false, recentReloadTimes: [] }).reload).toBe(false);
    expect(
      shouldReloadAfterFailedLoad({ errorCode: -106, isMainFrame: true, recentReloadTimes: [1, 2, 3], now: () => 10 }),
    ).toMatchObject({ reload: false, surfaceError: true });
  });

  it('prunes old reload timestamps', () => {
    expect(pruneReloadTimes([0, 50_000, 59_000], 60_000, 60_000)).toEqual([50_000, 59_000]);
  });

  it('describes events and installs log-only listeners with dispose', () => {
    expect(describeRendererLifecycleEvent({ kind: 'main', event: 'unresponsive' })).toContain('unresponsive');
    const listeners = new Map<string, (...args: never[]) => void>();
    const fakeWindow = {
      isDestroyed: () => false,
      webContents: {
        on: (event: string, listener: (...args: never[]) => void) => listeners.set(event, listener),
        removeListener: (event: string) => listeners.delete(event),
      },
    };
    const dispose = installWindowRendererLifecycle(fakeWindow, {
      kind: 'main',
      callbacks: { log: vi.fn() },
    });
    expect(listeners.has('render-process-gone')).toBe(true);
    dispose();
    expect(listeners.size).toBe(0);
  });
});

describe('windows sandbox fallback', () => {
  it('is inert off Windows', () => {
    expect(decideWindowsSandboxLaunch({ platform: 'linux', marker: { state: 'fallback' } }).enable).toBe(false);
  });

  it('engages after two consecutive aborted boots', () => {
    const first = decideWindowsSandboxLaunch({ platform: 'win32', argv: [], env: {}, marker: { state: 'booting' } });
    expect(first).toMatchObject({ enable: false, nextMarker: { state: 'booting', bootAborts: 1 } });
    const second = decideWindowsSandboxLaunch({ platform: 'win32', argv: [], env: {}, marker: first.nextMarker });
    expect(second.enable).toBe(true);
    expect(second.reason).toBe('boot-loop');
  });

  it('re-probes once after an app update, then sticks', () => {
    const reprobe = decideWindowsSandboxLaunch({
      platform: 'win32',
      argv: [],
      env: {},
      marker: { state: 'fallback', version: '1.0.0' },
      appVersion: '2.0.0',
    });
    expect(reprobe.enable).toBe(false);
    expect(reprobe.nextMarker).toMatchObject({ state: 'booting', reprobe: true });
    const failed = decideWindowsSandboxLaunch({ platform: 'win32', argv: [], env: {}, marker: reprobe.nextMarker });
    expect(failed.enable).toBe(true);
    expect(failed.reason).toBe('reprobe-failed');
  });

  it('honors a manual flag without making it sticky; markers round-trip', () => {
    const manual = decideWindowsSandboxLaunch({ platform: 'win32', argv: ['--no-sandbox'], env: {}, marker: null });
    expect(manual.enable).toBe(true);
    expect(manual.nextMarker).toEqual({ state: 'booting' });
    expect(parseSandboxMarker({ state: 'fallback', version: '1.2.3' })).toEqual({ state: 'fallback', version: '1.2.3' });
    expect(parseSandboxMarker({ state: 'bogus' })).toBeNull();
    expect(markerAfterSuccessfulBoot({ fallbackActive: false })).toEqual({ state: 'ok' });
    expect(markerAfterSuccessfulBoot({ fallbackActive: true, reason: 'boot-loop', appVersion: '2.0.0' })).toEqual({
      state: 'fallback',
      reason: 'boot-loop',
      version: '2.0.0',
    });
    expect(shouldAttemptAclRepair({ state: 'booting' })).toBe(true);
    expect(shouldAttemptAclRepair(null)).toBe(false);
    expect(
      shouldRelaunchForGpuSandboxCrash({
        platform: 'win32',
        details: { type: 'GPU', exitCode: -2147483645 },
      }),
    ).toBe(true);
    expect(buildNoSandboxRelaunchArgs(['--type=x'])).toEqual(['--type=x', '--no-sandbox']);
  });
});

describe('terminal output gate + LC_CTYPE', () => {
  it('buffers pre-attach data and flushes data-then-exit on attach', () => {
    const data: string[] = [];
    const exits: Array<{ code: number | null }> = [];
    let flushed = false;
    const gate = createTerminalOutputGate({
      sendData: (chunk) => data.push(chunk),
      sendExit: (payload) => exits.push(payload),
      onExitFlushed: () => {
        flushed = true;
      },
    });
    gate.data('banner');
    gate.exit({ code: 0, signal: null });
    expect(data).toEqual([]);
    gate.attach();
    expect(data).toEqual(['banner']);
    expect(exits).toEqual([{ code: 0, signal: null }]);
    expect(flushed).toBe(true);
    gate.data('live');
    expect(data).toEqual(['banner', 'live']);
  });

  it('bounds retained output to the tail', () => {
    const data: string[] = [];
    const gate = createTerminalOutputGate({
      sendData: (chunk) => data.push(chunk),
      sendExit: () => undefined,
      onExitFlushed: () => undefined,
    });
    gate.data('x'.repeat(2_000_000));
    gate.attach();
    expect(data[0]).toHaveLength(1024 * 1024);
  });

  it('resolves LC_CTYPE by precedence', () => {
    expect(terminalLcCtype({ LC_CTYPE: 'en_US.UTF-8' }, 'linux')).toBe('en_US.UTF-8');
    expect(terminalLcCtype({}, 'darwin')).toBe('UTF-8');
    expect(terminalLcCtype({ LANG: 'pt_BR.UTF-8' }, 'linux')).toBe('pt_BR.UTF-8');
    expect(terminalLcCtype({}, 'linux')).toBe('C.UTF-8');
  });
});

describe('notification registry TTL', () => {
  class FakeNotification extends EventEmitter {
    close = vi.fn(() => this.emit('close'));
  }

  it('releases on click but not on close; TTL closes and releases', () => {
    vi.useFakeTimers();
    const registry = createNotificationRegistry({ ttlMs: 1000 });
    const first = new FakeNotification();
    registry.retain(first as unknown as RetainedNotification);
    first.emit('close');
    expect(registry.has(first as unknown as RetainedNotification)).toBe(true);
    first.emit('click');
    expect(registry.has(first as unknown as RetainedNotification)).toBe(false);

    const second = new FakeNotification();
    registry.retain(second as unknown as RetainedNotification);
    vi.advanceTimersByTime(1001);
    expect(second.close).toHaveBeenCalledOnce();
    expect(registry.has(second as unknown as RetainedNotification)).toBe(false);
    vi.useRealTimers();
  });

  it('closeAll closes everything retained', () => {
    const registry = createNotificationRegistry();
    const note = new FakeNotification();
    registry.retain(note as unknown as RetainedNotification);
    registry.closeAll();
    expect(note.close).toHaveBeenCalledOnce();
    expect(registry.size).toBe(0);
  });
});

describe('hud close grace', () => {
  it('destroys only when close is ignored past the grace', () => {
    vi.useFakeTimers();
    const closedListeners: Array<() => void> = [];
    const win = {
      close: vi.fn(),
      destroy: vi.fn(),
      isDestroyed: () => false,
      once: (_event: 'closed', listener: () => void) => closedListeners.push(listener),
    };
    requestHudClose(win);
    expect(win.close).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1501);
    expect(win.destroy).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('does not destroy when the window closes in time', () => {
    vi.useFakeTimers();
    let closedListener: (() => void) | null = null;
    let destroyed = false;
    const win = {
      close: vi.fn(() => {
        closedListener?.();
      }),
      destroy: vi.fn(() => {
        destroyed = true;
      }),
      isDestroyed: () => destroyed,
      once: (_event: 'closed', listener: () => void) => {
        closedListener = listener;
      },
    };
    requestHudClose(win);
    vi.advanceTimersByTime(2000);
    expect(win.destroy).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('window material persistence', () => {
  it('defaults to none and maps Windows-only creation options', () => {
    expect(readPersistedWindowMaterial('/nowhere', { readFileSync: () => '{"material":"mica"}' })).toBe('mica');
    expect(readPersistedWindowMaterial('/nowhere', { readFileSync: () => 'garbage' })).toBe('none');
    expect(browserWindowMaterialOptions('mica', 'win32')).toEqual({ backgroundMaterial: 'mica' });
    expect(browserWindowMaterialOptions('mica', 'linux')).toEqual({});
    expect(browserWindowMaterialOptions('none', 'win32')).toEqual({});
  });

  it('persists valid materials and ignores invalid ones', () => {
    let written = '';
    persistWindowMaterial('/data', 'acrylic', {
      mkdirSync: () => undefined,
      writeFileSync: (_f, data) => {
        written = data;
      },
    });
    expect(written).toContain('acrylic');
    persistWindowMaterial('/data', 'bogus' as never, {
      mkdirSync: () => undefined,
      writeFileSync: () => {
        written = 'x';
      },
    });
    expect(written).toContain('acrylic');
  });
});

describe('preview reach lease', () => {
  it('parses loopback targets and rewrites to the local port', () => {
    expect(loopbackTarget('http://localhost:5173/app?q=1')).toEqual({ host: 'localhost', port: 5173 });
    expect(loopbackTarget('https://dev.local:3000/')).toBeNull();
    expect(loopbackTarget('file:///etc/hosts')).toBeNull();
    expect(rewriteToLocalPort('https://localhost:5173/a?b=1', 61234)).toBe('http://127.0.0.1:61234/a?b=1');
  });

  it('opens one lease per port and reuses it unexpired', async () => {
    const forward = vi.fn(async () => undefined);
    const cancel = vi.fn(async () => undefined);
    const registry = new PreviewReachRegistry();
    const deps = {
      forward,
      cancel,
      isCurrent: () => true,
      pickLocalPort: async () => 60001,
      now: () => 1000,
    };
    await expect(registry.resolve('http://localhost:5173/one', deps)).resolves.toBe('http://127.0.0.1:60001/one');
    await expect(registry.resolve('http://localhost:5173/two', deps)).resolves.toBe('http://127.0.0.1:60001/two');
    expect(forward).toHaveBeenCalledOnce();
    expect(registry.size).toBe(1);
    await registry.closeAll();
    expect(cancel).toHaveBeenCalledOnce();
    expect(registry.size).toBe(0);
  });

  it('returns null when the authorizing connection died', async () => {
    const lease = await openPreviewReach('http://127.0.0.1:3000/', {
      forward: vi.fn(async () => undefined),
      cancel: vi.fn(async () => undefined),
      isCurrent: () => false,
      pickLocalPort: async () => 60002,
    });
    expect(lease).toBeNull();
  });
});

describe('external terminal', () => {
  it('builds resume args and per-platform scripts', () => {
    expect(tuiResumeArgs('s1', 'work')).toEqual(['--profile', 'work', '--tui', '--resume', 's1']);
    const posix = buildTerminalScript({
      command: '/opt/zavorth',
      args: ['--tui'],
      cwd: '/home/user/proj',
      env: { FOO: "a'b" },
      platform: 'linux',
    });
    expect(posix).toContain("export FOO='a'\\''b'");
    expect(posix.startsWith('#!/bin/sh')).toBe(true);
    const win = buildTerminalScript({ command: 'C:\\z\\z.exe', args: [], cwd: 'C:\\work', platform: 'win32' });
    expect(win).toContain('@echo off');
    expect(win).toContain('\r\n');
  });

  it('drops PATH from the launcher env and resolves launchers per platform', () => {
    expect(terminalScriptEnv({ PATH: '/x', FOO: '1', EMPTY: '' }, '/home/.zavorth')).toEqual({
      FOO: '1',
      ZAVORTH_HOME: '/home/.zavorth',
    });
    expect(resolveTerminalLaunch({ scriptPath: '/s.sh', findOnPath: () => null, platform: 'darwin' })).toEqual({
      command: 'open',
      args: ['/s.sh'],
    });
    expect(
      resolveTerminalLaunch({ scriptPath: 'C:\\s.cmd', findOnPath: (c) => (c === 'wt.exe' ? 'C:\\wt.exe' : null), platform: 'win32' }),
    ).toEqual({ command: 'C:\\wt.exe', args: ['cmd.exe', '/k', 'C:\\s.cmd'] });
    expect(resolveTerminalLaunch({ scriptPath: '/s.sh', findOnPath: () => null, platform: 'linux' })).toBeNull();
  });
});

describe('hud game overlay decisions', () => {
  const display = { x: 0, y: 0, width: 1920, height: 1080 };

  it('detects covering non-shell windows only', () => {
    const game = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, appName: 'game.exe' };
    const shell = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, appName: 'explorer.exe' };
    expect(coversDisplay(game.bounds, display)).toBe(true);
    expect(detectFullscreenApp([shell, game], display)).toBe(game);
    expect(detectFullscreenApp([shell], display)).toBeNull();
    expect(gameOverlayStateFor('visible', game)).toBe('dimmed');
    expect(gameOverlayStateFor('dimmed', null)).toBe('visible');
  });

  it('polls with undim hysteresis and change-only publishing', async () => {
    vi.useFakeTimers();
    const onStateChange = vi.fn();
    const game = { bounds: display, appName: 'game.exe' };
    let windows: Array<typeof game> = [game];
    const stop = watchGameOverlay({
      enumerate: async () => windows,
      display: () => display,
      onStateChange,
      pollMs: 100,
    });
    await vi.advanceTimersByTimeAsync(150);
    expect(onStateChange).toHaveBeenCalledWith('dimmed', game);
    windows = [];
    await vi.advanceTimersByTimeAsync(100);
    // One clear poll: still dimmed (hysteresis).
    expect(onStateChange).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(100);
    expect(onStateChange).toHaveBeenCalledTimes(2);
    expect(onStateChange).toHaveBeenLastCalledWith('visible', null);
    stop();
    vi.useRealTimers();
  });
});

describe('zoom helpers', () => {
  it('clamps, converts, and round-trips percent', () => {
    expect(clampZoomLevel(99)).toBe(9);
    expect(zoomLevelToPercent(0)).toBe(100);
    expect(percentToZoomLevel(90)).toBeCloseTo(-0.578, 2);
    expect(zoomLevelToPercent(percentToZoomLevel(125))).toBe(125);
    expect(zoomWiringForWindowKind('petOverlay')).toEqual({ zoom: false });
    expect(zoomWiringForWindowKind('unknown')).toEqual({ zoom: true });
  });

  it('applies with notification and re-applies only on drift', () => {
    let level = 0;
    const contents = {
      setZoomLevel: vi.fn((next: number) => {
        level = next;
      }),
      getZoomLevel: () => level,
      send: vi.fn(),
    };
    const applied = applyZoomLevel(contents, 0);
    expect(applied).toBe(0);
    expect(contents.send).toHaveBeenCalledWith('zavorth:zoom:changed', { level: 0, percent: 100 });
    level = 5; // Chromium dropped/changed it behind our back
    restorePersistedZoomLevel(contents, 0);
    expect(contents.setZoomLevel).toHaveBeenLastCalledWith(0);
    const calls = contents.setZoomLevel.mock.calls.length;
    restorePersistedZoomLevel(contents, 0);
    expect(contents.setZoomLevel.mock.calls.length).toBe(calls);
  });
});
