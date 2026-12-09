import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  ToolLoadingIndicator,
  WORKING_SURPRISE_KINDS,
  selectWorkingSurprise,
} from '../src/presentation/zones/workspace/ToolLoadingIndicator';
import { ZavorthMascot } from '../src/presentation/components/ZavorthMascot';
import { PetDexModal } from '../src/presentation/zones/sidebar/PetDexModal';
import { BotScreenPane } from '../src/presentation/zones/workspace/BotScreenPane';

describe('Wave 4 - Cockpit canvas, working surprises, PetDex dream scene & PiP screen', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('selects among 12 canonical working surprises cleanly', () => {
    expect(WORKING_SURPRISE_KINDS).toHaveLength(12);
    expect(WORKING_SURPRISE_KINDS).toContain('southpaw');
    expect(WORKING_SURPRISE_KINDS).toContain('shadowbox');
    expect(WORKING_SURPRISE_KINDS).toContain('fakeout');
    const kindA = selectWorkingSurprise('tool-1:search');
    const kindB = selectWorkingSurprise('tool-1:search');
    expect(kindA).toBe(kindB);
    expect(WORKING_SURPRISE_KINDS).toContain(kindA);

    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <ToolLoadingIndicator toolId="t-42" toolAction="synthesize summary" />
        </I18nProvider>,
      );
    });

    const el = container.querySelector('[data-testid="tool-loading-indicator"]');
    expect(el?.getAttribute('data-surprise-kind')).toBeTruthy();

    act(() => {
      root.unmount();
    });
  });

  it('tracks mascot petting clicks and toggles PetDex dream scene + BotScreen PiP', () => {
    const mockRpc = {
      takeOver: vi.fn().mockResolvedValue({ ok: true }),
      handBack: vi.fn().mockResolvedValue({ ok: true }),
      getSnapshot: vi.fn().mockResolvedValue(null),
      sendInput: vi.fn(),
    };

    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <div>
            <ZavorthMascot />
            <PetDexModal isOpen onClose={vi.fn()} />
            <BotScreenPane sessionId="sess-pip" rpc={mockRpc} />
          </div>
        </I18nProvider>,
      );
    });

    const mascot = container.querySelector('[data-testid="zavorth-mascot"]') as HTMLElement;
    expect(container.querySelector('[data-testid="zavorth-mascot-canvas"]')).not.toBeNull();
    expect(mascot.getAttribute('data-pet-count')).toBe('0');
    act(() => {
      mascot.click();
    });
    expect(mascot.getAttribute('data-pet-count')).toBe('1');

    const dreamBtn = container.querySelector('[data-testid="pet-dex-dream-toggle"]') as HTMLButtonElement;
    expect(container.querySelector('[data-testid="pet-dex-dream-scene"]')).toBeNull();
    act(() => {
      dreamBtn.click();
    });
    expect(container.querySelector('[data-testid="pet-dex-dream-scene"]')).not.toBeNull();

    const pipBtn = container.querySelector('[data-testid="bot-screen-pip-toggle"]') as HTMLButtonElement;
    const screenPane = container.querySelector('[data-testid="bot-screen-pane"]') as HTMLElement;
    expect(screenPane.getAttribute('data-pip-active')).toBe('false');
    act(() => {
      pipBtn.click();
    });
    expect(screenPane.getAttribute('data-pip-active')).toBe('true');

    act(() => {
      root.unmount();
    });
  });
});
