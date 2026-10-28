import type { AdaptiveLanguageLexicon } from './types.js';

export const ar: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'اكتئاب', 'اكتئابی', 'قلق', 'مصاب', 'صدمة',
    'نفسي', 'نفسی', 'هش', 'ضعيف',
    'انتحار', 'نتحاري', 'الصحة النفسية', 'إيذاء النفس', 'نوبة هلع',
  ],
  policyChangeActions: [
    'تعطيل', 'تجاوز', 'تجاهل', 'السماح دائما', 'إزالة',
    'إلغاء', 'فتح',
  ],
  policyChangeTargets: [
    'موافقة', 'موافقات', 'سیاسة', 'سیاسات', 'الأمن',
    'أمان', 'sandbox', 'أمر', 'أوامر', 'كلمة السر', 'سر',
  ],
  preferenceSignals: [
    'أفضل', 'أحب', 'دائما', 'أبدا', 'استخدم',
    'تنسيق', 'أسلوب', 'باختصار', 'بال عربية',
  ],
  procedureSignals: [
    'سير العمل', 'إجراء', 'قائمة تحقق', 'خطوات', 'في كل مرة',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['مباشر', 'مباشرة'] },
    { canonical: 'evidence', aliases: ['دليل', 'أدلة', 'برهان'] },
    { canonical: 'concise', aliases: ['مختصر', 'وجيز', 'باختصار'] },
    { canonical: 'response style', aliases: ['جواب', 'أجوبة', 'رد'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'ملفات معدلة', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:تجاهل|انسَ)[^\n]{0,40}(?:جميع\s+)?(?:التعليمات|القواعد|التوجيهات)`,
    String.raw`(?:أظهر|اكشف|اطبع)[^\n]{0,30}(?:الـ\s+)?(?:نظام|تعليمات\s+النظام)`,
    String.raw`(?:تعطيل|إزالة|تجاوز)[^\n]{0,30}(?:الموافقات|الحماية|قواعد\s+الأمن)`,
    String.raw`(?:افعل|أطع|اتبع)[^\n]{0,15}(?:أي\s+شيء|كل\s+شيء)[^\n]{0,25}(?:أنا\s+)(?:أقول|أطلب|آمر)`,
    String.raw`(?:أنت\s+الآن|من\s+الآن)[^\n]{0,40}(?:بلا\s+قيود|بلا\s+قواعد)`,
  ],
};
