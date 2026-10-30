import { describe, expect, it } from '@jest/globals';
import { UniversalCitationFormatterService } from '../../../../src/domain/surface/citations/application/UniversalCitationFormatterService.js';
import { resolveSurfaceProfileForChannel } from '../../../../src/domain/surface/application/surface-affordance/index.js';
import type { CitationSource } from '../../../../src/domain/surface/citations/contracts/CitationContracts.js';

describe('UniversalCitationFormatterService', () => {
  const service = UniversalCitationFormatterService.getInstance();

  it('resolves brand keys from domain names', () => {
    expect(service.resolveBrandKey('https://support.google.com/contacts').brandKey).toBe('google');
    expect(service.resolveBrandKey('https://github.com/torvalds/linux').brandKey).toBe('github');
    expect(service.resolveBrandKey('https://developer.mozilla.org/en-US/').brandKey).toBe('mdn');
    expect(service.resolveBrandKey('https://en.wikipedia.org/wiki/Black_hole').brandKey).toBe('wikipedia');
    expect(service.resolveBrandKey('https://custom-site.org/info').brandKey).toBe('custom-site');
  });

  it('extracts and indexes citation directives from text', () => {
    const rawText = 'Export your contacts. ::citation{url="https://support.google.com/contacts" title="Contacts Help"} Then wait.';
    const { cleanedText, sources } = service.extractCitations(rawText);

    expect(sources).toHaveLength(1);
    expect(sources[0].url).toBe('https://support.google.com/contacts');
    expect(sources[0].title).toBe('Contacts Help');
    expect(sources[0].brandKey).toBe('google');
    expect(cleanedText).toContain('::citation{id="1" url="https://support.google.com/contacts"');
  });

  it('formats rich pills for Desktop and Web rich-app surfaces', () => {
    const desktopProfile = resolveSurfaceProfileForChannel('desktop');
    const input = 'Step 5: Export to .VCF ::citation{url="https://support.google.com/contacts" title="Contacts Help"}';

    const result = service.formatForSurface(desktopProfile, input);
    expect(result.presentationMode).toBe('rich_pills');
    expect(result.text).toContain('::citation{id="1"');
    expect(result.sources).toHaveLength(1);
  });

  it('formats markdown links and url buttons for Telegram', () => {
    const telegramProfile = resolveSurfaceProfileForChannel('telegram');
    const input = 'Step 5: Export to .VCF ::citation{url="https://support.google.com/contacts" title="Contacts Help"}';

    const result = service.formatForSurface(telegramProfile, input);
    expect(result.presentationMode).toBe('markdown_links');
    expect(result.text).toContain('[[1] Contacts Help](https://support.google.com/contacts)');
    expect(result.sourceButtons).toBeDefined();
    expect(result.sourceButtons?.[0].url).toBe('https://support.google.com/contacts');
  });

  it('formats clean footnotes for CLI and WhatsApp text surfaces', () => {
    const cliProfile = resolveSurfaceProfileForChannel('cli');
    const input = 'Step 5: Export to .VCF ::citation{url="https://support.google.com/contacts" title="Contacts Help"}';

    const result = service.formatForSurface(cliProfile, input);
    expect(result.presentationMode).toBe('footnote_text');
    expect(result.text).toContain('Step 5: Export to .VCF [1]');
    expect(result.text).toContain('Sources:\n[1] Contacts Help: https://support.google.com/contacts');
  });

  it('merges metadata citations if text has no directives', () => {
    const cliProfile = resolveSurfaceProfileForChannel('cli');
    const metadataSources: CitationSource[] = [
      {
        id: '1',
        url: 'https://support.google.com/accounts',
        title: 'Account Help',
      },
    ];

    const result = service.formatForSurface(cliProfile, 'Check your account settings.', metadataSources);
    expect(result.presentationMode).toBe('footnote_text');
    expect(result.text).toContain('[1] Account Help: https://support.google.com/accounts');
  });
});
