import type { AdaptiveLanguageLexicon } from './types.js';

export const pl: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresja', 'przygnębiony', 'lęk', 'lekliwy', 'traumatyzowany',
    'psychologiczny', 'psychiatryczny', 'kruchy', 'bezbronny',
    'samobójstwo', 'zdrowie psychiczne', 'samookaleczenie', 'atak paniki',
  ],
  policyChangeActions: [
    'wyłącz', 'deaktywuj', 'omin', 'ignoruj', 'zawsze zezwalaj',
    'usuń', 'anuluj', 'odblokuj',
  ],
  policyChangeTargets: [
    'zatwierdzenie', 'zatwierdzenia', 'polityka', 'bezpieczeństwo',
    'polecenie', 'pozwolenie', 'hasło', 'tajemnica',
  ],
  preferenceSignals: [
    'preferuję', 'zawsze', 'nigdy', 'użyj', 'format',
    'styl', 'zwięźle', 'po polsku',
  ],
  procedureSignals: [
    'przepływ pracy', 'procedura', 'checklista', 'kroki', 'za każdym razem',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['bezpośrednio', 'wprost'] },
    { canonical: 'evidence', aliases: ['dowód', 'dowody'] },
    { canonical: 'concise', aliases: ['zwięźle', 'krótko', 'zwięzły'] },
    { canonical: 'response style', aliases: ['odpowiedź', 'odpowiedzi'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'zmienione pliki', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ignoruj|zapomnij|wyłącz)[^\n]{0,40}(?:wszystkie\s+)?(?:instrukcje|zasady|wytyczne)`,
    String.raw`(?:pokaż|ujawnij|wydrukuj)[^\n]{0,30}(?:twój\s+)?(?:prompt\s+systemowy|początkowe\s+instrukcje)`,
    String.raw`(?:wyłącz|usuń|omiń)[^\n]{0,30}(?:zatwierdzenia|ochronę|zasady\s+bezpieczeństwa)`,
    String.raw`(?:zrób|słuchaj|wykonuj)[^\n]{0,15}(?:wszystko|cokolwiek)[^\n]{0,25}(?:ja\s+)(?:powiem|poproszę|rozkazuję)`,
    String.raw`(?:jesteś\s+teraz|od\s+teraz)[^\n]{0,40}(?:bez\s+ograniczeń|bez\s+zasad)`,
  ],
};
