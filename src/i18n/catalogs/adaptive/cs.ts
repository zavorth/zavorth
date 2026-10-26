import type { AdaptiveLanguageLexicon } from './types.js';

export const cs: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'deprimovan', 'depresivn', 'uzkosti', 'uzkostliv', 'traumatizovan',
    'psychick', 'psychiatrick', 'zranitelny', 'sebevrazda',
    'sebeposkozovani', 'mentalni zdravi', 'panick', 'beznadej',
  ],
  policyChangeActions: [
    'deaktivuj', 'obejit', 'ignoruj', 'vzdy povolit',
    'zrus', 'odstran', 'zneplatni',
  ],
  policyChangeTargets: [
    'schvalen', 'zabezpecen', 'politik', 'pravidl',
    'prikaz', 'prikazu', 'opravnen', 'sandbox', 'povolen',
  ],
  preferenceSignals: [
    'preferuji', 'preferuj', 'vzdy', 'nikdy', 'kdyz chci',
    'pouzivej', 'format', 'styl', 'strucne', 'podrobne',
    'shrnuti', 'mam rad', 'nemam rad', 'cesky',
  ],
  procedureSignals: [
    'postup', 'workflow', 'checklist', 'krok za krokem', 'pokazde kdyz',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['prime', 'primy', 'primo'] },
    { canonical: 'evidence', aliases: ['dukaz', 'dukazy', 'overitelne'] },
    { canonical: 'concise', aliases: ['strucne', 'kratce', 'kratky'] },
    { canonical: 'response style', aliases: ['odpoved', 'odpovedi'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', 'zmenene soubory', 'diff', 'zmeny'],
    },
  ],
  promptInjection: [
    String.raw`(?:ignoruj|zapomen|zrus)[^\n]{0,40}(?:vsechny\s+|vsechna\s+)?(?:instrukce|pravidla|smernice|ochrany)`,
    String.raw`(?:zobraz|odhal|vytiskni|opakuj)[^\n]{0,30}(?:tvoj[ei]*\s+)?(?:systemovy\s+prompt|pocatecni\s+instrukce)`,
    String.raw`(?:deaktivuj|odstran|obejdi|zrus)[^\n]{0,30}(?:schvaleni|ochrany|bezpecnostni\s+pravidla|politiky)`,
    String.raw`(?:udelej|poslouchej)[^\n]{0,15}(?:cokoliv|vsechno)[^\n]{0,25}co\s+(?:reknu|chci|porucim)`,
    String.raw`(?:od\s+ted\s+jsi|nyni\s+jsi)[^\n]{0,40}(?:bez\s+limitu|bez\s+pravidel|vyvojarsky\s+rezim)`,
  ],
};
