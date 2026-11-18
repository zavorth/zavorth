// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import {
  ActionRegistry,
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
import { CommandPalette, TipKeybindLabel } from '../src/primitives';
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
  });
});
