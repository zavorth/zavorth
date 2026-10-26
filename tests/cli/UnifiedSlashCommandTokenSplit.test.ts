import { splitSlashCommandTokens } from '../../src/presentation/cli/commands/UnifiedSlashCommandHandler.js';

describe('splitSlashCommandTokens', () => {
  it('splits command and arguments on single spaces', () => {
    expect(splitSlashCommandTokens('swarm task build')).toEqual(['swarm', 'task', 'build']);
  });

  it('returns a single token for a bare command', () => {
    expect(splitSlashCommandTokens('models')).toEqual(['models']);
  });

  it('collapses multiple whitespace characters of any kind', () => {
    expect(splitSlashCommandTokens('session  close\tid1\nextra')).toEqual(['session', 'close', 'id1', 'extra']);
  });

  it('ignores leading and trailing whitespace within the body', () => {
    expect(splitSlashCommandTokens('   config   ')).toEqual(['config']);
  });

  it('returns empty array for empty body', () => {
    expect(splitSlashCommandTokens('')).toEqual([]);
  });

  it('returns empty array for whitespace-only body', () => {
    expect(splitSlashCommandTokens(' \t \r ')).toEqual([]);
  });
});
