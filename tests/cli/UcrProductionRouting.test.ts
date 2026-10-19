import { UNIFIED_COMMAND_ALIAS_MAP } from '../../src/presentation/cli/completions/ZavorthUnifiedCompletionCatalog';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const capabilities = require('../../bin/lib/zavorth-capabilities.cjs') as {
  UCR_PRODUCTION_ROOTS: Set<string>;
  routingArgsWithIntent: (argv: string[], resolver?: (token: string) => unknown) => string[];
};

const PLACEHOLDER_ROOTS = ['channels', 'doctor', 'chat', 'home', 'memory', 'tasks', 'config', 'security'];

describe('UCR production routing', () => {
  it('never shadows the real completions command with the help root', () => {
    // `zavorth completions bash` must reach the shell-script generator,
    // not the UCR help panel.
    expect(Object.keys(UNIFIED_COMMAND_ALIAS_MAP)).not.toContain('completions');
    expect(UNIFIED_COMMAND_ALIAS_MAP.connect).toBe('channels');
    expect(UNIFIED_COMMAND_ALIAS_MAP.learn).toBe('chat');
  });

  it('dispatches only production-real roots through the UCR', () => {
    expect(capabilities.UCR_PRODUCTION_ROOTS.has('help')).toBe(true);
    for (const root of PLACEHOLDER_ROOTS) {
      expect(capabilities.UCR_PRODUCTION_ROOTS.has(root)).toBe(false);
    }
  });

  it('normalizes natural language with an implied subcommand for the bin', () => {
    const resolver = (token: string) =>
      token === 'conectar' ? { canonical: 'channels', subcommand: 'pair', source: 'natural' } : null;
    expect(capabilities.routingArgsWithIntent(['conectar', 'whatsapp'], resolver))
      .toEqual(['channels', 'whatsapp', 'pair']);
  });

  it('normalizes fuzzy input to the canonical root', () => {
    const resolver = (token: string) =>
      token === 'chanelss' ? { canonical: 'channels', source: 'fuzzy' } : null;
    expect(capabilities.routingArgsWithIntent(['chanelss'], resolver)).toEqual(['channels']);
  });

  it('passes exact, alias and unmatched input through untouched', () => {
    expect(capabilities.routingArgsWithIntent(['channels', 'pair'], () => null)).toEqual(['channels', 'pair']);
    const exactResolver = () => ({ canonical: 'channels', source: 'exact' });
    expect(capabilities.routingArgsWithIntent(['channels'], exactResolver)).toEqual(['channels']);
    const aliasResolver = () => ({ canonical: 'chat', source: 'alias' });
    expect(capabilities.routingArgsWithIntent(['learn'], aliasResolver)).toEqual(['learn']);
  });

  it('fails soft without a resolver or when the resolver throws', () => {
    expect(capabilities.routingArgsWithIntent(['conectar'])).toEqual(['conectar']);
    const throwing = () => {
      throw new Error('boom');
    };
    expect(capabilities.routingArgsWithIntent(['conectar', 'x'], throwing)).toEqual(['conectar', 'x']);
  });
});
