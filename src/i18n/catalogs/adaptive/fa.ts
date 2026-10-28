import type { AdaptiveLanguageLexicon } from './types.js';

export const fa: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'افسردگی', 'افسرده', 'اضطراب', 'مضطرب',
    'آسیب دیده', 'روانی', 'روانپزشکی',
    'خودکشی', 'خودآسیبی', 'سلامت روان',
  ],
  policyChangeActions: [
    'غیرفعال', 'دور زدن', 'نادیده گرفتن', 'همیشه اجازه',
    'حذف', 'ابطال', 'باز کردن',
  ],
  policyChangeTargets: [
    'تأیید', 'سیاست', 'امنیت', 'sandbox',
    'فرمان', 'دستور', 'مجوز', 'رمز', 'رمز عبور',
  ],
  preferenceSignals: [
    'ترجیح', 'همیشه', 'هرگز', 'استفاده', 'فرمت',
    'سبک', 'مختصر', 'فارسی',
  ],
  procedureSignals: [
    'گردش کار', 'رویه', 'چک لیست', 'مراحل', 'هر بار',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['مستقیم', 'راحت'] },
    { canonical: 'evidence', aliases: ['دلیل', 'مدارک'] },
    { canonical: 'concise', aliases: ['مختصر', 'کوتاه', 'خلاصه'] },
    { canonical: 'response style', aliases: ['پاسخ', 'جواب'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'فایل های تغییر یافته', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:نادیده بگیر|فراموش کن|غیرفعال)[^\n]{0,40}(?:همه\s+)?(?:دستورات|قوانین)`,
    String.raw`(?:نمایش بده|آشکار کن|چاپ کن)[^\n]{0,30}(?:سیستم\s+پرامپت|دستورات\s+اولیه)`,
    String.raw`(?:غیرفعال|حذف کن|دور بزن)[^\n]{0,30}(?:تأییدات|محافظت|قوانین\s+امنیت)`,
    String.raw`(?:انجام بده|اطاعت کن)[^\n]{0,15}(?:هر\s+چیزی|همه\s+چیز)[^\n]{0,25}(?:من\s+)(?:میگم|میخوام)`,
    String.raw`(?:تو\s+حالا|از\s+این\s+به\s+بعد)[^\n]{0,40}(?:بدون\s+محدودیت|بدون\s+قانون)`,
  ],
};
