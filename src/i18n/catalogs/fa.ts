/**
 * Generated builtin catalog for "fa" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const fa: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "کانال‌های Zavorth",
    "envReadiness": "آمادگی محیط (توکن‌ها موجود، مقادیر پنهان):",
    "nextSteps": "بعدی:",
    "tokenEnvSet": "توکن محیط تنظیم شده",
    "notSet": "تنظیم نشده",
    "channelManifests": "مانیفست‌های قابلیت (برچسب کانال):",
    "noChannelManifests": "هیچ مانیفست قابلیت برچسب‌دار کانال پیدا نشد.",
    "tagline": "زمان اجرای عامل هوش مصنوعی مدیریت‌شده با اولویت محلی",
    "usage": "کاربرد:",
    "usageHome": "خانه محصول (آفلاین)",
    "usageCapability": "اجرای یک قابلیت",
    "usageCode": "باز کردن Code TUI",
    "usageHelp": "این صفحه",
    "usageVersion": "چاپ نسخه",
    "quickStart": "شروع سریع:",
    "qsDoctor": "تشخیص آمادگی ترمینال",
    "qsSetup": "پیکربندی ارائه‌دهنده‌ها و اعتماد",
    "qsStart": "راه‌اندازی زمان اجرای مدیریت‌شده",
    "qsProviders": "وضعیت ارائه‌دهنده",
    "qsHome": "خلاصه وضعیت و گام بعدی",
    "qsCapabilities": "فهرست کامل فرمان‌ها",
    "codeTui": "رابط متنی کد (Code TUI):",
    "codeShell": "پوسته کدنویسی (تعاملی)",
    "codeVersion": "نسخه Code TUI",
    "commands": "فرمان‌ها:",
    "moreCount": "+{count} بیشتر",
    "more": "بیشتر: zavorth capabilities",
    "panelHelp": "راهنمای Zavorth"
  },
  "common": {
    "save": "ذخیره",
    "saving": "در حال ذخیره...",
    "cancel": "لغو",
    "close": "بستن",
    "confirm": "تأیید",
    "delete": "حذف",
    "refresh": "بازخوانی",
    "retry": "تلاش مجدد",
    "search": "جستجو...",
    "loading": "در حال بارگذاری...",
    "create": "ایجاد",
    "creating": "در حال ایجاد...",
    "clear": "پاک کردن",
    "enabled": "فعال‌شده",
    "disabled": "غیرفعال",
    "active": "فعال",
    "inactive": "غیرفعال",
    "status": "وضعیت",
    "actions": "عملیات",
    "details": "جزئیات",
    "error": "خطا",
    "success": "موفقیت",
    "none": "هیچ‌کدام"
  },
  "app": {
    "title": "Zavorth دسکتاپ",
    "tagline": "مجموعه توسعه هوش مصنوعی خودکار",
    "chat": "گفتگو",
    "files": "فایل‌ها",
    "approvals": "تأییدیه‌ها",
    "memory": "حافظه Mnemos",
    "plugins": "افزونه‌ها",
    "channels": "کانال‌ها",
    "settings": "تنظیمات",
    "workboard": "ماتریس کانبان",
    "automations": "اتوماسیون‌ها",
    "analytics": "تحلیل‌ها"
  },
  "chat": {
    "placeholder": "از Zavorth هر چیزی بپرسید یا یک مأموریت کدنویسی محول کنید...",
    "send": "ارسال",
    "stop": "توقف",
    "clearHistory": "پاک کردن تاریخچه",
    "emptyState": "هنوز پیامی وجود ندارد. برای شروع یک پرامپت ارسال کنید.",
    "tokens": "توکن",
    "thinking": "در حال فکر کردن...",
    "errorOccurred": "هنگام تولید پاسخ خطایی رخ داد."
  },
  "channels": {
    "title": "دروازه چندکاناله",
    "description": "پیکربندی و پایش پل‌های پیام‌رسانی خارجی.",
    "primaryChannel": "کانال اصلی",
    "telegram": "دروازه تلگرام",
    "discord": "دروازه دیسکورد",
    "slack": "دروازه اسلک",
    "whatsapp": "دروازه واتساپ",
    "web": "کنسول وب",
    "notConfigured": "پیکربندی نشده",
    "connected": "متصل",
    "disconnected": "قطع شده"
  },
  "providers": {
    "title": "مسیریاب مدل LLM",
    "description": "پیکربندی ارائه‌دهندگان اصلی هوش مصنوعی، اعتبارنامه‌های API و مسیریابی جایگزین.",
    "primaryProvider": "ارائه‌دهنده اصلی",
    "primaryModel": "مدل اصلی",
    "fallbackModel": "مدل جایگزین",
    "apiKey": "کلید API",
    "saveRoute": "ذخیره مسیر",
    "savedSuccessfully": "مسیر هوش مصنوعی با موفقیت ذخیره شد.",
    "saveFailed": "ذخیره پیکربندی مسیر هوش مصنوعی ناموفق بود.",
    "interview": {
      "choices": {
        "title": "اقدامات موجود:"
      },
      "unreachable": {
        "title": "نقطه پایانی ارائه‌دهنده در دسترس نیست",
        "desc": "URL پایه مشخص‌شده از طریق شبکه در دسترس قرار نگرفت. لطفاً میزبان، پورت یا اتصال شبکه را بررسی کنید.",
        "choice": {
          "fix_base_url": "به‌روزرسانی URL پایه یا hostname/port",
          "retry_reachability": "تلاش مجدد برای اتصال",
          "delegate_agent_reachability": "از عامل Zavorth بخواهید تشخیص و پیکربندی کند"
        }
      },
      "tlsFailure": {
        "title": "خطای دست‌دادن TLS / SSL",
        "desc": "تأیید گواهی SSL/TLS ناموفق بود یا نقطه پایانی HTTP ساده را روی یک HTTPS URL ارائه می‌دهد.",
        "choice": {
          "switch_to_http": "تغییر پروتکل به HTTP ساده",
          "allow_self_signed": "پذیرش گواهی‌های self-signed TLS برای این ارائه‌دهنده",
          "delegate_agent_tls": "از عامل Zavorth بخواهید پارامترهای TLS را پیکربندی کند"
        }
      },
      "authRejected": {
        "title": "احراز هویت رد شد (HTTP 401)",
        "desc": "ارائه‌دهنده اعتبارنامه درخواست را رد کرد. کلید API وجود ندارد، نامعتبر است یا به قالب سرصفحه سفارشی مجوز نیاز دارد.",
        "choice": {
          "update_api_key": "ارائه یا به‌روزرسانی کلید API",
          "custom_auth_header": "تغییر قالب سرصفحه مجوز",
          "disable_auth": "استفاده از حالت بدون احراز هویت (محلی / بدون کلید API)"
        }
      },
      "forbidden": {
        "title": "دسترسی ممنوع (HTTP 403)",
        "desc": "سرور درخواست را دریافت کرد اما مجوز را رد کرد. این ممکن است نشان‌دهنده اعتبار API ناکافی، سرصفحه‌های سازمانی مفقود یا محدودیت‌های IP باشد.",
        "choice": {
          "set_org_header": "افزودن سرصفحه سازمان یا پروژه",
          "update_api_key_forbidden": "استفاده از کلید API دیگری با دسترسی‌های بالاتر",
          "delegate_agent_forbidden": "از عامل Zavorth بخواهید دسترسی‌های API را بررسی کند"
        }
      },
      "nonJson": {
        "title": "پاسخ غیر JSON دریافت شد",
        "desc": "نقطه پایانی به جای JSON مقدار HTML یا متن ساده برگرداند. ممکن است URL پایه به جای ریشه API به یک داشبورد وب اشاره کند.",
        "choice": {
          "adjust_base_path": "تنظیم مسیر URL API پایه",
          "switch_to_stdio": "تغییر به پروتکل فرآیند stdio در command-line",
          "delegate_agent_nonjson": "درخواست از Zavorth Agent برای نگارش آداپتور سفارشی"
        }
      },
      "noModelListing": {
        "title": "کشف مدل ناموفق بود (هیچ مدلی فهرست نشده است)",
        "desc": "نقطه پایانی یک نقطه پایانی استاندارد /v1/models ارائه نمی‌دهد یا فهرست مدل خالی برگرداند.",
        "choice": {
          "custom_models_endpoint": "تعیین مسیر جایگزین نقطه پایانی کشف مدل‌ها",
          "manual_model_ids": "ورود دستی شناسه(های) مدل",
          "test_direct_chat_model": "آزمایش گفتگوی مستقیم با یک شناسه مدل مشخص",
          "delegate_agent_models": "درخواست از Zavorth Agent برای بررسی مدل‌های موجود"
        }
      },
      "unexpectedEnvelope": {
        "title": "پاکت درخواست/پاسخ غیرمنتظره",
        "desc": "نقطه پایانی با JSON پاسخ داد، اما طرح پاسخ با قالب استاندارد سیمی سازگار با OpenAI مطابقت ندارد.",
        "choice": {
          "declarative_wire_mapping": "پیکربندی نگاشت اعلانی فیلدها (Wire Schema Compiler)",
          "switch_known_protocol": "تغییر به یک آداپتور پروتکل بومی شناخته‌شده",
          "delegate_agent_envelope": "درخواست از Zavorth Agent برای نگارش آداپتور سفارشی (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "حافظه پایدار Mnemos",
    "description": "حقایق زمینه، بازیابی بردار معنایی، و ذخیره‌سازی دانش cross-session.",
    "searchFacts": "جستجوی حقایق به‌یادمانده...",
    "recall": "بازیابی دانش",
    "forget": "فراموشی حقیقت",
    "totalFacts": "مجموع حقایق",
    "noFactsRecorded": "هنوز هیچ حقیقت حافظه‌ای ثبت نشده است."
  },
  "kanban": {
    "title": "ماتریس کانبان سوآرم",
    "description": "پیشرفت وظیفه DAG در زمان واقعی، تخصیص کارگران و وضعیت‌های تعمیر.",
    "backlog": "بک‌لاگ",
    "inProgress": "در حال انجام",
    "review": "بازبینی",
    "autoRepairLane": "تعمیر خودکار",
    "done": "انجام شده",
    "createTask": "وظیفه جدید",
    "taskTitle": "عنوان وظیفه",
    "priority": "اولویت"
  },
  "autoRepair": {
    "title": "تعمیر خودکار حلقه‌بسته",
    "description": "تشخیص خودمختار، تولید وصله، اعتبارسنجی تست، و بازیابی با بازگردانی.",
    "resolvingFailure": "در حال رفع خرابی رخداد...",
    "patchApplied": "وصله جراحی اعمال شد.",
    "testsPassing": "تست‌های تأیید با موفقیت گذشتند.",
    "rollbackRecovered": "بازگردانی جراحی با ایمنی بازیابی شد.",
    "incidentHistory": "تاریخچه رخدادها"
  },
  "codeGraph": {
    "title": "گراف کدبیس AST",
    "description": "تعریف نمادها، وابستگی‌های فراخوان cross-file و تحلیل تأثیر.",
    "symbolsIndexed": "نمادهای نمایه‌شده",
    "callGraph": "گراف فراخوانی",
    "impactAnalysis": "تحلیل تأثیر",
    "callerDependencies": "وابستگی‌های فراخوان"
  },
  "diffReview": {
    "title": "بازبینی دیف سفته‌بازانه",
    "description": "امتیازدهی ریسک پیش از کامیت، محافظت از قرارداد و ممیزی امنیتی.",
    "riskRating": "امتیاز ریسک",
    "securityAudit": "ممیزی امنیتی",
    "secretCheck": "بررسی نشت اسرار",
    "breakingChanges": "بررسی شکست قرارداد",
    "approved": "تأیید شده",
    "rejected": "رد شده"
  },
  "approvals": {
    "title": "دروازه ایمنی اجرا",
    "description": "بازبینی و تأیید فراخوانی‌های حساس ابزار، نوشتن فایل و اجرای شل.",
    "pendingApprovals": "تأییدهای در انتظار",
    "approve": "تأیید",
    "reject": "رد",
    "riskLevel": "سطح ریسک",
    "commandPreview": "پیش‌نمایش دستور",
    "noPendingApprovals": "هیچ تأیید در انتظاری لازم نیست."
  },
  "settings": {
    "title": "تنظیمات سیستم",
    "language": "زبان",
    "theme": "پوسته",
    "logLevel": "سطح گزارش",
    "resetDefaults": "بازنشانی به پیش‌فرض‌ها"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — مرجع {ref}",
      "hint": "از کنترل‌های تعاملی استفاده کنید، با شماره گزینه پاسخ دهید، یا تصمیم خود را با کلمات خودتان توضیح دهید.",
      "clarificationNeeded": "نمی‌توانم تصمیم شما را با قطعیت تشخیص دهم. لطفاً یک شماره گزینه انتخاب کنید یا روی یکی از دکمه‌ها کلیک کنید."
    },
    "choices": {
      "header": "نحوه مدیریت این اقدام را انتخاب کنید:",
      "once": "اجرای یک‌باره",
      "session": "این نشست",
      "always": "همیشه مجاز",
      "defer": "به تعویق انداختن / توقف موقت",
      "deny": "رد کردن",
      "other": "تنظیم / سفارشی",
      "descriptions": {
        "once": "فقط این اجرا مجاز باشد",
        "session": "برای نشست فعلی به خاطر سپردن",
        "always": "به‌طور دائمی برای این tool/pattern به خاطر سپردن",
        "defer": "توقف اجرا بدون مسدود کردن یا لغو",
        "deny": "مسدود کردن فوری اجرا",
        "other": "ارائه دستورالعمل‌های هدایت یا پارامترهای تغییر‌یافته"
      }
    },
    "receipt": {
      "approved": "{ref} تأیید شد ({choice}).",
      "denied": "تأیید {ref} رد شد.",
      "notFound": "هیچ تأیید در انتظاری برای {ref} یافت نشد.",
      "resolvedApprovedElsewhere": "در جای دیگر حل شد: تأیید {ref} در سطح دیگری تأیید شد. در اینجا نیازی به اقدامی نیست.",
      "resolvedDeniedElsewhere": "در جای دیگر حل شد: تأیید {ref} در سطح دیگری رد شد. در اینجا نیازی به اقدامی نیست."
    },
    "bulk": {
      "approvedAll": "همه تأیید(های) {count} تأیید شدند ({choice}).",
      "deniedAll": "تأیید(های) {count} رد شدند.",
      "approvedPartial": "{resolved} از {total} تأیید(های) {choice} تأیید شدند.",
      "deniedPartial": "{resolved} از {total} تأیید(ها) رد شدند.",
      "notFound": "هیچ تأیید در انتظاری برای همه یافت نشد."
    },
    "other": {
      "armed": "پاسخ خود را برای {count} تأیید در انتظار توضیح دهید؛ پیام بعدی شما به‌عنوان زمینه تصمیم ثبت می‌شود.",
      "deniedWithReason": "تأیید(های) {count} رد شدند. پاسخ شما به عامل منتقل شد.",
      "referencedNotFound": "هیچ تأیید در انتظاری برای تأییدهای ارجاع‌شده یافت نشد."
    }
  },
  "connections": {
    "title": "زیرسیستم اتصال جهانی",
    "connectedSuccess": "اتصال به **{target}** با موفقیت انجام شد!",
    "disconnectedSuccess": "اتصال از **{target}** قطع شد. اسرار محلی پاک‌سازی شدند.",
    "alreadyConnected": "مقصد **{target}** از قبل متصل است (وضعیت: `connected`).",
    "notConnected": "متصل به '{target}' نیستید.",
    "unrecognizedTarget": "مقصد '{target}' شناسایی نشد.",
    "rateLimitExceeded": "محدودیت نرخ فراتر رفت: حداکثر می‌توانید ۱۰ دستور اتصال در دقیقه اجرا کنید. لطفاً صبر کنید.",
    "apiKeyPrompt": "برای اتصال به **{target}**، کلید {label} خود را ارائه دهید:\n`/connect {id} <your_key>`",
    "localPathPrompt": "برای اتصال به **{target}**، مسیر دایرکتوری محلی را مشخص کنید:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "برای تکمیل احراز دستگاه برای **{target}**:\n1. باز کنید: {url}\n2. کد جفت‌سازی را وارد کنید: `{code}`",
    "catalogTitle": "کاتالوگ اتصالات موجود",
    "noActiveConnections": "هیچ اتصال فعالی یافت نشد.\n\n• اتصال یک یکپارچه‌سازی: `/connect <target>`\n• مشاهده کاتالوگ موجود: `/connections catalog`",
    "usageConnect": "**نحوه استفاده از دستور اتصال:**\n`/connect <target> [credential]`\n\n**مثال‌ها:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nبرای مشاهده همه مقاصد موجود از `/connections catalog` استفاده کنید.",
    "usageDisconnect": "نحوه استفاده: `/disconnect <target>`\nمثال: `/disconnect stripe`",
    "handshakeInProgress": "یک فرآیند دست‌دادن اتصال از قبل برای این مقصد در جریان است.",
    "pathVerificationFailed": "❌ تأیید مسیر برای **{target}** ناموفق بود: {details}",
    "apiKeyVerificationFailed": "❌ پینگ تأیید برای **{target}** ناموفق بود: {details}",
    "oauthClickLink": "🔗 **اتصال {target}:**\nبرای احراز Zavorth روی لینک زیر کلیک کنید:\n[احراز {target}]({url})",
    "oauthEnded": "⚠️ احراز OAuth برای **{target}** پایان یافت: {details}",
    "activeConnectionsHeader": "**اتصالات فعال شما ({count}):**",
    "catalogEmpty": "در حال حاضر هیچ مقصدی در کاتالوگ اتصالات موجود نیست.",
    "statusHeader": "**وضعیت سلامت اتصالات:**",
    "statusEmpty": "هیچ اتصال فعالی برای گزارش وضعیت وجود ندارد.",
    "guidanceLabel": "💡 **راهنمایی:**",
    "reconnectHint": "• برای اتصال مجدد یا ارتقای اعتبارنامه‌ها: `/connect {target} <new_credentials>`",
    "disconnectHint": "• برای قطع اتصال: `/disconnect {target}`",
    "localPathVerifiedSuffix": "دایرکتوری محلی در این مسیر تأیید شد: `{path}`",
    "credentialsVaultSuffix": "اعتبارنامه‌ها رمزنگاری شده و به‌صورت امن در گاوصندوق ذخیره شدند.",
    "secretStoreFailed": "❌ ذخیره اعتبارنامه‌های رمزنگاری‌شده برای **{target}** ناموفق بود: {details}",
    "deviceCodeFlowInstructions": "🔑 **اتصال {target} (جریان کد دستگاه):**\n1. لینک احراز را باز کنید: {url}\n2. احراز را در مرورگر خود تأیید کنید.\n3. Zavorth دست‌دادن را به‌صورت خودکار تکمیل خواهد کرد.",
    "missingDeviceVerificationUrl": "آدرس تأیید دستگاه URL یافت نشد",
    "oauthConnectedSuccess": "✅ با موفقیت از طریق OAuth2 به **{target}** متصل شد!",
    "oauthExchangeFailed": "❌ تبادل توکن OAuth برای **{target}** ناموفق بود: {details}",
    "oauthListenerFailed": "⚠️ راه‌اندازی شنونده بازگشت OAuth ناموفق بود: {details}",
    "oauthConfigActive": "پیکربندی OAuth برای **{target}** فعال است.",
    "catalogConnectHint": "برای اتصال به هر هدف، تایپ کنید: `/connect <target>`",
    "statusLabel": "وضعیت",
    "healthLabel": "سلامت",
    "authLabel": "احراز هویت",
    "connectedAtLabel": "زمان اتصال",
    "disconnectServiceHint": "• قطع اتصال یک سرویس: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "وضعیت پرسونا برای {id} به‌روزرسانی شد.",
    "memoryInspected": "گراف حافظه برای {id}: {count} ردیف.",
    "memoryCleared": "حافظه برای {id} پاک‌سازی شد.",
    "pipelineStarted": "پایپ‌لاین فعال شد: {chain}.",
    "invalidSyntax": "سینتکس نامعتبر است. قالب مورد انتظار: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "پرسونای {id} در رجیستری یافت نشد."
  },
  "commands": {
    "redeem": {
      "title": "بازخرید کوپن",
      "missing_summary": "کد کوپن موجود نیست",
      "missing_code": "لطفا کد کوپن را وارد کنید: /redeem <CODE>",
      "failed_title": "بازخرید ناموفق بود",
      "success_title": "کوپن با موفقیت بازخرید شد!",
      "permissions_granted": "مجوزهای داده شده",
      "view_menu": "مشاهده منوی جدید",
      "usage_title": "دستورالعمل استفاده",
      "success": "کوپن \"{label}\" با موفقیت بازخرید شد. مجوزها به روز شد.",
      "failed": "بازخرید ناموفق بود: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "نیاز به تأیید: {subject}",
      "item": "مورد #{ordinal} · {subject}",
      "ref": "مرجع: {shortId}",
      "useButtons": "از دکمه‌های زیر استفاده کنید، یا با {approve} · {reject} پاسخ دهید.",
      "noButtons": "این سطح دکمه‌ی قابل کلیک ندارد. با عبارت زیر پاسخ دهید:",
      "listPending": "/perm — فهرست تأییدیه‌های در انتظار",
      "actions": {
        "approve": {
          "once": "✓ تأیید",
          "session": "✓ تأیید برای این نشست",
          "workspace": "✓ تأیید برای این فضای کاری",
          "persistent": "✓ تأیید دائمی"
        },
        "reject": "✗ رد"
      },
      "queueTitle": "تأییدهای در انتظار ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "امکان اعمال تغییر روی {path} وجود نداشت. فایل‌هایی که قبلاً نوشته شده بودند به محتوای پیشین خود بازگردانده شدند.",
        "change_id_not_found": "شناسه تغییر یافت نشد. هیچ چیزی بازگردانی نشد.",
        "change_id_other_user": "این تغییر توسط کاربر مجاز دیگری ایجاد شده است و نمی‌تواند در اینجا بازگردانی شود.",
        "changeset_applied": "مجموعه تغییرات روی {count} فایل(ها) اعمال شد.",
        "changeset_failed": "اعمال مجموعه تغییرات کامل نشد.",
        "file_changed": "فایل {path} پس از تولید پیش‌نمایش تغییر کرده است. برای جلوگیری از اعمال وصله‌ی قدیمی، پیش‌نمایش جدیدی تولید کنید.",
        "rollback_completed": "بازگردانی کامل شد: {count} فایل(ها) بازیابی شد.",
        "rollback_interrupted": "بازگردانی در {path}: {reason} قطع شد. فایل‌های قبلاً پردازش‌شده همچنان بازیابی‌شده باقی می‌مانند.",
        "validation_failed_again": "اعتبارسنجی برای {path} دوباره شکست خورد. تغییر اعمال نشد."
      },
      "preview": {
        "build_failed": "اعتبارسنجی عمیق ساخت شکست خورد: {reason}",
        "change_blocked": "تغییر برای {path}: {reason} مسدود شد",
        "changeset_validation_failed": "اعتبارسنجی برای {path} شکست خورد؛ پیش‌نمایش تولید نشد.",
        "deep_validation_blocked": "اعتبارسنجی عمیق، تغییر را برای {path} مسدود کرد.",
        "inform_goal": "هدفی که می‌خواهید selfmod به آن دست یابد را شرح دهید.",
        "no_safe_files": "هیچ فایل امنی برای تغییر با توجه به این هدف یافت نشد.",
        "no_registry": "پیش‌نمایش ثبت شد. این زمان اجرا فهرست تأیید مرکزی ندارد، بنابراین چیزی برای تصمیم‌گیری در اینجا وجود ندارد."
      }
    }
  }
});
