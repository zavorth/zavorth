import { UNIFIED_COMMAND_ALIAS_MAP } from '../../src/presentation/cli/completions/ZavorthUnifiedCompletionCatalog';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const capabilities = require('../../bin/lib/zavorth-capabilities.cjs') as {
  UCR_PRODUCTION_ROOTS: Set<string>;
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
});
