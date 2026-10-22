import { describe, expect, it } from '@jest/globals';
import { CANONICAL_COMMANDS } from '../../../src/domain/commands/canonicalCommands.js';
import { TELEGRAM_PRIVATE_BINDINGS } from '../../../src/domain/channels/infrastructure/plugins/telegram/bot-gateway/TelegramCommandBindings.js';

/**
 * The command-plane connective tissue for the mode system: /modes is declared
 * ONCE in the canonical plane, and the Telegram binding routes it to the mode
 * handler. Before this guard, the tier command was an orphan — the handler
 * existed, no command reached it with arguments. These assertions keep the
 * plane, the binding and the handler from ever drifting apart silently again.
 */
describe('mode command in the canonical plane', () => {
  it('/modes is declared exactly once with menu and surface facets', () => {
    const declarations = CANONICAL_COMMANDS.filter((command) => command.command === '/modes');
    expect(declarations.length).toBe(1);
    const declared = declarations[0];
    expect(declared.menu?.section).toBe('monitoring');
    expect(declared.menu?.usage).toContain('mode-id');
    expect(declared.surface?.handler).toBe('channel-local');
    expect(declared.surface?.surfaces).toContain('telegram');
  });

  it('/modes and /mode are different commands — operator mode is not the mode system', () => {
    const operator = CANONICAL_COMMANDS.find((command) => command.command === '/mode');
    const modes = CANONICAL_COMMANDS.find((command) => command.command === '/modes');
    expect(operator?.menu?.usage).toContain('operator');
    expect(modes?.menu?.usage).not.toContain('operator');
  });

  it('the Telegram binding routes /modes with real arguments to the mode handler', () => {
    const binding = TELEGRAM_PRIVATE_BINDINGS.find((entry) => entry.command === '/modes');
    expect(binding).toBeDefined();
    expect(binding?.kinds).toContain('private-only');
    // The bound method is the integrated handler: without this string the
    // binding would silently route to something else.
    expect(String(binding?.execute)).toContain('handleOperationalMode');
  });

  it('every telegram binding is either declared in the plane or on the tracked debt list', () => {
    const declared = new Set(CANONICAL_COMMANDS.map((command) => command.command.toLowerCase()));
    const orphans = TELEGRAM_PRIVATE_BINDINGS.filter(
      (entry) => !declared.has(entry.command.toLowerCase()) && !KNOWN_UNDECLARED_BINDINGS.includes(entry.command),
    ).map((entry) => entry.command);
    expect(orphans).toEqual([]);
  });

  it('the debt list only contains commands still undeclared — declaring one shrinks it', () => {
    // When the command plane declares one of these, remove it here: the list
    // must always mirror reality, so the debt is visible and monotonically
    // shrinking, never silently frozen.
    const declared = new Set(CANONICAL_COMMANDS.map((command) => command.command.toLowerCase()));
    const resolved = KNOWN_UNDECLARED_BINDINGS.filter((command) => declared.has(command.toLowerCase()));
    expect(resolved).toEqual([]);
  });
});

/**
 * Bindings that predate the command-plane unification and are not yet declared
 * canonically. Discovered by this very suite while auditing the mode command
 * (2026-10-22): the tier handler was one of these orphans until /modes landed.
 */
const KNOWN_UNDECLARED_BINDINGS: readonly string[] = [
  '/menu',
  '/fixes',
  '/research',
  '/deepresearch',
  '/agentimport',
  '/agentmigration',
  '/mnemos',
  '/board',
  '/triage',
  '/move',
  '/echo off',
  '/echo on',
];
