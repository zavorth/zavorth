import { describe, it, expect } from '@jest/globals';
import { CommandCompletionGenerator } from '../../../src/presentation/cli/completions/CommandCompletionGenerator.js';
import { LazyCommandRegistry } from '../../../src/presentation/cli/descriptor/LazyCommandRegistry.js';

describe('CommandCompletionGenerator', () => {
  const registry = new LazyCommandRegistry();

  it('generates bash completion script containing registered commands and flags', () => {
    const script = CommandCompletionGenerator.generate('bash', registry);
    expect(script).toContain('_zavorth_completions()');
    expect(script).toContain('complete -F _zavorth_completions zavorth');
    expect(script).toContain('chat');
    expect(script).toContain('attach');
    expect(script).toContain('providers');
    expect(script).toContain('channels');
    expect(script).toContain('--json');
    expect(script).toContain('--help');
  });

  it('generates zsh completion script containing registered commands and descriptions', () => {
    const script = CommandCompletionGenerator.generate('zsh', registry);
    expect(script).toContain('#compdef zavorth');
    expect(script).toContain('_describe -t commands \'zavorth command\' commands');
    expect(script).toContain('\'chat:');
    expect(script).toContain('\'attach:');
    expect(script).toContain('\'setup:');
    expect(script).toContain('--json');
  });

  it('generates fish completion script with per-command flags', () => {
    const script = CommandCompletionGenerator.generate('fish', registry);
    expect(script).toContain('function __fish_zavorth_needs_command');
    expect(script).toContain('complete -c zavorth -n "__fish_zavorth_needs_command" -a "chat"');
    expect(script).toContain('complete -c zavorth -n "__fish_zavorth_needs_command" -a "attach"');
    expect(script).toContain('complete -c zavorth -l "json"');
  });
});
