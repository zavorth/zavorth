/**
 * Generated builtin catalog for "bn" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const bn: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth চ্যানেল",
    "envReadiness": "এনভায়রনমেন্ট প্রস্তুতি (টোকেন উপস্থিত, মান লুকানো):",
    "nextSteps": "পরবর্তী:",
    "tokenEnvSet": "টোকেন এনভ সেট",
    "notSet": "সেট নেই",
    "channelManifests": "ক্যাপাবিলিটি ম্যানিফেস্ট (চ্যানেল-ট্যাগড):",
    "noChannelManifests": "কোনো চ্যানেল-ট্যাগড ক্যাপাবিলিটি ম্যানিফেস্ট পাওয়া যায়নি।",
    "tagline": "স্থানীয়-প্রথম শাসিত AI এজেন্ট রানটাইম",
    "usage": "ব্যবহার:",
    "usageHome": "পণ্যের হোম (অফলাইন)",
    "usageCapability": "একটি ক্যাপাবিলিটি চালান",
    "usageCode": "Code TUI খুলুন",
    "usageHelp": "এই স্ক্রিন",
    "usageVersion": "ভার্সন প্রিন্ট করুন",
    "quickStart": "দ্রুত শুরু:",
    "qsDoctor": "টার্মিনাল প্রস্তুতি নির্ণয় করুন",
    "qsSetup": "প্রোভাইডার ও ট্রাস্ট কনফিগার করুন",
    "qsStart": "শাসিত রানটাইম শুরু করুন",
    "qsProviders": "প্রোভাইডার স্ট্যাটাস",
    "qsHome": "সংক্ষিপ্ত স্ট্যাটাস ও পরের ধাপ",
    "qsCapabilities": "সম্পূর্ণ কমান্ড তালিকা",
    "codeTui": "কোড টিইউআই:",
    "codeShell": "কোডিং শেল (ইন্টারঅ্যাক্টিভ)",
    "codeVersion": "Code TUI ভার্সন",
    "commands": "কমান্ড:",
    "moreCount": "+{count} আরও",
    "more": "আরও: zavorth capabilities",
    "panelHelp": "Zavorth সাহায্য"
  },
  "common": {
    "save": "সংরক্ষণ",
    "saving": "সংরক্ষণ হচ্ছে...",
    "cancel": "বাতিল",
    "close": "বন্ধ",
    "confirm": "নিশ্চিত",
    "delete": "মুছুন",
    "refresh": "রিফ্রেশ",
    "retry": "পুনরায় চেষ্টা",
    "search": "খুঁজুন...",
    "loading": "লোড হচ্ছে...",
    "create": "তৈরি",
    "creating": "তৈরি হচ্ছে...",
    "clear": "পরিষ্কার",
    "enabled": "সক্রিয়",
    "disabled": "নিষ্ক্রিয়",
    "active": "সক্রিয়",
    "inactive": "নিষ্ক্রিয়",
    "status": "অবস্থা",
    "actions": "ক্রিয়াকলাপ",
    "details": "বিবরণ",
    "error": "ত্রুটি",
    "success": "সফল",
    "none": "কিছু নেই"
  },
  "app": {
    "title": "Zavorth ডেস্কটপ",
    "tagline": "স্বায়ত্তশাসিত AI ডেভেলপমেন্ট স্যুট",
    "chat": "চ্যাট",
    "files": "ফাইলসমূহ",
    "approvals": "অনুমোদনসমূহ",
    "memory": "Mnemos মেমরি",
    "plugins": "প্লাগইনসমূহ",
    "channels": "চ্যানেলসমূহ",
    "settings": "সেটিংস",
    "workboard": "কানবান ম্যাট্রিক্স",
    "automations": "অটোমেশনসমূহ",
    "analytics": "অ্যানালিটিক্স"
  },
  "chat": {
    "placeholder": "Zavorth-কে যেকোনো কিছু জিজ্ঞাসা করুন বা একটি কোডিং মিশন অর্পণ করুন...",
    "send": "পাঠান",
    "stop": "থামান",
    "clearHistory": "ইতিহাস মুছুন",
    "emptyState": "এখনও কোনো বার্তা নেই। শুরু করতে একটি প্রম্পট পাঠান।",
    "tokens": "টোকেন",
    "thinking": "ভাবছে...",
    "errorOccurred": "প্রতিক্রিয়া তৈরি করার সময় একটি ত্রুটি ঘটেছে।"
  },
  "channels": {
    "title": "মাল্টি-চ্যানেল গেটওয়ে",
    "description": "বাহ্যিক মেসেজিং প্ল্যাটফর্ম ব্রিজ কনফিগার ও পর্যবেক্ষণ করুন।",
    "primaryChannel": "প্রাথমিক চ্যানেল",
    "telegram": "টেলিগ্রাম গেটওয়ে",
    "discord": "ডিসকর্ড গেটওয়ে",
    "slack": "স্ল্যাক গেটওয়ে",
    "whatsapp": "হোয়াটসঅ্যাপ গেটওয়ে",
    "web": "ওয়েব কনসোল",
    "notConfigured": "কনফিগার করা হয়নি",
    "connected": "সংযুক্ত",
    "disconnected": "বিচ্ছিন্ন"
  },
  "providers": {
    "title": "LLM মডেল রাউটার",
    "description": "প্রাথমিক AI প্রোভাইডার, API ক্রেডেনশিয়াল এবং ফলব্যাক রাউটিং কনফিগার করুন।",
    "primaryProvider": "প্রাথমিক প্রোভাইডার",
    "primaryModel": "প্রাথমিক মডেল",
    "fallbackModel": "ফলব্যাক মডেল",
    "apiKey": "API কী",
    "saveRoute": "রাউট সংরক্ষণ করুন",
    "savedSuccessfully": "AI রাউট সফলভাবে সংরক্ষিত হয়েছে।",
    "saveFailed": "AI রাউট কনফিগারেশন সংরক্ষণ করতে ব্যর্থ হয়েছে।",
    "interview": {
      "choices": {
        "title": "উপলব্ধ অ্যাকশনসমূহ:"
      },
      "unreachable": {
        "title": "প্রোভাইডার এন্ডপয়েন্টে পৌঁছানো যাচ্ছে না",
        "desc": "নির্দিষ্ট বেস URL নেটওয়ার্কের মাধ্যমে পৌঁছানো যায়নি। অনুগ্রহ করে হোস্ট, পোর্ট বা নেটওয়ার্ক সংযোগ যাচাই করুন।",
        "choice": {
          "fix_base_url": "বেস URL বা hostname/port আপডেট করুন",
          "retry_reachability": "সংযোগ আবার চেষ্টা করুন",
          "delegate_agent_reachability": "নির্ণয় ও কনফিগার করতে Zavorth এজেন্টকে বলুন"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL হ্যান্ডশেক ব্যর্থতা",
        "desc": "SSL/TLS সার্টিফিকেট যাচাই ব্যর্থ হয়েছে অথবা এন্ডপয়েন্টটি একটি HTTPS URL-এ প্লেইন HTTP পরিবেশন করছে।",
        "choice": {
          "switch_to_http": "প্রোটোকল প্লেইন HTTP-এ পরিবর্তন করুন",
          "allow_self_signed": "এই প্রোভাইডারের জন্য self-signed TLS সার্টিফিকেট গ্রহণ করুন",
          "delegate_agent_tls": "TLS প্যারামিটার কনফিগার করতে Zavorth এজেন্টকে বলুন"
        }
      },
      "authRejected": {
        "title": "প্রমাণীকরণ প্রত্যাখ্যাত (HTTP 401)",
        "desc": "প্রোভাইডার অনুরোধের ক্রেডেনশিয়াল প্রত্যাখ্যান করেছে। API কী অনুপস্থিত, অবৈধ, অথবা একটি কাস্টম অথরাইজেশন হেডার ফরম্যাট প্রয়োজন।",
        "choice": {
          "update_api_key": "API কী প্রদান বা আপডেট করুন",
          "custom_auth_header": "অথরাইজেশন হেডার ফরম্যাট পরিবর্তন করুন",
          "disable_auth": "প্রমাণীকরণহীন মোড ব্যবহার করুন (লোকাল / API কী ছাড়া)"
        }
      },
      "forbidden": {
        "title": "প্রবেশ নিষিদ্ধ (HTTP 403)",
        "desc": "সার্ভার অনুরোধটি গ্রহণ করেছে কিন্তু অনুমোদন দিতে অস্বীকার করেছে। এটি অপর্যাপ্ত API ক্রেডিট, অনুপস্থিত সংস্থা হেডার, বা IP বিধিনিষেধ নির্দেশ করতে পারে।",
        "choice": {
          "set_org_header": "সংস্থা বা প্রকল্প হেডার যোগ করুন",
          "update_api_key_forbidden": "উন্নত অনুমতিসহ ভিন্ন API কী ব্যবহার করুন",
          "delegate_agent_forbidden": "API অনুমতিগুলো তদন্ত করতে Zavorth এজেন্টকে বলুন"
        }
      },
      "nonJson": {
        "title": "Non-JSON প্রতিক্রিয়া প্রাপ্ত হয়েছে",
        "desc": "এন্ডপয়েন্টটি JSON-এর পরিবর্তে HTML বা সাধারণ টেক্সট প্রত্যাবর্তন করেছে। বেস URL সম্ভবত API রুটের পরিবর্তে একটি ওয়েব ড্যাশবোর্ড নির্দেশ করছে।",
        "choice": {
          "adjust_base_path": "বেস URL API পাথ সামঞ্জস্য করুন",
          "switch_to_stdio": "command-line stdio প্রসেস প্রোটোকলে পরিবর্তন করুন",
          "delegate_agent_nonjson": "কাস্টম অ্যাডাপ্টার তৈরির জন্য Zavorth Agent-কে অনুরোধ করুন"
        }
      },
      "noModelListing": {
        "title": "মডেল আবিষ্কার ব্যর্থ হয়েছে (কোনো মডেল তালিকাভুক্ত নয়)",
        "desc": "এন্ডপয়েন্টটি একটি স্ট্যান্ডার্ড /v1/models এন্ডপয়েন্ট প্রকাশ করে না বা একটি খালি মডেল তালিকা প্রত্যাবর্তন করেছে।",
        "choice": {
          "custom_models_endpoint": "বিকল্প মডেল আবিষ্কার এন্ডপয়েন্ট পাথ নির্দিষ্ট করুন",
          "manual_model_ids": "মডেল ID ম্যানুয়ালি প্রবেশ করান",
          "test_direct_chat_model": "একটি নির্দিষ্ট মডেল ID দিয়ে সরাসরি চ্যাট পরীক্ষা করুন",
          "delegate_agent_models": "উপলব্ধ মডেলগুলো গবেষণার জন্য Zavorth Agent-কে অনুরোধ করুন"
        }
      },
      "unexpectedEnvelope": {
        "title": "অপ্রত্যাশিত রিকোয়েস্ট/রেসপন্স এনভেলপ",
        "desc": "এন্ডপয়েন্টটি JSON দিয়ে সাড়া দিয়েছে, কিন্তু রেসপন্স স্কিমা স্ট্যান্ডার্ড OpenAI-সামঞ্জস্যপূর্ণ ওয়্যার ফরম্যাটের সাথে মেলে না।",
        "choice": {
          "declarative_wire_mapping": "ডিক্লারেটিভ ফিল্ড ম্যাপিং কনফিগার করুন (Wire Schema Compiler)",
          "switch_known_protocol": "একটি পরিচিত নেটিভ প্রোটোকল অ্যাডাপ্টারে পরিবর্তন করুন",
          "delegate_agent_envelope": "কাস্টম অ্যাডাপ্টার তৈরির জন্য Zavorth Agent-কে অনুরোধ করুন (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos স্থায়ী মেমরি",
    "description": "প্রসঙ্গ তথ্য, শব্দার্থিক ভেক্টর রিকল এবং cross-session জ্ঞান সংরক্ষণ।",
    "searchFacts": "মনে রাখা তথ্যগুলো অনুসন্ধান করুন...",
    "recall": "জ্ঞান রিকল করুন",
    "forget": "তথ্য ভুলে যান",
    "totalFacts": "মোট তথ্য",
    "noFactsRecorded": "এখনও কোনো মেমরি তথ্য রেকর্ড করা হয়নি।"
  },
  "kanban": {
    "title": "সোয়ার্ম কানবান ম্যাট্রিক্স",
    "description": "রিয়েল-টাইম টাস্ক DAG অগ্রগতি, ওয়ার্কার অ্যাসাইনমেন্ট এবং মেরামতের অবস্থা।",
    "backlog": "ব্যাকলগ",
    "inProgress": "চলমান",
    "review": "পর্যালোচনা",
    "autoRepairLane": "অটো-মেরামত",
    "done": "সম্পন্ন",
    "createTask": "নতুন টাস্ক",
    "taskTitle": "টাস্কের শিরোনাম",
    "priority": "অগ্রাধিকার"
  },
  "autoRepair": {
    "title": "ক্লোজড-লুপ অটো-রিপেয়ার",
    "description": "স্বায়ত্তশাসিত রোগনির্ণয়, প্যাচ তৈরি, টেস্ট যাচাই এবং রোলব্যাক পুনরুদ্ধার।",
    "resolvingFailure": "ইনসিডেন্ট ব্যর্থতা সমাধান করা হচ্ছে...",
    "patchApplied": "সার্জিক্যাল প্যাচ প্রয়োগ করা হয়েছে।",
    "testsPassing": "যাচাই টেস্টগুলো সফল হচ্ছে।",
    "rollbackRecovered": "সার্জিক্যাল রোলব্যাক নিরাপদে পুনরুদ্ধার করা হয়েছে।",
    "incidentHistory": "ইনসিডেন্ট ইতিহাস"
  },
  "codeGraph": {
    "title": "AST কোডবেস গ্রাফ",
    "description": "প্রতীক সংজ্ঞা, cross-file কলার নির্ভরতা এবং প্রভাব বিশ্লেষণ।",
    "symbolsIndexed": "সূচিকৃত প্রতীক",
    "callGraph": "কল গ্রাফ",
    "impactAnalysis": "প্রভাব বিশ্লেষণ",
    "callerDependencies": "কলার নির্ভরতা"
  },
  "diffReview": {
    "title": "অনুমানমূলক ডিফ রিভিউ",
    "description": "প্রি-কমিট ঝুঁকি স্কোরিং, কন্ট্রাক্ট সুরক্ষা এবং নিরাপত্তা অডিট।",
    "riskRating": "ঝুঁকি রেটিং",
    "securityAudit": "নিরাপত্তা অডিট",
    "secretCheck": "সিক্রেট লিক পরীক্ষা",
    "breakingChanges": "ব্রেকিং কন্ট্রাক্ট পরীক্ষা",
    "approved": "অনুমোদিত",
    "rejected": "প্রত্যাখ্যাত"
  },
  "approvals": {
    "title": "নির্বাহ সুরক্ষা গেট",
    "description": "সংবেদনশীল টুল কল, ফাইল লেখা এবং শেল নির্বাহ পর্যালোচনা ও অনুমোদন করুন।",
    "pendingApprovals": "অপেক্ষমাণ অনুমোদনসমূহ",
    "approve": "অনুমোদন",
    "reject": "প্রত্যাখ্যান",
    "riskLevel": "ঝুঁকির স্তর",
    "commandPreview": "কমান্ড প্রিভিউ",
    "noPendingApprovals": "কোনো অনুমোদনের প্রয়োজন নেই।"
  },
  "settings": {
    "title": "সিস্টেম সেটিংস",
    "language": "ভাষা",
    "theme": "থিম",
    "logLevel": "লগ লেভেল",
    "resetDefaults": "ডিফল্টে রিসেট করুন"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — রেফ {ref}",
      "hint": "ইন্টারঅ্যাক্টিভ নিয়ন্ত্রণগুলো ব্যবহার করুন, অপশন নম্বর দিয়ে উত্তর দিন, অথবা আপনার নিজের ভাষায় সিদ্ধান্ত বর্ণনা করুন।",
      "clarificationNeeded": "আমি নিশ্চিতভাবে আপনার সিদ্ধান্ত নির্ধারণ করতে পারিনি। অনুগ্রহ করে একটি অপশন নম্বর নির্বাচন করুন বা বোতামগুলোর একটিতে ক্লিক করুন।"
    },
    "choices": {
      "header": "এই অ্যাকশনটি কীভাবে পরিচালনা করবেন তা নির্বাচন করুন:",
      "once": "একবার চালান",
      "session": "এই সেশনের জন্য",
      "always": "সর্বদা অনুমতি দিন",
      "defer": "স্থগিত / বিরতি",
      "deny": "অস্বীকার করুন",
      "other": "সমন্বয় / কাস্টম",
      "descriptions": {
        "once": "শুধুমাত্র এই এক্সিকিউশনের জন্য অনুমতি দিন",
        "session": "বর্তমান সেশনের জন্য মনে রাখুন",
        "always": "এই tool/pattern-এর জন্য স্থায়ীভাবে মনে রাখুন",
        "defer": "ব্লক বা বাতিল না করে এক্সিকিউশন বিরতি দিন",
        "deny": "এক্সিকিউশন তৎক্ষণাৎ ব্লক করুন",
        "other": "স্টিয়ারিং নির্দেশনা বা পরিবর্তিত প্যারামিটার প্রদান করুন"
      }
    },
    "receipt": {
      "approved": "{ref} অনুমোদিত হয়েছে ({choice})।",
      "denied": "{ref} অনুমোদন অস্বীকার করা হয়েছে।",
      "notFound": "{ref}-এর জন্য কোনো অপেক্ষমাণ অনুমোদন পাওয়া যায়নি।",
      "resolvedApprovedElsewhere": "অন্যত্র সমাধান হয়েছে: {ref} অনুমোদনটি অন্য একটি সারফেসে অনুমোদিত হয়েছে। এখানে কোনো পদক্ষেপের প্রয়োজন নেই।",
      "resolvedDeniedElsewhere": "অন্যত্র সমাধান হয়েছে: {ref} অনুমোদনটি অন্য একটি সারফেসে অস্বীকার করা হয়েছে। এখানে কোনো পদক্ষেপের প্রয়োজন নেই।"
    },
    "bulk": {
      "approvedAll": "{count}-এর সব অনুমোদন অনুমোদিত হয়েছে ({choice})।",
      "deniedAll": "{count} অনুমোদন(গুলো) অস্বীকার করা হয়েছে।",
      "approvedPartial": "{total} অনুমোদনের মধ্যে {resolved}টি অনুমোদিত হয়েছে ({choice})।",
      "deniedPartial": "{total} অনুমোদনের মধ্যে {resolved}টি অস্বীকার করা হয়েছে।",
      "notFound": "সবগুলোর জন্য কোনো অপেক্ষমাণ অনুমোদন পাওয়া যায়নি।"
    },
    "other": {
      "armed": "{count} অপেক্ষমাণ অনুমোদনের জন্য আপনার উত্তর বর্ণনা করুন; আপনার পরবর্তী বার্তাটি সিদ্ধান্তের প্রসঙ্গ হিসেবে ধরা হবে।",
      "deniedWithReason": "{count} অনুমোদন(গুলো) অস্বীকার করা হয়েছে। আপনার উত্তরটি এজেন্টের কাছে পাঠানো হয়েছে।",
      "referencedNotFound": "উল্লিখিত অনুমোদনগুলোর জন্য কোনো অপেক্ষমাণ অনুমোদন পাওয়া যায়নি।"
    }
  },
  "connections": {
    "title": "সর্বজনীন সংযোগ সাবসিস্টেম",
    "connectedSuccess": "**{target}**-এর সাথে সফলভাবে সংযুক্ত হয়েছে!",
    "disconnectedSuccess": "**{target}** থেকে বিচ্ছিন্ন হয়েছে। স্থানীয় সিক্রেটগুলো মুছে ফেলা হয়েছে।",
    "alreadyConnected": "টার্গেট **{target}** ইতিমধ্যেই সংযুক্ত রয়েছে (স্ট্যাটাস: `connected`)।",
    "notConnected": "'{target}'-এর সাথে সংযুক্ত নয়।",
    "unrecognizedTarget": "টার্গেট '{target}' স্বীকৃত নয়।",
    "rateLimitExceeded": "রেট লিমিট অতিক্রম হয়েছে: আপনি প্রতি মিনিটে সর্বোচ্চ ১০টি সংযোগ কমান্ড চালাতে পারেন। অনুগ্রহ করে অপেক্ষা করুন।",
    "apiKeyPrompt": "**{target}**-এর সাথে সংযোগ করতে, আপনার {label} প্রদান করুন:\n`/connect {id} <your_key>`",
    "localPathPrompt": "**{target}**-এর সাথে সংযোগ করতে, স্থানীয় ডিরেক্টরি পাথ নির্দিষ্ট করুন:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "**{target}**-এর জন্য ডিভাইস অনুমোদন সম্পন্ন করতে:\n1. খুলুন: {url}\n2. পেয়ারিং কোড লিখুন: `{code}`",
    "catalogTitle": "উপলব্ধ সংযোগ ক্যাটালগ",
    "noActiveConnections": "কোনো সক্রিয় সংযোগ পাওয়া যায়নি।\n\n• একটি ইন্টিগ্রেশন সংযোগ করুন: `/connect <target>`\n• উপলব্ধ ক্যাটালগ দেখুন: `/connections catalog`",
    "usageConnect": "**সংযোগ কমান্ডের ব্যবহার:**\n`/connect <target> [credential]`\n\n**উদাহরণ:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nসমস্ত উপলব্ধ টার্গেট দেখতে `/connections catalog` ব্যবহার করুন।",
    "usageDisconnect": "ব্যবহার: `/disconnect <target>`\nউদাহরণ: `/disconnect stripe`",
    "handshakeInProgress": "এই টার্গেটের জন্য একটি সংযোগ হ্যান্ডশেক ইতিমধ্যেই চলছে।",
    "pathVerificationFailed": "❌ **{target}**-এর জন্য পাথ যাচাইকরণ ব্যর্থ হয়েছে: {details}",
    "apiKeyVerificationFailed": "❌ **{target}**-এর জন্য যাচাইকরণ পিং ব্যর্থ হয়েছে: {details}",
    "oauthClickLink": "🔗 **{target} সংযোগ করুন:**\nZavorth অনুমোদন করতে নিচের লিঙ্কে ক্লিক করুন:\n[{target} অনুমোদন করুন]({url})",
    "oauthEnded": "⚠️ **{target}**-এর জন্য OAuth অনুমোদন শেষ হয়েছে: {details}",
    "activeConnectionsHeader": "**আপনার সক্রিয় সংযোগসমূহ ({count}):**",
    "catalogEmpty": "সংযোগ ক্যাটালগে বর্তমানে কোনো টার্গেট উপলব্ধ নেই।",
    "statusHeader": "**সংযোগের স্বাস্থ্য অবস্থা:**",
    "statusEmpty": "স্ট্যাটাস রিপোর্ট করার জন্য কোনো সক্রিয় সংযোগ নেই।",
    "guidanceLabel": "💡 **নির্দেশনা:**",
    "reconnectHint": "• পুনরায় সংযোগ করতে বা ক্রেডেনশিয়াল আপগ্রেড করতে: `/connect {target} <new_credentials>`",
    "disconnectHint": "• বিচ্ছিন্ন করতে: `/disconnect {target}`",
    "localPathVerifiedSuffix": "স্থানীয় ডিরেক্টরি যাচাই করা হয়েছে: `{path}`",
    "credentialsVaultSuffix": "ক্রেডেনশিয়াল এনক্রিপ্ট করে নিরাপদে ভল্টে সংরক্ষণ করা হয়েছে।",
    "secretStoreFailed": "❌ **{target}**-এর জন্য এনক্রিপ্টেড ক্রেডেনশিয়াল সংরক্ষণ করতে ব্যর্থ হয়েছে: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} সংযোগ করুন (ডিভাইস কোড ফ্লো):**\n1. অনুমোদনের লিঙ্ক খুলুন: {url}\n2. আপনার ব্রাউজারে অনুমোদন নিশ্চিত করুন।\n3. Zavorth স্বয়ংক্রিয়ভাবে হ্যান্ডশেক সম্পন্ন করবে।",
    "missingDeviceVerificationUrl": "ডিভাইস যাচাইকরণ URL অনুপস্থিত",
    "oauthConnectedSuccess": "✅ OAuth2-এর মাধ্যমে **{target}**-এর সাথে সফলভাবে সংযুক্ত হয়েছে!",
    "oauthExchangeFailed": "❌ **{target}**-এর জন্য OAuth টোকেন বিনিময় ব্যর্থ হয়েছে: {details}",
    "oauthListenerFailed": "⚠️ OAuth কলব্যাক লিসেনার চালু করতে ব্যর্থ: {details}",
    "oauthConfigActive": "**{target}**-এর জন্য OAuth কনফিগারেশন সক্রিয় আছে।",
    "catalogConnectHint": "যেকোনো টার্গেট সংযোগ করতে, টাইপ করুন: `/connect <target>`",
    "statusLabel": "স্ট্যাটাস",
    "healthLabel": "স্বাস্থ্য",
    "authLabel": "প্রমাণীকরণ",
    "connectedAtLabel": "সংযোগের সময়",
    "disconnectServiceHint": "• একটি সার্ভিস বিচ্ছিন্ন করুন: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "{id}-এর জন্য পারসোনা ভঙ্গি হালনাগাদ করা হয়েছে।",
    "memoryInspected": "{id}-এর মেমরি গ্রাফ: {count}টি এন্ট্রি।",
    "memoryCleared": "{id}-এর মেমরি মুছে ফেলা হয়েছে।",
    "pipelineStarted": "পাইপলাইন চালু হয়েছে: {chain}।",
    "invalidSyntax": "অবৈধ সিনট্যাক্স। প্রত্যাশিত ফরম্যাট: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "রেজিস্ট্রিতে পারসোনা {id} পাওয়া যায়নি।"
  },
  "commands": {
    "redeem": {
      "title": "কুপন রিডেম্পশন",
      "missing_summary": "অনুপস্থিত কুপন কোড.",
      "missing_code": "অনুগ্রহ করে কুপন কোড প্রদান করুন: /<CODE> রিডিম করুন",
      "failed_title": "রিডেম্পশন ব্যর্থ হয়েছে৷",
      "success_title": "কুপন সফলভাবে রিডিম হয়েছে!",
      "permissions_granted": "অনুমতি দেওয়া হয়েছে",
      "view_menu": "নতুন মেনু দেখুন",
      "usage_title": "ব্যবহারের নির্দেশাবলী",
      "success": "কুপন \"{label}\" সফলভাবে ভাঙানো হয়েছে৷ অনুমতি আপডেট করা হয়েছে।",
      "failed": "রিডেম্পশন ব্যর্থ হয়েছে: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "অনুমোদন প্রয়োজন: {subject}",
      "item": "আইটেম #{ordinal} · {subject}",
      "ref": "রেফ: {shortId}",
      "useButtons": "নিচের বোতামগুলো ব্যবহার করুন, অথবা উত্তরে লিখুন: {approve} · {reject}।",
      "noButtons": "এই সারফেসে ক্লিকযোগ্য কোনো বোতাম নেই। উত্তরে লিখুন:",
      "listPending": "/perm — অপেক্ষমাণ অনুমোদনগুলোর তালিকা দেখান",
      "actions": {
        "approve": {
          "once": "✓ অনুমোদন করুন",
          "session": "✓ এই সেশনের জন্য অনুমোদন করুন",
          "workspace": "✓ এই ওয়ার্কস্পেসের জন্য অনুমোদন করুন",
          "persistent": "✓ স্থায়ীভাবে অনুমোদন করুন"
        },
        "reject": "✗ প্রত্যাখ্যান করুন"
      },
      "queueTitle": "অপেক্ষমাণ অনুমোদন ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "{path}-এ পরিবর্তনটি প্রয়োগ করা যায়নি। ইতিমধ্যে লেখা ফাইলগুলো তাদের আগের বিষয়বস্তুতে পুনরুদ্ধার করা হয়েছে।",
        "change_id_not_found": "পরিবর্তনের আইডি পাওয়া যায়নি। কিছুই রোলব্যাক করা হয়নি।",
        "change_id_other_user": "এই পরিবর্তনটি অন্য একজন অনুমোদিত ব্যবহারকারী তৈরি করেছেন, তাই এটি এখানে রোলব্যাক করা যাবে না।",
        "changeset_applied": "{count} ফাইল(গুলো) জুড়ে চেঞ্জসেট প্রয়োগ করা হয়েছে।",
        "changeset_failed": "চেঞ্জসেট প্রয়োগ সম্পন্ন করা যায়নি।",
        "file_changed": "প্রিভিউ তৈরির পর থেকে ফাইল {path} পরিবর্তিত হয়েছে। পুরনো প্যাচ প্রয়োগ এড়াতে একটি নতুন প্রিভিউ তৈরি করুন।",
        "rollback_completed": "রোলব্যাক সম্পন্ন হয়েছে: {count} ফাইল(গুলো) পুনরুদ্ধার করা হয়েছে।",
        "rollback_interrupted": "রোলব্যাক {path}-এ বিঘ্নিত হয়েছে: {reason}। ইতিমধ্যে প্রক্রিয়াকৃত ফাইলগুলো পুনরুদ্ধৃত অবস্থায় থাকবে।",
        "validation_failed_again": "{path}-এর জন্য ভ্যালিডেশন আবারও ব্যর্থ হয়েছে। পরিবর্তনটি প্রয়োগ করা হয়নি।"
      },
      "preview": {
        "build_failed": "গভীর বিল্ড ভ্যালিডেশন ব্যর্থ হয়েছে: {reason}",
        "change_blocked": "{path}-এর জন্য পরিবর্তন অবরুদ্ধ করা হয়েছে: {reason}",
        "changeset_validation_failed": "{path}-এর জন্য ভ্যালিডেশন ব্যর্থ হয়েছে; প্রিভিউ তৈরি করা হয়নি।",
        "deep_validation_blocked": "গভীর ভ্যালিডেশন {path}-এর জন্য পরিবর্তনটি অবরুদ্ধ করেছে।",
        "inform_goal": "আপনি selfmod-কে যে লক্ষ্য অর্জন করাতে চান তা বর্ণনা করুন।",
        "no_safe_files": "এই লক্ষ্যের জন্য পরিবর্তন করার মতো কোনো নিরাপদ ফাইল পাওয়া যায়নি।",
        "no_registry": "প্রিভিউ রেকর্ড করা হয়েছে। এই রানটাইমে কোনো কেন্দ্রীয় অনুমোদন রেজিস্ট্রি নেই, তাই এখানে নির্ধারণ করার কিছু নেই।"
      }
    }
  },
  "command": {
    "backup": {
      "description": "ব্যাকআপ",
      "reset": "অবস্থা রিসেট"
    },
    "channels": {
      "description": "সংযুক্ত চ্যানেল",
      "doctor": "চ্যানেল ডায়গনস্টিকস",
      "gateway": "চ্যানেল গেটওয়ে",
      "message": "চ্যানেল মেসেজ পাঠান",
      "pair": "চ্যানেল পেয়ার করুন",
      "status": "চ্যানেল স্টেটাস",
      "webhooks": "চ্যানেল ওয়েবহুক"
    },
    "chat": {
      "description": "এজেন্টের সাথে চ্যাট করুন"
    },
    "config": {
      "description": "কনফিগারেশন",
      "locale": "ভাষা সেটিংস",
      "rules": "নিয়ম",
      "setup": "গাইডেড সেটআপ",
      "skin": "অ্যাপিয়ারেন্স"
    },
    "daemon": {
      "deploy": "ডেমন ডিপ্লয়",
      "description": "ডেমন লাইফসাইকেল",
      "start": "ডেমন শুরু",
      "status": "ডেমন স্টেটাস",
      "stop": "ডেমন থামান"
    },
    "docs": {
      "description": "ডকুমেন্টেশন"
    },
    "doctor": {
      "description": "সিস্টেম ডায়গনস্টিকস",
      "dns": "DNS চেক",
      "explain": "চেক ব্যাখ্যা করুন",
      "proxy": "প্রক্সি চেক"
    },
    "help": {
      "description": "কমান্ড সহায়তা"
    },
    "home": {
      "description": "সংক্ষিপ্ত অবস্থা এবং পরবর্তী ধাপ"
    },
    "install": {
      "browse": "অ্যাড-অন ব্রাউজ করুন",
      "description": "অ্যাড-অন ইনস্টল করুন",
      "packages": "প্যাকেজ ম্যানেজ",
      "plugins": "প্লাগইন ম্যানেজ",
      "skills": "স্কাইল ম্যানেজ"
    },
    "memory": {
      "description": "মেমরি প্লেন",
      "search": "মেমরি সার্চ"
    },
    "network": {
      "description": "নেটওয়ার্ক",
      "nodes": "মেশ নোডস",
      "satellite": "স্যাটেলাইট"
    },
    "security": {
      "description": "সিকিউরিটি",
      "pairing": "পেয়ারিং",
      "qr": "QR কোড",
      "sandbox": "স্যান্ডবক্স",
      "secrets": "সিক্রেটস"
    },
    "tasks": {
      "board": "টাস্ক বোর্ড",
      "cron": "নির্ধারিত কাজ",
      "description": "কাজ এবং অটোমেশন",
      "goals": "লক্ষ্য",
      "swarm": "সমান্তরাল কাজ",
      "workflows": "ওয়ার্কফ্লো"
    },
    "version": {
      "description": "প্রোডাক্ট ভার্সন"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "অ্যাকশন খুঁজুন",
          "preview": "অ্যাকশন প্রিভিউ"
        },
        "approvals": {
          "open": "অনুমোদন পর্যালোচনা"
        },
        "diff": {
          "open": "ডিফ খুলুন"
        },
        "ide": {
          "open": "এডিটরে খুলুন"
        },
        "providers": {
          "pick": "মডেল বাছুন"
        },
        "sandbox": {
          "status": "স্যান্ডবক্স স্টেটাস"
        },
        "satellite": {
          "foundation": "ডিভাইস ফাউন্ডেশন চেক"
        },
        "swarm": {
          "cloud-pool": "সোয়ার্ম ক্লাউড পুল চেক",
          "configure": "সোয়ার্ম রান কনফিগার",
          "plan": "সমান্তরাল কাজ পরিকল্পনা"
        },
        "voice": {
          "toggle": "ভয়েস ওয়েক টগল"
        }
      }
    },
    "help": {
      "group": {
        "channels": "চ্যানেল",
        "config": "কনফিগারেশন",
        "core": "মূল",
        "operations": "অপারেশনস",
        "plugins": "প্লাগইনস",
        "runtime": "রানটাইম",
        "security": "সিকিউরিটি",
        "system": "সিস্টেম"
      }
    },
    "panel": {
      "backupHint": "স্ন্যাপশট তৈরির জন্য `zavorth backup create` চালান।",
      "channelsHint": "চ্যানেল পেয়ার করতে `zavorth channels <name> pair` চালান।",
      "channelsStatus": "চ্যানেল তালিকা নেটিভ `zavorth channels` পথ দ্বারা সরবরাহ করা হয়।",
      "chatHint": "টার্মিনাল চ্যাট সারফেস শুরু করতে `zavorth chat` চালান।",
      "chatStatus": "ইন্টারঅ্যাক্টিভ চ্যাট সেশন এজেন্ট রানটাইম দ্বারা শুরু হয়।",
      "configHint": "গাইডেড উইজার্ডের জন্য `zavorth config setup` চালান।",
      "daemonHint": "24/7 রানটাইম শুরু করতে `zavorth daemon start` চালান।",
      "daemonStatus": "ডেমন লাইফসাইকেল নেটিভ `zavorth daemon` পথ দ্বারা সরবরাহ করা হয়।",
      "docsHint": "ডকুমেন্টেশন জেনারেশন docs সার্ভিস দ্বারা পরিচালিত।",
      "doctorHint": "স্বাস্থ্য, নেটওয়ার্ক এবং ডেটাবেস চেকের জন্য `zavorth doctor` চালান।",
      "doctorStatus": "সম্পূর্ণ সিস্টেম ডায়গনস্টিকস নেটিভ `zavorth doctor` পথ দ্বারা সরবরাহ করা হয়।",
      "helpHint": "`zavorth <command>` চালান বা চ্যাটে / চাপুন।",
      "installHint": "অ্যাড-অন ম্যানেজ করতে `zavorth install plugins` বা `zavorth install skills` চালান।",
      "memoryHint": "মেমরি সার্চ এবং পরিদর্শন mnemos সার্ভিস দ্বারা পরিচালিত।",
      "networkHint": "মেশ নোডস, স্যাটেলাইট এবং DNS এখানে পরীক্ষা করা হয়।",
      "securityHint": "লাইভ স্টেটাসের জন্য `zavorth secrets` বা `zavorth sandbox` চালান।",
      "securityStatus": "ভল্ট এবং স্যান্ডবক্স স্টেটাস নেটিভ সিকিউরিটি পথগুলি দ্বারা সরবরাহ করা হয়।",
      "tasksHint": "টাস্ক বোর্ড, ওয়ার্কফ্লো, লক্ষ্য এবং cron এখানে পরিচালিত হয়।",
      "versionHint": "সম্পূর্ণ সিস্টেম ডায়গনস্টিকসের জন্য `zavorth doctor` চালান।",
      "versionStatus": "প্রোডাক্ট ভার্সন নেটিভ `zavorth --version` পথ দ্বারা রিপোর্ট করা হয়।"
    },
    "shell": {
      "dailyHint": "Enter পাঠায়। Shift+Enter লাইন যোগ করে। / কমান্ড খোলে। v ভয়েস বদলায়।",
      "multilineHint": "নতুন লাইনের জন্য Shift+Enter",
      "opsHint": "Tab সেকশন বদলায়। a অনুমোদন করে। r বাতিল করে। d বিলম্ব করে। Ctrl+C নিরাপদে বাধা দেয়।",
      "placeholder": "Zavorth কে জিজ্ঞাসা করুন",
      "section": {
        "approvals": "অনুমোদন",
        "channels": "চ্যানেল",
        "chat": "চ্যাট",
        "diffs": "ডিফ",
        "logs": "লগ",
        "memory": "মেমরি",
        "providers": "প্রোভাইডার",
        "sandbox": "স্যান্ডবক্স",
        "tasks": "কাজ",
        "voice": "ভয়েস"
      }
    }
  }
});
