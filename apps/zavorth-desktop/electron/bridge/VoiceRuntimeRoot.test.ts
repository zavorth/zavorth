import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  findSourceRuntimeRoot,
  isZavorthRuntimeRoot,
  resolveVoiceRuntimeRoot,
  type VoiceRuntimeRootFileSystem,
} from './VoiceRuntimeRoot.js';

type FakeFileSystem = VoiceRuntimeRootFileSystem & {
  files: Map<string, string>;
};

/**
 * A filesystem that answers only for the files a test declared.
 *
 * The keys are resolved the way the resolver resolves them, so a test can
 * write the paths the way it reads them.
 */
function fakeFileSystem(files: Record<string, string>): FakeFileSystem {
  const map = new Map(
    Object.entries(files).map(([target, content]) => [path.resolve(target), content]),
  );

  return {
    files: map,
    exists: (target) => map.has(target),
    readFile: (target) => {
      const content = map.get(target);
      if (content === undefined) {
        throw new Error(`No such file: ${target}`);
      }
      return content;
    },
  };
}

describe('isZavorthRuntimeRoot', () => {
  it('accepts a root that carries the runtime entry point', () => {
    const fileSystem = fakeFileSystem({ '/opt/zavorth/bin/zavorth.js': '' });

    expect(isZavorthRuntimeRoot('/opt/zavorth', fileSystem)).toBe(true);
  });

  it('accepts a root that carries the runtime state bus', () => {
    const fileSystem = fakeFileSystem({
      '/opt/zavorth/data/runtime/zavorth-runtime-state-bus.json': '{}',
    });

    expect(isZavorthRuntimeRoot('/opt/zavorth', fileSystem)).toBe(true);
  });

  it('accepts a root whose manifest names zavorth', () => {
    const fileSystem = fakeFileSystem({ '/opt/zavorth/package.json': '{"name":"zavorth"}' });

    expect(isZavorthRuntimeRoot('/opt/zavorth', fileSystem)).toBe(true);
  });

  it('refuses a root that is something else', () => {
    const fileSystem = fakeFileSystem({ '/opt/other/package.json': '{"name":"other"}' });

    expect(isZavorthRuntimeRoot('/opt/other', fileSystem)).toBe(false);
  });

  it('refuses a root whose manifest is broken', () => {
    const fileSystem = fakeFileSystem({ '/opt/zavorth/package.json': 'not json' });

    expect(isZavorthRuntimeRoot('/opt/zavorth', fileSystem)).toBe(false);
  });
});

describe('resolveVoiceRuntimeRoot', () => {
  it('lets the explicit override win over everything else', () => {
    const root = resolveVoiceRuntimeRoot({
      env: { ZAVORTH_PROJECT_ROOT: '/override/zavorth' },
      candidates: ['/source/zavorth'],
      isRuntimeRoot: () => true,
      zavorthHome: '/home/operator/.zavorth',
    });

    expect(root).toBe(path.resolve('/override/zavorth'));
  });

  it('prefers the source checkout over the canonical install', () => {
    const root = resolveVoiceRuntimeRoot({
      env: {},
      candidates: ['/source/zavorth', '/home/operator/.zavorth/agent'],
      isRuntimeRoot: () => true,
      zavorthHome: '/home/operator/.zavorth',
    });

    expect(root).toBe(path.resolve('/source/zavorth'));
  });

  it('falls to the canonical install when the source is not a runtime root', () => {
    const root = resolveVoiceRuntimeRoot({
      env: {},
      candidates: ['/source/checkout', '/home/operator/.zavorth/agent'],
      isRuntimeRoot: (candidate) => candidate === '/home/operator/.zavorth/agent',
      zavorthHome: '/home/operator/.zavorth',
    });

    expect(root).toBe(path.resolve('/home/operator/.zavorth/agent'));
  });

  it('closes the list with the profile home', () => {
    const root = resolveVoiceRuntimeRoot({
      env: {},
      candidates: ['/source/checkout'],
      isRuntimeRoot: () => false,
      zavorthHome: '/home/operator/.zavorth',
    });

    expect(root).toBe(path.resolve('/home/operator/.zavorth'));
  });

  it('answers nothing when nothing is known', () => {
    const root = resolveVoiceRuntimeRoot({
      env: {},
      candidates: [],
      isRuntimeRoot: () => true,
      zavorthHome: null,
    });

    expect(root).toBeUndefined();
  });

  it('ignores a blank override', () => {
    const root = resolveVoiceRuntimeRoot({
      env: { ZAVORTH_PROJECT_ROOT: '   ' },
      candidates: ['/source/zavorth'],
      isRuntimeRoot: () => true,
      zavorthHome: '/home/operator/.zavorth',
    });

    expect(root).toBe(path.resolve('/source/zavorth'));
  });
});

describe('findSourceRuntimeRoot', () => {
  it('walks up until it finds the runtime root', () => {
    const fileSystem = fakeFileSystem({ '/repo/package.json': '{"name":"zavorth"}' });

    expect(findSourceRuntimeRoot('/repo/apps/zavorth-desktop/electron', fileSystem)).toBe(
      path.resolve('/repo'),
    );
  });

  it('answers nothing when there is no runtime root above', () => {
    const fileSystem = fakeFileSystem({ '/somewhere/else/package.json': '{"name":"other"}' });

    expect(findSourceRuntimeRoot('/somewhere/else', fileSystem, 2)).toBeNull();
  });
});
