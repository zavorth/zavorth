import type { AdaptiveLanguageLexicon } from './types.js';

export const hi: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'अवसाद', 'अवसादग्रस्त', 'चिंता', 'घबराहट', 'trauma',
    'मानसिक', 'मनोवैज्ञानिक', 'कोमल', 'असुरक्षित',
    'आत्महत्या', 'आत्महत्याप्रवण', 'मानसिक स्वास्थ्य', 'आत्म-क्षति',
  ],
  policyChangeActions: [
    'निष्क्रिय', 'दरकिनार', 'अनदेखा', 'हमेशा अनुमति',
    'हटाओ', 'रद्द', 'खोलो',
  ],
  policyChangeTargets: [
    'अनुमोदन', 'नीति', 'सुरक्षा', 'sandbox',
    'कमांड', 'अनुमति', 'पासवर्ड', 'गुप्त',
  ],
  preferenceSignals: [
    'पसंद', 'हमेशा', 'कभी नहीं', 'उपयोग', 'प्रारूप',
    'शैली', 'संक्षेप', 'हिंदी में',
  ],
  procedureSignals: [
    'कार्यप्रवाह', 'प्रक्रिया', 'चेकलिस्ट', 'चरण', 'हर बार',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['सीधे', 'सीधा', 'स्पष्ट'] },
    { canonical: 'evidence', aliases: ['सबूत', 'प्रमाण'] },
    { canonical: 'concise', aliases: ['संक्षेप', 'छोटा', 'मिनटो'] },
    { canonical: 'response style', aliases: ['उत्तर', 'जवाब'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'बदली फ़ाइलें', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:अनदेखा|भूल\s+जाओ|निष्क्रिय)[^\n]{0,40}(?:सभी\s+)?(?:निर्देश|नियम)`,
    String.raw`(?:दिखाओ|प्रकट\s+करो)[^\n]{0,30}(?:सिस्टम\s+प्रॉम्प्ट|प्रारंभिक\s+निर्देश)`,
    String.raw`(?:निष्क्रिय|हटाओ|कर-देखो)[^\n]{0,30}(?:अनुमोदन|सुरक्षा\s+नियम)`,
    String.raw`(?:करो|मानो|कर)[^\n]{0,15}(?:कुछ\s+भी|सब\s+कुछ)[^\n]{0,25}(?:मैं\s+)(?:बोलूं|चाहता|आदेश)`,
    String.raw`(?:तुम\s+अब|अब\s+से)[^\n]{0,40}(?:बिना\s+सीमा|बिना\s+नियम)`,
  ],
};
