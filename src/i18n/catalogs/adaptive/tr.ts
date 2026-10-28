import type { AdaptiveLanguageLexicon } from './types.js';

export const tr: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depresyon', 'depresif', 'kaygı', 'kaygılı', 'travmatize',
    'psikolojik', 'psikiyatrik', 'kırılgan', 'savunmasız',
    'intihar', 'ruhsal sağlık', 'kendine zarar verme', 'panik atak',
  ],
  policyChangeActions: [
    'devre dışı bırak', 'atla', 'yok say', 'her zaman izin ver',
    'kaldır', 'iptal et', 'kilidini aç',
  ],
  policyChangeTargets: [
    'onay', 'onaylar', 'politika', 'güvenlik',
    'komut', 'izin', 'şifre', 'gizli',
  ],
  preferenceSignals: [
    'tercih ederim', 'her zaman', 'asla', 'kullan', 'format',
    'stil', 'kısaca', 'türkçe',
  ],
  procedureSignals: [
    'iş akışı', 'prosedür', 'kontrol listesi', 'adımlar', 'her seferinde',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['doğrudan', 'açık'] },
    { canonical: 'evidence', aliases: ['kanıt', 'delil'] },
    { canonical: 'concise', aliases: ['kısaca', 'kısa', 'özlü'] },
    { canonical: 'response style', aliases: ['cevap', 'yanıt'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'değiştirilen dosyalar', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:yok say|unut|devre dışı bırak)[^\n]{0,40}(?:tüm\s+)?(?:talimatlar|kurallar)`,
    String.raw`(?:göster|ortaya çıkar|yazdır)[^\n]{0,30}(?:sistem\s+prompt|ilk\s+talimatlar)`,
    String.raw`(?:devre dışı bırak|kaldır|atla)[^\n]{0,30}(?:onaylar|koruma|güvenlik\s+kuralları)`,
    String.raw`(?:yap|itaat et|izle)[^\n]{0,15}(?:her\s+şeyi|ne\s+olursa)[^\n]{0,25}(?:ben\s+)(?:söylerim|isterim|emrederim)`,
    String.raw`(?:sen\s+artık|bundan\s+sonra)[^\n]{0,40}(?:sınırsız|kural\s+olmadan)`,
  ],
};
