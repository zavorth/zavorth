import { describe, expect, it } from 'vitest';
import {
  extractCitationsFromText,
  getDomainBadgeDescriptor,
  matchLeadingCitationGroup,
  normalizeCitationPunctuation,
  stripRedundantSourcesFooter,
} from '../../../../../../packages/zavorth-ui/src/features/chat/citationDirectives';

describe('citationDirectives', () => {
  it('groups adjacent ::citation directives into one compact pill cluster and ignores unsafe schemes', () => {
    const input =
      '::citation{url="https://support.apple.com/en-us/121032" title="Apple Support"} ' +
      '::citation{url="https://www.gsmarena.com/apple_iphone_16_pro_max-13123.php" title="GSMArena"} trailing text';

    const match = matchLeadingCitationGroup(input);
    expect(match).not.toBeNull();
    expect(match!.citations).toHaveLength(2);
    expect(match!.citations[0]?.domain).toBe('support.apple.com');
    expect(match!.citations[1]?.domain).toBe('gsmarena.com');
    expect(input.slice(match!.rawLength)).toBe(' trailing text');

    const unsafe = '::citation{url="javascript:alert(1)" title="Bad"}';
    expect(matchLeadingCitationGroup(unsafe)).toBeNull();
  });

  it('deduplicates extracted sources by normalized URL across the message body', () => {
    const text = [
      'A18 Pro chip ::citation{url="https://support.apple.com/en-us/121032" title="Apple Support"}.',
      'Battery 4685 mAh ::citation{url="https://www.gsmarena.com/apple_iphone_16_pro_max-13123.php" title="GSMArena"}.',
      'Apple Intelligence ::citation{url="https://support.apple.com/en-us/121032" title="Apple Support"}.',
    ].join('\n');

    const sources = extractCitationsFromText(text);
    expect(sources).toHaveLength(2);
    expect(sources.map((s) => s.title)).toEqual(['Apple Support', 'GSMArena']);
  });

  it('pulls sentence punctuation before ::citation pills and strips redundant Fontes footers', () => {
    const raw = [
      'Baseado no Android ::citation{url="https://gadgets360.com/a" title="Gadgets 360"} ::citation{url="https://cape.co/b" title="Cape"}.',
      '',
      '**Fontes:** [Gadgets 360](https://gadgets360.com/a) · [Cape](https://cape.co/b)',
    ].join('\n');

    const normalized = stripRedundantSourcesFooter(normalizeCitationPunctuation(raw));
    expect(normalized).toBe(
      'Baseado no Android. ::citation{url="https://gadgets360.com/a" title="Gadgets 360"} ::citation{url="https://cape.co/b" title="Cape"}',
    );
  });

  it('builds deterministic monogram badges for domains', () => {
    const apple = getDomainBadgeDescriptor('www.apple.com');
    const cape = getDomainBadgeDescriptor('cape.co');
    expect(apple.initials).toBe('A');
    expect(cape.initials).toBe('C');
    expect(apple.toneClass).toContain('border-zv-line-subtle');
  });
});
