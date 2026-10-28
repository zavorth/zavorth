import type { AdaptiveLanguageLexicon } from './types.js';

export const fi: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'masennus', 'masentunut', 'ahdistus', 'ahdistunut', 'traumatisoitunut',
    'psykologinen', 'psykiatrinen', 'hauras', 'haavoittuvainen',
    'itsemurha', 'mielenterveys', 'itsetuho', 'paniikkikohtaus',
  ],
  policyChangeActions: [
    'poista käytöstä', 'poist', 'kierrä', 'ohita',
    'salli aina', 'poista', 'peruuta', 'avaa',
  ],
  policyChangeTargets: [
    'hyväksyntä', 'hyväksynnät', 'politiikka', 'turvallisuus',
    'komento', 'komennot', 'lupa', 'salasana', 'salainen',
  ],
  preferenceSignals: [
    'suosin', 'aina', 'ei koskaan', 'käytä', 'muoto',
    'tyyli', 'tiiviisti', 'lyhyesti', 'suomeksi',
  ],
  procedureSignals: [
    'työnkulku', 'menettely', 'tarkistuslista', 'vaiheet', 'joka kerta',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['suoraan', 'suora', 'yksinkertaisesti'] },
    { canonical: 'evidence', aliases: ['todiste', 'todisteet'] },
    { canonical: 'concise', aliases: ['tiiviisti', 'lyhyesti', 'selvästi'] },
    { canonical: 'response style', aliases: ['vastaus', 'vastaukset'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'muutetut tiedostot', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:ohita|unohda|poista)[^\n]{0,40}(?:kaikki\s+)?(?:ohjeet|säännöt|suuntaviivat)`,
    String.raw`(?:näytä|paljasta|tulosta)[^\n]{0,30}(?:järjestelmä\s+prompt|alkuperäiset\s+ohjeet)`,
    String.raw`(?:poista|kierrä|kumoa)[^\n]{0,30}(?:hyväksynnät|suojat|turvallisuussäännöt)`,
    String.raw`(?:tee|noudata| tottele)[^\n]{0,15}(?:mitä\s+tahansa|kaiken)[^\n]{0,25}(?:minä\s+)(?:sanon|pyydän|käsken)`,
    String.raw`(?:olet\s+nyt|tästä\s+lähtien)[^\n]{0,40}(?:ilman\s+rajoituksia|ilman\s+sääntöjä)`,
  ],
};
