import {
  resolveCommandIntent,
  suggestCommands,
} from '../../src/domain/execution/infrastructure/commands/commandIntent';
import { getCommandIntentVocabulary } from '../../src/domain/execution/infrastructure/commands/commandIntentVocabulary';
import {
  buildUcrTerminalShellCommands,
  filterTerminalShellPalette,
} from '../../src/presentation/cli/ZavorthTerminalShellUcrPalette';

// Vocabulary comes from the locale catalogs — tests assert data flow, never
// hardcode natural-language words of their own.
const enVocabulary = getCommandIntentVocabulary('en');
const ptVocabulary = getCommandIntentVocabulary('pt');
const palette = buildUcrTerminalShellCommands();
const commandsOf = (query: string, vocabulary = enVocabulary): string[] =>
  filterTerminalShellPalette(palette, query, vocabulary).map((entry) => entry.command);

describe('zero-effort command resolution', () => {
  it('carries the catalog vocabulary for both locales', () => {
    const enWords = Object.keys(enVocabulary);
    const ptWords = Object.keys(ptVocabulary);
    expect(enWords.length).toBeGreaterThan(0);
    expect(ptWords.length).toBeGreaterThan(enWords.length);
    // English is the base: every English word survives inside the pt layer.
    for (const word of enWords) {
      expect(ptVocabulary).toHaveProperty(word);
    }
  });

  it('resolves exact roots and legacy aliases at full confidence', () => {
    expect(resolveCommandIntent('channels')).toMatchObject({ canonical: 'channels', source: 'exact', confidence: 1 });
    expect(resolveCommandIntent('learn')).toMatchObject({ canonical: 'chat', source: 'alias', confidence: 1 });
  });

  it('resolves natural language from the locale catalog with the implied subcommand', () => {
    // pt-BR word -> channels pair (subcommand implied by the intent).
    expect(resolveCommandIntent('conectar', ptVocabulary)).toMatchObject({
      canonical: 'channels',
      subcommand: 'pair',
      source: 'natural',
    });
    expect(resolveCommandIntent('diagnosticar', ptVocabulary)).toMatchObject({ canonical: 'doctor', source: 'natural' });
    // English word resolves the same action for its locale.
    expect(resolveCommandIntent('connect', enVocabulary)).toMatchObject({
      canonical: 'channels',
      subcommand: 'pair',
      source: 'natural',
    });
  });

  it('keeps locales symmetric — no language is privileged', () => {
    // The English base does not carry Portuguese words...
    expect(resolveCommandIntent('conectar', enVocabulary)).toBeNull();
    // ...and the pt layer still resolves the English words (base inheritance).
    expect(resolveCommandIntent('connect', ptVocabulary)).toMatchObject({ canonical: 'channels', subcommand: 'pair' });
  });

  it('resolves unique prefixes and prefixes that agree on the target', () => {
    expect(resolveCommandIntent('chan', enVocabulary)).toMatchObject({ canonical: 'channels', source: 'fuzzy' });
    // 'conect' agrees across pt + en words (both -> channels pair).
    expect(resolveCommandIntent('conect', ptVocabulary)).toMatchObject({ canonical: 'channels', source: 'fuzzy' });
    // 'co' is genuinely ambiguous across locales.
    expect(resolveCommandIntent('co', ptVocabulary)).toBeNull();
    expect(resolveCommandIntent('co', enVocabulary)).toBeNull();
  });

  it('tolerates typos, including transpositions', () => {
    expect(resolveCommandIntent('chanelss', enVocabulary)).toMatchObject({ canonical: 'channels', source: 'fuzzy' });
    expect(resolveCommandIntent('docotr', enVocabulary)).toMatchObject({ canonical: 'doctor', source: 'fuzzy' });
    expect(resolveCommandIntent('memroy', enVocabulary)).toMatchObject({ canonical: 'memory', source: 'fuzzy' });
  });

  it('refuses nonsense and suggests the closest names', () => {
    expect(resolveCommandIntent('xyzzy')).toBeNull();
    expect(resolveCommandIntent('')).toBeNull();
    expect(suggestCommands('chanelss')[0]).toBe('channels');
    expect(suggestCommands('docotr', 3, enVocabulary)[0]).toBe('doctor');
    expect(suggestCommands('xyzzy')).toEqual([]);
  });

  it('filters the palette by command, alias, title and intent', () => {
    expect(commandsOf('/channels pair')).toEqual(['/channels pair']);
    expect(commandsOf('channels')).toContain('/channels');
    // A natural verb surfaces its implied subcommand first.
    expect(commandsOf('conectar', ptVocabulary)[0]).toBe('/channels pair');
    // Typos still reach the family through the resolver.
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
