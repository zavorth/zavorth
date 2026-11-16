// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import {
  PortalProvider,
  useAnchoredPosition,
  usePortalContainer,
} from '../src/primitives';
import { render, settle } from './harness';

interface TestConsumerProps {
  readonly reference: HTMLElement | { x: number; y: number } | null;
  readonly side?: 'top' | 'bottom' | 'left' | 'right';
  readonly align?: 'start' | 'center' | 'end';
  readonly offset?: number;
  readonly collisionPadding?: number;
}

function TestConsumer({
  reference,
  side = 'bottom',
  align = 'start',
  offset = 8,
  collisionPadding = 8,
}: TestConsumerProps): ReactElement {
  const { x, y, placement } = useAnchoredPosition({
    reference,
    side,
    align,
    offset,
    collisionPadding,
  });

  return (
    <div
      data-testid="positioned-box"
      data-placement={placement}
      data-x={x}
      data-y={y}
    >
      Placement: {placement}, X: {x}, Y: {y}
    </div>
  );
}

function PortalConsumer(): ReactElement {
  const container = usePortalContainer();
  return <div data-testid="portal-target">{container?.id || container?.tagName}</div>;
}

describe('useAnchoredPosition', () => {
  it('positions below anchor by default when space is sufficient', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 768 });

    const anchor = document.createElement('button');
    anchor.getBoundingClientRect = () => ({
      top: 100,
      bottom: 140,
      left: 200,
      right: 300,
      width: 100,
      height: 40,
      x: 200,
      y: 100,
      toJSON: () => {},
    });

    const view = await render(
      <TestConsumer
        reference={anchor}
        side="bottom"
        align="start"
        offset={8}
      />
    );
    await settle();

    const el = view.container.querySelector('[data-testid="positioned-box"]');
    expect(el?.getAttribute('data-placement')).toBe('bottom');
    expect(el?.getAttribute('data-y')).toBe('148');
    expect(el?.getAttribute('data-x')).toBe('200');

    view.unmount();
  });

  it('flips to top when insufficient space below', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 500 });

    const anchor = document.createElement('button');
    // Anchor placed near bottom: bottom is 450 (only 50px space below, content default height 150 + 8 = 158)
    anchor.getBoundingClientRect = () => ({
      top: 410,
      bottom: 450,
      left: 200,
      right: 300,
      width: 100,
      height: 40,
      x: 200,
      y: 410,
      toJSON: () => {},
    });

    const view = await render(
      <TestConsumer
        reference={anchor}
        side="bottom"
        align="start"
        offset={8}
      />
    );
    await settle();

    const el = view.container.querySelector('[data-testid="positioned-box"]');
    // Should flip to top: 410 - 8 - 150 = 252
    expect(el?.getAttribute('data-placement')).toBe('top');
    expect(el?.getAttribute('data-y')).toBe('252');
    expect(el?.getAttribute('data-x')).toBe('200');

    view.unmount();
  });

  it('shifts and clamps on cross-axis when close to viewport edge', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 800 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 600 });

    const anchor = document.createElement('button');
    anchor.getBoundingClientRect = () => ({
      top: 100,
      bottom: 140,
      left: 750,
      right: 790,
      width: 40,
      height: 40,
      x: 750,
      y: 100,
      toJSON: () => {},
    });

    const view = await render(
      <TestConsumer
        reference={anchor}
        side="bottom"
        align="start"
        collisionPadding={10}
      />
    );
    await settle();

    const el = view.container.querySelector('[data-testid="positioned-box"]');
    // Viewport width 800 - content 200 - padding 10 = 590
    expect(el?.getAttribute('data-x')).toBe('590');

    view.unmount();
  });

  it('calculates position from virtual coordinate point', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 768 });

    const virtualPoint = { x: 350, y: 220 };

    const view = await render(
      <TestConsumer
        reference={virtualPoint}
        side="bottom"
        align="start"
        offset={4}
      />
    );
    await settle();

    const el = view.container.querySelector('[data-testid="positioned-box"]');
    expect(el?.getAttribute('data-placement')).toBe('bottom');
    expect(el?.getAttribute('data-y')).toBe('224');
    expect(el?.getAttribute('data-x')).toBe('350');

    view.unmount();
  });
});

describe('PortalProvider & usePortalContainer', () => {
  it('returns document.body by default without provider', async () => {
    const view = await render(<PortalConsumer />);
    await settle();

    const el = view.container.querySelector('[data-testid="portal-target"]');
    expect(el?.textContent).toBe('BODY');

    view.unmount();
  });

  it('returns custom container provided by PortalProvider', async () => {
    const customContainer = document.createElement('div');
    customContainer.id = 'custom-portal-root';

    const view = await render(
      <PortalProvider container={customContainer}>
        <PortalConsumer />
      </PortalProvider>
    );
    await settle();

    const el = view.container.querySelector('[data-testid="portal-target"]');
    expect(el?.textContent).toBe('custom-portal-root');

    view.unmount();
  });
});
