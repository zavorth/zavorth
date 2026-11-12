import {
  buildMentionCandidates,
  filterMentionCandidates,
  findMentionQuery,
  resolveMentions,
} from '../../../apps/zavorth-desktop/src/core/session/mentions';

const ROSTER = buildMentionCandidates([
  { id: 'atlas', name: 'Atlas', role: 'Team lead' },
  { id: 'sentinel-guard', name: 'Sentinel Guard', role: 'Security auditor' },
  { id: 'scout', name: 'Scout', role: 'Competitive intelligence' },
]);

describe('the mention token the caret sits in', () => {
  it('opens at the beginning of the text', () => {
    expect(findMentionQuery('@atlas', 6)).toEqual({ start: 0, end: 6, text: 'atlas' });
  });

  it('opens in the middle of a sentence', () => {
    expect(findMentionQuery('ping @scout about disk', 11)).toEqual({ start: 5, end: 11, text: 'scout' });
  });

  it('opens right after the at sign, with an empty query', () => {
    expect(findMentionQuery('@', 1)).toEqual({ start: 0, end: 1, text: '' });
  });

  it('only reports the part of the token before the caret', () => {
    expect(findMentionQuery('@atlas', 3)).toEqual({ start: 0, end: 3, text: 'at' });
  });

  it('closes once the caret leaves the token', () => {
    expect(findMentionQuery('ping @scout ', 12)).toBeNull();
    expect(findMentionQuery('ping @scout', 4)).toBeNull();
  });

  it('ignores an at sign glued to a word', () => {
    expect(findMentionQuery('write to me@example.com', 21)).toBeNull();
    expect(findMentionQuery('user@host', 9)).toBeNull();
  });

  it('ignores an at sign inside inline code', () => {
    expect(findMentionQuery('run `@scout` literally', 12)).toBeNull();
  });
});

describe('the agents offered for a mention', () => {
  it('offers the whole roster for an empty query', () => {
    expect(filterMentionCandidates(ROSTER, '').map((c) => c.id)).toEqual([
      'atlas',
      'sentinel-guard',
      'scout',
    ]);
  });

  it('matches a handle prefix', () => {
    expect(filterMentionCandidates(ROSTER, 'sen').map((c) => c.id)).toEqual(['sentinel-guard']);
  });

  it('matches a handle without its separators', () => {
    expect(filterMentionCandidates(ROSTER, 'sentinelguard').map((c) => c.id)).toEqual(['sentinel-guard']);
  });

  it('matches the agent name', () => {
    expect(filterMentionCandidates(ROSTER, 'scout').map((c) => c.id)).toEqual(['scout']);
  });

  it('returns nothing when no agent matches', () => {
    expect(filterMentionCandidates(ROSTER, 'zzz')).toEqual([]);
  });
});

describe('the agents addressed by a message', () => {
  it('resolves a mention anywhere in the text', () => {
    const mentions = resolveMentions('ask @scout and @atlas please', ROSTER);
    expect(mentions.map((m) => m.botId)).toEqual(['scout', 'atlas']);
  });

  it('resolves a mention at the very beginning', () => {
    expect(resolveMentions('@atlas take the lead', ROSTER).map((m) => m.botId)).toEqual(['atlas']);
  });

  it('is case insensitive', () => {
    expect(resolveMentions('ask @Sentinel-Guard', ROSTER).map((m) => m.botId)).toEqual(['sentinel-guard']);
  });

  it('counts a repeated mention once', () => {
    expect(resolveMentions('@atlas and @atlas', ROSTER).map((m) => m.botId)).toEqual(['atlas']);
  });

  it('ignores an unknown handle', () => {
    expect(resolveMentions('ask @nobody', ROSTER)).toEqual([]);
  });

  it('ignores an at sign glued to a word', () => {
    expect(resolveMentions('mail me@example.com', ROSTER)).toEqual([]);
  });

  it('reports where the mention sits so the caller can rewrite it', () => {
    const [mention] = resolveMentions('ask @scout please', ROSTER);
    expect(mention).toMatchObject({ botId: 'scout', handle: 'scout', start: 4, end: 10 });
  });
});
