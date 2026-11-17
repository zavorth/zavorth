// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  EmptyState,
  ErrorState,
  Kbd,
  KbdCombo,
  KbdGroup,
  Loader,
  Skeleton,
} from '../src/primitives';
import { render } from './harness';

describe('Loader', () => {
  it('renders role="status" and associates accessible label', async () => {
    const view = await render(<Loader label="Loading documents..." />);

    const loader = view.container.querySelector('[role="status"]');
    expect(loader).not.toBeNull();
    expect(loader?.getAttribute('aria-label')).toBe('Loading documents...');
    expect(loader?.classList.contains('zv-loader')).toBe(true);
    expect(loader?.classList.contains('zv-loader--md')).toBe(true);

    view.unmount();
  });

  it('applies sizing variants correctly', async () => {
    const viewSm = await render(<Loader size="sm" />);
    expect(viewSm.container.querySelector('.zv-loader--sm')).not.toBeNull();
    viewSm.unmount();

    const viewLg = await render(<Loader size="lg" />);
    expect(viewLg.container.querySelector('.zv-loader--lg')).not.toBeNull();
    viewLg.unmount();
  });

  it('renders deterministic orbital SVG geometry', async () => {
    const view = await render(<Loader type="quantum" strokeScale={2} />);

    const svg = view.container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(view.container.querySelector('.zv-loader__outer-orbit')).not.toBeNull();
    expect(view.container.querySelector('.zv-loader__core')).not.toBeNull();

    view.unmount();
  });
});

describe('Skeleton', () => {
  it('is always aria-hidden="true" to keep decorative placeholders out of the a11y tree', async () => {
    const view = await render(<Skeleton variant="rect" />);

    const skeleton = view.container.querySelector('.zv-skeleton');
    expect(skeleton).not.toBeNull();
    expect(skeleton?.getAttribute('aria-hidden')).toBe('true');
    expect(skeleton?.classList.contains('zv-skeleton--rect')).toBe(true);

    view.unmount();
  });

  it('produces distinct classes across rect, circle, and text variants', async () => {
    const viewCircle = await render(<Skeleton variant="circle" />);
    expect(viewCircle.container.querySelector('.zv-skeleton--circle')).not.toBeNull();
    viewCircle.unmount();

    const viewText = await render(<Skeleton variant="text" />);
    expect(viewText.container.querySelector('.zv-skeleton--text')).not.toBeNull();
    viewText.unmount();
  });

  it('renders multiple lines when lines > 1 for text variant', async () => {
    const view = await render(<Skeleton variant="text" lines={3} />);

    const group = view.container.querySelector('.zv-skeleton-group');
    expect(group).not.toBeNull();
    expect(group?.getAttribute('aria-hidden')).toBe('true');

    const lines = view.container.querySelectorAll('.zv-skeleton--text');
    expect(lines.length).toBe(3);
    expect(lines[0]?.classList.contains('zv-skeleton--short')).toBe(false);
    expect(lines[1]?.classList.contains('zv-skeleton--short')).toBe(false);
    expect(lines[2]?.classList.contains('zv-skeleton--short')).toBe(true);
    expect(lines[2]?.getAttribute('style')).toBeNull();

    view.unmount();
  });
});

describe('EmptyState', () => {
  it('renders title and optional description within centered container', async () => {
    const view = await render(
      <EmptyState
        title="No active sessions"
        description="Start a new chat to begin exploring models."
      />
    );

    const title = view.container.querySelector('.zv-empty-state__title');
    expect(title?.textContent).toBe('No active sessions');

    const desc = view.container.querySelector('.zv-empty-state__description');
    expect(desc?.textContent).toBe('Start a new chat to begin exploring models.');

    view.unmount();
  });

  it('renders cleanly with title only', async () => {
    const view = await render(<EmptyState title="Nothing here" />);

    expect(view.container.querySelector('.zv-empty-state__title')?.textContent).toBe('Nothing here');
    expect(view.container.querySelector('.zv-empty-state__description')).toBeNull();

    view.unmount();
  });
});

describe('ErrorState', () => {
  it('renders default danger alert icon, title, description, and action children', async () => {
    const view = await render(
      <ErrorState
        title="Failed to load telemetry"
        description="The network connection timed out."
      >
        <button data-testid="retry-btn">Retry</button>
      </ErrorState>
    );

    const errorContainer = view.container.querySelector('[role="alert"]');
    expect(errorContainer).not.toBeNull();

    const icon = view.container.querySelector('.zv-error-state__icon');
    expect(icon).not.toBeNull();

    const title = view.container.querySelector('.zv-error-state__title');
    expect(title?.textContent).toBe('Failed to load telemetry');

    const desc = view.container.querySelector('.zv-error-state__description');
    expect(desc?.textContent).toBe('The network connection timed out.');

    const action = view.container.querySelector('[data-testid="retry-btn"]');
    expect(action).not.toBeNull();

    view.unmount();
  });

  it('supports custom icon override', async () => {
    const view = await render(
      <ErrorState
        title="Custom error"
        icon={<span data-testid="custom-error-icon">Custom Icon</span>}
      />
    );

    expect(view.container.querySelector('[data-testid="custom-error-icon"]')).not.toBeNull();
    view.unmount();
  });
});

describe('Kbd, KbdGroup and KbdCombo', () => {
  it('renders native <kbd> with compact styling for single keys', async () => {
    const viewSingle = await render(<Kbd>K</Kbd>);
    const kbd = viewSingle.container.querySelector('kbd');
    expect(kbd).not.toBeNull();
    expect(kbd?.textContent).toBe('K');
    expect(kbd?.classList.contains('zv-kbd--compact')).toBe(true);
    viewSingle.unmount();

    const viewWord = await render(<Kbd>Enter</Kbd>);
    const wordKbd = viewWord.container.querySelector('kbd');
    expect(wordKbd?.classList.contains('zv-kbd--compact')).toBe(false);
    viewWord.unmount();
  });

  it('KbdGroup exposes space-separated aria-label for accessibility announcement', async () => {
    const view = await render(<KbdGroup keys={['Ctrl', 'Shift', 'P']} />);

    const group = view.container.querySelector('.zv-kbd-group');
    expect(group).not.toBeNull();
    expect(group?.getAttribute('aria-label')).toBe('Ctrl Shift P');

    const kbds = view.container.querySelectorAll('kbd');
    expect(kbds.length).toBe(3);
    expect(kbds[0]?.textContent).toBe('Ctrl');
    expect(kbds[1]?.textContent).toBe('Shift');
    expect(kbds[2]?.textContent).toBe('P');

    view.unmount();
  });

  it('KbdCombo parses "+" delimited shortcuts into accessible KbdGroup', async () => {
    const view = await render(<KbdCombo combo="⌘ + K" />);

    const group = view.container.querySelector('.zv-kbd-group');
    expect(group?.getAttribute('aria-label')).toBe('⌘ K');

    const kbds = view.container.querySelectorAll('kbd');
    expect(kbds.length).toBe(2);
    expect(kbds[0]?.textContent).toBe('⌘');
    expect(kbds[1]?.textContent).toBe('K');

    view.unmount();
  });
});
