import {
  resolveCommandIntent,
  suggestCommands,
} from '../../src/domain/execution/infrastructure/commands/commandIntent';
import {
  buildUcrTerminalShellCommands,
  filterTerminalShellPalette,
} from '../../src/presentation/cli/ZavorthTerminalShellUcrPalette';

const palette = buildUcrTerminalShellCommands();
const commandsOf = (query: string): string[] =>
  filterTerminalShellPalette(palette, query).map((entry) => entry.command);

describe('zero-effort command resolution', () => {
  it('resolves exact roots and legacy aliases at full confidence', () => {
    expect(resolveCommandIntent('channels')).toMatchObject({ canonical: 'channels', source: 'exact', confidence: 1 });
    expect(resolveCommandIntent('learn')).toMatchObject({ canonical: 'chat', source: 'alias', confidence: 1 });
  });

  it('resolves natural language in pt-BR with the implied subcommand', () => {
    expect(resolveCommandIntent('conectar')).toMatchObject({ canonical: 'channels', subcommand: 'pair', source: 'natural' });
    expect(resolveCommandIntent('diagnosticar')).toMatchObject({ canonical: 'doctor', source: 'natural' });
    expect(resolveCommandIntent('conversar')).toMatchObject({ canonical: 'chat', source: 'natural' });
    expect(resolveCommandIntent('memoria')).toMatchObject({ canonical: 'memory', source: 'natural' });
  });

  it('resolves natural language in English', () => {
    expect(resolveCommandIntent('connect')).toMatchObject({ canonical: 'channels', subcommand: 'pair', source: 'natural' });
    expect(resolveCommandIntent('talk')).toMatchObject({ canonical: 'chat', source: 'natural' });
    expect(resolveCommandIntent('check')).toMatchObject({ canonical: 'doctor', source: 'natural' });
  });

  it('resolves unique prefixes and agreeing prefixes', () => {
    expect(resolveCommandIntent('chan')).toMatchObject({ canonical: 'channels', source: 'fuzzy', confidence: 0.8 });
    // `mem` prefixes both `memory` and `memoria` — they agree on the root.
    expect(resolveCommandIntent('mem')).toMatchObject({ canonical: 'memory', source: 'fuzzy' });
    // `ta` is genuinely ambiguous (talk vs tarefa/tasks) — it must refuse.
    expect(resolveCommandIntent('ta')).toBeNull();
  });

  it('tolerates typos, including transpositions', () => {
    expect(resolveCommandIntent('chanelss')).toMatchObject({ canonical: 'channels', source: 'fuzzy' });
    expect(resolveCommandIntent('docotr')).toMatchObject({ canonical: 'doctor', source: 'fuzzy' });
    expect(resolveCommandIntent('memroy')).toMatchObject({ canonical: 'memory', source: 'fuzzy' });
  });

  it('refuses ambiguous or nonsense input and suggests the closest names', () => {
    expect(resolveCommandIntent('co')).toBeNull();
    expect(resolveCommandIntent('ve')).toBeNull();
    expect(resolveCommandIntent('xyzzy')).toBeNull();
    expect(resolveCommandIntent('')).toBeNull();
    expect(suggestCommands('chanelss')[0]).toBe('channels');
    expect(suggestCommands('docotr')[0]).toBe('doctor');
    expect(suggestCommands('xyzzy')).toEqual([]);
  });

  it('filters the palette by command, alias, title and intent', () => {
    expect(commandsOf('/channels pair')).toEqual(['/channels pair']);
    expect(commandsOf('channels')).toContain('/channels');
    expect(commandsOf('channels')).toContain('/channels pair');
    // A natural verb surfaces its implied subcommand first.
    expect(commandsOf('conectar')[0]).toBe('/channels pair');
    expect(commandsOf('conectar')).toContain('/channels');
    // Legacy aliases filter the palette.
    expect(commandsOf('/learn')).toContain('/chat');
    // Typos still reach the family through the intent resolver.
    expect(commandsOf('chanelss').length).toBeGreaterThan(0);
    expect(commandsOf('zzzzz')).toHaveLength(0);
  });

  it('shows argument hints on palette titles from the catalog', () => {
    const pair = palette.find((entry) => entry.command === '/channels pair');
    const search = palette.find((entry) => entry.command === '/memory search');
    const channels = palette.find((entry) => entry.command === '/channels');
    expect(pair?.title).toBe('Channels Pair <name>');
    expect(search?.title).toBe('Memory Search <query>');
    expect(channels?.title).toBe('Channels <name>');
  });
});
