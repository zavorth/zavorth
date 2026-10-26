import {
  LazyCommandRegistry,
  type CommandDispatchResult,
} from '../../../src/presentation/cli/descriptor/LazyCommandRegistry.js';
import type {
  CommandDescriptor,
  CommandExecutionParams,
} from '../../../src/presentation/cli/descriptor/CommandDescriptorContract.js';
import type { CliWriter, ZavorthCliFlags, ZavorthCliRuntime } from '../../../src/presentation/cli/ZavorthCliContract.js';

describe('LazyCommandRegistry', () => {
  let registry: LazyCommandRegistry;
  let lines: string[];
  let writer: CliWriter;

  beforeEach(() => {
    registry = new LazyCommandRegistry();
    lines = [];
    writer = {
      write: (t) => lines.push(t),
      line: (t) => lines.push(t),
      error: (t) => lines.push(`[ERR] ${t}`),
    };
  });

  const createParams = (args: string[] = [], flags: Partial<ZavorthCliFlags> = {}): CommandExecutionParams => ({
    rawInput: `zavorth ${args.join(' ')}`,
    commandName: args[0] || '',
    args: args.slice(1),
    flags: {
      command: null,
      repl: false,
      json: false,
      live: false,
      userId: 'test-user',
      platform: 'web',
      chatId: 'test-chat',
      sessionId: 'test-session',
      ...flags,
    },
    writer,
    resolveRuntime: async () => ({} as ZavorthCliRuntime),
  });

  it('registers and resolves built-in commands', () => {
    expect(registry.has('commands')).toBe(true);
    expect(registry.has('help')).toBe(true);
    expect(registry.has('version')).toBe(true);
    expect(registry.has('-v')).toBe(true);
    expect(registry.has('--version')).toBe(true);

    const desc = registry.get('version');
    expect(desc).not.toBeNull();
    expect(desc?.id).toBe('version');
    expect(desc?.category).toBe('system');
  });

  it('dumps JSON schemas for all registered commands (zavorth commands --json)', () => {
    const schemas = registry.dumpJson();
    expect(Array.isArray(schemas)).toBe(true);
    expect(schemas.length).toBeGreaterThanOrEqual(3);

    const commandsSchema = schemas.find((s) => s.id === 'commands');
    expect(commandsSchema).toBeDefined();
    expect(commandsSchema?.jsonCapable).toBe(true);
    expect(commandsSchema?.flags.some((f) => f.name === 'json')).toBe(true);
  });

  it('executes "commands --json" and prints machine-readable JSON schema output', async () => {
    const params = createParams(['commands'], { json: true });
    const result = (await registry.dispatch('commands', params)) as CommandDispatchResult;

    expect(result.ok).toBe(true);
    expect(result.matchedCommand).toBe('commands');
    expect(lines.length).toBe(1);

    const parsed = JSON.parse(lines[0]);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.some((entry: { id: string }) => entry.id === 'commands')).toBe(true);
  });

  it('lazy loads handlers only when dispatched', async () => {
    let loadCalled = false;
    let executeCalled = false;

    const customCommand: CommandDescriptor = {
      id: 'custom-tool',
      aliases: ['ct', 'tool-custom'],
      summary: 'A custom tool descriptor for testing',
      category: 'testing',
      jsonCapable: true,
      flags: [
        {
          name: 'target',
          description: 'The target resource',
          required: true,
          valueType: 'string',
        },
      ],
      load: async () => {
        loadCalled = true;
        return async () => {
          executeCalled = true;
          return { ok: true, handled: true, output: ['custom output'], error: null };
        };
      },
    };

    registry.register(customCommand);

    // Registration must not load the handler
    expect(loadCalled).toBe(false);
    expect(executeCalled).toBe(false);

    // Dispatching via alias 'ct'
    const params = createParams(['ct']);
    const result = await registry.dispatch('ct', params);

    expect(loadCalled).toBe(true);
    expect(executeCalled).toBe(true);
    expect(result?.ok).toBe(true);
    expect(result?.matchedCommand).toBe('custom-tool');
  });

  it('generates completion suggestions', () => {
    const completions = registry.generateCompletions('ver');
    expect(completions).toContain('version');

    const helpCompletions = registry.generateCompletions('h');
    expect(helpCompletions).toContain('help');
    expect(helpCompletions).toContain('help-catalog');
  });

  it('generates detailed help for a specific command', () => {
    const help = registry.generateHelp('commands');
    expect(help).toContain('Command: commands');
    expect(help).toContain('Summary:');
    expect(help).toContain('--json');
  });
});
