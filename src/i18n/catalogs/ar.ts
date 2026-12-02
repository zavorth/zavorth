/**
 * Generated builtin catalog for "ar" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const ar: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "قنوات Zavorth",
    "envReadiness": "جهوزية البيئة (الرموز موجودة، القيم مخفية):",
    "nextSteps": "التالي:",
    "tokenEnvSet": "رمز البيئة مضبوط",
    "notSet": "غير مضبوط",
    "channelManifests": "بيانات القدرات (موسومة بالقناة):",
    "noChannelManifests": "لم يتم العثور على بيانات قدرات موسومة بالقناة.",
    "tagline": "بيئة تشغيل وكيل ذكاء اصطناعي مُدار تعمل محليًا أولاً",
    "usage": "الاستخدام:",
    "usageHome": "الصفحة الرئيسية للمنتج (دون اتصال)",
    "usageCapability": "تشغيل قدرة",
    "usageCode": "فتح واجهة الكود",
    "usageHelp": "هذه الشاشة",
    "usageVersion": "طباعة الإصدار",
    "quickStart": "بداية سريعة:",
    "qsDoctor": "تشخيص جاهزية الطرفية",
    "qsSetup": "إعداد المزودين والثقة",
    "qsStart": "بدء بيئة التشغيل المُدارة",
    "qsProviders": "حالة المزود",
    "qsHome": "حالة موجزة والخطوة التالية",
    "qsCapabilities": "قائمة الأوامر الكاملة",
    "codeTui": "واجهة الكود:",
    "codeShell": "صدفة برمجة (تفاعلية)",
    "codeVersion": "إصدار واجهة الكود",
    "commands": "الأوامر:",
    "moreCount": "+{count} إضافي",
    "more": "المزيد: zavorth capabilities",
    "panelHelp": "مساعدة Zavorth"
  },
  "common": {
    "save": "حفظ",
    "saving": "جارٍ الحفظ...",
    "cancel": "إلغاء",
    "close": "إغلاق",
    "confirm": "تأكيد",
    "delete": "حذف",
    "refresh": "تحديث",
    "retry": "إعادة المحاولة",
    "search": "بحث...",
    "loading": "جارٍ التحميل...",
    "create": "إنشاء",
    "creating": "جارٍ الإنشاء...",
    "clear": "مسح",
    "enabled": "مُفعَّل",
    "disabled": "مُعطَّل",
    "active": "نشط",
    "inactive": "غير نشط",
    "status": "الحالة",
    "actions": "الإجراءات",
    "details": "التفاصيل",
    "error": "خطأ",
    "success": "نجاح",
    "none": "لا شيء"
  },
  "app": {
    "tagline": "مجموعة أدوات التطوير المستقلة بالذكاء الاصطناعي",
    "chat": "الدردشة",
    "files": "الملفات",
    "approvals": "الموافقات",
    "memory": "ذاكرة Mnemos",
    "plugins": "الإضافات",
    "channels": "القنوات",
    "settings": "الإعدادات",
    "workboard": "مصفوفة كانبان",
    "automations": "الأتمتة",
    "analytics": "التحليلات",
    "title": "سطح مكتب Zavorth"
  },
  "chat": {
    "placeholder": "اسأل Zavorth أي شيء أو كلفه بمهمة برمجية...",
    "send": "إرسال",
    "stop": "إيقاف",
    "clearHistory": "مسح السجل",
    "emptyState": "لا توجد رسائل بعد. أرسل طلبًا للبدء.",
    "tokens": "الرموز",
    "thinking": "جارٍ التفكير...",
    "errorOccurred": "حدث خطأ أثناء إنشاء الاستجابة."
  },
  "channels": {
    "title": "بوابة متعددة القنوات",
    "description": "قم بتكوين ومراقبة جسور منصات المراسلة الخارجية.",
    "primaryChannel": "القناة الأساسية",
    "telegram": "بوابة Telegram",
    "discord": "بوابة Discord",
    "slack": "بوابة Slack",
    "whatsapp": "بوابة WhatsApp",
    "web": "وحدة تحكم الويب",
    "notConfigured": "غير مُكوَّن",
    "connected": "متصل",
    "disconnected": "غير متصل"
  },
  "providers": {
    "title": "موجه نماذج LLM",
    "description": "تكوين موفري الذكاء الاصطناعي الأساسيين وبيانات اعتماد API والتوجيه الاحتياطي.",
    "primaryProvider": "الموفر الأساسي",
    "primaryModel": "النموذج الأساسي",
    "fallbackModel": "النموذج الاحتياطي",
    "apiKey": "مفتاح API",
    "saveRoute": "حفظ المسار",
    "savedSuccessfully": "تم حفظ مسار الذكاء الاصطناعي بنجاح.",
    "saveFailed": "فشل حفظ تكوين مسار الذكاء الاصطناعي.",
    "interview": {
      "choices": {
        "title": "الإجراءات المتاحة:"
      },
      "unreachable": {
        "title": "تعذر الوصول إلى نقطة نهاية الموفر",
        "desc": "تعذر الوصول إلى عنوان URL الأساسي المحدد عبر الشبكة. يرجى التحقق من المضيف أو المنفذ أو الاتصال بالشبكة.",
        "choice": {
          "fix_base_url": "تحديث URL الأساسي أو hostname/port",
          "retry_reachability": "إعادة محاولة الاتصال",
          "delegate_agent_reachability": "اطلب من وكيل Zavorth التشخيص والتكوين"
        }
      },
      "tlsFailure": {
        "title": "فشل مصافحة TLS / SSL",
        "desc": "فشل التحقق من شهادة SSL/TLS أو أن نقطة النهاية تقدم HTTP عاديًا على URL HTTPS.",
        "choice": {
          "switch_to_http": "تبديل البروتوكول إلى HTTP عادي",
          "allow_self_signed": "قبول شهادات TLS self-signed لهذا الموفر",
          "delegate_agent_tls": "اطلب من وكيل Zavorth تكوين معلمات TLS"
        }
      },
      "authRejected": {
        "title": "تم رفض المصادقة (HTTP 401)",
        "desc": "رفض الموفر بيانات اعتماد الطلب. مفتاح API مفقود أو غير صالح أو يتطلب تنسيق ترويسة تفويض مخصصًا.",
        "choice": {
          "update_api_key": "توفير أو تحديث مفتاح API",
          "custom_auth_header": "تغيير تنسيق ترويسة التفويض",
          "disable_auth": "استخدام الوضع غير المصادق عليه (محلي / بدون مفتاح API)"
        }
      },
      "forbidden": {
        "title": "الوصول محظور (HTTP 403)",
        "desc": "استلم الخادم الطلب لكنه رفض التفويض. قد يشير ذلك إلى رصيد API غير كافٍ أو ترويسات مؤسسة مفقودة أو قيود على عنوان IP.",
        "choice": {
          "set_org_header": "إضافة ترويسة المؤسسة أو المشروع",
          "update_api_key_forbidden": "استخدام مفتاح API مختلف بأذونات أعلى",
          "delegate_agent_forbidden": "اطلب من وكيل Zavorth التحقيق في أذونات API"
        }
      },
      "nonJson": {
        "title": "تم استلام استجابة غير JSON",
        "desc": "أعادت نقطة النهاية HTML أو نصًا عاديًا بدلاً من JSON. قد يشير الأساس URL إلى لوحة معلومات ويب بدلاً من جذر API.",
        "choice": {
          "adjust_base_path": "ضبط مسار API لأساس URL",
          "switch_to_stdio": "التبديل إلى بروتوكول عملية stdio الخاص بـ command-line",
          "delegate_agent_nonjson": "اطلب من وكيل Zavorth تأليف محوّل مخصص"
        }
      },
      "noModelListing": {
        "title": "فشل اكتشاف النماذج (لم يتم سرد أي نماذج)",
        "desc": "لا توفّر نقطة النهاية مسارًا قياسيًا /v1/models أو أنها أعادت قائمة نماذج فارغة.",
        "choice": {
          "custom_models_endpoint": "حدّد مسار نقطة نهاية بديلًا لاكتشاف النماذج",
          "manual_model_ids": "أدخل معرّف (معرّفات) النموذج يدويًا",
          "test_direct_chat_model": "اختبر المحادثة المباشرة مع معرّف نموذج محدد",
          "delegate_agent_models": "اطلب من وكيل Zavorth البحث عن النماذج المتاحة"
        }
      },
      "unexpectedEnvelope": {
        "title": "مغلّف طلب/استجابة غير متوقع",
        "desc": "استجابت نقطة النهاية بـ JSON، لكن مخطط الاستجابة لا يتطابق مع تنسيق النقل القياسي المتوافق مع OpenAI.",
        "choice": {
          "declarative_wire_mapping": "تكوين تعيين حقول تصريحي (مُجمّع مخطط النقل)",
          "switch_known_protocol": "التبديل إلى محوّل بروتوكول أصلي معروف",
          "delegate_agent_envelope": "اطلب من وكيل Zavorth تأليف محوّل مخصص (الباب 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "الذاكرة الدائمة Mnemos",
    "description": "حقائق السياق، واستدعاء المتجهات الدلالية، وتخزين المعرفة في cross-session.",
    "searchFacts": "ابحث في الحقائق المحفوظة...",
    "recall": "استدعاء المعرفة",
    "forget": "نسيان الحقيقة",
    "totalFacts": "إجمالي الحقائق",
    "noFactsRecorded": "لم يتم تسجيل أي حقائق في الذاكرة بعد."
  },
  "kanban": {
    "title": "مصفوفة كانبان السرب",
    "description": "تتبع تقدم المهام DAG في الوقت الفعلي، وتعيينات العمال، وحالات الإصلاح.",
    "backlog": "قائمة الانتظار",
    "inProgress": "قيد التنفيذ",
    "review": "المراجعة",
    "autoRepairLane": "الإصلاح التلقائي",
    "done": "مكتمل",
    "createTask": "مهمة جديدة",
    "taskTitle": "عنوان المهمة",
    "priority": "الأولوية"
  },
  "autoRepair": {
    "title": "الإصلاح التلقائي ذو الحلقة المغلقة",
    "description": "التشخيص الذاتي، وتوليد الرقع، والتحقق من الاختبارات، والاسترداد بالتراجع.",
    "resolvingFailure": "جارٍ حل فشل الحادث...",
    "patchApplied": "تم تطبيق الرقعة الجراحية.",
    "testsPassing": "اختبارات التحقق تنجح.",
    "rollbackRecovered": "تمت استعادة الحالة بأمان عبر التراجع الجراحي.",
    "incidentHistory": "سجل الحوادث"
  },
  "codeGraph": {
    "title": "مخطط قاعدة التعليمات البرمجية AST",
    "description": "تعريفات الرموز، وتبعيات المتصلين في cross-file، وتحليل التأثير.",
    "symbolsIndexed": "الرموز المفهرسة",
    "callGraph": "مخطط الاستدعاءات",
    "impactAnalysis": "تحليل التأثير",
    "callerDependencies": "تبعيات المتصلين"
  },
  "diffReview": {
    "title": "مراجعة الفروقات التخمينية",
    "description": "تقييم المخاطر قبل الالتزام، وحماية العقود، والتدقيق الأمني.",
    "riskRating": "تقييم المخاطر",
    "securityAudit": "التدقيق الأمني",
    "secretCheck": "فحص تسريب الأسرار",
    "breakingChanges": "فحص كسر العقود",
    "approved": "مقبول",
    "rejected": "مرفوض"
  },
  "approvals": {
    "title": "بوابة أمان التنفيذ",
    "description": "مراجعة والموافقة على استدعاءات الأدوات الحساسة، وكتابة الملفات، وتنفيذ الأوامر.",
    "pendingApprovals": "الموافقات المعلقة",
    "approve": "موافقة",
    "reject": "رفض",
    "riskLevel": "مستوى المخاطرة",
    "commandPreview": "معاينة الأمر",
    "noPendingApprovals": "لا توجد موافقات معلقة مطلوبة."
  },
  "settings": {
    "title": "إعدادات النظام",
    "language": "اللغة",
    "theme": "السمة",
    "logLevel": "مستوى السجل",
    "resetDefaults": "إعادة التعيين إلى الإعدادات الافتراضية"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — مرجع {ref}",
      "hint": "استخدم عناصر التحكم التفاعلية، أو رد برقم الخيار، أو صِف قرارك بكلماتك الخاصة.",
      "clarificationNeeded": "لم أتمكن من تحديد قرارك بيقين. يرجى اختيار رقم خيار أو النقر على أحد الأزرار."
    },
    "choices": {
      "header": "اختر كيفية التعامل مع هذا الإجراء:",
      "once": "تشغيل مرة واحدة",
      "session": "هذه الجلسة",
      "always": "السماح دائمًا",
      "defer": "تأجيل / إيقاف مؤقت",
      "deny": "رفض",
      "other": "تعديل / مخصص",
      "descriptions": {
        "once": "السماح بهذا التنفيذ فقط",
        "session": "التذكر للجلسة الحالية",
        "always": "التذكر بشكل دائم لهذا tool/pattern",
        "defer": "إيقاف التنفيذ مؤقتًا دون حظر أو إلغاء",
        "deny": "حظر التنفيذ فورًا",
        "other": "تقديم توجيهات إرشادية أو معلمات معدَّلة"
      }
    },
    "receipt": {
      "approved": "تمت الموافقة على {ref} ({choice}).",
      "denied": "تم رفض الموافقة {ref}.",
      "notFound": "لم يتم العثور على موافقة معلقة لـ {ref}.",
      "resolvedApprovedElsewhere": "تمت المعالجة في مكان آخر: تمت الموافقة على الموافقة {ref} على واجهة أخرى. لا حاجة لأي إجراء هنا.",
      "resolvedDeniedElsewhere": "تمت المعالجة في مكان آخر: تم رفض الموافقة {ref} على واجهة أخرى. لا حاجة لأي إجراء هنا."
    },
    "bulk": {
      "approvedAll": "تمت الموافقة على جميع الموافقات {count} ({choice}).",
      "deniedAll": "تم رفض الموافقات {count}.",
      "approvedPartial": "تمت الموافقة على {resolved} من أصل {total} موافقة ({choice}).",
      "deniedPartial": "تم رفض {resolved} من أصل {total} موافقة.",
      "notFound": "لم يتم العثور على موافقة معلقة للجميع."
    },
    "other": {
      "armed": "صِف إجابتك للموافقات المعلقة {count}؛ سيتم التقاط رسالتك التالية كسياق للقرار.",
      "deniedWithReason": "تم رفض الموافقات {count}. تم إرسال إجابتك إلى الوكيل.",
      "referencedNotFound": "لم يتم العثور على موافقة معلقة للموافقات المُشار إليها."
    }
  },
  "connections": {
    "title": "نظام الاتصال الشامل",
    "connectedSuccess": "تم الاتصال بـ **{target}** بنجاح!",
    "disconnectedSuccess": "تم قطع الاتصال عن **{target}**. تم مسح الأسرار المحلية.",
    "alreadyConnected": "الهدف **{target}** متصل بالفعل (الحالة: `connected`).",
    "notConnected": "غير متصل بـ '{target}'.",
    "unrecognizedTarget": "الهدف '{target}' غير معروف.",
    "rateLimitExceeded": "تم تجاوز حد المعدل: يمكنك تنفيذ 10 أوامر اتصال كحد أقصى في الدقيقة. يرجى الانتظار.",
    "apiKeyPrompt": "للاتصال بـ **{target}**، قدّم {label} الخاص بك:\n`/connect {id} <your_key>`",
    "localPathPrompt": "للاتصال بـ **{target}**، حدد مسار الدليل المحلي:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "لإكمال تفويض الجهاز لـ **{target}**:\n1. افتح: {url}\n2. أدخل رمز الاقتران: `{code}`",
    "catalogTitle": "كتالوج الاتصالات المتاحة",
    "noActiveConnections": "لم يتم العثور على اتصالات نشطة.\n\n• لربط تكامل: `/connect <target>`\n• لعرض الكتالوج المتاح: `/connections catalog`",
    "usageConnect": "**استخدام أمر الاتصال:**\n`/connect <target> [credential]`\n\n**أمثلة:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nاستخدم `/connections catalog` لعرض جميع الأهداف المتاحة.",
    "usageDisconnect": "الاستخدام: `/disconnect <target>`\nمثال: `/disconnect stripe`",
    "handshakeInProgress": "مصافحة الاتصال قيد التنفيذ بالفعل لهذا الهدف.",
    "pathVerificationFailed": "❌ فشل التحقق من المسار لـ **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ فشل اختبار التحقق لـ **{target}**: {details}",
    "oauthClickLink": "🔗 **اتصل بـ {target}:**\nانقر على الرابط أدناه لتفويض Zavorth:\n[تفويض {target}]({url})",
    "oauthEnded": "⚠️ انتهى تفويض OAuth لـ **{target}**: {details}",
    "activeConnectionsHeader": "**اتصالاتك النشطة ({count}):**",
    "catalogEmpty": "لا توجد أهداف متاحة حاليًا في كتالوج الاتصالات.",
    "statusHeader": "**حالة سلامة الاتصال:**",
    "statusEmpty": "لا توجد اتصالات نشطة للإبلاغ عن حالتها.",
    "guidanceLabel": "💡 **إرشادات:**",
    "reconnectHint": "• لإعادة الاتصال أو ترقية بيانات الاعتماد: `/connect {target} <new_credentials>`",
    "disconnectHint": "• لقطع الاتصال: `/disconnect {target}`",
    "localPathVerifiedSuffix": "تم التحقق من الدليل المحلي في: `{path}`",
    "credentialsVaultSuffix": "تم تشفير بيانات الاعتماد وتخزينها بشكل آمن في الخزنة.",
    "secretStoreFailed": "❌ فشل تخزين بيانات الاعتماد المشفرة لـ **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **اتصل بـ {target} (تدفق رمز الجهاز):**\n1. افتح رابط التفويض: {url}\n2. أكّد التفويض في متصفحك.\n3. سيقوم Zavorth بإكمال المصافحة تلقائيًا.",
    "missingDeviceVerificationUrl": "عنوان URL رابط التحقق من الجهاز مفقود",
    "oauthConnectedSuccess": "✅ تم الاتصال بنجاح بـ **{target}** عبر OAuth2!",
    "oauthExchangeFailed": "❌ فشل تبادل رمز OAuth لـ **{target}**: {details}",
    "oauthListenerFailed": "⚠️ فشل بدء مستمع رد الاتصال OAuth: {details}",
    "oauthConfigActive": "تكوين OAuth لـ **{target}** نشط.",
    "catalogConnectHint": "للاتصال بأي هدف، اكتب: `/connect <target>`",
    "statusLabel": "الحالة",
    "healthLabel": "الصحة",
    "authLabel": "المصادقة",
    "connectedAtLabel": "تاريخ الاتصال",
    "disconnectServiceHint": "• قطع الاتصال بخدمة: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "تم تحديث وضعية الشخصية لـ {id}.",
    "memoryInspected": "مخطط الذاكرة لـ {id}: {count} إدخالات.",
    "memoryCleared": "تم مسح الذاكرة لـ {id}.",
    "pipelineStarted": "تم تفعيل خط المعالجة: {chain}.",
    "invalidSyntax": "صياغة غير صالحة. التنسيق المتوقع: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "الشخصية {id} غير موجودة في السجل."
  },
  "commands": {
    "redeem": {
      "title": "استرداد القسيمة",
      "missing_summary": "رمز القسيمة مفقود.",
      "missing_code": "يرجى تقديم رمز القسيمة: /redeem <CODE>",
      "failed_title": "فشل الاسترداد",
      "success_title": "تم استرداد القسيمة بنجاح!",
      "permissions_granted": "الأذونات الممنوحة",
      "view_menu": "عرض القائمة الجديدة",
      "usage_title": "تعليمات الاستخدام",
      "success": "تم استرداد القسيمة \"{label}\" بنجاح. تم تحديث الأذونات.",
      "failed": "فشل الاسترداد: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "مطلوب الموافقة: {subject}",
      "item": "عنصر #{ordinal} · {subject}",
      "ref": "مرجع: {shortId}",
      "useButtons": "استخدم الأزرار أدناه، أو رد بـ {approve} · {reject}.",
      "noButtons": "لا تحتوي هذه الواجهة على أزرار قابلة للنقر. رد بـ:",
      "listPending": "/perm — عرض الموافقات المعلقة",
      "actions": {
        "approve": {
          "once": "✓ موافقة",
          "session": "✓ موافقة لهذه الجلسة",
          "workspace": "✓ موافقة لمساحة العمل هذه",
          "persistent": "✓ موافقة دائمة"
        },
        "reject": "✗ رفض"
      },
      "queueTitle": "الموافقات المعلّقة ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "تعذر تطبيق التغيير على {path}. تمت استعادة الملفات المكتوبة مسبقًا إلى محتواها السابق.",
        "change_id_not_found": "لم يتم العثور على معرف التغيير. لم يتم التراجع عن أي شيء.",
        "change_id_other_user": "تم إنشاء هذا التغيير بواسطة مستخدم مصرح آخر ولا يمكن التراجع عنه هنا.",
        "changeset_applied": "تم تطبيق مجموعة التغييرات عبر {count} ملف(ملفات).",
        "changeset_failed": "تعذر إكمال تطبيق مجموعة التغييرات.",
        "file_changed": "تغير الملف {path} منذ إنشاء المعاينة. قم بإنشاء معاينة جديدة لتجنب تطبيق رقعة قديمة.",
        "rollback_completed": "اكتمل التراجع: تمت استعادة {count} ملف(ملفات).",
        "rollback_interrupted": "تمت مقاطعة التراجع عند {path}: {reason}. الملفات التي تمت معالجتها تبقى مستعادة.",
        "validation_failed_again": "فشل التحقق مرة أخرى لـ {path}. لم يتم تطبيق التغيير."
      },
      "preview": {
        "build_failed": "فشل التحقق العميق من البناء: {reason}",
        "change_blocked": "تم حظر التغيير لـ {path}: {reason}",
        "changeset_validation_failed": "فشل التحقق لـ {path}؛ لم يتم إنشاء المعاينة.",
        "deep_validation_blocked": "حظر التحقق العميق التغيير لـ {path}.",
        "inform_goal": "صف الهدف الذي تريد أن يحققه selfmod.",
        "no_safe_files": "لم يتم العثور على ملفات آمنة للتعديل لهذا الهدف.",
        "no_registry": "تم تسجيل المعاينة. لا يحتوي هذا العميل على سجل موافقات مركزي، لذلك لا يوجد شيء لاتخاذ قرار بشأنه هنا."
      }
    }
  },
  "command": {
    "backup": {
      "description": "نسخة احتياطية",
      "reset": "إعادة تعيين الحالة"
    },
    "channels": {
      "description": "القنوات المتصلة",
      "doctor": "تشخيص القنوات",
      "gateway": "بوابة القناة",
      "message": "إرسال رسالة بالقناة",
      "pair": "إقران قناة",
      "status": "حالة القنوات",
      "webhooks": "خطافات ويب القناة"
    },
    "chat": {
      "description": "الدردشة مع الوكيل"
    },
    "config": {
      "description": "التكوين",
      "locale": "إعدادات اللغة",
      "rules": "القواعد",
      "setup": "الإعداد الموجَّه",
      "skin": "المظهر"
    },
    "daemon": {
      "deploy": "نشر الخدمة",
      "description": "دورة حياة الخدمة",
      "start": "بدء الخدمة",
      "status": "حالة الخدمة",
      "stop": "إيقاف الخدمة"
    },
    "docs": {
      "description": "التوثيق"
    },
    "doctor": {
      "description": "تشخيص النظام",
      "dns": "فحص DNS",
      "explain": "شرح الفحص",
      "proxy": "فحص الوكيل"
    },
    "help": {
      "description": "مساعدة الأوامر"
    },
    "home": {
      "description": "حالة موجزة والخطوة التالية"
    },
    "install": {
      "browse": "استعراض الإضافات",
      "description": "تثبيت الإضافات",
      "packages": "إدارة الحزم",
      "plugins": "إدارة الملحقات",
      "skills": "إدارة المهارات"
    },
    "memory": {
      "description": "طبقة الذاكرة",
      "search": "البحث في الذاكرة"
    },
    "network": {
      "description": "الشبكة",
      "nodes": "عقد الشبكة",
      "satellite": "القمر الصناعي"
    },
    "security": {
      "description": "الأمان",
      "pairing": "الإقران",
      "qr": "رموز QR",
      "sandbox": "الحماية",
      "secrets": "الأسرار"
    },
    "tasks": {
      "board": "لوحة المهام",
      "cron": "المهام المجدولة",
      "description": "المهام والأتمتة",
      "goals": "الأهداف",
      "swarm": "العمل المتوازي",
      "workflows": "مسارات العمل"
    },
    "version": {
      "description": "إصدار المنتج"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "البحث عن إجراء",
          "preview": "معاينة الإجراء"
        },
        "approvals": {
          "open": "مراجعة الموافقات"
        },
        "diff": {
          "open": "فتح الفروقات"
        },
        "ide": {
          "open": "الفتح في المحرر"
        },
        "providers": {
          "pick": "اختيار النموذج"
        },
        "sandbox": {
          "status": "حالة الحماية"
        },
        "satellite": {
          "foundation": "فحص أساس الأجهزة"
        },
        "swarm": {
          "cloud-pool": "فحص مجمع سحابة السرب",
          "configure": "تهيئة تشغيل السرب",
          "plan": "تخطيط العمل المتوازي"
        },
        "voice": {
          "toggle": "تبديل التنبيه الصوتي"
        }
      }
    },
    "help": {
      "group": {
        "channels": "القنوات",
        "config": "التكوين",
        "core": "الأساسية",
        "operations": "العمليات",
        "plugins": "الملحقات",
        "runtime": "التشغيل",
        "security": "الأمان",
        "system": "النظام"
      }
    },
    "panel": {
      "backupHint": "شغّل `zavorth backup create` لإنشاء نسخة.",
      "channelsHint": "شغّل `zavorth channels <name> pair` لإقران قناة.",
      "channelsStatus": "يُقدَّم مخزون القنوات عبر المسار الأصلي `zavorth channels`.",
      "chatHint": "شغّل `zavorth chat` لبدء سطح الدردشة في الطرفية.",
      "chatStatus": "تُبدأ جلسة الدردشة التفاعلية بواسطة بيئة تشغيل الوكيل.",
      "configHint": "شغّل `zavorth config setup` للمساعد الموجَّه.",
      "daemonHint": "شغّل `zavorth daemon start` لتشغيل بيئة العمل 24/7.",
      "daemonStatus": "تُقدَّم دورة حياة الخدمة عبر المسار الأصلي `zavorth daemon`.",
      "docsHint": "يتم توليد التوثيق عبر خدمة docs.",
      "doctorHint": "شغّل `zavorth doctor` لفحوص الصحة والشبكة وقاعدة البيانات.",
      "doctorStatus": "يُقدَّم التشخيص الكامل عبر المسار الأصلي `zavorth doctor`.",
      "helpHint": "شغّل `zavorth <command>` أو اضغط / داخل الدردشة.",
      "installHint": "شغّل `zavorth install plugins` أو `zavorth install skills` لإدارة الإضافات.",
      "memoryHint": "يتم البحث والفحص في الذاكرة عبر خدمة mnemos.",
      "networkHint": "يتم فحص عقد الشبكة والأقمار وDNS هنا.",
      "securityHint": "شغّل `zavorth secrets` أو `zavorth sandbox` للحالة المباشرة.",
      "securityStatus": "يُقدَّم حالة الخزنة والحماية عبر مسارات الأمان الأصلية.",
      "tasksHint": "تُدار لوحات المهام ومسارات العمل والأهداف وcron هنا.",
      "versionHint": "شغّل `zavorth doctor` للتشخيص الكامل.",
      "versionStatus": "يُعلن إصدار المنتج عبر المسار الأصلي `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter يُرسل. Shift+Enter يضيف سطراً. / يفتح الأوامر. v يبدّل الصوت.",
      "multilineHint": "Shift+Enter لسطر جديد",
      "opsHint": "Tab يبدّل الأقسام. a يوافق. r يرفض. d يؤجل. Ctrl+C يقطع بأمان.",
      "placeholder": "اسأل Zavorth",
      "section": {
        "approvals": "الموافقات",
        "channels": "القنوات",
        "chat": "الدردشة",
        "diffs": "الفروقات",
        "logs": "السجلات",
        "memory": "الذاكرة",
        "providers": "المزودون",
        "sandbox": "الحماية",
        "tasks": "المهام",
        "voice": "الصوت"
      }
    }
  }
});
