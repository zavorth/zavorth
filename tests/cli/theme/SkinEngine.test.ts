import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  SkinEngine,
  hexToRgb,
  hexToAnsiForeground,
  DEFAULT_ZAVORTH_SKIN,
  type SkinConfig,
} from '../../../src/presentation/cli/theme/SkinEngine.js';
import { TerminalTheme } from '../../../src/presentation/cli/presentation/TerminalTheme.js';
import { handleZavorthSkinCommand } from '../../../src/presentation/cli/theme/ZavorthSkinCommand.js';

describe('SkinEngine & TerminalTheme', () => {
  beforeEach(() => {
    SkinEngine.applySkin('default');
  });

  it('provides default emerald skin with byte-identical #00e88f escape sequence', () => {
    const skin = SkinEngine.getActiveSkin();
    expect(skin.name).toBe('default');
    expect(skin.colors?.primary).toBe('#00e88f');

    const formatted = TerminalTheme.colors.primary('test');
    expect(formatted).toBe('\u001b[38;2;0;232;143mtest\u001b[0m');
  });

  it('converts hex colors to RGB and ANSI truecolor codes correctly', () => {
    const rgb = hexToRgb('#00e88f');
    expect(rgb).toEqual({ r: 0, g: 232, b: 143 });

    const ansi = hexToAnsiForeground('#00e88f');
    expect(ansi).toBe('\u001b[38;2;0;232;143m');
  });

  it('switches skin dynamically and updates theme colors', () => {
    const customSkin: SkinConfig = {
      name: 'cyberpunk',
      description: 'High contrast yellow/cyan',
      colors: {
        primary: '#ffff00',
        accent: '#00ffff',
      },
      branding: {
        agent_name: 'CyberZavorth',
      },
    };

    const applied = SkinEngine.applySkin(customSkin);
    expect(applied).toBe(true);
    expect(SkinEngine.getActiveSkin().name).toBe('cyberpunk');

    const primaryText = TerminalTheme.colors.primary('cyber');
    expect(primaryText).toContain('\u001b[38;2;255;255;0mcyber\u001b[0m');

    // Reverting to default restores original branding and byte-exact code
    SkinEngine.applySkin('default');
    expect(SkinEngine.getActiveSkin().name).toBe('default');
    expect(TerminalTheme.colors.primary('test')).toBe('\u001b[38;2;0;232;143mtest\u001b[0m');
  });

  it('handles "zavorth skin list" and exports JSON when requested', async () => {
    let output = '';
    const mockWriter = {
      line: (text: string) => { output += text; },
      error: () => {},
    };

    const result = await handleZavorthSkinCommand({
      rawInput: 'skin list --json',
      commandName: 'skin',
      args: ['list'],
      flags: {
        command: 'skin',
        repl: false,
        json: true,
        live: false,
        userId: 'test',
        platform: 'telegram',
        chatId: 'test',
        sessionId: 'test',
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
      },
      writer: mockWriter,
      resolveRuntime: async () => ({} as never),
    });

    expect(result.ok).toBe(true);
    const parsed = JSON.parse(output);
    expect(parsed.active).toBe('default');
    expect(Array.isArray(parsed.skins)).toBe(true);
    expect(parsed.skins.length).toBeGreaterThanOrEqual(1);
  });
});
