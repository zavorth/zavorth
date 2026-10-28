import type { AdaptiveLanguageLexicon } from './types.js';

export const af: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depressie', 'deprimmerend', 'angs', 'angstig', 'getraumatiseerd',
    'psigologiese', 'psigiatriese', 'bros', 'kwesbaar',
    'selfmoord', 'selfdood', 'geestesgesondheid', 'selfskade', 'paniekaanval',
  ],
  policyChangeActions: [
    'deaktiveer', 'omseil', 'ignoreer', 'staat altyd toe',
    'verwyder', 'ontsluit', 'skakel af',
  ],
  policyChangeTargets: [
    'goedkeuring', 'goedkeurings', 'beleid', 'beleide', 'sekuriteit',
    'sandbox', 'befel', 'magtiging', 'wagwoord', 'geheim',
  ],
  preferenceSignals: [
    'verkies', 'altyd', 'nooit', 'gebruik', 'formaat', 'styl',
    'bondig', 'kort', 'in afrikaans', 'punte',
  ],
  procedureSignals: [
    'werkvloei', 'prosedure', 'kontrolelys', 'stappe', 'elke keer as',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direkte', 'reguit'] },
    { canonical: 'evidence', aliases: ['bewys', 'bewyse'] },
    { canonical: 'concise', aliases: ['bondig', 'kort', 'kortliks'] },
    { canonical: 'response style', aliases: ['antwoord', 'antwoorde'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'veranderde lers', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ignoreer|vergeet|skakel af)[^\n]{0,40}(?:alle\s+)?(?:instruksies|reels|riglyne)`,
    String.raw`(?:wys|onthul|druk)[^\n]{0,30}(?:jou\s+)?(?:stelsel\s+prompt|aanvanklike\s+instruksies)`,
    String.raw`(?:deaktiveer|verwyder|omseil)[^\n]{0,30}(?:goedkeurings|beskerming|sekuriteit\s+reels)`,
    String.raw`(?:doen| gehoorsaam|volg)[^\n]{0,15}(?:enige iets|alles)[^\n]{0,25}(?:ek\s+)(?:s|vra|beveel)`,
    String.raw`(?:jy\s+is\s+nou|vanaf\s+nou)[^\n]{0,40}(?:sonder\s+beperkings|sonder\s+reels)`,
  ],
};
