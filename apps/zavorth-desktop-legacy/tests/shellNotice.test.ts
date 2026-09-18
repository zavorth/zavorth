import { describe, expect, it } from 'vitest';
import { resolveShellNotice, SHELL_NOTICE_AUTO_DISMISS_MS } from '../src/shell/shellNotice';

describe('resolveShellNotice', () => {
  it('prefers runtime setup over transient notices', () => {
    expect(resolveShellNotice({ showRuntimeSetup: true, showNotice: true, notice: 'hi' })).toBe('setup');
  });

  it('shows info notices with real text', () => {
    expect(resolveShellNotice({ showRuntimeSetup: false, showNotice: true, notice: 'Attached x' })).toBe('info');
  });

  it('hides empty or disabled notices instead of rendering blank chrome', () => {
    expect(resolveShellNotice({ showRuntimeSetup: false, showNotice: true, notice: '   ' })).toBeNull();
    expect(resolveShellNotice({ showRuntimeSetup: false, showNotice: false, notice: 'hi' })).toBeNull();
  });

  it('auto-dismisses info within a calm window', () => {
    expect(SHELL_NOTICE_AUTO_DISMISS_MS).toBeGreaterThan(0);
    expect(SHELL_NOTICE_AUTO_DISMISS_MS).toBeLessThanOrEqual(8000);
  });
});
