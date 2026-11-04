import {
  MemoryScope,
  MemoryScopeLevel,
  InvalidMemoryScopeError,
  createProfileScope,
  createProjectScope,
  createRepositoryScope,
  createPathScope,
  canonicalScopeId,
  scopesMatch,
  withAlias,
  serializeScope,
  parseScope,
  normalizeAbsolutePath,
  hashPath,
} from '../../src/domain/memory/domain/scope/MemoryScope.js';

describe('MemoryScope value object (Fase 1.0/1.1 — identity, not path)', () => {
  describe('project identity — renaming a folder does not create a new scope', () => {
    it('produces the same id regardless of the project folder path', () => {
      const beforeRename = createProjectScope({
        profileId: 'p1',
        projectId: 'proj-42',
        rootPath: 'C:\\work\\api',
        label: 'api',
      });
      const afterRename = createProjectScope({
        profileId: 'p1',
        projectId: 'proj-42',
        rootPath: 'C:\\work\\api-renamed',
        label: 'api-renamed',
      });

      expect(canonicalScopeId(afterRename)).toBe(canonicalScopeId(beforeRename));
      expect(scopesMatch(beforeRename, afterRename)).toBe(true);
    });

    it('separates distinct projects of the same profile', () => {
      const a = createProjectScope({ profileId: 'p1', projectId: 'proj-1', rootPath: 'C:\\work\\api', label: 'api' });
      const b = createProjectScope({ profileId: 'p1', projectId: 'proj-2', rootPath: 'C:\\work\\api', label: 'api' });

      expect(canonicalScopeId(a)).not.toBe(canonicalScopeId(b));
      expect(scopesMatch(a, b)).toBe(false);
    });

    it('separates the same project across profiles', () => {
      const a = createProjectScope({ profileId: 'p1', projectId: 'proj-1', rootPath: 'C:\\work\\api', label: 'api' });
      const b = createProjectScope({ profileId: 'p2', projectId: 'proj-1', rootPath: 'C:\\work\\api', label: 'api' });

      expect(canonicalScopeId(a)).not.toBe(canonicalScopeId(b));
    });
  });

  describe('repository identity — the remote signature survives moving the folder', () => {
    it('same remote at different paths means the same scope', () => {
      const atHome = createRepositoryScope({
        profileId: 'p1',
        repositorySignature: 'github.com/acme/api',
        rootPath: 'C:\\work\\api',
        label: 'api',
      });
      const moved = createRepositoryScope({
        profileId: 'p1',
        repositorySignature: 'github.com/acme/api',
        rootPath: 'D:\\archive\\old\\api',
        label: 'api-moved',
      });

      expect(canonicalScopeId(atHome)).toBe(canonicalScopeId(moved));
    });

    it('a different remote (fork) is a different scope even at the same path', () => {
      const upstream = createRepositoryScope({
        profileId: 'p1',
        repositorySignature: 'github.com/acme/api',
        rootPath: 'C:\\work\\api',
        label: 'api',
      });
      const fork = createRepositoryScope({
        profileId: 'p1',
        repositorySignature: 'github.com/other/api',
        rootPath: 'C:\\work\\api',
        label: 'api',
      });

      expect(canonicalScopeId(upstream)).not.toBe(canonicalScopeId(fork));
    });
  });

  describe('path identity — the last-segment defect is dead', () => {
    it('produces distinct scopes for two folders sharing a leaf name', () => {
      const work = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api' });
      const other = createPathScope({ profileId: 'p1', absolutePath: 'D:\\outro\\api' });

      expect(canonicalScopeId(work)).not.toBe(canonicalScopeId(other));
      expect(scopesMatch(work, other)).toBe(false);
    });

    it('produces the same scope for one path written in different ways', () => {
      const canonical = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api' });

      const variants = [
        createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api\\' }),
        createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api\\.' }),
        createPathScope({ profileId: 'p1', absolutePath: 'c:/work/api' }),
        createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\sub\\..\\api' }),
      ];

      for (const variant of variants) {
        expect(canonicalScopeId(variant)).toBe(canonicalScopeId(canonical));
      }
    });

    it('does not collide through normalization', () => {
      const a = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api' });
      const b = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api-v2' });

      expect(canonicalScopeId(a)).not.toBe(canonicalScopeId(b));
    });

    it('an alias reconnects a moved scope without creating a new one', () => {
      const before = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api', label: 'api' });
      const after = createPathScope({
        profileId: 'p1',
        absolutePath: 'D:\\archive\\api',
        label: 'api (moved)',
        knownPathHashes: [hashPath('C:\\work\\api')],
      });

      expect(scopesMatch(before, after)).toBe(true);
      expect(withAlias(before, hashPath('D:\\archive\\api')).aliases).toEqual([hashPath('D:\\archive\\api')]);
    });
  });

  describe('profile scope — the only shared level', () => {
    it('is identical no matter which path the profile is working in', () => {
      const before = createProfileScope({ profileId: 'p1', label: 'personal' });
      const duringWork = createProfileScope({ profileId: 'p1' });

      expect(canonicalScopeId(before)).toBe(canonicalScopeId(duringWork));
      expect(before.level).toBe<MemoryScopeLevel>('profile');
      expect(createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api' }).level).toBe('anchor');
    });

    it('never crosses profiles', () => {
      const a = createProfileScope({ profileId: 'p1' });
      const b = createProfileScope({ profileId: 'p2' });

      expect(canonicalScopeId(a)).not.toBe(canonicalScopeId(b));
      expect(scopesMatch(a, b)).toBe(false);
    });
  });

  describe('illegal states — a null scope does not exist', () => {
    it('rejects an empty identity instead of returning a global scope', () => {
      expect(() => createPathScope({ profileId: '', absolutePath: 'C:\\work\\api' })).toThrow(InvalidMemoryScopeError);
      expect(() => createPathScope({ profileId: 'p1', absolutePath: '   ' })).toThrow(InvalidMemoryScopeError);
      expect(() => createProjectScope({ profileId: 'p1', projectId: '', rootPath: 'C:\\work\\api' })).toThrow(
        InvalidMemoryScopeError,
      );
      expect(() =>
        createRepositoryScope({ profileId: 'p1', repositorySignature: '   ', rootPath: 'C:\\work\\api' }),
      ).toThrow(InvalidMemoryScopeError);
      expect(() => createProfileScope({ profileId: '' })).toThrow(InvalidMemoryScopeError);
    });

    it('parseScope rejects an invalid payload instead of returning null', () => {
      expect(() => parseScope('')).toThrow(InvalidMemoryScopeError);
      expect(() => parseScope('{"level":"anchor"}')).toThrow(InvalidMemoryScopeError);
      expect(() => parseScope('not-json')).toThrow(InvalidMemoryScopeError);
    });
  });

  describe('serialization — stable round-trip', () => {
    it('returns exactly the same scope', () => {
      const scopes: MemoryScope[] = [
        createProfileScope({ profileId: 'p1', label: 'personal' }),
        createProjectScope({ profileId: 'p1', projectId: 'proj-7', rootPath: 'C:\\work\\api', label: 'api' }),
        createRepositoryScope({ profileId: 'p1', repositorySignature: 'github.com/acme/api', label: 'api' }),
        createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\solo', label: 'solo' }),
      ];

      for (const scope of scopes) {
        const roundTripped = parseScope(serializeScope(scope));
        expect(canonicalScopeId(roundTripped)).toBe(canonicalScopeId(scope));
        expect(roundTripped.level).toBe(scope.level);
        expect(scopesMatch(roundTripped, scope)).toBe(true);
      }
    });

    it('treats the label as display only: same label, different identities, different scopes', () => {
      const a = createProjectScope({ profileId: 'p1', projectId: 'proj-1', rootPath: 'C:\\a\\api', label: 'api' });
      const b = createProjectScope({ profileId: 'p1', projectId: 'proj-2', rootPath: 'C:\\b\\api', label: 'api' });

      expect(a.label).toBe(b.label);
      expect(canonicalScopeId(a)).not.toBe(canonicalScopeId(b));
    });
  });

  describe('levels — recall is anchor + profile, never another profile', () => {
    it('a session scope never persists the path identity of an anchor', () => {
      const session = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api', level: 'session' });
      expect(session.level).toBe<MemoryScopeLevel>('session');
      expect(canonicalScopeId(session)).toContain('session');
    });

    it('distinct levels of the same path are not confused', () => {
      const anchor = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api', level: 'anchor' });
      const session = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api', level: 'session' });

      expect(canonicalScopeId(anchor)).not.toBe(canonicalScopeId(session));
    });
  });

  describe('path normalization', () => {
    it('unifies separators and resolves relative segments', () => {
      expect(normalizeAbsolutePath('C:\\work\\sub\\..\\api')).toBe('c:/work/api');
      expect(normalizeAbsolutePath('C:/work//api/')).toBe('c:/work/api');
      expect(normalizeAbsolutePath('  C:\\work\\api  ')).toBe('c:/work/api');
    });

    it('preserves case differences on POSIX paths', () => {
      expect(normalizeAbsolutePath('/srv/Api')).toBe('/srv/Api');
      expect(hashPath('/srv/Api')).not.toBe(hashPath('/srv/api'));
    });

    it('normalizes case on Windows paths (case-insensitive filesystem)', () => {
      expect(hashPath('C:\\Work\\Api')).toBe(hashPath('c:\\work\\api'));
    });

    it('hashes deterministically', () => {
      expect(hashPath('C:\\work\\api')).toBe(hashPath('C:\\work\\api'));
      expect(hashPath('C:\\work\\api')).toMatch(/^[a-f0-9]{64}$/);
    });

    it('rejects an empty path', () => {
      expect(() => normalizeAbsolutePath('')).toThrow(InvalidMemoryScopeError);
      expect(() => hashPath('   ')).toThrow(InvalidMemoryScopeError);
    });
  });

  describe('immutability', () => {
    it('withAlias does not mutate the original scope', () => {
      const scope = createPathScope({ profileId: 'p1', absolutePath: 'C:\\work\\api' });
      const alias = hashPath('D:\\archive\\api');
      const withNew = withAlias(scope, alias);

      expect(scope.aliases).toEqual([]);
      expect(withNew.aliases).toEqual([alias]);
      expect(scope).not.toBe(withNew);
    });
  });
});
