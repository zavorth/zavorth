/**
 * Generated builtin catalog for "he" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const he: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "ערוצי Zavorth",
    "envReadiness": "מוכנות סביבה (טוקנים קיימים, ערכים מוסתרים):",
    "nextSteps": "הבאים:",
    "tokenEnvSet": "טוקן סביבה מוגדר",
    "notSet": "לא מוגדר",
    "channelManifests": "מניפסטים של יכולות (מתויגים לפי ערוץ):",
    "noChannelManifests": "לא נמצאו מניפסטים של יכולות מתויגים לפי ערוץ.",
    "tagline": "סביבת הרצה מקומית-תחילה של סוכן AI מנוהל",
    "usage": "שימוש:",
    "usageHome": "בית המוצר (לא מקוון)",
    "usageCapability": "הפעלת יכולת",
    "usageCode": "פתיחת Code TUI",
    "usageHelp": "מסך זה",
    "usageVersion": "הדפסת גרסה",
    "quickStart": "התחלה מהירה:",
    "qsDoctor": "אבחון מוכנות הטרמינל",
    "qsSetup": "הגדרת ספקים ואמון",
    "qsStart": "הפעלת סביבת ההרצה המנוהלת",
    "qsProviders": "מצב ספק",
    "qsHome": "מצב קצר והצעד הבא",
    "qsCapabilities": "רשימת הפקודות המלאה",
    "codeTui": "ממשק קוד TUI:",
    "codeShell": "מעטפת קידוד (אינטראקטיבית)",
    "codeVersion": "גרסת Code TUI",
    "commands": "פקודות:",
    "moreCount": "+{count} נוספים",
    "more": "עוד: zavorth capabilities",
    "panelHelp": "עזרת Zavorth"
  },
  "common": {
    "save": "שמור",
    "saving": "שומר...",
    "cancel": "ביטול",
    "close": "סגירה",
    "confirm": "אישור",
    "delete": "מחיקה",
    "refresh": "רענון",
    "retry": "נסה שוב",
    "search": "חיפוש...",
    "loading": "טוען...",
    "create": "יצירה",
    "creating": "יוצר...",
    "clear": "ניקוי",
    "enabled": "מופעל",
    "disabled": "מושבת",
    "active": "פעיל",
    "inactive": "לא פעיל",
    "status": "סטטוס",
    "actions": "פעולות",
    "details": "פרטים",
    "error": "שגיאה",
    "success": "הצלחה",
    "none": "ללא"
  },
  "app": {
    "tagline": "חבילת פיתוח AI אוטונומית",
    "chat": "צ'אט",
    "files": "קבצים",
    "approvals": "אישורים",
    "memory": "זיכרון Mnemos",
    "plugins": "תוספים",
    "channels": "ערוצים",
    "settings": "הגדרות",
    "workboard": "מטריצת קנבן",
    "automations": "אוטומציות",
    "analytics": "אנליטיקה",
    "title": "שולחן העבודה של Zavorth"
  },
  "chat": {
    "placeholder": "שאל את Zavorth כל דבר או הקצה משימת קידוד...",
    "send": "שלח",
    "stop": "עצור",
    "clearHistory": "נקה היסטוריה",
    "emptyState": "אין עדיין הודעות. שלח פקודה כדי להתחיל.",
    "tokens": "טוקנים",
    "thinking": "חושב...",
    "errorOccurred": "אירעה שגיאה בעת יצירת התשובה."
  },
  "channels": {
    "title": "שער רב-ערוצי",
    "description": "הגדרה וניטור של גשרים לפלטפורמות העברת הודעות חיצוניות.",
    "primaryChannel": "ערוץ ראשי",
    "telegram": "שער Telegram",
    "discord": "שער Discord",
    "slack": "שער Slack",
    "whatsapp": "שער WhatsApp",
    "web": "קונסולת אינטרנט",
    "notConfigured": "לא הוגדר",
    "connected": "מחובר",
    "disconnected": "מנותק"
  },
  "providers": {
    "title": "נתב מודלים LLM",
    "description": "הגדרת ספקי AI ראשיים, פרטי כניסה של API וניתוב משלים.",
    "primaryProvider": "ספק ראשי",
    "primaryModel": "מודל ראשי",
    "fallbackModel": "מודל משלים",
    "apiKey": "מפתח API",
    "saveRoute": "שמור ניתוב",
    "savedSuccessfully": "ניתוב ה-AI נשמר בהצלחה.",
    "saveFailed": "שמירת תצורת ניתוב ה-AI נכשלה.",
    "interview": {
      "choices": {
        "title": "פעולות זמינות:"
      },
      "unreachable": {
        "title": "נקודת הקצה של הספק אינה נגישה",
        "desc": "לא ניתן היה להגיע לבסיס URL שצוין דרך הרשת. יש לוודא את המארח, הפורט או קישוריות הרשת.",
        "choice": {
          "fix_base_url": "עדכון בסיס URL או hostname/port",
          "retry_reachability": "נסה שוב להתחבר",
          "delegate_agent_reachability": "בקש מסוכן Zavorth לאבחן ולהגדיר"
        }
      },
      "tlsFailure": {
        "title": "כשל בלחיצת יד TLS / SSL",
        "desc": "אימות התעודה של SSL/TLS נכשל, או שנקודת הקצה מספקת HTTP רגיל על גבי HTTPS URL.",
        "choice": {
          "switch_to_http": "החלף פרוטוקול ל-HTTP רגיל",
          "allow_self_signed": "קבל תעודות self-signed TLS חתומות-עצמית עבור ספק זה",
          "delegate_agent_tls": "בקש מסוכן Zavorth להגדיר פרמטרים של TLS"
        }
      },
      "authRejected": {
        "title": "אימות נדחה (HTTP 401)",
        "desc": "הספק דחה את פרטי הכניסה של הבקשה. מפתח ה-API חסר, שגוי, או דורש פורמט כותרת הרשאה מותאם אישית.",
        "choice": {
          "update_api_key": "ספק או עדכן מפתח API",
          "custom_auth_header": "שנה את פורמט כותרת ההרשאה",
          "disable_auth": "השתמש במצב ללא אימות (מקומי / ללא מפתח API)"
        }
      },
      "forbidden": {
        "title": "גישה נאסרה (HTTP 403)",
        "desc": "השרת קיבל את הבקשה אך סירב לאשר הרשאה. ייתכן שהדבר מעיד על מאזן API בלתי מספיק, כותרות ארגון חסרות, או הגבלות IP.",
        "choice": {
          "set_org_header": "הוסף כותרת ארגון או פרויקט",
          "update_api_key_forbidden": "השתמש במפתח API אחר עם הרשאות מוגברות",
          "delegate_agent_forbidden": "בקש מסוכן Zavorth לחקור הרשאות API"
        }
      },
      "nonJson": {
        "title": "התקבלה תשובה שאינה JSON",
        "desc": "נקודת הקצה החזירה HTML או טקסט פשוט במקום JSON. ייתכן שבסיס ה-URL מצביע על לוח מחוונים באינטרנט במקום על שורש ה-API.",
        "choice": {
          "adjust_base_path": "התאם את נתיב בסיס ה-URL API",
          "switch_to_stdio": "עבור לפרוטוקול תהליך stdio של command-line",
          "delegate_agent_nonjson": "בקש מסוכן Zavorth לכתוב מתאם מותאם אישית"
        }
      },
      "noModelListing": {
        "title": "גילוי המודלים נכשל (לא רשומים מודלים)",
        "desc": "נקודת הקצה אינה חושפת נקודת קצה סטנדרטית /v1/models או שהחזירה רשימת מודלים ריקה.",
        "choice": {
          "custom_models_endpoint": "ציין נתיב חלופי לנקודת קצה לגילוי מודלים",
          "manual_model_ids": "הזן מזהה/מזהי מודל ידנית",
          "test_direct_chat_model": "בדוק צ'אט ישיר עם מזהה מודל ספציפי",
          "delegate_agent_models": "בקש מסוכן Zavorth לחקור את המודלים הזמינים"
        }
      },
      "unexpectedEnvelope": {
        "title": "מעטפת בקשה/תשובה בלתי צפויה",
        "desc": "נקודת הקצה הגיבה עם JSON, אך סכימת התשובה אינה תואמת לפורמט ה-wire הסטנדרטי התואם ל-OpenAI.",
        "choice": {
          "declarative_wire_mapping": "הגדר מיפוי שדות הצהרתי (Wire Schema Compiler)",
          "switch_known_protocol": "עבור למתאם פרוטוקול מקורי מוכר",
          "delegate_agent_envelope": "בקש מסוכן Zavorth לכתוב מתאם מותאם אישית (דלת 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos זיכרון מתמשך",
    "description": "עובדות הקשר, שחזור וקטורי סמנטי ואחסון ידע של cross-session.",
    "searchFacts": "חיפוש עובדות שנזכרו...",
    "recall": "שחזור ידע",
    "forget": "שכח עובדה",
    "totalFacts": "סך העובדות",
    "noFactsRecorded": "טרם נרשמו עובדות זיכרון."
  },
  "kanban": {
    "title": "מטריצת קאנבאן של נחיל",
    "description": "התקדמות משימות DAG בזמן אמת, הקצאות עובדים ומצבי תיקון.",
    "backlog": "המתנה",
    "inProgress": "בתהליך",
    "review": "בדיקה",
    "autoRepairLane": "תיקון אוטומטי",
    "done": "הושלם",
    "createTask": "משימה חדשה",
    "taskTitle": "כותרת משימה",
    "priority": "עדיפות"
  },
  "autoRepair": {
    "title": "תיקון אוטומטי בלולאה סגורה",
    "description": "אבחון אוטונומי, יצירת תיקונים, אימות בדיקות והתאוששות באמצעות החזרה לאחור.",
    "resolvingFailure": "מטפל בכשל האירוע...",
    "patchApplied": "תיקון מדויק הוחל.",
    "testsPassing": "בדיקות האימות עוברות בהצלחה.",
    "rollbackRecovered": "החזרה לאחור מדויקת שוחזרה בבטחה.",
    "incidentHistory": "היסטוריית אירועים"
  },
  "codeGraph": {
    "title": "גרף בסיס הקוד AST",
    "description": "הגדרות סמלים, תלותיות קוראים של cross-file וניתוח השפעה.",
    "symbolsIndexed": "סמלים שנוספו לאינדקס",
    "callGraph": "גרף קריאות",
    "impactAnalysis": "ניתוח השפעה",
    "callerDependencies": "תלותיות קוראים"
  },
  "diffReview": {
    "title": "סקירת דיפ באופן ספקולטיבי",
    "description": "דירוג סיכון לפני קומיט, הגנה על חוזים וביקורת אבטחה.",
    "riskRating": "דירוג סיכון",
    "securityAudit": "ביקורת אבטחה",
    "secretCheck": "בדיקת דליפת סודות",
    "breakingChanges": "בדיקת שינויים שוברי חוזה",
    "approved": "אושר",
    "rejected": "נדחה"
  },
  "approvals": {
    "title": "שער בטיחות ביצוע",
    "description": "סקירה ואישור של קריאות כלים רגישות, כתיבת קבצים והרצת פקודות מעטפת.",
    "pendingApprovals": "אישורים ממתינים",
    "approve": "אישור",
    "reject": "דחייה",
    "riskLevel": "רמת סיכון",
    "commandPreview": "תצוגה מקדימה של הפקודה",
    "noPendingApprovals": "אין אישורים ממתינים."
  },
  "settings": {
    "title": "הגדרות מערכת",
    "language": "שפה",
    "theme": "ערכת נושא",
    "logLevel": "רמת לוג",
    "resetDefaults": "איפוס לברירות מחדל"
  },
  "approval": {
    "prompt": {
      "hint": "השתמשו בפקדים האינטראקטיביים, השיבו במספר האפשרות, או תארו את ההחלטה שלכם במילים שלכם.",
      "clarificationNeeded": "לא הצלחתי לקבוע את החלטתך בוודאות. אנא בחר מספר אפשרות או לחץ על אחד מהכפתורים.",
      "entry": "{ordinal}[{risk}] {label} — סימוכין {ref}"
    },
    "choices": {
      "header": "בחר כיצד לטפל בפעולה זו:",
      "once": "הפעלה חד-פעמית",
      "session": "להפעלה זו",
      "always": "אישור תמידי",
      "defer": "דחייה / השהיה",
      "deny": "דחייה",
      "other": "התאמה / מותאם אישית",
      "descriptions": {
        "once": "אישור הרצה זו בלבד",
        "session": "שמירה להפעלה הנוכחית",
        "always": "שמירה קבועה עבור tool/pattern זה",
        "defer": "השהיית ההרצה מבלי לחסום או לבטל",
        "deny": "חסימת ההרצה באופן מיידי",
        "other": "מתן הנחיות הכוונה או פרמטרים ששונו"
      }
    },
    "receipt": {
      "approved": "אושר {ref} ({choice}).",
      "denied": "נדחה אישור {ref}.",
      "notFound": "לא נמצא אישור ממתין עבור {ref}.",
      "resolvedApprovedElsewhere": "הוכרע במקום אחר: האישור {ref} אושר במשטח אחר. אין צורך בפעולה כאן.",
      "resolvedDeniedElsewhere": "הוכרע במקום אחר: האישור {ref} נדחה במשטח אחר. אין צורך בפעולה כאן."
    },
    "bulk": {
      "approvedAll": "אושרו כל אישורי ה-{count} ({choice}).",
      "deniedAll": "נדחו אישורי {count}.",
      "approvedPartial": "אושרו {resolved} מתוך {total} אישורים ({choice}).",
      "deniedPartial": "נדחו {resolved} מתוך {total} אישורים.",
      "notFound": "לא נמצא אישור ממתין עבור הכול."
    },
    "other": {
      "armed": "תאר את תשובתך עבור {count} אישורים ממתינים; ההודעה הבאה שלך תיקלט כהקשר ההחלטה.",
      "deniedWithReason": "נדחו אישורי {count}. תשובתך הועברה לסוכן.",
      "referencedNotFound": "לא נמצאו אישורים ממתינים עבור האישורים שהוזכרו."
    }
  },
  "connections": {
    "title": "מערכת חיבור אוניברסלית",
    "connectedSuccess": "החיבור אל **{target}** בוצע בהצלחה!",
    "disconnectedSuccess": "החיבור אל **{target}** נותק. הסודות המקומיים נמחקו.",
    "alreadyConnected": "היעד **{target}** כבר מחובר (מצב: `connected`).",
    "notConnected": "אין חיבור אל '{target}'.",
    "unrecognizedTarget": "היעד '{target}' אינו מזוהה.",
    "rateLimitExceeded": "חריגה ממגבלת הקצב: ניתן להריץ עד 10 פקודות חיבור בדקה. נא להמתין.",
    "apiKeyPrompt": "כדי להתחבר אל **{target}**, ספק את ה-{label} שלך:\n`/connect {id} <your_key>`",
    "localPathPrompt": "כדי להתחבר אל **{target}**, ציין את נתיב התיקייה המקומית:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "כדי להשלים אימות מכשיר עבור **{target}**:\n1. פתח: {url}\n2. הזן קוד צימוד: `{code}`",
    "catalogTitle": "קטלוג החיבורים הזמינים",
    "noActiveConnections": "לא נמצאו חיבורים פעילים.\n\n• חבר אינטגרציה: `/connect <target>`\n• הצג את הקטלוג הזמין: `/connections catalog`",
    "usageConnect": "**שימוש בפקודת חיבור:**\n`/connect <target> [credential]`\n\n**דוגמאות:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nהשתמש ב-`/connections catalog` כדי לצפות בכל היעדים הזמינים.",
    "usageDisconnect": "שימוש: `/disconnect <target>`\nדוגמה: `/disconnect stripe`",
    "handshakeInProgress": "לידת ידיים לחיבור כבר מתבצעת עבור יעד זה.",
    "pathVerificationFailed": "❌ אימות הנתיב נכשל עבור **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ פינג האימות נכשל עבור **{target}**: {details}",
    "oauthClickLink": "🔗 **חיבור {target}:**\nלחץ על הקישור למטה כדי לאשר את Zavorth:\n[אישור {target}]({url})",
    "oauthEnded": "⚠️ הרשאת OAuth הסתיימה עבור **{target}**: {details}",
    "activeConnectionsHeader": "**החיבורים הפעילים שלך ({count}):**",
    "catalogEmpty": "אין כרגע יעדים זמינים בקטלוג החיבורים.",
    "statusHeader": "**מצב תקינות החיבורים:**",
    "statusEmpty": "אין חיבורים פעילים לדיווח מצב.",
    "guidanceLabel": "💡 **הנחיה:**",
    "reconnectHint": "• להתחברות מחדש או לשדרוג פרטי גישה: `/connect {target} <new_credentials>`",
    "disconnectHint": "• לניתוק: `/disconnect {target}`",
    "localPathVerifiedSuffix": "התיקייה המקומית אומתה בנתיב: `{path}`",
    "credentialsVaultSuffix": "פרטי הגישה הוצפנו ונשמרו בצורה מאובטחת בכספת.",
    "secretStoreFailed": "❌ אחסון פרטי הגישה המוצפנים עבור **{target}** נכשל: {details}",
    "deviceCodeFlowInstructions": "🔑 **חיבור {target} (זרימת קוד מכשיר):**\n1. פתח את קישור האישור: {url}\n2. אשר את ההרשאה בדפדפן שלך.\n3. Zavorth ישלים את לידת הידיים באופן אוטומטי.",
    "missingDeviceVerificationUrl": "חסר אימות מכשיר URL",
    "oauthConnectedSuccess": "✅ התחברות בהצלחה אל **{target}** באמצעות OAuth2!",
    "oauthExchangeFailed": "❌ החלפת אסימון OAuth נכשלה עבור **{target}**: {details}",
    "oauthListenerFailed": "⚠️ נכשל בהפעלת מאזין ה-callback של OAuth: {details}",
    "oauthConfigActive": "תצורת OAuth עבור **{target}** פעילה.",
    "catalogConnectHint": "כדי להתחבר ליעד כלשהו, הקלד: `/connect <target>`",
    "statusLabel": "סטטוס",
    "healthLabel": "תקינות",
    "authLabel": "אימות",
    "connectedAtLabel": "התחבר ב-",
    "disconnectServiceHint": "• ניתוק שירות: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "מצב הפרסונה עודכן עבור {id}.",
    "memoryInspected": "גרף הזיכרון עבור {id}: {count} רשומות.",
    "memoryCleared": "הזיכרון נוקה עבור {id}.",
    "pipelineStarted": "צינור העיבוד הופעל: {chain}.",
    "invalidSyntax": "תחביר שגוי. הפורמט הצפוי: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "פרסונה {id} לא נמצאה ברישום."
  },
  "commands": {
    "redeem": {
      "title": "מימוש קופון",
      "missing_summary": "חסר קוד קופון.",
      "missing_code": "אנא ספק את קוד הקופון: /redeem <CODE>",
      "failed_title": "הגאולה נכשלה",
      "success_title": "קופון מומש בהצלחה!",
      "permissions_granted": "הרשאות ניתנו",
      "view_menu": "הצג תפריט חדש",
      "usage_title": "הוראות שימוש",
      "success": "קופון \"{label}\" מומש בהצלחה. ההרשאות עודכנו.",
      "failed": "המימוש נכשל: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "נדרש אישור: {subject}",
      "item": "פריט #{ordinal} · {subject}",
      "ref": "הפניה: {shortId}",
      "useButtons": "השתמש בלחצנים שלמטה, או השב עם {approve} · {reject}.",
      "noButtons": "למשטח זה אין לחצנים שניתן ללחוץ עליהם. השב עם:",
      "listPending": "/perm — הצגת רשימת אישורים ממתינים",
      "actions": {
        "approve": {
          "once": "✓ אשר",
          "session": "✓ אשר לסשן זה",
          "workspace": "✓ אשר לסביבת עבודה זו",
          "persistent": "✓ אשר לצמיתות"
        },
        "reject": "✗ דחה"
      },
      "queueTitle": "אישורים ממתינים ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "לא ניתן להחיל את השינוי על {path}. הקבצים שכבר נכתבו הוחזרו לתוכנם הקודם.",
        "change_id_not_found": "מזהה השינוי לא נמצא. לא בוצע שחזור.",
        "change_id_other_user": "שינוי זה נוצר על ידי משתמש מורשה אחר ולא ניתן לשחזרו כאן.",
        "changeset_applied": "קבוצת השינויים הוחלה על {count} קובץ/קבצים.",
        "changeset_failed": "לא ניתן להשלים את החלת קבוצת השינויים.",
        "file_changed": "הקובץ {path} השתנה מאז שנוצרה התצוגה המקדימה. צור תצוגה מקדימה חדשה כדי להימנע מהחלת טלאי שאינו עדכני.",
        "rollback_completed": "השחזור הושלם: {count} קובץ/קבצים שוחזרו.",
        "rollback_interrupted": "השחזור הופסק ב-{path}: {reason}. הקבצים שכבר עובדו נותרו משוחזרים.",
        "validation_failed_again": "האימות נכשל שוב עבור {path}. השינוי לא הוחל."
      },
      "preview": {
        "build_failed": "אימות בנייה עמוק נכשל: {reason}",
        "change_blocked": "השינוי נחסם עבור {path}: {reason}",
        "changeset_validation_failed": "האימות נכשל עבור {path}; התצוגה המקדימה לא נוצרה.",
        "deep_validation_blocked": "אימות עמוק חסם את השינוי עבור {path}.",
        "inform_goal": "תאר את המטרה שברצונך שה-selfmod ישיג.",
        "no_safe_files": "לא נמצאו קבצים בטוחים לשינוי עבור מטרה זו.",
        "no_registry": "התצוגה המקדימה נרשמה. לסביבת הריצה הזו אין רישום אישורים מרכזי, לכן אין מה להחליט כאן."
      }
    }
  },
  "command": {
    "backup": {
      "description": "גיבוי",
      "reset": "איפוס מצב"
    },
    "channels": {
      "description": "ערוצים מחוברים",
      "doctor": "אבחון ערוצים",
      "gateway": "שער ערוץ",
      "message": "שליחת הודעה בערוץ",
      "pair": "צימוד ערוץ",
      "status": "מצב ערוצים",
      "webhooks": "וובחוקים של ערוץ"
    },
    "chat": {
      "description": "צ'אט עם הסוכן"
    },
    "config": {
      "description": "תצורה",
      "locale": "הגדרות שפה",
      "rules": "כללים",
      "setup": "התקנה מודרכת",
      "skin": "מראה"
    },
    "daemon": {
      "deploy": "פריסת דמון",
      "description": "מחזור חיים של דמון",
      "start": "הפעלת דמון",
      "status": "מצב דמון",
      "stop": "עצירת דמון"
    },
    "docs": {
      "description": "תיעוד"
    },
    "doctor": {
      "description": "אבחון מערכת",
      "dns": "בדיקת DNS",
      "explain": "הסבר בדיקה",
      "proxy": "בדיקת פרוקסי"
    },
    "help": {
      "description": "עזרת פקודות"
    },
    "home": {
      "description": "מצב תמציתי והשלב הבא"
    },
    "install": {
      "browse": "עיון בתוספים",
      "description": "התקנת תוספים",
      "packages": "ניהול חבילות",
      "plugins": "ניהול תוספים",
      "skills": "ניהול כישורים"
    },
    "memory": {
      "description": "שכבת זיכרון",
      "search": "חיפוש בזיכרון"
    },
    "network": {
      "description": "רשת",
      "nodes": "צמתי רשת",
      "satellite": "לוויין"
    },
    "security": {
      "description": "אבטחה",
      "pairing": "צימוד",
      "qr": "קודי QR",
      "sandbox": "ארגז חול",
      "secrets": "סודות"
    },
    "tasks": {
      "board": "לוח משימות",
      "cron": "משימות מתוזמנות",
      "description": "משימות ואוטומציה",
      "goals": "מטרות",
      "swarm": "עבודה מקבילה",
      "workflows": "תהליכי עבודה"
    },
    "version": {
      "description": "גרסת המוצר"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "חיפוש פעולה",
          "preview": "תצוגה מוקדמת לפעולה"
        },
        "approvals": {
          "open": "בדיקת אישורים"
        },
        "diff": {
          "open": "פתיחת הבדלים"
        },
        "ide": {
          "open": "פתיחה בעורך"
        },
        "providers": {
          "pick": "בחירת מודל"
        },
        "sandbox": {
          "status": "מצב ארגז חול"
        },
        "satellite": {
          "foundation": "בדיקת בסיס המכשירים"
        },
        "swarm": {
          "cloud-pool": "בדיקת מאגר הענן של הנחיל",
          "configure": "הגדרת הרצת נחיל",
          "plan": "תכנון עבודה מקבילה"
        },
        "voice": {
          "toggle": "החלפת התעוררות קולית"
        }
      }
    },
    "help": {
      "group": {
        "channels": "ערוצים",
        "config": "תצורה",
        "core": "עיקריים",
        "operations": "תפעול",
        "plugins": "תוספים",
        "runtime": "ריצה",
        "security": "אבטחה",
        "system": "מערכת"
      }
    },
    "panel": {
      "backupHint": "הרץ `zavorth backup create` ליצירת תמונת מצב.",
      "channelsHint": "הרץ `zavorth channels <name> pair` לצימוד ערוץ.",
      "channelsStatus": "מלאי הערוצים מסופק דרך הנתיב המקומי `zavorth channels`.",
      "chatHint": "הרץ `zavorth chat` להפעלת ממשק הצ'אט בטרמינל.",
      "chatStatus": "הפעלת הצ'אט האינטראקטיבי מתבצעת על ידי סביבת הרצת הסוכן.",
      "configHint": "הרץ `zavorth config setup` לאשף המודריך.",
      "daemonHint": "הרץ `zavorth daemon start` להפעלת סביבת הרצה 24/7.",
      "daemonStatus": "מחזור חייו של הדמון מסופק דרך הנתיב המקומי `zavorth daemon`.",
      "docsHint": "יצירת התיעוד מתבצעת על ידי שירות docs.",
      "doctorHint": "הרץ `zavorth doctor` לבדיקות בריאות, רשת ומסד נתונים.",
      "doctorStatus": "האבחון המלא מסופק דרך הנתיב המקומי `zavorth doctor`.",
      "helpHint": "הרץ `zavorth <command>` או לחץ / בתוך הצ'אט.",
      "installHint": "הרץ `zavorth install plugins` או `zavorth install skills` לניהול תוספים.",
      "memoryHint": "חיפוש ובחינה בזיכרון מתבצעים על ידי שירות mnemos.",
      "networkHint": "צמתי רשת, לוויינים ו-DNS נבחנים כאן.",
      "securityHint": "הרץ `zavorth secrets` או `zavorth sandbox` למצב חי.",
      "securityStatus": "מצב הכספת וארגז החול מסופק דרך נתיבי האבטחה המקומיים.",
      "tasksHint": "לוחות משימות, תהליכים, מטרות ו-cron מנוהלים כאן.",
      "versionHint": "הרץ `zavorth doctor` לאבחון המערכת המלא.",
      "versionStatus": "גרסת המוצר מדווחת דרך הנתיב המקומי `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter שולח. Shift+Enter מוסיף שורה. / פותח פקודות. v מחליף קול.",
      "multilineHint": "Shift+Enter לשורה חדשה",
      "opsHint": "Tab מחליף אזורים. a מאשר. r מסרב. d מעכב. Ctrl+C מפסיק בבטחה.",
      "placeholder": "שאל את Zavorth",
      "section": {
        "approvals": "אישורים",
        "channels": "ערוצים",
        "chat": "צ'אט",
        "diffs": "הבדלים",
        "logs": "יומנים",
        "memory": "זיכרון",
        "providers": "ספקים",
        "sandbox": "ארגז חול",
        "tasks": "משימות",
        "voice": "קול"
      }
    }
  }
});
