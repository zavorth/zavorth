// @vitest-environment jsdom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React, { useState } from 'react';
import {
  ActionRegistry,
  KEYBIND_READONLY,
  PROFILE_SLOT_COUNT,
  SESSION_SLOT_COUNT,
  canonicalizeCombo,
  comboFromEvent,
  comboTokens,
  defaultActionRegistry,
  formatCombo,
  formatModifierToken,
  initializeDefaultActions,
  isEditableTarget,
  actionAllowedInInput,
  type ActionDefinition,
} from '@zavorth/core';
import { Button, CommandPalette, TipKeybindLabel, useKeybinding } from '../src/primitives';
import { click, changeInput, render } from './harness';

describe('Actions & Keybinds Domain (F0 / Lote D)', () => {
  let registry: ActionRegistry;

  beforeEach(() => {
    registry = new ActionRegistry();
    defaultActionRegistry.clear();
    initializeDefaultActions();
  });

  describe('ActionRegistry Integrity & Collision Prevention', () => {
    it('registers a valid action definition', () => {
      const def: ActionDefinition = {
        id: 'workspace.refresh',
        category: 'session',
        defaults: ['mod+r'],
      };

      const registered = registry.register(def);
      expect(registered.id).toBe('workspace.refresh');
      expect(registered.activeCombos).toContain('mod+r');
      expect(registry.resolve('workspace.refresh')).toBeDefined();
    });

    it('throws error when registering an empty id', () => {
      expect(() => {
        registry.register({ id: '', category: 'view', defaults: [] });
      }).toThrow(/empty id/);
    });

    it('throws error when registering duplicate action id', () => {
      registry.register({ id: 'test.action', category: 'view', defaults: ['mod+1'] });

      expect(() => {
        registry.register({ id: 'test.action', category: 'view', defaults: ['mod+2'] });
      }).toThrow(/already registered/);
    });

    it('throws error on hotkey combination collision without allowConflict flag', () => {
      registry.register({ id: 'action.first', category: 'navigation', defaults: ['mod+k'] });

      expect(() => {
        registry.register({ id: 'action.second', category: 'session', defaults: ['mod+k'] });
      }).toThrow(/collides with registered action 'action.first'/);
    });

    it('permits combo collision when allowConflict is explicitly granted', () => {
      registry.register({ id: 'action.first', category: 'navigation', defaults: ['mod+k'] });

      expect(() => {
        registry.register(
          { id: 'action.second', category: 'session', defaults: ['mod+k'] },
          undefined,
          { allowConflict: true }
        );
      }).not.toThrow();
    });

    it('unregisters an action and frees its assigned combos', () => {
      registry.register({ id: 'action.temp', category: 'view', defaults: ['mod+shift+x'] });
      expect(registry.findByCombo('mod+shift+x')).toBeDefined();

      const unregistered = registry.unregister('action.temp');
      expect(unregistered).toBe(true);
      expect(registry.resolve('action.temp')).toBeUndefined();
      expect(registry.findByCombo('mod+shift+x')).toBeUndefined();
    });

    it('binds and executes action handlers', async () => {
      const handler = vi.fn();
      registry.register({ id: 'action.exec', category: 'session', defaults: [] }, handler);

      await registry.execute('action.exec', { origin: 'test' });
      expect(handler).toHaveBeenCalledWith({ origin: 'test' });
    });
  });

  describe('Keybind Parser & Combo Normalization', () => {
    it('canonicalizes hotkey combos deterministically', () => {
      expect(canonicalizeCombo('CTRL+K')).toBe('mod+k');
      expect(canonicalizeCombo('mod+Shift+T')).toBe('mod+shift+t');
    });

    it('formats modifier tokens cleanly', () => {
      expect(['⌘', 'Ctrl']).toContain(formatModifierToken('mod'));
      expect(['⌃', 'Ctrl']).toContain(formatModifierToken('ctrl'));
      expect(['⌥', 'Alt']).toContain(formatModifierToken('alt'));
      expect(['⇧', 'Shift']).toContain(formatModifierToken('shift'));
    });

    it('decomposes combo into display tokens', () => {
      const tokens = comboTokens('mod+shift+m');
      expect(tokens).toHaveLength(3);
      expect(tokens[2]).toBe('M');
    });

    it('formats combo into readable string', () => {
      const formatted = formatCombo('mod+k');
      expect(typeof formatted).toBe('string');
      expect(formatted.length).toBeGreaterThan(0);
    });

    it('normalizes keyboard event into comboFromEvent', () => {
      const event = {
        key: 'k',
        code: 'KeyK',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      };

      const combo = comboFromEvent(event);
      expect(combo).toBe('mod+k');
    });

    it('suppresses bare keystrokes during text entry but permits global shortcuts', () => {
      // Typing 'n' in text input should not trigger session.new
      expect(actionAllowedInInput('session.new', 'n')).toBe(false);

      // Deliberate mod+n chord is permitted even during text entry
      expect(actionAllowedInInput('session.new', 'mod+n')).toBe(true);

      // Input safe action (e.g. command palette) is permitted
      expect(actionAllowedInInput('nav.commandPalette', 'mod+k')).toBe(true);
    });

    it('detects editable target elements accurately', () => {
      expect(isEditableTarget(null)).toBe(false);
      expect(isEditableTarget({ isContentEditable: true })).toBe(true);
      expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
      expect(isEditableTarget({ tagName: 'TEXTAREA' })).toBe(true);
      expect(isEditableTarget({ tagName: 'BUTTON' })).toBe(false);
    });
  });

  describe('TipKeybindLabel Primitive', () => {
    it('renders shortcut badge for registered action', async () => {
      const view = await render(
        <TipKeybindLabel actionId="nav.commandPalette" />
      );

      const kbdGroup = view.container.querySelector('[role="group"]');
      expect(kbdGroup).not.toBeNull();
      expect(kbdGroup?.textContent).toContain('K');
      view.unmount();
    });

    it('renders null when action is unmapped or unknown', async () => {
      const view = await render(
        <TipKeybindLabel actionId="nonexistent.action" />
      );

      expect(view.container.firstElementChild).toBeNull();
      view.unmount();
    });
  });

  describe('CommandPalette Primitive', () => {
    it('renders dialog when open and lists available actions', async () => {
      const view = await render(
        <CommandPalette isOpen={true} />
      );

      expect(view.container.querySelector('[role="dialog"]')).not.toBeNull();
      expect(view.container.querySelector('[role="combobox"]')).not.toBeNull();
      expect(view.container.querySelector('[role="listbox"]')).not.toBeNull();
      view.unmount();
    });

    it('filters actions when user enters search query', async () => {
      const view = await render(
        <CommandPalette isOpen={true} />
      );

      const input = view.container.querySelector('[role="combobox"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      await changeInput(input, 'commandPalette');

      expect(view.container.textContent).toContain('nav.commandPalette');
      expect(view.container.textContent).not.toContain('session.newTab');
      view.unmount();
    });

    it('executes action on click and closes palette', async () => {
      const handleClose = vi.fn();
      const mockActionHandler = vi.fn();
      defaultActionRegistry.bindHandler('nav.commandPalette', mockActionHandler);

      const view = await render(
        <CommandPalette isOpen={true} onOpenChange={handleClose} />
      );

      const items = Array.from(view.container.querySelectorAll('[role="option"]'));
      const targetItem = items.find((el) => el.textContent?.includes('nav.commandPalette'));
      expect(targetItem).toBeDefined();

      if (targetItem) {
        await click(targetItem);
      }

      expect(mockActionHandler).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalledWith(false);
      view.unmount();
    });

    it('opens uncontrolled CommandPalette on real Ctrl+K keydown event', async () => {
      const view = await render(<CommandPalette />);
      expect(view.container.querySelector('[role="dialog"]')).toBeNull();

      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            code: 'KeyK',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          })
        );
      });

      expect(view.container.querySelector('[role="dialog"]')).not.toBeNull();
      view.unmount();
    });
  });

  describe('Legacy Metadata Parity & Multi-Surface Dispatch', () => {
    it('restores legacy combos, missing rebindable actions, slot families, and readonly rows', () => {
      expect(defaultActionRegistry.resolve('nav.commandPalette')?.defaults).toEqual(['mod+k', 'mod+p']);
      expect(defaultActionRegistry.resolve('session.next')?.defaults).toEqual(['ctrl+tab', 'ctrl+pagedown']);
      expect(defaultActionRegistry.resolve('session.prev')?.defaults).toEqual(['ctrl+shift+tab', 'ctrl+pageup']);

      const missingIds = [
        'view.closeTab',
        'view.reopenTab',
        'view.findInPage',
        'view.findNext',
        'view.findPrevious',
        'appearance.toggleMode',
        'keybinds.openPanel',
      ];
      for (const id of missingIds) {
        expect(defaultActionRegistry.resolve(id), `Missing action ${id}`).toBeDefined();
      }

      expect(PROFILE_SLOT_COUNT).toBe(18);
      for (let i = 1; i <= PROFILE_SLOT_COUNT; i += 1) {
        expect(defaultActionRegistry.resolve(`profile.switch.${i}`)).toBeDefined();
      }

      expect(SESSION_SLOT_COUNT).toBe(9);
      for (let i = 1; i <= SESSION_SLOT_COUNT; i += 1) {
        expect(defaultActionRegistry.resolve(`session.slot.${i}`)).toBeDefined();
      }

      expect(KEYBIND_READONLY).toHaveLength(15);
      // Readonly rows must NOT appear as rebindable actions in defaultActionRegistry
      expect(defaultActionRegistry.resolve('composer.send')).toBeUndefined();
      expect(defaultActionRegistry.resolve('view.terminalCopy')).toBeUndefined();
      expect(defaultActionRegistry.resolve('hud.snapToPointer')).toBeUndefined();
    });

    it('guarantees keyboard shortcut, CommandPalette, and button invoke the exact same handler and state', async () => {
      function ParityHarness(): React.ReactElement {
        const [count, setCount] = useState(0);
        const [paletteOpen, setPaletteOpen] = useState(true);

        useKeybinding({
          'session.new': () => {
            setCount((c) => c + 1);
          },
        });

        return (
          <div>
            <span data-testid="parity-count">{count}</span>
            <Button
              data-testid="parity-button"
              onClick={() => {
                void defaultActionRegistry.execute('session.new');
              }}
            >
              Trigger
            </Button>
            <CommandPalette isOpen={paletteOpen} onOpenChange={setPaletteOpen} />
          </div>
        );
      }

      const view = await render(<ParityHarness />);
      const getCount = () => view.container.querySelector('[data-testid="parity-count"]')?.textContent;
      expect(getCount()).toBe('0');

      // 1. Trigger via keyboard shortcut (Ctrl+N -> mod+n -> session.new)
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'n',
            code: 'KeyN',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      expect(getCount()).toBe('1');

      // 2. Trigger via CommandPalette item click
      const items = Array.from(view.container.querySelectorAll('[role="option"]'));
      const sessionNewItem = items.find((el) => el.textContent?.includes('session.new'));
      expect(sessionNewItem).toBeDefined();
      if (sessionNewItem) {
        await click(sessionNewItem);
      }
      expect(getCount()).toBe('2');

      // 3. Trigger via UI Button calling defaultActionRegistry.execute
      const btn = view.container.querySelector('[data-testid="parity-button"]');
      expect(btn).not.toBeNull();
      if (btn) {
        await click(btn);
      }
      expect(getCount()).toBe('3');

      view.unmount();
    });
  });
});
