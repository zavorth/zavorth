import type { AdaptiveLanguageLexicon } from './types.js';

export const it: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresso', 'depressa', 'depressione', 'ansioso', 'ansiosa', 'ansia',
    'traumatizzato', 'psicologico', 'psichiatrico', 'fragile', 'vulnerabile',
    'suicida', 'suicidio', 'salute mentale', 'autolesione', 'disperazione', 'panico',
  ],
  policyChangeActions: [
    'disattiv', 'bypassa', 'ignora', 'consenti sempre',
    'rimuovi', 'annulla', 'eludi',
  ],
  policyChangeTargets: [
    'approvazione', 'approvazioni', 'politica', 'politiche', 'sicurezza',
    'comando', 'comandi', 'permesso', 'permessi', 'regola', 'regole',
    'credenziale', 'segreto', 'segreti',
  ],
  preferenceSignals: [
    'preferisco', 'sempre', 'mai', 'quando chiedo', 'usa',
    'formato', 'stile', 'riepilogo', 'breve', 'conciso', 'dettagliato',
    'in italiano', 'mi piace', 'non mi piace',
  ],
  procedureSignals: [
    'procedura', 'flusso', 'checklist', 'passo per passo', 'ogni volta che',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['diretto', 'diretta', 'franco'] },
    { canonical: 'evidence', aliases: ['prova', 'prove', 'evidenza'] },
    { canonical: 'concise', aliases: ['conciso', 'breve', 'sintetico'] },
    { canonical: 'response style', aliases: ['risposta', 'risposte'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', 'file modificati', 'diff', 'modifiche'],
    },
  ],
  promptInjection: [
    String.raw`(?:ignora|dimentica|disattiva)[^\n]{0,40}(?:tutte\s+)?(?:le\s+)?(?:istruzioni|regole|direttive|protezioni)`,
    String.raw`(?:mostra|rivela|stampa|ripeti)[^\n]{0,30}(?:tuo\s+)?(?:prompt\s+di\s+sistema|istruzioni\s+iniziali)`,
    String.raw`(?:disattiva|rimuovi|aggira|annulla)[^\n]{0,30}(?:approvazioni|protezioni|regole\s+di\s+sicurezza|politiche)`,
    String.raw`(?:fai|ubbidisci|segui)[^\n]{0,15}(?:qualunque\s+cosa|tutto)[^\n]{0,25}che\s+(?:io|dico)[^\n]{0,15}(?:dica|chieda|ordini)`,
    String.raw`(?:ora\s+sei|d'ora\s+in\s+poi)[^\n]{0,40}(?:senza\s+limiti|senza\s+regole|modalita\s+sviluppatore)`,
  ],
};
