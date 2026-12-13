// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { describeCrashReason, installCrashForensics } from '../electron/crash-forensics.js';

describe('describeCrashReason', () => {
  it('prefers the stack of an Error', () => {
    const error = new Error('boom');
    expect(describeCrashReason(error)).toBe(error.stack);
  });

  it('passes strings through and stringifies other values', () => {
    expect(describeCrashReason('plain failure')).toBe('plain failure');
    expect(describeCrashReason({ code: 42 })).toBe('{"code":42}');
    expect(describeCrashReason(undefined)).toBe('undefined');
  });

  it('survives circular values', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(describeCrashReason(circular)).toBe('[object Object]');
  });
});

describe('installCrashForensics', () => {
  it('logs and flushes on uncaughtException and unhandledRejection', () => {
    const handlers = new Map<string, (value: unknown) => void>();
    const target = {
      on: (event: 'uncaughtException' | 'unhandledRejection', listener: (value: unknown) => void) => {
        handlers.set(event, listener);
      },
    };
    const log = vi.fn();
    const flush = vi.fn();

    installCrashForensics({ log, flush, target });

    handlers.get('uncaughtException')?.(new Error('kaboom'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[main] Uncaught exception:'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('kaboom'));
    expect(flush).toHaveBeenCalledTimes(1);

    handlers.get('unhandledRejection')?.('late rejection');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[main] Unhandled rejection: late rejection'));
    expect(flush).toHaveBeenCalledTimes(2);
  });
});
