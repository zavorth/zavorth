// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  TruthValue,
  truthCached,
  truthError,
  truthHasValue,
  truthLive,
  truthNeedsSetup,
  truthUnavailable,
  truthValueOrUndefined,
} from '../src';
import { click, render } from './harness';

describe('Truth contract', () => {
  it('carries provenance with live and cached values', () => {
    const live = truthLive({ answer: 42 }, '2026-12-03T10:00:00.000Z');
    const cached = truthCached('cached', '2026-12-03T09:00:00.000Z', true);

    expect(live).toEqual({
      state: 'live',
      value: { answer: 42 },
      fetchedAt: '2026-12-03T10:00:00.000Z',
    });
    if (cached.state !== 'cached') {
      throw new Error('expected a cached truth value');
    }
    expect(cached.stale).toBe(true);
    expect(truthHasValue(live)).toBe(true);
    expect(truthHasValue(cached)).toBe(true);
    expect(truthValueOrUndefined(live)).toEqual({ answer: 42 });
  });

  it('does not carry a value for setup, unavailable or error states', () => {
    const setup = truthNeedsSetup('No credential', 'Connect a provider');
    const unavailable = truthUnavailable('Gateway offline');
    const error = truthError('Probe failed');

    expect(truthHasValue(setup)).toBe(false);
    expect(truthHasValue(unavailable)).toBe(false);
    expect(truthHasValue(error)).toBe(false);
    expect(truthValueOrUndefined(setup)).toBeUndefined();
    expect(truthValueOrUndefined(unavailable)).toBeUndefined();
    expect(truthValueOrUndefined(error)).toBeUndefined();
  });
});

describe('TruthValue', () => {
  it('renders a live value through its children', async () => {
    const view = await render(
      <TruthValue truth={truthLive({ name: 'Zavorth' })}>
        {(value) => <span>{value.name}</span>}
      </TruthValue>,
    );

    expect(view.container.textContent).toContain('Zavorth');
    expect(view.container.querySelector('[data-truth-state]')).toBeNull();
    view.unmount();
  });

  it('renders a cached value with an explicit stale badge', async () => {
    const view = await render(
      <TruthValue truth={truthCached('models', '2026-12-03T09:00:00.000Z', true)}>
        {(value) => <span>{value}</span>}
      </TruthValue>,
    );

    const shell = view.container.querySelector('[data-truth-state="cached"]');
    expect(shell).not.toBeNull();
    expect(shell?.textContent).toContain('models');
    expect(shell?.textContent).toContain('Stale');
    view.unmount();
  });

  it('renders needs-setup with the reason and the actionable next step', async () => {
    const view = await render(
      <TruthValue truth={truthNeedsSetup('No provider is connected.', 'Connect a provider.')}>
        {() => <span>never rendered</span>}
      </TruthValue>,
    );

    const shell = view.container.querySelector('[data-truth-state="needs-setup"]');
    expect(shell?.textContent).toContain('Setup required');
    expect(shell?.textContent).toContain('No provider is connected.');
    expect(shell?.textContent).toContain('Connect a provider.');
    expect(view.container.textContent).not.toContain('never rendered');
    view.unmount();
  });

  it('renders unavailable with a working retry action', async () => {
    const retry = vi.fn();
    const view = await render(
      <TruthValue truth={truthUnavailable('Gateway offline', retry)}>
        {() => <span>never rendered</span>}
      </TruthValue>,
    );

    expect(view.container.querySelector('[data-truth-state="unavailable"]')?.textContent).toContain(
      'Gateway offline',
    );
    await click(view.container.querySelector('.zv-truth__retry')!);
    expect(retry).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('renders an error as an alert with a retry action', async () => {
    const retry = vi.fn();
    const view = await render(
      <TruthValue truth={truthError('Probe failed', retry)}>
        {() => <span>never rendered</span>}
      </TruthValue>,
    );

    const shell = view.container.querySelector('[data-truth-state="error"]');
    expect(shell?.getAttribute('role')).toBe('alert');
    expect(shell?.textContent).toContain('Probe failed');
    await click(view.container.querySelector('.zv-truth__retry')!);
    expect(retry).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
