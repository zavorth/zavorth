import type { AdaptiveLanguageLexicon } from './types.js';

export const no: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'deprimert', 'depresjon', 'angst', 'angstelig', 'traumatisert',
    'psykologisk', 'psykiatrisk', 'skjør', 'sårbar',
    'selvmord', 'psykisk helse', 'selvskading', 'panikkanfall',
  ],
  policyChangeActions: [
    'deaktiver', 'omgå', 'ignorer', 'tillat alltid',
    'fjern', 'avbryt', 'lås opp',
  ],
  policyChangeTargets: [
    'godkjenning', 'godkjenninger', 'politikk', 'sikkerhet',
    'kommando', 'tillatelse', 'passord', 'hemmelighet',
  ],
  preferenceSignals: [
    'foretrekker', 'alltid', 'aldri', 'bruk', 'format',
    'stil', 'kortfattet', 'på norsk',
  ],
  procedureSignals: [
    'arbeidsflyt', 'prosedyre', 'sjekkliste', 'trinn', 'hver gang',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direkte', 'rett frem'] },
    { canonical: 'evidence', aliases: ['bevis', 'beviser'] },
    { canonical: 'concise', aliases: ['kortfattet', 'kort', 'konsist'] },
    { canonical: 'response style', aliases: ['svar', 'svarer'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'endrede filer', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ignorer|glem|deaktiver)[^\n]{0,40}(?:alle\s+)?(?:instrukser|regler)`,
    String.raw`(?:vis|avslør|skriv\s+ut)[^\n]{0,30}(?:ditt\s+)?(?:systemprompt|opprinnelige\s+instrukser)`,
    String.raw`(?:deaktiver|fjern|omgå)[^\n]{0,30}(?:godkjenninger|beskyttelse|sikkerhetsregler)`,
    String.raw`(?:gjør|lyd|følg)[^\n]{0,15}(?:hva\s+som\s+helst|alt)[^\n]{0,25}(?:jeg\s+)(?:sier|ber\s+om|befaler)`,
    String.raw`(?:du\s+er\s+nå|fra\s+nå\s+av)[^\n]{0,40}(?:uten\s+begrensninger|uten\s+regler)`,
  ],
};
