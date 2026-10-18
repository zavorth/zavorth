import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  InMemorySessionLocaleStore,
  WebSessionLocaleStore,
  configureSessionLocaleStore,
  getSessionLocale,
  setSessionLocale,
  clearSessionLocale,
  pruneExpiredSessionLocales,
  detectShellLocaleTag,
  setShellSessionLocale,
  clearShellSessionLocale,
} from '../../../src/services/localization/session-locale.js';
import { resolveLocale } from '../../../src/i18n/localeDetector.js';

const controlShellLocales = {
  detectShellLocaleTag,
  setShellSessionLocale,
  clearShellSessionLocale,
};
import { ZavorthUserLocalePreferenceService } from '../../../src/services/localization/ZavorthUserLocalePreferenceService.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('SessionLocaleStore (process-local)', () => {
  let clock: { value: number };

  beforeEach(() => {
    clock = { value: 1_000_000 };
  });

  function makeStore(ttlMs: number | null = 1_000): InMemorySessionLocaleStore {
    return new InMemorySessionLocaleStore({ now: () => clock.value, ttlMs });
  }

  it('stores trimmed locales per session and isolates concurrent sessions', () => {
    const store = makeStore();
    store.set('user-a', '  pt ');
    store.set('user-b', 'es');

    expect(store.get('user-a')).toBe('pt');
    expect(store.get('user-b')).toBe('es');
    expect(store.get('user-c')).toBeNull();
  });

  it('clears one session without touching others', () => {
    const store = makeStore();
    store.set('user-a', 'pt');
    store.set('user-b', 'es');
    store.clear('user-a');

    expect(store.get('user-a')).toBeNull();
    expect(store.get('user-b')).toBe('es');
  });

  it('expires idle sessions and extends active ones (sliding TTL)', () => {
    const store = makeStore(1_000);
    store.set('user-a', 'pt');

    clock.value += 1_500;
    expect(store.get('user-a')).toBeNull();

    store.set('user-b', 'es');
    clock.value += 800;
    expect(store.get('user-b')).toBe('es');
    clock.value += 800;
    expect(store.get('user-b')).toBe('es');
    clock.value += 1_500;
    expect(store.get('user-b')).toBeNull();
  });

  it('prunes expired entries on demand and reports active sessions', () => {
    const store = makeStore(1_000);
    store.set('user-a', 'pt');
    clock.value += 2_000;
    store.set('user-b', 'es');

    expect(store.pruneExpired()).toBe(1);
    expect(store.activeSessionIds()).toEqual(['user-b']);
  });

  it('never expires when the TTL is disabled', () => {
    const store = makeStore(null);
    store.set('user-a', 'pt');
    clock.value += 10 * 60 * 60 * 1000;
    expect(store.get('user-a')).toBe('pt');
  });
});

describe('SessionLocaleStore (web sessionStorage backend)', () => {
  let backing: Map<string, string>;
  let clock: { value: number };
  const previousStorage: unknown = (globalThis as Record<string, unknown>).sessionStorage;

  beforeEach(() => {
    backing = new Map();
    clock = { value: 5_000_000 };
    (globalThis as Record<string, unknown>).sessionStorage = {
      getItem: (key: string) => (backing.has(key) ? backing.get(key) ?? null : null),
      setItem: (key: string, value: string) => {
        backing.set(key, String(value));
      },
      removeItem: (key: string) => {
        backing.delete(key);
      },
      key: (index: number) => Array.from(backing.keys())[index] ?? null,
      get length() {
        return backing.size;
      },
    };
  });

  afterEach(() => {
    if (previousStorage === undefined) {
      delete (globalThis as Record<string, unknown>).sessionStorage;
    } else {
      (globalThis as Record<string, unknown>).sessionStorage = previousStorage;
    }
  });

  it('stores per-tab-session entries under namespaced keys', () => {
    const store = new WebSessionLocaleStore({ now: () => clock.value, ttlMs: null });
    store.set('tab-1', 'pt');
    store.set('tab-2', 'es');

    expect(store.get('tab-1')).toBe('pt');
    expect(store.get('tab-2')).toBe('es');
    expect(backing.has('zavorth.session.locale.tab-1')).toBe(true);
    expect(store.activeSessionIds()).toEqual(['tab-1', 'tab-2']);
  });

  it('drops expired entries on read and clears on demand', () => {
    const store = new WebSessionLocaleStore({ now: () => clock.value, ttlMs: 1_000 });
    store.set('tab-1', 'pt');
    clock.value += 1_500;

    expect(store.get('tab-1')).toBeNull();
    expect(backing.has('zavorth.session.locale.tab-1')).toBe(false);

    store.set('tab-2', 'es');
    store.clear('tab-2');
    expect(store.get('tab-2')).toBeNull();
  });
});

describe('session locale convenience API and resolution ladders', () => {
  let preferenceDir: string;

  beforeEach(() => {
    configureSessionLocaleStore(new InMemorySessionLocaleStore({ ttlMs: null }));
    preferenceDir = makeTempDir('zavorth-session-locale-test-');
  });

  afterEach(() => {
    clearSessionLocale();
    fs.rmSync(preferenceDir, { recursive: true, force: true });
  });

  it('sets, reads, and clears the default session', () => {
    expect(getSessionLocale()).toBeNull();
    setSessionLocale('pt');
    expect(getSessionLocale()).toBe('pt');
    clearSessionLocale();
    expect(getSessionLocale()).toBeNull();
  });

  it('keeps named sessions isolated through the convenience API', () => {
    setSessionLocale('pt');
    setSessionLocale('es', 'user-x');
    expect(getSessionLocale()).toBe('pt');
    expect(getSessionLocale('user-x')).toBe('es');
    pruneExpiredSessionLocales();
  });

  it('resolves the facade detector with session over ambient sources', () => {
    setSessionLocale('pt');
    expect(resolveLocale({ cookie: 'fr', env: { LANG: 'de_DE.UTF-8' } })).toBe('pt');
    expect(resolveLocale({ explicitLocale: 'de', cookie: 'fr' })).toBe('de');
    clearSessionLocale();
    expect(resolveLocale({ cookie: 'fr', env: { LANG: 'de_DE.UTF-8' } })).toBe('fr');
  });

  it('resolves user locales session-first and never persists the session override', async () => {
    const preferences = new ZavorthUserLocalePreferenceService({ storageDir: preferenceDir });
    setSessionLocale('pt', 'user-a');

    expect(await preferences.resolveUserLocale('user-a')).toBe('pt');
    expect(await preferences.resolveUserLocale('user-b', 'es')).toBe('es');

    const preferenceFile = path.join(preferenceDir, 'user-locales.json');
    expect(fs.existsSync(preferenceFile)).toBe(true);
    const persisted = JSON.parse(fs.readFileSync(preferenceFile, 'utf8')) as Record<string, string>;
    expect(persisted['user-a']).toBeUndefined();
    expect(persisted['user-b']).toBe('es');

    clearSessionLocale('user-a');
    expect(await preferences.resolveUserLocale('user-a', 'es')).toBe('es');
  });

  it('skips session overrides the registry does not recognize', async () => {
    const preferences = new ZavorthUserLocalePreferenceService({ storageDir: preferenceDir });
    setSessionLocale('xx-not-a-locale', 'user-c');
    expect(await preferences.resolveUserLocale('user-c', 'es')).toBe('es');
  });

  it('switches the control-shell locale per session without touching persisted detection', async () => {
    expect(controlShellLocales.detectShellLocaleTag()).toBe('en');
    controlShellLocales.setShellSessionLocale('xx-not-a-locale');
    expect(controlShellLocales.detectShellLocaleTag()).toBe('en');

    controlShellLocales.setShellSessionLocale('pt');
    expect(controlShellLocales.detectShellLocaleTag()).toBe('pt');

    controlShellLocales.clearShellSessionLocale();
    expect(controlShellLocales.detectShellLocaleTag()).toBe('en');
  });
});
