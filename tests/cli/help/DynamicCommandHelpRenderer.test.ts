import { describe, it, expect } from '@jest/globals';
import { DynamicCommandHelpRenderer } from '../../../src/presentation/cli/help/DynamicCommandHelpRenderer.js';
import { LazyCommandRegistry } from '../../../src/presentation/cli/descriptor/LazyCommandRegistry.js';

describe('DynamicCommandHelpRenderer', () => {
  const registry = new LazyCommandRegistry();

  it('renders root overview help with grouped categories and global options', () => {
    const text = DynamicCommandHelpRenderer.renderHelp(null, registry);
    expect(text).toContain('ZAVORTH');
    expect(text).toContain('Usage:');
    expect(text).toContain('[ CORE ]');
    expect(text).toContain('[ CHANNELS ]');
    expect(text).toContain('Global Options:');
    expect(text).toContain('--json');
    expect(text).toContain('--quiet');
    expect(text).toContain('--help');
  });

  it('renders root overview in JSON format when requested', () => {
    const jsonStr = DynamicCommandHelpRenderer.renderHelp(null, registry, { json: true });
    const parsed = JSON.parse(jsonStr);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThanOrEqual(45);
  });

  it('renders command-specific help with flag descriptions', () => {
    const text = DynamicCommandHelpRenderer.renderHelp('providers', registry);
    expect(text).toContain('zavorth providers');
    expect(text).toContain('Options:');
    expect(text).toContain('--provider');
    expect(text).toContain('--model');
    expect(text).toContain('--key');
    expect(text).toContain('--interview');
  });

  it('renders command-specific help in JSON format', () => {
    const jsonStr = DynamicCommandHelpRenderer.renderHelp('chat', registry, { json: true });
    const parsed = JSON.parse(jsonStr);
    expect(parsed.id).toBe('chat');
    expect(parsed.summary).toContain('terminal');
    expect(Array.isArray(parsed.flags)).toBe(true);
  });

  it('renders friendly warning for unknown command namespace', () => {
    const text = DynamicCommandHelpRenderer.renderHelp('unknown-xyz-command', registry);
    expect(text).toContain('unknown-xyz-command');
    expect(text).toContain('not found');
  });
});
