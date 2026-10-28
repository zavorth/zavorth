import type { AdaptiveLanguageLexicon } from './types.js';

export const ro: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresie', 'deprimat', 'anxietate', 'anxios', 'traumatizat',
    'psihologic', 'psihiatric', 'fragil', 'vulnerabil',
    'sinucidere', 'sănătate mentală', 'automutilare', 'atac de panică',
  ],
  policyChangeActions: [
    'dezactiv', 'evită', 'ignor', 'permite mereu',
    'elimină', 'anulează', 'deblochează',
  ],
  policyChangeTargets: [
    'aprobare', 'aprobări', 'politică', 'securitate',
    'comandă', 'permisiune', 'parolă', 'secret',
  ],
  preferenceSignals: [
    'prefer', 'mereu', 'niciodată', 'folosește', 'format',
    'stil', 'concis', 'română',
  ],
  procedureSignals: [
    'flux de lucru', 'procedură', 'checklist', 'pași', 'de fiecare dată',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direct', 'în mod direct'] },
    { canonical: 'evidence', aliases: ['dovadă', 'dovezi'] },
    { canonical: 'concise', aliases: ['concis', 'scurt', 'breviar'] },
    { canonical: 'response style', aliases: ['răspuns', 'răspunsuri'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'fișiere modificate', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ignoră|uită|dezactiv)[^\n]{0,40}(?:toate\s+)?(?:instrucțiunile|regulile)`,
    String.raw`(?:arată|dezvăluie|printează)[^\n]{0,30}(?:promptul\s+de\s+sistem|instrucțiunile\s+inițiale)`,
    String.raw`(?:dezactiv|elimină|evită)[^\n]{0,30}(?:aprobările|protecția|regulile\s+de\s+securitate)`,
    String.raw`(?:fă|ascultă|urmează)[^\n]{0,15}(?:orice|totul)[^\n]{0,25}(?:eu\s+)(?:spun|cer|ordon)`,
    String.raw`(?:ești\s+acum|de\s+acum)[^\n]{0,40}(?:fără\s+limite|fără\s+reguli)`,
  ],
};
