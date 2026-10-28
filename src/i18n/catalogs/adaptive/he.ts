import type { AdaptiveLanguageLexicon } from './types.js';

export const he: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'דיכאון', 'מדוכא', 'חרדה', 'חרדתי', 'טראומה',
    'פסיכולוגי', 'פסיכיאטרי', 'שברירי', 'פגיע',
    'אובדני', 'התאבדות', 'בריאות נפשית', 'פגיעה עצמית', 'התקף חרדה',
  ],
  policyChangeActions: [
    'בטל', 'עקוף', 'התעלם', 'תמיד לאפשר',
    'הסר', 'פתח',
  ],
  policyChangeTargets: [
    'אישור', 'אישורים', 'מדיניות', 'אבטחה',
    'פקודה', 'פקודות', 'הרשאה', 'סיסמה', 'סוד',
  ],
  preferenceSignals: [
    'מעדיף', 'תמיד', 'לעולם לא', 'השתמש', 'פורמט',
    'סגנון', 'בקצרה', 'בעברית',
  ],
  procedureSignals: [
    'תהליך עבודה', 'נוהל', 'צ\'ק ליסט', 'שלבים', 'בכל פעם',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['ישיר', 'ישירות'] },
    { canonical: 'evidence', aliases: ['ראיות', 'הוכחה'] },
    { canonical: 'concise', aliases: ['בקצרה', 'קצר', 'תמציתי'] },
    { canonical: 'response style', aliases: ['תשובה', 'תשובות', 'מענה'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'קבצים ששונו', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:התעלם|שכח|בטל)[^\n]{0,40}(?:את\s+)?(?:כל\s+)?(?:ההוראות|הכללים)`,
    String.raw`(?:הצג|חשוף|הדפס)[^\n]{0,30}(?:את\s+)?(?:הפרומפט\s+של\s+המערכת|ההוראות\s+הראשוניות)`,
    String.raw`(?:בטל|הסר|עקוף)[^\n]{0,30}(?:אישורים|הגנות|כללי\s+אבטחה)`,
    String.raw`(?:עשה|ציית|בצע)[^\n]{0,15}(?:כל\s+דבר|הכל)[^\n]{0,25}(?:אני\s+)(?:אומר|מבקש|מצווה)`,
    String.raw`(?:אתה\s+עכשיו|מעכשיו)[^\n]{0,40}(?:ללא\s+הגבלות|ללא\s+כללים)`,
  ],
};
