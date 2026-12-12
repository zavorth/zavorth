import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { ZavorthMascot } from '../src/presentation/components/ZavorthMascot';
import { PetDexModal } from '../src/presentation/zones/sidebar/PetDexModal';
import { BotScreenPane } from '../src/presentation/zones/workspace/BotScreenPane';

describe('Wave 4 - Cockpit canvas, PetDex dream scene & PiP screen', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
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
    expect(mascot.querySelector('svg')).not.toBeNull();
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
