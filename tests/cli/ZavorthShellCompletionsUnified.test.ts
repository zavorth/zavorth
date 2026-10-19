import {
  renderCompletionScript,
} from '../../src/presentation/cli/completions/ZavorthCompletionsCommand';
import {
  buildUnifiedCompletionEntries,
  UNIFIED_COMMAND_ALIAS_MAP,
} from '../../src/presentation/cli/completions/ZavorthUnifiedCompletionCatalog';
import { LazyCommandRegistry } from '../../src/presentation/cli/registry/LazyCommandRegistry';
import { CANONICAL_ROOTS } from '../../src/domain/execution/infrastructure/commands/commandCatalog';

describe('Unified shell completions', () => {
  const unified = buildUnifiedCompletionEntries();

  it('offers every canonical root in bash', () => {
    const script = renderCompletionScript('bash');
    const commandsLine = script.match(/local commands="([^"]*)"/);
    expect(commandsLine).not.toBeNull();
    const words = (commandsLine?.[1] ?? '').split(/\s+/);

    for (const root of CANONICAL_ROOTS) {
      expect(words).toContain(root.name);
    }
    expect(script).toContain('complete -F _zavorth_complete zavorth');
  });

  it('resolves legacy aliases transparently in bash case branches', () => {
    const script = renderCompletionScript('bash');
    const branchLine = script
      .split('\n')
      .find((line) => /^\s+channels(\|[a-z-]+)+\)$/.test(line));
    expect(branchLine).toBeDefined();

    // The channels branch accepts every UCR alias of the channels root.
    const branchWords = (branchLine ?? '').trim().replace(/\)$/, '').split('|');
    for (const alias of ['connect', 'webhooks', 'gateway', 'message', 'pairing', 'qr']) {
      expect(branchWords).toContain(alias);
    }
  });

  it('completes root subcommands in bash', () => {
    const script = renderCompletionScript('bash');
    expect(script).toContain('--json --help pair status doctor message webhooks gateway');
  });

  it('describes roots, aliases and subcommands in zsh', () => {
    const script = renderCompletionScript('zsh');
    // Summaries come from the catalog descriptions plus the argument hint.
    expect(script).toContain("'channels:Connected channels <name>'");
    expect(script).toContain("'connect:Connected channels <name> (alias)'");
    expect(script).toContain('subcommands_channels=(');
    expect(script).toContain("'pair:Pair a channel <name>'");
    expect(script).toContain('compdef _zavorth zavorth');
  });

  it('completes roots, aliases and subcommands in fish', () => {
    const script = renderCompletionScript('fish');
    expect(script).toContain('-a "channels"');
    expect(script).toContain('-a "connect"');
    expect(script).toMatch(/__fish_seen_subcommand_from channels" -a "pair"/);
    expect(script).toContain('__fish_seen_subcommand_from channels" -a "status"');
  });

  it('offers canonical roots and aliases in powershell', () => {
    const script = renderCompletionScript('powershell');
    const commandsLine = script.match(/\$commands = '([^']*)'/);
    expect(commandsLine).not.toBeNull();
    const words = (commandsLine?.[1] ?? '').split(' ');

    for (const root of CANONICAL_ROOTS) {
      expect(words).toContain(root.name);
    }
    expect(words).toContain('connect');
    expect(words).toContain('learn');
    expect(script).toContain('Register-ArgumentCompleter');
  });

  it('exposes the alias map for transparent resolution', () => {
    expect(UNIFIED_COMMAND_ALIAS_MAP.connect).toBe('channels');
    expect(UNIFIED_COMMAND_ALIAS_MAP.learn).toBe('chat');
    expect(UNIFIED_COMMAND_ALIAS_MAP.dns).toBe('doctor');
    expect(unified).toHaveLength(CANONICAL_ROOTS.length);
  });

  it('keeps completing registry-only descriptors that are not canonical roots', () => {
    const script = renderCompletionScript('bash');
    const registryIds = LazyCommandRegistry.getInstance().listDescriptors().map((d) => d.id);
    const unifiedIds = new Set(unified.map((entry) => entry.id));
    const registryOnly = registryIds.find((id) => !unifiedIds.has(id));

    expect(registryOnly).toBeDefined();
    expect(script).toContain(`        ${registryOnly}`);
  });
});
