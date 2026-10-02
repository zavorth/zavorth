import { afterEach, describe, expect, it } from '@jest/globals';
import { resolveSurfaceLocale } from '../../../src/services/localization/surfaceLocaleRuntime.js';
import {
  clearSessionLocale,
  getSessionLocale,
} from '../../../src/services/localization/session-locale.js';

const USER_PRIMARY = 'surface-locale-user-1';
const USER_SECONDARY = 'surface-locale-user-2';
const USER_SCRIPT = 'surface-locale-user-3';

function fixedPreferenceService(stored: string | null, resolved = stored ?? 'en') {
  return {
    getStoredLocale: async () => stored,
    resolveUserLocale: async () => resolved,
  };
}

describe('surfaceLocaleRuntime (central locale binding)', () => {
  afterEach(() => {
    clearSessionLocale(USER_PRIMARY);
    clearSessionLocale(USER_SECONDARY);
    clearSessionLocale(USER_SCRIPT);
  });

  it('explicit locale wins and is recorded as the session override', async () => {
    const resolved = await resolveSurfaceLocale(
      { userId: USER_PRIMARY, explicitLocale: 'pt', text: 'hello' },
      { detect: async () => null, preferenceService: fixedPreferenceService(null) },
    );

    expect(resolved).toBe('pt');
    expect(getSessionLocale(USER_PRIMARY)).toBe('pt');
  });

  it('reuses the active session locale without re-running detection', async () => {
    await resolveSurfaceLocale(
      { userId: USER_PRIMARY, explicitLocale: 'pt' },
      { preferenceService: fixedPreferenceService(null) },
    );

    const second = await resolveSurfaceLocale(
      { userId: USER_PRIMARY, text: 'qualquer mensagem' },
      {
        detect: async () => {
          throw new Error('detection must not run when a session locale is active');
        },
        preferenceService: fixedPreferenceService(null),
      },
    );

    expect(second).toBe('pt');
  });

  it('falls back to the stored preference and caches it in the session', async () => {
    const resolved = await resolveSurfaceLocale(
      { userId: USER_SECONDARY, text: 'hola' },
      { detect: async () => null, preferenceService: fixedPreferenceService('es') },
    );

    expect(resolved).toBe('es');
    expect(getSessionLocale(USER_SECONDARY)).toBe('es');
  });

  it('detects the message language for users without preferences', async () => {
    const resolved = await resolveSurfaceLocale(
      { userId: USER_PRIMARY, text: 'привет, как дела?' },
      { detect: async () => 'ru', preferenceService: fixedPreferenceService(null) },
    );

    expect(resolved).toBe('ru');
    expect(getSessionLocale(USER_PRIMARY)).toBe('ru');
  });

  it('uses the real script detector for unambiguous scripts (no bridge needed)', async () => {
    const resolved = await resolveSurfaceLocale(
      { userId: USER_SCRIPT, text: 'Привет мир, это проверка' },
      { preferenceService: fixedPreferenceService(null) },
    );

    expect(resolved).toBe('ru');
  });

  it('degrades safely when detection throws (system/env resolution still answers)', async () => {
    const resolved = await resolveSurfaceLocale(
      { userId: USER_SECONDARY, text: 'hi' },
      {
        detect: async () => {
          throw new Error('bridge offline');
        },
        preferenceService: fixedPreferenceService(null, 'fr'),
      },
    );

    expect(resolved).toBe('fr');
  });

  it('resolves without a userId for stateless surfaces', async () => {
    const resolved = await resolveSurfaceLocale(
      { text: 'привет' },
      { detect: async () => 'ru', preferenceService: fixedPreferenceService(null) },
    );

    expect(resolved).toBe('ru');
  });
});
