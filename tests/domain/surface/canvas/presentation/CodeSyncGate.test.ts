/**
 * CodeSyncGate tests — the headless debounce core behind the canvas
 * live-edit flow. jest env is node: the gate is deliberately pure TS so its
 * full behaviour is exercised with fake timers (no DOM renderer needed).
 */

import { describe, expect, it, jest, beforeEach, afterEach } from '@jest/globals';
import { CodeSyncGate } from '../../../../../src/domain/surface/canvas/presentation/hooks/CodeSyncGate.js';

describe('CodeSyncGate', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('flushes the latest value once after the default quiet window', () => {
    const sink = jest.fn<(code: string) => void>();
    const gate = new CodeSyncGate(sink);

    gate.schedule('const a = 1;');
    gate.schedule('const a = 12;');
    gate.schedule('const a = 123;');

    jest.advanceTimersByTime(299);
    expect(sink).not.toHaveBeenCalled();
    expect(gate.isPending()).toBe(true);

    jest.advanceTimersByTime(1);
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('const a = 123;');
    expect(gate.isPending()).toBe(false);
  });

  it('respects a configurable delay', () => {
    const sink = jest.fn<(code: string) => void>();
    const gate = new CodeSyncGate(sink, { delayMs: 50 });

    gate.schedule('x');
    jest.advanceTimersByTime(49);
    expect(sink).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(sink).toHaveBeenCalledWith('x');
  });

  it('restarts the quiet window on every keystroke', () => {
    const sink = jest.fn<(code: string) => void>();
    const gate = new CodeSyncGate(sink, { delayMs: 100 });

    gate.schedule('a');
    jest.advanceTimersByTime(90);
    gate.schedule('ab');
    jest.advanceTimersByTime(90);
    expect(sink).not.toHaveBeenCalled();

    jest.advanceTimersByTime(10);
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('ab');
  });

  it('flush fires immediately and empties the queue', () => {
    const sink = jest.fn<(code: string) => void>();
    const gate = new CodeSyncGate(sink);

    gate.schedule('save me');
    gate.flush();

    expect(sink).toHaveBeenCalledWith('save me');
    expect(gate.isPending()).toBe(false);

    jest.advanceTimersByTime(10000);
    expect(sink).toHaveBeenCalledTimes(1);
  });

  it('flush is a no-op when nothing is pending', () => {
    const sink = jest.fn<(code: string) => void>();
    const gate = new CodeSyncGate(sink);
    gate.flush();
    expect(sink).not.toHaveBeenCalled();
  });

  it('cancel drops the pending value without firing the sink', () => {
    const sink = jest.fn<(code: string) => void>();
    const gate = new CodeSyncGate(sink);

    gate.schedule('discard');
    expect(gate.isPending()).toBe(true);
    gate.cancel();

    expect(gate.isPending()).toBe(false);
    jest.advanceTimersByTime(10000);
    expect(sink).not.toHaveBeenCalled();
  });

  it('scheduling after a flush starts a fresh window', () => {
    const sink = jest.fn<(code: string) => void>();
    const gate = new CodeSyncGate(sink, { delayMs: 100 });

    gate.schedule('first');
    jest.advanceTimersByTime(100);
    gate.schedule('second');
    jest.advanceTimersByTime(100);

    expect(sink).toHaveBeenCalledTimes(2);
    expect(sink.mock.calls.map((call) => call[0])).toEqual(['first', 'second']);
  });
});
