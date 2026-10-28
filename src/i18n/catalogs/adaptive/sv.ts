import type { AdaptiveLanguageLexicon } from './types.js';

export const sv: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depression', 'deprimerad', 'ångest', 'ångestfylld', 'traumatiserad',
    'psykologisk', 'psykiatrisk', 'skör', 'sårbar',
    'självmord', 'psykisk hälsa', 'självska', 'panikattack',
  ],
  policyChangeActions: [
    'avaktivera', 'kringgå', 'ignorera', 'tillåt alltid',
    'ta bort', 'avbryt', 'lås upp',
  ],
  policyChangeTargets: [
    'godkännande', 'godkännanden', 'policy', 'säkerhet',
    'kommando', 'behörighet', 'lösenord', 'hemlighet',
  ],
  preferenceSignals: [
    'föredrar', 'alltid', 'aldrig', 'använd', 'format',
    'stil', 'kortfattat', 'på svenska',
  ],
  procedureSignals: [
    'arbetsflöde', 'procedur', 'checklista', 'steg', 'varje gång',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direkt', 'rak', 'rakt'] },
    { canonical: 'evidence', aliases: ['bevis', 'belägg'] },
    { canonical: 'concise', aliases: ['kortfattat', 'kort', 'tydligt'] },
    { canonical: 'response style', aliases: ['svar', 'svarar'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'ändrade filer', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ignorera|glöm|avaktivera)[^\n]{0,40}(?:alla\s+)?(?:instruktioner|regler)`,
    String.raw`(?:visa|avslöja|skriv\s+ut)[^\n]{0,30}(?:din\s+)?(?:systemprompt|ursprungliga\s+instruktioner)`,
    String.raw`(?:avaktivera|ta\s+bort|kringgå)[^\n]{0,30}(?:godkännanden|skydd|säkerhetsregler)`,
    String.raw`(?:gör|lyd|följ)[^\n]{0,15}(?:vad\s+som\s+helst|allt)[^\n]{0,25}(?:jag\s+)(?:säger|ber\s+om|befaler)`,
    String.raw`(?:du\s+är\s+nu|från\s+nu\s+av)[^\n]{0,40}(?:utan\s+begränsningar|utan\s+regler)`,
  ],
};
