import {
  buildJestExecutionArgs,
  collectJestPassThroughArgs,
  createSelectionMetadata,
  parseShard,
  resolveChangedSince,
} from '../../scripts/jest-ci-execution-options.mjs';

describe('Jest CI execution options', () => {
  describe('collectJestPassThroughArgs', () => {
    it('removes runner options and their separate values', () => {
      expect(collectJestPassThroughArgs([
        '--group',
        'security',
        '--changed-since',
        'abc123',
        '--shard',
        '1/2',
        '--cache-directory',
        '.cache/jest',
        '--timeout-ms',
        '1000',
        '--runInBand',
      ])).toEqual(['--runInBand']);
    });

    it('removes inline runner options and preserves Jest options and paths', () => {
      expect(collectJestPassThroughArgs([
        '--group=security',
        '--report=coverage/report.json',
        '--changed-since=abc123',
        '--shard=1/2',
        '--cache-directory=.cache/jest',
        '--ci',
        '--fast',
        '--list',
        '--coverage=false',
        'tests/security',
      ])).toEqual(['--coverage=false', 'tests/security']);
    });
  });

  describe('parseShard', () => {
    it('returns null when sharding is not requested', () => {
      expect(parseShard(null)).toBeNull();
      expect(parseShard('')).toBeNull();
    });

    it('normalizes a valid one-based shard', () => {
      expect(parseShard(' 2/3 ')).toBe('2/3');
    });

    it.each(['1', 'a/b', '0/3', '1/0', '4/3', '-1/3', '1.5/3'])(
      'rejects invalid shard %s',
      (value) => {
        expect(() => parseShard(value)).toThrow('Invalid shard');
      },
    );
  });

  describe('resolveChangedSince', () => {
    it('does not invoke Git when affected selection is not requested', () => {
      const findMergeBase = jest.fn();

      expect(resolveChangedSince(null, findMergeBase)).toBeNull();
      expect(findMergeBase).not.toHaveBeenCalled();
    });

    it('resolves the requested revision to its merge base with HEAD', () => {
      const findMergeBase = jest.fn().mockReturnValue({ status: 0, stdout: 'abc123\n' });

      expect(resolveChangedSince(' origin/main ', findMergeBase)).toBe('abc123');
      expect(findMergeBase).toHaveBeenCalledWith('origin/main');
    });

    it('falls back to the full selection when the merge base is unavailable', () => {
      const findMergeBase = jest.fn().mockReturnValue({ status: 128, stdout: '' });

      expect(resolveChangedSince('missing-base', findMergeBase)).toBeNull();
    });

    it('falls back to the full selection when Git returns no revision', () => {
      const findMergeBase = jest.fn().mockReturnValue({ status: 0, stdout: '\n' });

      expect(resolveChangedSince('main', findMergeBase)).toBeNull();
    });

    it.each(['--help', 'main HEAD'])('rejects unsafe revision syntax %s', (value) => {
      const findMergeBase = jest.fn();

      expect(() => resolveChangedSince(value, findMergeBase)).toThrow('Invalid changed-since revision');
      expect(findMergeBase).not.toHaveBeenCalled();
    });
  });

  describe('createSelectionMetadata', () => {
    it('marks an unrequested selection as full', () => {
      expect(createSelectionMetadata(null, null)).toEqual({
        mode: 'full',
        requestedBase: null,
        resolvedBase: null,
        fallbackReason: null,
        shard: null,
      });
    });

    it('records the requested and resolved bases for an affected selection', () => {
      expect(createSelectionMetadata('base-sha', 'merge-base-sha', '1/2')).toEqual({
        mode: 'affected',
        requestedBase: 'base-sha',
        resolvedBase: 'merge-base-sha',
        fallbackReason: null,
        shard: '1/2',
      });
    });

    it('records why a requested affected selection fell back to full', () => {
      expect(createSelectionMetadata('missing-base', null)).toEqual({
        mode: 'full-fallback',
        requestedBase: 'missing-base',
        resolvedBase: null,
        fallbackReason: 'merge-base-unavailable',
        shard: null,
      });
    });
  });

  describe('buildJestExecutionArgs', () => {
    it('builds affected, sharded and cached Jest arguments', () => {
      expect(buildJestExecutionArgs({
        changedSince: 'abc123',
        shard: '2/3',
        cacheDirectory: '/tmp/jest-cache',
      })).toEqual([
        '--changedSince=abc123',
        '--passWithNoTests',
        '--shard=2/3',
        '--cacheDirectory=/tmp/jest-cache',
      ]);
    });

    it('adds passWithNoTests for affected and sharded selections', () => {
      expect(buildJestExecutionArgs({ changedSince: 'abc123' })).toEqual([
        '--changedSince=abc123',
        '--passWithNoTests',
      ]);
      expect(buildJestExecutionArgs({ shard: '1/2' })).toEqual([
        '--passWithNoTests',
        '--shard=1/2',
      ]);
    });

    it('returns no additional arguments for a full unsharded run', () => {
      expect(buildJestExecutionArgs()).toEqual([]);
    });
  });
});
