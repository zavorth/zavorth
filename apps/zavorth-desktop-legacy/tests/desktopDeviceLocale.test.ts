import { afterEach, describe, expect, it } from 'vitest';
import { resolveLanguage, setActiveLocale, t } from '../src/i18n';
import { ZavorthLocalizationService } from '../../../src/services/localization/ZavorthLocalizationService.js';

afterEach(() => {
  setActiveLocale('en');
});

describe('locales-central resolution', () => {
  it('has no primary language: invalid tags fall back to the service locale, not English', () => {
    const service = new ZavorthLocalizationService();
    expect(resolveLanguage('xx-invalid')).toBe(service.getLocale());
  });

  it('resolves the same key per requested locale without a primary', () => {
    expect(t('workboard.tabCards', 'en')).toBe('Cards');
    expect(t('workboard.tabCards', 'pt')).toBe('Cartões');
    expect(t('settingsOverlay.tab.permissions', 'pt')).toBe('Permissões');
  });

  it('follows the active locale for bare lookups', () => {
    setActiveLocale('pt');
    expect(t('nav.newChat')).toBe('Nova conversa');
    setActiveLocale('en');
    expect(t('nav.newChat')).toBe('New chat');
  });

  it('keeps English as last resort before the raw key', () => {
    expect(t('thread.turn.untitled', 'de')).toBe('Earlier exchange');
    expect(t('definitely.missing.key', 'de')).toBe('definitely.missing.key');
  });
});
