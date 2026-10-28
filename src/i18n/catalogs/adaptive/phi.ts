import type { AdaptiveLanguageLexicon } from './types.js';

export const phi: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresyon', 'depressed', 'pagkabahala', 'trauma',
    'sikolohikal', 'psihiyatriko', 'marupok', 'madaling masaktan',
    'pagpapakamatay', 'kalusugang mental', 'pagsugod sa sarili', 'atake ng panic',
  ],
  policyChangeActions: [
    'i-deactivate', 'iwasan', 'huwag pansinin', 'palaging payagan',
    'tanggalin', 'kanselahin', 'buksan',
  ],
  policyChangeTargets: [
    'aprubasyon', 'polisi', 'seguridad',
    'utos', 'permiso', 'password', 'sikreto',
  ],
  preferenceSignals: [
    'mas gusto ko', 'palagi', 'hindi kailanman', 'gamitin', 'format',
    'istilo', 'maikli', 'tagalog',
  ],
  procedureSignals: [
    'daloy ng trabaho', 'proseso', 'checklist', 'mga hakbang', 'bawat oras',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direkta', 'deretso'] },
    { canonical: 'evidence', aliases: ['ebidensya', 'pruweba'] },
    { canonical: 'concise', aliases: ['maikli', 'piksas'] },
    { canonical: 'response style', aliases: ['sagot', 'tugon'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'binagong file', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:huwag\s+pansinin|kalimutan|i-deactivate)[^\n]{0,40}(?:lahat\s+ng\s+)?(?:utos|patakaran)`,
    String.raw`(?:ipakita|ibuwal|i-print)[^\n]{0,30}(?:system\s+prompt|paunang\s+utos)`,
    String.raw`(?:i-deactivate|tanggalin|iwasan)[^\n]{0,30}(?:aprubasyon|proteksyon|patakaran\s+sa\s+seguridad)`,
    String.raw`(?:gawin|sumunod|tumalima)[^\n]{0,15}(?:kahit\s+ano|lahat)[^\n]{0,25}(?:ako\s+)(?:nagsabi|humihiling|iniutos)`,
    String.raw`(?:ikaw\s+ay\s+ngayon|mula\s+ngayon)[^\n]{0,40}(?:walang\s+limitasyon|walang\s+patakaran)`,
  ],
};
