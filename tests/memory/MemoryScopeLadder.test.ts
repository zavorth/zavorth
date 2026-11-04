import {
  createProfileScope,
  createProjectScope,
  createRepositoryScope,
  createPathScope,
  canonicalScopeId,
} from '../../src/domain/memory/domain/scope/MemoryScope.js';
import {
  recallScopeIds,
  writeScopeId,
  profileScopeId,
  InvalidMemoryScopeLadderError,
} from '../../src/domain/memory/domain/scope/MemoryScopeLadder.js';

describe('MemoryScopeLadder (Fase 1.3 — recall = anchor + profile, never another profile)', () => {
  describe('recall ladder', () => {
    it('reads the anchor first and the personal profile second', () => {
      const anchor = createProjectScope({ profileId: 'p1', projectId: 'proj-7', label: 'api' });

      const scopes = recallScopeIds(anchor);

      expect(scopes[0]).toBe(canonicalScopeId(anchor));
      expect(scopes[1]).toBe(profileScopeId('p1'));
      expect(scopes).toHaveLength(2);
    });

    it('never includes another profile', () => {
      const anchor = createProjectScope({ profileId: 'p1', projectId: 'proj-7' });

      const scopes = recallScopeIds(anchor);

      expect(scopes.some((scope) => scope.includes('p2'))).toBe(false);
      expect(scopes.every((scope) => scope.includes('p1') || scope.startsWith('profile:p1'))).toBe(true);
    });

    it('reads only the profile when the anchor is already the personal scope', () => {
      const personal = createProfileScope({ profileId: 'p1' });

      const scopes = recallScopeIds(personal);

      expect(scopes).toEqual([canonicalScopeId(personal)]);
    });

    it('reads the repository anchor and the personal profile', () => {
      const anchor = createRepositoryScope({
        profileId: 'p1',
        repositorySignature: 'github.com/acme/api',
      });

      const scopes = recallScopeIds(anchor);

      expect(scopes).toEqual([
        canonicalScopeId(anchor),
        profileScopeId('p1'),
      ]);
    });

    it('reads a path anchor and the personal profile', () => {
      const anchor = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\solo' });

      const scopes = recallScopeIds(anchor);

      expect(scopes).toEqual([
        canonicalScopeId(anchor),
        profileScopeId('p1'),
      ]);
    });

    it('does not repeat a scope when the anchor and the profile resolve to the same id', () => {
      const anchor = createProjectScope({ profileId: 'p1', projectId: 'p1' });

      const scopes = recallScopeIds(anchor);

      expect(new Set(scopes).size).toBe(scopes.length);
    });
  });

  describe('write scope', () => {
    it('writes into the anchor by default', () => {
      const anchor = createProjectScope({ profileId: 'p1', projectId: 'proj-7' });

      expect(writeScopeId(anchor)).toBe(canonicalScopeId(anchor));
    });

    it('writes into the profile when the anchor is the personal scope', () => {
      const personal = createProfileScope({ profileId: 'p1' });

      expect(writeScopeId(personal)).toBe(canonicalScopeId(personal));
    });
  });

  describe('profile scope id', () => {
    it('is stable and names the profile explicitly', () => {
      expect(profileScopeId('p1')).toBe('profile:p1@profile');
    });

    it('rejects an empty profile id instead of producing a global scope', () => {
      expect(() => profileScopeId('  ')).toThrow(InvalidMemoryScopeLadderError);
    });
  });

  describe('illegal input', () => {
    it('rejects a missing scope instead of returning an empty read', () => {
      expect(() => recallScopeIds(null as never)).toThrow(InvalidMemoryScopeLadderError);
      expect(() => writeScopeId(undefined as never)).toThrow(InvalidMemoryScopeLadderError);
    });
  });
});
