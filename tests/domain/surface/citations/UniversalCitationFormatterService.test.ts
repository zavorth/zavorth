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

  it('formats clean markdown links without button clutter for Telegram and chat surfaces', () => {
    const telegramProfile = resolveSurfaceProfileForChannel('telegram');
    const input = 'Step 5: Export to .VCF ::citation{url="https://support.google.com/contacts" title="Contacts Help"}';

    const result = service.formatForSurface(telegramProfile, input);
    expect(result.presentationMode).toBe('markdown_links');
    expect(result.text).toContain('[[1] Contacts Help](https://support.google.com/contacts)');
    expect(result.sourceButtons).toBeUndefined();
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

  describe('enrichCitationsFromSearchResults', () => {
    const searchItems = [
      {
        url: 'https://grapheneos.org/features',
        title: 'GrapheneOS Features',
        faviconUrl: 'https://grapheneos.org/favicon.ico',
        snippet: 'Privacy and security mobile OS with Android app compatibility.',
      },
      {
        url: 'https://developer.nvidia.com/nim/',
        title: 'NVIDIA NIM',
        snippet: 'Inference microservices for foundation models.',
      },
    ];

    it('promotes plain Markdown links matching exact searched URLs into ::citation directives', () => {
      const input = 'Learn more on [GrapheneOS](https://grapheneos.org/features) and [NIM Docs](https://developer.nvidia.com/nim).';
      const output = service.enrichCitationsFromSearchResults(input, searchItems);

      expect(output).toContain(
        '::citation{url="https://grapheneos.org/features" title="GrapheneOS" favicon="https://grapheneos.org/favicon.ico" snippet="Privacy and security mobile OS with Android app compatibility."}',
      );
      expect(output).toContain(
        '::citation{url="https://developer.nvidia.com/nim" title="NIM Docs"',
      );
      expect(output).toContain('snippet="Inference microservices for foundation models."');
    });

    it('enriches existing ::citation directives with missing favicon and snippet without overwriting existing attrs', () => {
      const input = 'Verified ::citation{url="https://grapheneos.org/features" title="Custom Title"} here.';
      const output = service.enrichCitationsFromSearchResults(input, searchItems);

      expect(output).toContain('title="Custom Title"');
      expect(output).toContain('favicon="https://grapheneos.org/favicon.ico"');
      expect(output).toContain('snippet="Privacy and security mobile OS with Android app compatibility."');
    });

    it('never alters links or citations inside fenced code blocks or inline code spans', () => {
      const input = [
        'Use `[GrapheneOS](https://grapheneos.org/features)` in markdown.',
        '```md',
        '[GrapheneOS](https://grapheneos.org/features)',
        '::citation{url="https://grapheneos.org/features"}',
        '```',
        'Outside prose: [GrapheneOS](https://grapheneos.org/features).',
      ].join('\n');

      const output = service.enrichCitationsFromSearchResults(input, searchItems);

      expect(output).toContain('`[GrapheneOS](https://grapheneos.org/features)`');
      expect(output).toContain('```md\n[GrapheneOS](https://grapheneos.org/features)\n::citation{url="https://grapheneos.org/features"}\n```');
      expect(output).toContain('Outside prose: ::citation{url="https://grapheneos.org/features"');
    });

    it('never mutates Markdown images or unrelated URLs', () => {
      const input = [
        '![Photo](https://grapheneos.org/features)',
        '[![Thumb](https://example.com/pic.jpg)](https://grapheneos.org/features)',
        '[Unsearched](https://example.com/other)',
      ].join('\n');

      const output = service.enrichCitationsFromSearchResults(input, searchItems);
      expect(output).toBe(input);
    });
  });
});
