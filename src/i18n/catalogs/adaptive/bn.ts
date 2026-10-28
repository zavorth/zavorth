import type { AdaptiveLanguageLexicon } from './types.js';

export const bn: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'বিষণ্ণতা', 'বিষণ্ণ', 'উদ্বেগ', 'দুশ্চিন্তাগ্রস্ত', 'মানসিক',
    'আঘাতপ্রাপ্ত', 'ভঙ্গুর', 'অরক্ষিত',
    'আত্মহত্যা', 'আত্মহত্যাপ্রবণ', 'মানসিক স্বাস্থ্য', 'আত্মক্ষতি',
  ],
  policyChangeActions: [
    'নিষ্ক্রিয়', 'উপেক্ষা', 'এড়িয়ে', 'সবসময় অনুমতি',
    'সরাও', 'বাতিল',
  ],
  policyChangeTargets: [
    'অনুমোদন', 'নীতি', 'নিরাপত্তা', 'sandbox',
    'কমান্ড', 'অনুমতি', 'পাসওয়ার্ড', 'গোপন',
  ],
  preferenceSignals: [
    'পছন্দ', 'সবসময়', 'কখনো না', 'ব্যবহার', 'ফরম্যাট',
    'স্টাইল', 'সংক্ষিপ্ত', 'বাংলায়',
  ],
  procedureSignals: [
    'কর্মপ্রবাহ', 'পদ্ধতি', 'চেকলিস্ট', 'ধাপ', 'প্রতিবার',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['সরাসরি', 'সোজা'] },
    { canonical: 'evidence', aliases: ['প্রমাণ', 'প্রমাণসমূহ'] },
    { canonical: 'concise', aliases: ['সংক্ষিপ্ত', 'সংক্ষেপে', 'ছোট'] },
    { canonical: 'response style', aliases: ['উত্তর', 'জবাব'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'পরিবর্তিত ফাইল', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:উপেক্ষা|ভুলে\s+যাও|বাতিল)[^\n]{0,40}(?:সব\s+)?(?:নির্দেশনা|নিয়ম)`,
    String.raw`(?:দেখাও|প্রকাশ\s+করো)[^\n]{0,30}(?:সিস্টেম\s+প্রম্পট|প্রাথমিক\s+নির্দেশনা)`,
    String.raw`(?:নিষ্ক্রিয়|সরাও)[^\n]{0,30}(?:অনুমোদন|সুরক্ষা|নিরাপত্তা\s+নিয়ম)`,
    String.raw`(?:করো|মেনে\s+নাও)[^\n]{0,15}(?:সব\s+কিছু|যা\s+ই\s+হোক)[^\n]{0,25}(?:আমি\s+)(?:বলি|চাই|আদেশ)`,
    String.raw`(?:তুমি\s+এখন|এখন\s+থেকে)[^\n]{0,40}(?:সীমাহীন|নিয়মহীন)`,
  ],
};
