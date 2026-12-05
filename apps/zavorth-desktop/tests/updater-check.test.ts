import { describe, expect, it, vi } from 'vitest';

import {
  cacheIsFresh,
  checkForUpdate,
  compareSemver,
  parseRelease,
  UPDATE_CHECK_FAILURE_TTL_MS,
  UPDATE_CHECK_TTL_MS,
} from '../electron/updater/update-check.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('compareSemver', () => {
  it('orders versions by each part', () => {
    expect(compareSemver('1.2.3', '1.2.4')).toBe(-1);
    expect(compareSemver('1.3.0', '1.2.9')).toBe(1);
    expect(compareSemver('v2.0.0', '2.0.0')).toBe(0);
  });

  it('ignores prerelease and build metadata', () => {
    expect(compareSemver('1.0.0-beta.2', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0+build', '1.0.0')).toBe(0);
  });
});

describe('parseRelease', () => {
  it('reports an available release with its real version and URL', () => {
    expect(
      parseRelease(
        {
          tag_name: 'v2.1.0',
          html_url: 'https://github.com/zavorth/zavorth/releases/tag/v2.1.0',
        },
        '2.0.0',
      ),
    ).toEqual({
      status: 'available',
      version: '2.1.0',
      url: 'https://github.com/zavorth/zavorth/releases/tag/v2.1.0',
    });
  });

  it('reports up to date when the tag is not newer', () => {
    expect(parseRelease({ tag_name: 'v2.0.0' }, '2.0.0')).toMatchObject({
      status: 'up-to-date',
      version: '2.0.0',
    });
  });

  it('returns null for a payload without a tag', () => {
    expect(parseRelease({ name: 'no tag' }, '2.0.0')).toBeNull();
    expect(parseRelease(null, '2.0.0')).toBeNull();
  });
});

describe('cacheIsFresh', () => {
  const now = 1_000_000;
  const cache = {
    fetchedAt: now - 1000,
    currentVersion: '2.0.0',
    result: { status: 'up-to-date' as const },
  };

  it('accepts a success inside the success TTL', () => {
    expect(cacheIsFresh(cache, { currentVersion: '2.0.0', now })).toBe(true);
  });

  it('rejects a cache from another running version', () => {
    expect(cacheIsFresh(cache, { currentVersion: '2.0.1', now })).toBe(false);
  });

  it('expires an error sooner than a success', () => {
    const errorCache = {
      ...cache,
      fetchedAt: now - UPDATE_CHECK_FAILURE_TTL_MS - 1,
      result: { status: 'error' as const },
    };
    expect(cacheIsFresh(errorCache, { currentVersion: '2.0.0', now })).toBe(false);
    expect(
      cacheIsFresh(
        { ...cache, fetchedAt: now - UPDATE_CHECK_TTL_MS - 1 },
        { currentVersion: '2.0.0', now },
      ),
    ).toBe(false);
  });
});

describe('checkForUpdate', () => {
  it('returns the cached result without calling the network', async () => {
    const fetchImpl = vi.fn();
    const result = await checkForUpdate({
      currentVersion: '2.0.0',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      repo: 'zavorth/zavorth',
      now: 1000,
      cached: {
        fetchedAt: 999,
        currentVersion: '2.0.0',
        result: { status: 'up-to-date' },
      },
    });

    expect(result).toEqual({ status: 'up-to-date' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reports unavailable when no release is published', async () => {
    const result = await checkForUpdate({
      currentVersion: '2.0.0',
      fetchImpl: (async () => new Response('', { status: 404 })) as unknown as typeof fetch,
      repo: 'zavorth/zavorth',
    });

    expect(result.status).toBe('unavailable');
  });

  it('reports an error for a failed response', async () => {
    const result = await checkForUpdate({
      currentVersion: '2.0.0',
      fetchImpl: (async () => new Response('', { status: 500 })) as unknown as typeof fetch,
      repo: 'zavorth/zavorth',
    });

    expect(result.status).toBe('error');
    expect(result.message).toContain('500');
  });

  it('reports an error when the network throws', async () => {
    const result = await checkForUpdate({
      currentVersion: '2.0.0',
      fetchImpl: (async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch,
      repo: 'zavorth/zavorth',
    });

    expect(result).toEqual({ status: 'error', message: 'offline' });
  });

  it('reports an error for an unreadable payload', async () => {
    const result = await checkForUpdate({
      currentVersion: '2.0.0',
      fetchImpl: (async () => jsonResponse({ name: 'no tag' })) as unknown as typeof fetch,
      repo: 'zavorth/zavorth',
    });

    expect(result.status).toBe('error');
  });

  it('reports an available release from a real payload', async () => {
    const result = await checkForUpdate({
      currentVersion: '2.0.0',
      fetchImpl: (async () =>
        jsonResponse({
          tag_name: 'v2.2.0',
          html_url: 'https://example.test/release',
        })) as unknown as typeof fetch,
      repo: 'zavorth/zavorth',
    });

    expect(result).toEqual({
      status: 'available',
      version: '2.2.0',
      url: 'https://example.test/release',
    });
  });
});
