import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { I18nProvider } from '@/i18n';
import { LifecycleActivitySection } from './lifecycle-activity-section';
import * as lifecycleApi from '@/api/lifecycle-activity';

const SNAPSHOT = {
  events: [
    {
      event: 'config:applied',
      payload: { proposalId: 'prop-9', subsystemId: 'llm-routes' },
      occurredAt: '2026-09-26T12:00:00.000Z',
    },
    {
      event: 'grant:revoked',
      payload: { namespace: 'config:routes' },
      occurredAt: '2026-09-26T12:01:00.000Z',
    },
  ],
  activeGrants: [
    {
      grantId: 'grant-x',
      namespace: 'config:routes',
      scope: 'always',
      grantedAt: '2026-09-26T10:00:00.000Z',
      expiresAt: null,
    },
  ],
  journalPath: '/tmp/z/system-lifecycle.jsonl',
};

describe('LifecycleActivitySection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders events and active grants from the runtime snapshot', async () => {
    vi.spyOn(lifecycleApi, 'fetchLifecycleActivity').mockResolvedValue(SNAPSHOT);

    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <LifecycleActivitySection />
        </I18nProvider>
      );
    });

    expect(screen.getByText('System lifecycle')).toBeDefined();
    expect(screen.getByText('Recent events')).toBeDefined();
    expect(screen.getByText('config:applied')).toBeDefined();
    expect(screen.getByText('grant:revoked')).toBeDefined();
    expect(screen.getByText('config:routes · always')).toBeDefined();
  });

  it('renders honest empty states when the runtime has no lifecycle data', async () => {
    vi.spyOn(lifecycleApi, 'fetchLifecycleActivity').mockResolvedValue({
      events: [],
      activeGrants: [],
      journalPath: '/tmp/z/system-lifecycle.jsonl',
    });

    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <LifecycleActivitySection />
        </I18nProvider>
      );
    });

    expect(screen.getByText('No lifecycle events recorded yet')).toBeDefined();
    expect(screen.getByText('No active standing grants')).toBeDefined();
  });

  it('keeps the connecting copy while the runtime is unreachable', async () => {
    vi.spyOn(lifecycleApi, 'fetchLifecycleActivity').mockResolvedValue(null);

    await act(async () => {
      render(
        <I18nProvider configClient={null} initialLocale="en">
          <LifecycleActivitySection />
        </I18nProvider>
      );
    });

    expect(screen.getByTestId('lifecycle-refresh-status').textContent).toContain('Waiting for runtime…');
  });
});
