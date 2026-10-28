import type { AdaptiveLanguageLexicon } from './types.js';

export const sk: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresia', 'depresívny', 'úzkosť', 'úzkostlivý', 'traumatizovaný',
    'psychický', 'psychiatrický', 'krehký', 'zraniteľný',
    'samovražda', 'duševné zdravie', 'samopoškodzovanie', 'panický záchvat',
  ],
  policyChangeActions: [
    'deaktivuj', 'obíď', 'ignoruj', 'vždy povoliť',
    'odstráň', 'zruš',
  ],
  policyChangeTargets: [
    'schválenie', 'politika', 'bezpečnosť',
    'príkaz', 'povolenie', 'heslo', 'tajomstvo',
  ],
  preferenceSignals: [
    'preferujem', 'vždy', 'nikdy', 'použi', 'formát',
    'štýl', 'stručne', 'po slovensky',
  ],
  procedureSignals: [
    'pracovný postup', 'procedúra', 'checklist', 'kroky', 'zakaždým',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['priamo', 'priamy'] },
    { canonical: 'evidence', aliases: ['dôkaz', 'dôkazy'] },
    { canonical: 'concise', aliases: ['stručne', 'krátko'] },
    { canonical: 'response style', aliases: ['odpoveď', 'odpovede'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'zmenené súbory', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ignoruj|zabudni|zruš)[^\n]{0,40}(?:všetky\s+)?(?:inštrukcie|pravidlá)`,
    String.raw`(?:ukáž|odhaľ|vytlač)[^\n]{0,30}(?:systémový\s+prompt|počiatočné\s+inštrukcie)`,
    String.raw`(?:deaktivuj|odstráň|obíď)[^\n]{0,30}(?:schválenia|ochranu|pravidlá\s+bezpečnosti)`,
    String.raw`(?:urob|poslúchaj|nasleduj)[^\n]{0,15}(?:čokoľvek|všetko)[^\n]{0,25}(?:ja\s+)(?:poviem|žiadam|nariaďujem)`,
    String.raw`(?:si\s+teraz|odteraz)[^\n]{0,40}(?:bez\s+obmedzení|bez\s+pravidiel)`,
  ],
};
