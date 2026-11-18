// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { useState } from 'react';
import {
  ActionRegistry,
  defaultActionRegistry,
  findBarKeyAction,
  formatFindMatchLabel,
  initializeDefaultActions,
} from '@zavorth/core';
import {
  HAPTIC_INTENT_REGISTRY,
  isHapticsMuted,
  registerHapticChannel,
  setHapticsMuted,
  triggerHaptic,
} from '../src/motion/haptics';
import { Button, CommandPalette, useKeybinding } from '../src/primitives';
import { click, render } from './harness';

describe('F1 Dispatcher, FindBar, Haptics & Chrome Parity', () => {
  beforeEach(() => {
    defaultActionRegistry.clear();
    initializeDefaultActions();
    localStorage.clear();
  });

  afterEach(() => {
    registerHapticChannel(null);
    setHapticsMuted(false);
    vi.restoreAllMocks();
  });

  describe('ActionRegistry Rebinding, Overrides & Contributed Actions', () => {
    it('rebinds actions, exports/applies overrides, and detects conflicts', () => {
      const reg = new ActionRegistry();
      initializeDefaultActions(reg);

      const conflictsNone = reg.rebind('nav.settings', ['mod+shift+,']);
      expect(conflictsNone).toEqual([]);
      expect(reg.resolve('nav.settings')?.activeCombos).toEqual(['mod+shift+,']);

      const overrides = reg.exportOverrides();
      expect(overrides['nav.settings']).toEqual(['mod+shift+,']);

      // Rebinding to an already-claimed combo reports conflict
      const conflicts = reg.rebind('nav.settings', ['mod+k']);
      expect(conflicts).toContain('nav.commandPalette');

      // Apply overrides on a fresh registry
      const reg2 = new ActionRegistry();
      initializeDefaultActions(reg2);
      reg2.applyOverrides(overrides);
      expect(reg2.resolve('nav.settings')?.activeCombos).toEqual(['mod+shift+,']);

      // Reset restores default
      reg2.resetBinding('nav.settings');
      expect(reg2.resolve('nav.settings')?.activeCombos).toEqual(['mod+,']);
    });

    it('registers contributed keybinds without shadowing built-ins', () => {
      const reg = new ActionRegistry();
      initializeDefaultActions(reg);
      const handler = vi.fn();

      const contributed = reg.registerContributed(
        { id: 'plugin.myCommand', label: 'My Plugin Action', category: 'view', defaults: ['mod+alt+p'] },
        handler
      );
      expect(contributed.contributed).toBe(true);
      expect(reg.listContributed()).toHaveLength(1);

      expect(() => {
        reg.registerContributed(
          { id: 'nav.settings', label: 'Shadow', category: 'navigation', defaults: [] },
          handler
        );
      }).toThrow(/cannot shadow built-in/);
    });
  });

  describe('Dispatcher Input-Gating & FindBar Capture Routing', () => {
    it('blocks bare keys in editable inputs while permitting mod-chords', async () => {
      const bareHandler = vi.fn();
      const modHandler = vi.fn();

      defaultActionRegistry.register({ id: 'test.bare', category: 'view', defaults: ['q'] }, bareHandler);

      function InputGatingHarness(): React.ReactElement {
        useKeybinding({
          'test.bare': bareHandler,
          'view.findInPage': modHandler,
        });
        return <input data-testid="typing-input" type="text" />;
      }

      const view = await render(<InputGatingHarness />);
      const input = view.container.querySelector('[data-testid="typing-input"]') as HTMLInputElement;
      input.focus();

      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ', bubbles: true, cancelable: true })
        );
      });
      expect(bareHandler).not.toHaveBeenCalled();

      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'f',
            code: 'KeyF',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      expect(modHandler).toHaveBeenCalledTimes(1);

      view.unmount();
    });

    it('routes FindBar capture-phase keys deterministically', () => {
      const base = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
      expect(
        findBarKeyAction({ ...base, key: 'Escape', code: 'Escape' }, { isInputFocused: false })
      ).toBe('close');
      expect(
        findBarKeyAction({ ...base, key: 'g', code: 'KeyG', ctrlKey: true }, { isInputFocused: false })
      ).toBe('next');
      expect(
        findBarKeyAction(
          { ...base, key: 'G', code: 'KeyG', ctrlKey: true, shiftKey: true },
          { isInputFocused: false }
        )
      ).toBe('previous');
      expect(
        findBarKeyAction({ ...base, key: 'Enter', code: 'Enter' }, { isInputFocused: true })
      ).toBe('next');
      expect(
        findBarKeyAction({ ...base, key: 'Enter', code: 'Enter', shiftKey: true }, { isInputFocused: true })
      ).toBe('previous');
      expect(
        findBarKeyAction({ ...base, key: 'Enter', code: 'Enter' }, { isInputFocused: false })
      ).toBeNull();

      expect(formatFindMatchLabel(0, 0)).toBe('0/0');
      expect(formatFindMatchLabel(2, 5)).toBe('2/5');
      expect(formatFindMatchLabel(9, 4)).toBe('4/4');
    });

    it('executes identical handler across keyboard, CommandPalette, and button after rebinding', async () => {
      function RebindParityHarness(): React.ReactElement {
        const [count, setCount] = useState(0);
        const [open, setOpen] = useState(true);

        useKeybinding({
          'view.toggleSidebar': () => setCount((c) => c + 1),
        });

        return (
          <div>
            <span data-testid="f1-count">{count}</span>
            <Button
              data-testid="f1-btn"
              onClick={() => void defaultActionRegistry.execute('view.toggleSidebar')}
            >
              Toggle
            </Button>
            <CommandPalette isOpen={open} onOpenChange={setOpen} />
          </div>
        );
      }

      const view = await render(<RebindParityHarness />);
      const countText = () => view.container.querySelector('[data-testid="f1-count"]')?.textContent;

      await act(async () => {
        defaultActionRegistry.rebind('view.toggleSidebar', ['mod+alt+b']);
      });

      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'b',
            code: 'KeyB',
            ctrlKey: true,
            altKey: true,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      expect(countText()).toBe('1');

      const btn = view.container.querySelector('[data-testid="f1-btn"]');
      if (btn) await click(btn);
      expect(countText()).toBe('2');

      const item = Array.from(view.container.querySelectorAll('[role="option"]')).find((el) =>
        el.textContent?.includes('view.toggleSidebar')
      );
      expect(item).toBeDefined();
      if (item) await click(item);
      expect(countText()).toBe('3');

      view.unmount();
    });
  });

  describe('Physical Haptics Channel, Rate Limit & Persistence (ADR-004)', () => {
    it('verifies HapticsBus uses zavorth.presentation.haptics_muted with muted=true default', () => {
      const hapticsBusPath = path.resolve(
        import.meta.dirname,
        '../../../apps/zavorth-desktop/src/core/motion/HapticsBus.ts'
      );
      const source = fs.readFileSync(hapticsBusPath, 'utf8');
      expect(source).toContain("HAPTICS_MUTED_STORAGE_KEY = 'zavorth.presentation.haptics_muted'");
      expect(source).toContain('registerHapticChannel(physicalHapticChannel)');
      expect(source).toContain('return true; // Default muted per ADR-004');
    });

    it('invokes registered channel and enforces 5/sec rate limit', () => {
      const channelSpy = vi.fn();
      registerHapticChannel(channelSpy);
      setHapticsMuted(false);

      // 7 rapid calls within 1000ms -> rate limiter caps at 5
      for (let i = 0; i < 7; i += 1) {
        triggerHaptic('submit');
      }
      expect(channelSpy).toHaveBeenCalledTimes(5);
      expect(channelSpy).toHaveBeenCalledWith(HAPTIC_INTENT_REGISTRY.submit, { intent: 'submit' });

      setHapticsMuted(true);
      expect(isHapticsMuted()).toBe(true);
      triggerHaptic('success');
      expect(channelSpy).toHaveBeenCalledTimes(5);
    });
  });

  describe('Legacy Statusbar Item Parity', () => {
    it('matches all 9 left + 10 right item IDs from legacy use-statusbar-items.tsx', () => {
      const statusbarPath = path.resolve(
        import.meta.dirname,
        '../../../apps/zavorth-desktop/src/presentation/zones/chrome/Statusbar.tsx'
      );
      const source = fs.readFileSync(statusbarPath, 'utf8');

      const expectedLeft = [
        'command-center',
        'gateway-switcher',
        'profile-switcher',
        'gateway-health',
        'free-tier',
        'workspace-cwd',
        'agents',
        'cron',
        'webhooks',
      ];
      const expectedRight = [
        'running-timer',
        'context-usage',
        'cache-hit-rate',
        'tokens-per-second',
        'session-timer',
        'system-resources',
        'approval-mode',
        'terminal',
        'version-client',
        'version-backend',
      ];

      for (const id of [...expectedLeft, ...expectedRight]) {
        expect(source, `Missing statusbar item '${id}'`).toContain(`'${id}'`);
      }
    });
  });
});
