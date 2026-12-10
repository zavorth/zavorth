// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { AgentStudioPanel } from '@/presentation/zones/marketplace/AgentStudioPanel';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Onda U4 — Agent Studio (5-Step Wizard, SKILL.md Editor, CLIs & DM Pairing)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('walks the 5-step profile wizard, renders real CLI badges, and saves SKILL.md', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/runtimes/clis')) {
        return new Response(
          JSON.stringify({ ok: true, runtimes: [{ id: 'node', command: 'node', installed: true }] }),
          { status: 200 },
        );
      }
      if (url.includes('/api/channels/pairing')) {
        return new Response(
          JSON.stringify({
            ok: true,
            requests: [{ id: 'p1', channel: 'telegram', senderLabel: '@alice', code: '123456', status: 'pending' }],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true, profiles: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <AgentStudioPanel />
        </I18nProvider>,
      );
      await new Promise((r) => setTimeout(r, 40));
    });

    await act(async () => {
      (container.querySelector('[data-testid="studio-tab-clis"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="detected-clis-list"]')?.textContent).toContain('node');

    await act(async () => {
      (container.querySelector('[data-testid="studio-tab-pairing"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="pairing-row-p1"]')).not.toBeNull();

    await act(async () => {
      (container.querySelector('[data-testid="studio-tab-profiles"]') as HTMLButtonElement).click();
    });
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        (container.querySelector('[data-testid="wizard-next-btn"]') as HTMLButtonElement).click();
      });
    }
    await act(async () => {
      (container.querySelector('[data-testid="wizard-save-profile-btn"]') as HTMLButtonElement).click();
    });

    await act(async () => {
      (container.querySelector('[data-testid="studio-tab-skills"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="skill-editor-save-btn"]') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(container.textContent).toContain('Saved skills/custom-workflow/SKILL.md');
  });
});
