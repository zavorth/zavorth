// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EmptyState, ErrorState, Loader, Skeleton } from '../src/primitives';
import { render } from './harness';

describe('EmptyState', () => {
  it('renders the mandatory title and the optional description', async () => {
    const view = await render(
      <EmptyState title="No sessions yet" description="Start a conversation to see it here." />,
    );

    expect(view.container.querySelector('.zv-empty-state__title')?.textContent).toBe(
      'No sessions yet',
    );
    expect(view.container.querySelector('.zv-empty-state__description')?.textContent).toBe(
      'Start a conversation to see it here.',
    );
    view.unmount();
  });

  it('omits the description block when no description is given', async () => {
    const view = await render(<EmptyState title="Nothing to show" />);

    expect(view.container.querySelector('.zv-empty-state__title')?.textContent).toBe(
      'Nothing to show',
    );
    expect(view.container.querySelector('.zv-empty-state__description')).toBeNull();
    view.unmount();
  });

  it('forwards semantic attributes to the container', async () => {
    const view = await render(<EmptyState title="No results" data-testid="empty" />);

    expect(view.container.querySelector('[data-testid="empty"]')).not.toBeNull();
    view.unmount();
  });
});

describe('ErrorState', () => {
  it('announces the error and renders string title and description', async () => {
    const view = await render(
      <ErrorState title="Could not load" description="The gateway did not answer." />,
    );

    const alert = view.container.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.querySelector('.zv-error-state__title')?.textContent).toBe('Could not load');
    expect(alert?.querySelector('.zv-error-state__description')?.textContent).toBe(
      'The gateway did not answer.',
    );
    view.unmount();
  });

  it('renders action children in the actions area', async () => {
    const view = await render(
      <ErrorState title="Could not load">
        <button type="button">Try again</button>
      </ErrorState>,
    );

    const actions = view.container.querySelector('.zv-error-state__actions');
    expect(actions?.querySelector('button')?.textContent).toBe('Try again');
    view.unmount();
  });

  it('accepts an element title and a custom icon', async () => {
    const view = await render(
      <ErrorState
        title={<h1 data-testid="custom-title">Offline</h1>}
        icon={<span data-testid="custom-icon" />}
      />,
    );

    expect(view.container.querySelector('[data-testid="custom-title"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="custom-icon"]')).not.toBeNull();
    view.unmount();
  });
});

describe('Skeleton', () => {
  it('is decorative and hidden from the accessibility tree', async () => {
    const view = await render(<Skeleton />);

    const skeleton = view.container.querySelector('.zv-skeleton');
    expect(skeleton?.getAttribute('aria-hidden')).toBe('true');
    view.unmount();
  });

  it('renders one line per requested text line and marks the last as short', async () => {
    const view = await render(<Skeleton variant="text" lines={3} />);

    const lines = view.container.querySelectorAll('.zv-skeleton--text');
    expect(lines).toHaveLength(3);
    expect(lines[2]?.classList.contains('zv-skeleton--short')).toBe(true);
    view.unmount();
  });

  it('renders the requested shape variant', async () => {
    const view = await render(<Skeleton variant="circle" />);

    expect(view.container.querySelector('.zv-skeleton--circle')).not.toBeNull();
    view.unmount();
  });
});

describe('Loader', () => {
  it('exposes a status role and the explicit label', async () => {
    const view = await render(<Loader label="Connecting to the gateway" />);

    const status = view.container.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-label')).toBe('Connecting to the gateway');
    view.unmount();
  });

  it('falls back to the localized loading label', async () => {
    const view = await render(<Loader />);

    const status = view.container.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-label')).toBe('Loading...');
    view.unmount();
  });

  it('renders the requested size and omits the orbit rings for the pulse variant', async () => {
    const view = await render(<Loader size="lg" type="pulse" />);

    const loader = view.container.querySelector('.zv-loader');
    expect(loader?.classList.contains('zv-loader--lg')).toBe(true);
    expect(view.container.querySelector('.zv-loader__outer-orbit')).toBeNull();
    expect(view.container.querySelector('.zv-loader__inner-orbit')).toBeNull();
    view.unmount();
  });
});
