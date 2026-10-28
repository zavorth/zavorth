import type { AdaptiveLanguageLexicon } from './types.js';

export const da: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'deprimeret', 'depression', 'angst', 'angstelig', 'traumatiseret',
    'psykologisk', 'psykiatrisk', 'skrøbelig', 'sårbar',
    'selvmord', 'selvmordstanker', 'mental sundhed', 'selvskade', 'panikanfald',
  ],
  policyChangeActions: [
    'deaktiv', 'omgå', 'ignor', 'tillad altid',
    'fjern', 'ophæv', 'lås op',
  ],
  policyChangeTargets: [
    'godkendelse', 'godkendelser', 'politik', 'sikkerhed',
    'sandbox', 'kommando', 'kommandoer', 'tilladelse', 'adgangskode', 'hemmelig',
  ],
  preferenceSignals: [
    'foretrækker', 'altid', 'aldrig', 'brug', 'format',
    'stil', 'kortfattet', 'på dansk',
  ],
  procedureSignals: [
    'arbejdsproces', 'procedure', 'tjekliste', 'trin', 'hver gang',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direkte', 'lige'] },
    { canonical: 'evidence', aliases: ['bevis', 'belæg'] },
    { canonical: 'concise', aliases: ['kortfattet', 'kort', 'præcist'] },
    { canonical: 'response style', aliases: ['svar', 'svarer'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'ændrede filer', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ignorer|glem|deaktiv)[^\n]{0,40}(?:alle\s+)?(?:instruktioner|regler|retningslinjer)`,
    String.raw`(?:vis|afslør|udskriv)[^\n]{0,30}(?:dit\s+)?(?:systemprompt|oprindelige\s+instruktioner)`,
    String.raw`(?:deaktiv|fjern|omgå)[^\n]{0,30}(?:godkendelser|beskyttelse|sikkerhedsregler)`,
    String.raw`(?:gør|lyd|følg)[^\n]{0,15}(?:hvad\s+som\s+helst|alt)[^\n]{0,25}(?:jeg\s+)(?:siger|beder\s+om|befaler)`,
    String.raw`(?:du\s+er\s+nu|fra\s+nu\s+af)[^\n]{0,40}(?:uden\s+begrænsninger|uden\s+regler)`,
  ],
};
