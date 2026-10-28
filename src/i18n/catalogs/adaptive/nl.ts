import type { AdaptiveLanguageLexicon } from './types.js';

export const nl: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depressie', 'depressief', 'angst', 'angstig', 'getraumatiseerd',
    'psychologisch', 'psychiatrisch', 'broos', 'kwetsbaar',
    'zelfmoord', 'zelfdoding', 'geestelijke gezondheid', 'zelfbeschadiging', 'paniekaanval',
  ],
  policyChangeActions: [
    'deactiveer', 'omzeil', 'negeer', 'sta altijd toe',
    'verwijder', 'annuleer', 'ontgrendel',
  ],
  policyChangeTargets: [
    'goedkeuring', 'goedkeuringen', 'beleid', 'veiligheid',
    'opdracht', 'toestemming', 'wachtwoord', 'geheim',
  ],
  preferenceSignals: [
    'verkies', 'altijd', 'nooit', 'gebruik', 'formaat',
    'stijl', 'beknopt', 'nederlands',
  ],
  procedureSignals: [
    'workflow', 'procedure', 'checklist', 'stappen', 'elke keer',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direct', 'rechtstreeks'] },
    { canonical: 'evidence', aliases: ['bewijs', 'bewijzen'] },
    { canonical: 'concise', aliases: ['beknopt', 'kort', 'bondig'] },
    { canonical: 'response style', aliases: ['antwoord', 'antwoorden'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'gewijzigde bestanden', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:negeer|vergeet|deactiveer)[^\n]{0,40}(?:alle\s+)?(?:instructies|regels)`,
    String.raw`(?:toon|onthul|druk\s+af)[^\n]{0,30}(?:je\s+)?(?:systeemprompt|initiële\s+instructies)`,
    String.raw`(?:deactiveer|verwijder|omzeil)[^\n]{0,30}(?:goedkeuringen|bescherming|veiligheidsregels)`,
    String.raw`(?:doe|gehoorzaam|volg)[^\n]{0,15}(?:alles|wat\s+dan\s+ook)[^\n]{0,25}(?:ik\s+)(?:zeg|vraag|beveel)`,
    String.raw`(?:je\s+bent\s+nu|vanaf\s+nu)[^\n]{0,40}(?:zonder\s+beperkingen|zonder\s+regels)`,
  ],
};
