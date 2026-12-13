// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  GATEWAY_STOP_TIMEOUT_MS,
  startGatewaysAfterUpdateAbort,
  stopGatewayBeforeUpdate,
  type StopGatewayBeforeUpdateDeps,
} from '../electron/gateway-stop-before-update.js';

function fakeDeps(overrides: Partial<StopGatewayBeforeUpdateDeps> = {}): StopGatewayBeforeUpdateDeps {
  return {
    isWindows: true,
    existsSync: vi.fn(() => true),
    execFileSync: vi.fn(() => ''),
    ...overrides,
  };
}

describe('stopGatewayBeforeUpdate', () => {
  it('runs the CLI stop across all profiles with a bounded timeout', () => {
    const deps = fakeDeps();
    expect(stopGatewayBeforeUpdate('/cli/zavorth', '/home/user/.zavorth', deps)).toBe(true);
    expect(deps.execFileSync).toHaveBeenCalledWith('/cli/zavorth', ['gateway', 'stop', '--all'], {
      timeout: GATEWAY_STOP_TIMEOUT_MS,
      windowsHide: true,
      stdio: 'ignore',
      encoding: 'utf8',
    });
  });

  it('skips on non-Windows without invoking the CLI', () => {
    const deps = fakeDeps({ isWindows: false });
    expect(stopGatewayBeforeUpdate('/cli/zavorth', '/home', deps)).toBe(false);
    expect(deps.execFileSync).not.toHaveBeenCalled();
  });

  it('skips when the CLI does not exist', () => {
    const deps = fakeDeps({ existsSync: vi.fn(() => false) });
    expect(stopGatewayBeforeUpdate('/missing/zavorth', '/home', deps)).toBe(false);
    expect(deps.execFileSync).not.toHaveBeenCalled();
  });

  it('never throws when the CLI fails', () => {
    const deps = fakeDeps({
      execFileSync: vi.fn(() => {
        throw new Error('cli wedged');
      }),
    });
    expect(stopGatewayBeforeUpdate('/cli/zavorth', '/home', deps)).toBe(false);
  });
});

describe('startGatewaysAfterUpdateAbort', () => {
  it('runs the start counterpart used when an update aborts', () => {
    const deps = fakeDeps();
    expect(startGatewaysAfterUpdateAbort('/cli/zavorth', deps)).toBe(true);
    expect(deps.execFileSync).toHaveBeenCalledWith(
      '/cli/zavorth',
      ['gateway', 'start', '--all'],
      expect.objectContaining({ timeout: GATEWAY_STOP_TIMEOUT_MS }),
    );
  });
});
