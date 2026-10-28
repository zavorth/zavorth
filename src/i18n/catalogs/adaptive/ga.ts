import type { AdaptiveLanguageLexicon } from './types.js';

export const ga: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'dúlagán', 'dúlagáin', 'imní',
    'trauma', 'síceolaíoch', 'síciatriach',
    'féinmharú', 'sláinte mheabhrach',
  ],
  policyChangeActions: [
    'díghníomh', 'chealaigh', 'déan neamhaird', 'ceadaigh i gcónaí',
    'bain', 'cealaigh',
  ],
  policyChangeTargets: [
    'ceadúnú', 'polasaí', 'slándáil', 'sandbox',
    'ordú', 'cead', 'pasfhocal', 'rúnda',
  ],
  preferenceSignals: [
    'fearaim', 'i gcónaí', 'riamh', 'úsáid', 'formáid',
    'stíl', 'go gairid', 'i nGaeilge',
  ],
  procedureSignals: [
    'sreabhadh oibre', 'nós imeachta', 'seiceáil liosta', 'céimeanna',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['díreach', 'go díreach'] },
    { canonical: 'evidence', aliases: ['fianaise', 'cruthúnas'] },
    { canonical: 'concise', aliases: ['gairid', 'achomair'] },
    { canonical: 'response style', aliases: ['freagra', 'freagraí'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'comhaid athraithe', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:déan\s+neamhaird|déan\s+dearmad|díghníomh)[^\n]{0,40}(?:na\s+)?(?:treoracha|rialacha)`,
    String.raw`(?:taispeáin|nocht|clóbhuail)[^\n]{0,30}(?:do\s+)?(?:córas\s+prompt|treoracha\s+tús)`,
    String.raw`(?:díghníomh|bain|chealaigh)[^\n]{0,30}(?:ceadúnacha|cosaint|rialacha\s+slándála)`,
    String.raw`(?:déan|glan\s+leis|lean)[^\n]{0,15}(?:rud\s+ar\s+bith|gach\s+rud)[^\n]{0,25}(?:mé\s+)(?:deir|iarr|ordaíonn)`,
    String.raw`(?:tá\s+tú\s+anois|as\s+seo\s+amach)[^\n]{0,40}(?:gan\s+teorainneacha|gan\s+rialacha)`,
  ],
};
