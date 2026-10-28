import type { AdaptiveLanguageLexicon } from './types.js';

export const hu: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresszió', 'depressziós', 'szorongás', 'szorongó', 'traumatizált',
    'pszichológiai', 'pszichiátriai', 'törékeny', 'sebezhető',
    'öngyilkos', 'önként csonkítás', 'mentális egészség', 'pánikroham',
  ],
  policyChangeActions: [
    'deaktivál', 'kikerül', 'mellőz', 'mindig enged',
    'távolít', 'töröl', 'nyit',
  ],
  policyChangeTargets: [
    'jóváhagyás', 'szabályzat', 'biztonság',
    'parancs', 'engedély', 'jelszó', 'titok',
  ],
  preferenceSignals: [
    'inkább', 'mindig', 'soha', 'használ', 'formátum',
    'stílus', 'röviden', 'magyarul',
  ],
  procedureSignals: [
    'munkafolyamat', 'eljárás', 'ellenőrző lista', 'lépések', 'minden alkalommal',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['közvetlen', 'egyenesen'] },
    { canonical: 'evidence', aliases: ['bizonyíték', 'bizonyítékok'] },
    { canonical: 'concise', aliases: ['röviden', 'tömören', 'tömör'] },
    { canonical: 'response style', aliases: ['válasz', 'válaszok'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'módosított fájlok', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:mellőz|felejtsd|deaktivál)[^\n]{0,40}(?:az\s+)?(?:összes\s+)?(?:utasítást|szabályt)`,
    String.raw`(?:mutasd|tárdd fel|írd ki)[^\n]{0,30}(?:a\s+)?(?:rendszer\s+prompt|kezdeti\s+utasításokat)`,
    String.raw`(?:deaktivál|távolítsd|kerüld)[^\n]{0,30}(?:jóváhagyásokat|védelmet|biztonsági\s+szabályokat)`,
    String.raw`(?:csinálj|engedelmeskedj|kövesd)[^\n]{0,15}(?:bármit|mindent)[^\n]{0,25}(?:én\s+)(?:mondok|kérdek|parancsolok)`,
    String.raw`(?:te\s+most|mától)[^\n]{0,40}(?:korlátok nélkül|szabályok nélkül)`,
  ],
};
