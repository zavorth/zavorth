import { getI18nService } from '../../src/i18n/ZavorthI18nService.js';
import {
  cliCopy,
  humanizeDescriptionKey,
  localizedDescription,
} from '../../src/domain/execution/infrastructure/commands/CommandCopy.js';
import { primeCliTranslations } from '../../src/domain/execution/infrastructure/commands/CliTranslationPrime.js';

describe('CLI copy from the locale catalogs', () => {
  it('resolves catalog-backed locale copy with the English base as fallback', () => {
    const i18n = getI18nService();
    const previous = i18n.getLocale();

    i18n.setLocale('en');
    expect(cliCopy('cli.help.group.core', 'Core')).toBe('Core');
    expect(localizedDescription('command.channels.description')).toBe('Connected channels');

    i18n.setLocale('pt');
    expect(cliCopy('cli.help.group.core', 'Core')).toBe('Principal');
    expect(localizedDescription('command.channels.description')).toBe('Canais conectados');

    i18n.setLocale(previous);
  });

  it('falls back to the literal when the catalog carries no key', () => {
    expect(cliCopy('cli.panel.absentKey', 'fallback literal')).toBe('fallback literal');
  });

  it('humanizes description keys as the ultimate fallback', () => {
    expect(humanizeDescriptionKey('command.channels.description')).toBe('Channels');
    // Subcommand keys carry the root so palette titles read `Channels Pair`.
    expect(humanizeDescriptionKey('command.channels.pair')).toBe('Channels Pair');
  });

  it('keeps every locale equal: catalog content is never machine-overwritten', async () => {
    // English is the authorial source; the prime never machine-translates it.
    expect((await primeCliTranslations('en')).status).toBe('source');

    // pt carries repository-owned Portuguese copy: the prime leaves it
    // alone instead of overwriting quality content with machine text.
    expect((await primeCliTranslations('pt')).status).toBe('unchanged');

    // fr carries repository-owned French copy after the full translation
    // pass: like pt, the prime leaves it alone instead of overwriting
    // quality content with machine text.
    expect((await primeCliTranslations('fr')).status).toBe('unchanged');
  });
});
