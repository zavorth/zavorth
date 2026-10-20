/**
 * Generated builtin catalog for "hi" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const hi: LocalizationCatalog = overlayOnEnglish({
  "common": {
    "save": "सहेजें",
    "saving": "सहेजा जा रहा है...",
    "cancel": "रद्द करें",
    "close": "बंद करें",
    "confirm": "पुष्टि करें",
    "delete": "हटाएं",
    "refresh": "रीफ्रेश करें",
    "retry": "पुनः प्रयास करें",
    "search": "खोजें...",
    "loading": "लोड हो रहा है...",
    "create": "बनाएं",
    "creating": "बनाया जा रहा है...",
    "clear": "साफ़ करें",
    "enabled": "सक्रिय",
    "disabled": "निष्क्रिय",
    "active": "सक्रिय",
    "inactive": "निष्क्रिय",
    "status": "स्थिति",
    "actions": "क्रियाएं",
    "details": "विवरण",
    "error": "त्रुटि",
    "success": "सफलता",
    "none": "कोई नहीं"
  },
  "app": {
    "title": "Zavorth डेस्कटॉप",
    "tagline": "स्वायत्त AI विकास सुइट",
    "chat": "चैट",
    "files": "फ़ाइलें",
    "approvals": "अनुमोदन",
    "memory": "Mnemos मेमोरी",
    "plugins": "प्लगइन्स",
    "channels": "चैनल",
    "settings": "सेटिंग्स",
    "workboard": "कानबैन मैट्रिक्स",
    "automations": "ऑटोमेशन",
    "analytics": "एनालिटिक्स"
  },
  "chat": {
    "placeholder": "Zavorth से कुछ भी पूछें या एक कोडिंग मिशन सौंपें...",
    "send": "भेजें",
    "stop": "रोकें",
    "clearHistory": "इतिहास साफ़ करें",
    "emptyState": "अभी कोई संदेश नहीं है। शुरू करने के लिए एक प्रॉम्प्ट भेजें।",
    "tokens": "टोकन",
    "thinking": "सोच रहा है...",
    "errorOccurred": "प्रतिक्रिया जनरेट करते समय एक त्रुटि हुई।"
  },
  "channels": {
    "title": "मल्टी-चैनल गेटवे",
    "description": "बाहरी संदेश प्लेटफ़ॉर्म ब्रिज कॉन्फ़िगर और मॉनिटर करें।",
    "primaryChannel": "प्राथमिक चैनल",
    "telegram": "टेलीग्राम गेटवे",
    "discord": "डिस्कॉर्ड गेटवे",
    "slack": "स्लैक गेटवे",
    "whatsapp": "व्हाट्सएप गेटवे",
    "web": "वेब कंसोल",
    "notConfigured": "कॉन्फ़िगर नहीं किया गया",
    "connected": "कनेक्टेड",
    "disconnected": "डिस्कनेक्टेड"
  },
  "providers": {
    "title": "LLM मॉडल राउटर",
    "description": "प्राथमिक AI प्रदाता, API क्रेडेंशियल और फ़ॉलबैक राउटिंग कॉन्फ़िगर करें।",
    "primaryProvider": "प्राथमिक प्रदाता",
    "primaryModel": "प्राथमिक मॉडल",
    "fallbackModel": "फ़ॉलबैक मॉडल",
    "apiKey": "API कुंजी",
    "saveRoute": "राउट सहेजें",
    "savedSuccessfully": "AI राउट सफलतापूर्वक सहेजा गया।",
    "saveFailed": "AI राउट कॉन्फ़िगरेशन सहेजने में विफल।",
    "interview": {
      "choices": {
        "title": "उपलब्ध क्रियाएँ:"
      },
      "unreachable": {
        "title": "प्रदाता एंडपॉइंट अपुलप्य",
        "desc": "निर्दिष्ट बेस URL तक नेटवर्क के माध्यम से नहीं पहुँचा जा सका। कृपया होस्ट, पोर्ट या नेटवर्क कनेक्टिविटी सत्यापित करें।",
        "choice": {
          "fix_base_url": "बेस URL या hostname/port अपडेट करें",
          "retry_reachability": "कनेक्शन पुनः प्रयास करें",
          "delegate_agent_reachability": "निदान और कॉन्फ़िगरेशन के लिए Zavorth एजेंट से पूछें"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL हैंडशेक विफलता",
        "desc": "SSL/TLS प्रमाणपत्र सत्यापन विफल हो गया या एंडपॉइंट किसी HTTPS URL पर सादा HTTP सर्व कर रहा है।",
        "choice": {
          "switch_to_http": "प्रोटोकॉल को सादे HTTP में बदलें",
          "allow_self_signed": "इस प्रदाता के लिए self-signed TLS प्रमाणपत्र स्वीकार करें",
          "delegate_agent_tls": "TLS पैरामीटर कॉन्फ़िगर करने के लिए Zavorth एजेंट से पूछें"
        }
      },
      "authRejected": {
        "title": "प्रमाणीकरण अस्वीकृत (HTTP 401)",
        "desc": "प्रदाता ने अनुरोध क्रेडेंशियल अस्वीकार कर दिए। API कुंजी अनुपलब्ध, अमान्य है, या एक कस्टम ऑथराइज़ेशन हेडर प्रारूप की आवश्यकता है।",
        "choice": {
          "update_api_key": "API कुंजी प्रदान करें या अपडेट करें",
          "custom_auth_header": "ऑथराइज़ेशन हेडर प्रारूप बदलें",
          "disable_auth": "बिना प्रमाणीकरण मोड का उपयोग करें (स्थानीय / कोई API कुंजी नहीं)"
        }
      },
      "forbidden": {
        "title": "पहुँच निषिद्ध (HTTP 403)",
        "desc": "सर्वर ने अनुरोध प्राप्त किया लेकिन प्राधिकरण अस्वीकार कर दिया। यह अपर्याप्त API क्रेडिट, अनुपलब्ध संगठन हेडर, या IP प्रतिबंधों का संकेत हो सकता है।",
        "choice": {
          "set_org_header": "संगठन या प्रोजेक्ट हेडर जोड़ें",
          "update_api_key_forbidden": "उच्च अनुमतियों वाली एक भिन्न API कुंजी का उपयोग करें",
          "delegate_agent_forbidden": "API अनुमतियों की जाँच के लिए Zavorth एजेंट से पूछें"
        }
      },
      "nonJson": {
        "title": "गैर-JSON प्रतिक्रिया प्राप्त हुई",
        "desc": "एंडपॉइंट ने JSON के स्थान पर HTML या सादा टेक्स्ट लौटाया। आधारभूत URL संभवतः API रूट के बजाय एक वेब डैशबोर्ड की ओर इशारा करता है।",
        "choice": {
          "adjust_base_path": "आधार URL API पथ समायोजित करें",
          "switch_to_stdio": "command-line stdio प्रोसेस प्रोटोकॉल पर स्विच करें",
          "delegate_agent_nonjson": "कस्टम एडॉप्टर लिखने के लिए Zavorth Agent से कहें"
        }
      },
      "noModelListing": {
        "title": "मॉडल खोज विफल (कोई मॉडल सूचीबद्ध नहीं)",
        "desc": "एंडपॉइंट एक मानक /v1/models एंडपॉइंट उजागर नहीं करता या खाली मॉडल सूची लौटाता है।",
        "choice": {
          "custom_models_endpoint": "वैकल्पिक मॉडल खोज एंडपॉइंट पथ निर्दिष्ट करें",
          "manual_model_ids": "मॉडल ID मैन्युअल रूप से दर्ज करें",
          "test_direct_chat_model": "किसी विशिष्ट मॉडल ID के साथ डायरेक्ट चैट परीक्षण करें",
          "delegate_agent_models": "उपलब्ध मॉडलों पर शोध करने के लिए Zavorth Agent से कहें"
        }
      },
      "unexpectedEnvelope": {
        "title": "अप्रत्याशित अनुरोध/प्रतिक्रिया एनवेलप",
        "desc": "एंडपॉइंट ने JSON के साथ प्रतिक्रिया दी, लेकिन प्रतिक्रिया स्कीमा मानक OpenAI-संगत वायर फॉर्मेट से मेल नहीं खाती।",
        "choice": {
          "declarative_wire_mapping": "घोषणात्मक फ़ील्ड मैपिंग कॉन्फ़िगर करें (Wire Schema Compiler)",
          "switch_known_protocol": "किसी ज्ञात नेटिव प्रोटोकॉल एडॉप्टर पर स्विच करें",
          "delegate_agent_envelope": "कस्टम एडॉप्टर लिखने के लिए Zavorth Agent से कहें (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos स्थायी मेमोरी",
    "description": "संदर्भ तथ्य, सिमेंटिक वेक्टर रिकॉल, और cross-session ज्ञान भंडारण।",
    "searchFacts": "याद किए गए तथ्य खोजें...",
    "recall": "ज्ञान पुनः प्राप्त करें",
    "forget": "तथ्य भूलें",
    "totalFacts": "कुल तथ्य",
    "noFactsRecorded": "अभी तक कोई मेमोरी तथ्य दर्ज नहीं किया गया है।"
  },
  "kanban": {
    "title": "स्वार्म कानबान मैट्रिक्स",
    "description": "रीयल-टाइम कार्य DAG प्रगति, वर्कर असाइनमेंट और मरम्मत स्थितियाँ।",
    "backlog": "बैकलॉग",
    "inProgress": "प्रगति में",
    "review": "समीक्षा",
    "autoRepairLane": "ऑटो-रिपेयर",
    "done": "पूर्ण",
    "createTask": "नया कार्य",
    "taskTitle": "कार्य शीर्षक",
    "priority": "प्राथमिकता"
  },
  "autoRepair": {
    "title": "क्लोज़्ड-लूप ऑटो-रिपेयर",
    "description": "स्वायत्त निदान, पैच जनरेशन, परीक्षण सत्यापन और रोलबैक रिकवरी।",
    "resolvingFailure": "घटना विफलता का समाधान किया जा रहा है...",
    "patchApplied": "सटीक पैच लागू किया गया।",
    "testsPassing": "सत्यापन परीक्षण सफल।",
    "rollbackRecovered": "सटीक रोलबैक सुरक्षित रूप से पुनर्स्थापित।",
    "incidentHistory": "घटना इतिहास"
  },
  "codeGraph": {
    "title": "AST कोडबेस ग्राफ़",
    "description": "प्रतीक परिभाषाएँ, cross-file कॉलर निर्भरताएँ, और प्रभाव विश्लेषण।",
    "symbolsIndexed": "अनुक्रमित प्रतीक",
    "callGraph": "कॉल ग्राफ़",
    "impactAnalysis": "प्रभाव विश्लेषण",
    "callerDependencies": "कॉलर निर्भरताएँ"
  },
  "diffReview": {
    "title": "अनुमानित डिफ़ समीक्षा",
    "description": "प्री-कमिट जोखिम स्कोरिंग, अनुबंध सुरक्षा और सुरक्षा ऑडिट।",
    "riskRating": "जोखिम रेटिंग",
    "securityAudit": "सुरक्षा ऑडिट",
    "secretCheck": "गोपनीय जानकारी रिसाव जाँच",
    "breakingChanges": "अनुबंध अपरिवर्तनीयता जाँच",
    "approved": "स्वीकृत",
    "rejected": "अस्वीकृत"
  },
  "approvals": {
    "title": "निष्पादन सुरक्षा गेट",
    "description": "संवेदनशील टूल कॉल, फ़ाइल लेखन और शेल निष्पादन की समीक्षा और अनुमोदन करें।",
    "pendingApprovals": "लंबित अनुमोदन",
    "approve": "अनुमोदित करें",
    "reject": "अस्वीकार करें",
    "riskLevel": "जोखिम स्तर",
    "commandPreview": "कमांड पूर्वावलोकन",
    "noPendingApprovals": "कोई लंबित अनुमोदन आवश्यक नहीं है।"
  },
  "settings": {
    "title": "सिस्टम सेटिंग्स",
    "language": "भाषा",
    "theme": "थीम",
    "logLevel": "लॉग स्तर",
    "resetDefaults": "डिफ़ॉल्ट पर रीसेट करें"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — संदर्भ {ref}",
      "hint": "इंटरैक्टिव नियंत्रणों का उपयोग करें, विकल्प संख्या से उत्तर दें, या अपने शब्दों में अपना निर्णय बताएं।",
      "clarificationNeeded": "मैं आपका निर्णय निश्चित रूप से नहीं पहचान सका। कृपया कोई विकल्प संख्या चुनें या किसी बटन पर क्लिक करें।"
    },
    "choices": {
      "header": "इस क्रिया को कैसे संभालें, चुनें:",
      "once": "एक बार चलाएँ",
      "session": "यह सत्र",
      "always": "हमेशा अनुमति दें",
      "defer": "स्थगित करें / रोकें",
      "deny": "अस्वीकार करें",
      "other": "समायोजित करें / कस्टम",
      "descriptions": {
        "once": "केवल इस निष्पादन की अनुमति दें",
        "session": "वर्तमान सत्र के लिए याद रखें",
        "always": "इस tool/pattern के लिए स्थायी रूप से याद रखें",
        "defer": "ब्लॉक या रद्द किए बिना निष्पादन रोकें",
        "deny": "निष्पादन को तुरंत रोकें",
        "other": "स्टीयरिंग निर्देश या बदले हुए पैरामीटर प्रदान करें"
      }
    },
    "receipt": {
      "approved": "{ref} ({choice}) स्वीकृत किया गया।",
      "denied": "स्वीकृति {ref} अस्वीकार की गई।",
      "notFound": "{ref} के लिए कोई लंबित स्वीकृति नहीं मिली।",
      "resolvedApprovedElsewhere": "अन्यत्र हल हुआ: स्वीकृति {ref} को दूसरी सतह पर स्वीकृत किया गया था। यहाँ कोई कार्रवाई आवश्यक नहीं है।",
      "resolvedDeniedElsewhere": "अन्यत्र हल हुआ: स्वीकृति {ref} को दूसरी सतह पर अस्वीकार किया गया था। यहाँ कोई कार्रवाई आवश्यक नहीं है।"
    },
    "bulk": {
      "approvedAll": "सभी {count} स्वीकृति(यों) को स्वीकृत किया गया ({choice})।",
      "deniedAll": "{count} स्वीकृति(यों) को अस्वीकार किया गया।",
      "approvedPartial": "{total} स्वीकृति(यों) में से {resolved} को स्वीकृत किया गया ({choice})।",
      "deniedPartial": "{total} स्वीकृति(यों) में से {resolved} को अस्वीकार किया गया।",
      "notFound": "सभी के लिए कोई लंबित स्वीकृति नहीं मिली।"
    },
    "other": {
      "armed": "{count} लंबित स्वीकृति(यों) के लिए अपना उत्तर बताएं; आपका अगला संदेश निर्णय संदर्भ के रूप में लिया जाएगा।",
      "deniedWithReason": "{count} स्वीकृति(यों) को अस्वीकार किया गया। आपका उत्तर एजेंट को भेज दिया गया।",
      "referencedNotFound": "संदर्भित स्वीकृतियों के लिए कोई लंबित स्वीकृति नहीं मिली।"
    }
  },
  "connections": {
    "title": "यूनिवर्सल कनेक्शन सबसिस्टम",
    "connectedSuccess": "**{target}** से सफलतापूर्वक कनेक्ट हो गया!",
    "disconnectedSuccess": "**{target}** से डिस्कनेक्ट हो गया। लोकल सीक्रेट्स हटा दिए गए।",
    "alreadyConnected": "टारगेट **{target}** पहले से कनेक्टेड है (स्टेटस: `connected`)।",
    "notConnected": "'{target}' से कनेक्टेड नहीं है।",
    "unrecognizedTarget": "टारगेट '{target}' पहचाना नहीं गया।",
    "rateLimitExceeded": "रेट लिमिट पार हो गई: आप प्रति मिनट अधिकतम 10 कनेक्शन कमांड निष्पादित कर सकते हैं। कृपया प्रतीक्षा करें।",
    "apiKeyPrompt": "**{target}** से कनेक्ट करने के लिए, अपना {label} प्रदान करें:\n`/connect {id} <your_key>`",
    "localPathPrompt": "**{target}** से कनेक्ट करने के लिए, लोकल डायरेक्टरी पथ निर्दिष्ट करें:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "**{target}** के लिए डिवाइस ऑथराइज़ेशन पूरा करने के लिए:\n1. खोलें: {url}\n2. पेयरिंग कोड दर्ज करें: `{code}`",
    "catalogTitle": "उपलब्ध कनेक्शन कैटलॉग",
    "noActiveConnections": "कोई सक्रिय कनेक्शन नहीं मिला।\n\n• एक इंटीग्रेशन कनेक्ट करें: `/connect <target>`\n• उपलब्ध कैटलॉग देखें: `/connections catalog`",
    "usageConnect": "**कनेक्ट कमांड का उपयोग:**\n`/connect <target> [credential]`\n\n**उदाहरण:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nसभी उपलब्ध टारगेट देखने के लिए `/connections catalog` का उपयोग करें।",
    "usageDisconnect": "उपयोग: `/disconnect <target>`\nउदाहरण: `/disconnect stripe`",
    "handshakeInProgress": "इस टारगेट के लिए एक कनेक्शन हैंडशेक पहले से चल रहा है।",
    "pathVerificationFailed": "❌ **{target}** के लिए पथ सत्यापन विफल: {details}",
    "apiKeyVerificationFailed": "❌ **{target}** के लिए सत्यापन पिंग विफल: {details}",
    "oauthClickLink": "🔗 **{target} कनेक्ट करें:**\nZavorth को ऑथराइज़ करने के लिए नीचे दिए गए लिंक पर क्लिक करें:\n[{target} ऑथराइज़ करें]({url})",
    "oauthEnded": "⚠️ **{target}** के लिए OAuth ऑथराइज़ेशन समाप्त हुआ: {details}",
    "activeConnectionsHeader": "**आपके सक्रिय कनेक्शन ({count}):**",
    "catalogEmpty": "कनेक्शन कैटलॉग में वर्तमान में कोई टारगेट उपलब्ध नहीं है।",
    "statusHeader": "**कनेक्शन हेल्थ स्टेटस:**",
    "statusEmpty": "स्टेटस रिपोर्ट करने के लिए कोई सक्रिय कनेक्शन नहीं है।",
    "guidanceLabel": "💡 **मार्गदर्शन:**",
    "reconnectHint": "• पुनः कनेक्ट करने या क्रेडेंशियल अपग्रेड करने के लिए: `/connect {target} <new_credentials>`",
    "disconnectHint": "• डिस्कनेक्ट करने के लिए: `/disconnect {target}`",
    "localPathVerifiedSuffix": "लोकल डायरेक्टरी सत्यापित: `{path}`",
    "credentialsVaultSuffix": "क्रेडेंशियल एन्क्रिप्ट करके सुरक्षित रूप से वॉल्ट में संग्रहीत किए गए।",
    "secretStoreFailed": "❌ **{target}** के लिए एन्क्रिप्टेड क्रेडेंशियल संग्रहीत करने में विफल: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} कनेक्ट करें (डिवाइस कोड फ्लो):**\n1. ऑथराइज़ेशन लिंक खोलें: {url}\n2. अपने ब्राउज़र में ऑथराइज़ेशन की पुष्टि करें।\n3. Zavorth हैंडशेक स्वचालित रूप से पूरा कर लेगा।",
    "missingDeviceVerificationUrl": "डिवाइस सत्यापन URL अनुपलब्ध है",
    "oauthConnectedSuccess": "✅ OAuth2 के माध्यम से **{target}** से सफलतापूर्वक कनेक्ट हो गया!",
    "oauthExchangeFailed": "❌ **{target}** के लिए OAuth टोकन एक्सचेंज विफल रहा: {details}",
    "oauthListenerFailed": "⚠️ OAuth कॉलबैक लिसनर शुरू करने में विफल: {details}",
    "oauthConfigActive": "**{target}** के लिए OAuth कॉन्फ़िगरेशन सक्रिय है।",
    "catalogConnectHint": "किसी भी लक्ष्य से कनेक्ट करने के लिए, टाइप करें: `/connect <target>`",
    "statusLabel": "स्थिति",
    "healthLabel": "स्वास्थ्य",
    "authLabel": "प्रमाणीकरण",
    "connectedAtLabel": "कनेक्ट होने का समय",
    "disconnectServiceHint": "• किसी सेवा को डिस्कनेक्ट करें: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "{id} के लिए पर्सोना पोज़िशर अपडेट किया गया।",
    "memoryInspected": "{id} का मेमोरी ग्राफ़: {count} प्रविष्टियाँ।",
    "memoryCleared": "{id} के लिए मेमोरी साफ़ कर दी गई।",
    "pipelineStarted": "पाइपलाइन सक्रिय: {chain}।",
    "invalidSyntax": "अमान्य सिंटैक्स। अपेक्षित प्रारूप: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "पर्सोना {id} रजिस्ट्री में नहीं मिला।"
  },
  "commands": {
    "redeem": {
      "title": "कूपन मोचन",
      "missing_summary": "कूपन कोड गुम है.",
      "missing_code": "कृपया कूपन कोड प्रदान करें: /<CODE> भुनाएं",
      "failed_title": "मोचन विफल",
      "success_title": "कूपन सफलतापूर्वक भुनाया गया!",
      "permissions_granted": "अनुमतियाँ प्रदान की गईं",
      "view_menu": "नया मेनू देखें",
      "usage_title": "उपयोग निर्देश",
      "success": "कूपन \"{label}\" सफलतापूर्वक भुनाया गया। Permissions updated.",
      "failed": "मोचन विफल: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "स्वीकृति आवश्यक: {subject}",
      "item": "आइटम #{ordinal} · {subject}",
      "ref": "संदर्भ: {shortId}",
      "useButtons": "नीचे दिए गए बटनों का उपयोग करें, या {approve} · {reject} के साथ उत्तर दें।",
      "noButtons": "इस सतह पर क्लिक करने योग्य कोई बटन नहीं हैं। इसके साथ उत्तर दें:",
      "listPending": "/perm — लंबित स्वीकृतियाँ सूचीबद्ध करें",
      "actions": {
        "approve": {
          "once": "✓ स्वीकृति दें",
          "session": "✓ इस सत्र के लिए स्वीकृति दें",
          "workspace": "✓ इस वर्कस्पेस के लिए स्वीकृति दें",
          "persistent": "✓ स्थायी रूप से स्वीकृति दें"
        },
        "reject": "✗ अस्वीकार करें"
      },
      "queueTitle": "पेंडिंग मंजूरी ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "{path} पर परिवर्तन लागू नहीं किया जा सका। पहले से लिखी गई फ़ाइलें उनकी पिछली सामग्री में पुनर्स्थापित कर दी गईं।",
        "change_id_not_found": "परिवर्तन आईडी नहीं मिली। कुछ भी रोलबैक नहीं किया गया।",
        "change_id_other_user": "यह परिवर्तन किसी अन्य अधिकृत उपयोगकर्ता द्वारा बनाया गया था और इसे यहाँ रोलबैक नहीं किया जा सकता।",
        "changeset_applied": "{count} फ़ाइल(फ़ाइलों) में परिवर्तन-सेट लागू किया गया।",
        "changeset_failed": "परिवर्तन-सेट लागू करना पूरा नहीं किया जा सका।",
        "file_changed": "पूर्वावलोकन बनने के बाद से फ़ाइल {path} बदल गई है। पुराने पैच को लागू करने से बचने के लिए नया पूर्वावलोकन बनाएँ।",
        "rollback_completed": "रोलबैक पूर्ण हुआ: {count} फ़ाइल(फ़ाइलें) पुनर्स्थापित कर दी गईं।",
        "rollback_interrupted": "रोलबैक {path} पर बाधित हुआ: {reason}। पहले संसाधित फ़ाइलें पुनर्स्थापित बनी रहती हैं।",
        "validation_failed_again": "{path} के लिए सत्यापन फिर से विफल रहा। परिवर्तन लागू नहीं किया गया।"
      },
      "preview": {
        "build_failed": "गहन बिल्ड सत्यापन विफल रहा: {reason}",
        "change_blocked": "{path} के लिए परिवर्तन अवरुद्ध किया गया: {reason}",
        "changeset_validation_failed": "{path} के लिए सत्यापन विफल रहा; पूर्वावलोकन नहीं बनाया गया।",
        "deep_validation_blocked": "गहन सत्यापन ने {path} के लिए परिवर्तन को अवरुद्ध कर दिया।",
        "inform_goal": "वह लक्ष्य बताएँ जिसे आप selfmod से प्राप्त करना चाहते हैं।",
        "no_safe_files": "इस लक्ष्य के लिए संशोधित करने हेतु कोई सुरक्षित फ़ाइलें नहीं मिलीं।",
        "no_registry": "पूर्वावलोकन रिकॉर्ड किया गया। इस रनटाइम का कोई केंद्रीय मंजूरी रजिस्ट्री नहीं है, इसलिए यह निर्धारित करने के लिए कुछ भी नहीं है।"
      }
    }
  },
  "native": {
    "tagline": "स्थानीय-प्रथम शासित AI एजेंट रनटाइम",
    "usage": "उपयोग:",
    "usageHome": "उत्पाद होम (ऑफलाइन)",
    "usageCapability": "क्षमता चलाएँ",
    "usageCode": "Code TUI खोलें",
    "usageHelp": "यह स्क्रीन",
    "usageVersion": "संस्करण प्रिंट करें",
    "quickStart": "त्वरित शुरुआत:",
    "qsDoctor": "टर्मिनल तैयारी का निदान करें",
    "qsSetup": "प्रदाताओं को कॉन्फ़िगर करें और भरोसा करें",
    "qsStart": "शासित रनटाइम प्रारंभ करें",
    "qsProviders": "प्रदाता स्थिति",
    "qsHome": "संक्षिप्त स्थिति और अगला कदम",
    "qsCapabilities": "पूर्ण कमांड सूची",
    "codeShell": "कोडिंग शेल (इंटरैक्टिव)",
    "codeVersion": "कोड TUI संस्करण",
    "commands": "कमांड:",
    "moreCount": "+{count} अधिक",
    "more": "अधिक: zavorth क्षमताएं",
    "panelHelp": "Zavorth सहायता",
    "panelChannels": "Zavorth चैनल",
    "envReadiness": "पर्यावरण तैयारी (टोकन उपस्थित, मान छिपे हुए):",
    "nextSteps": "अगला:",
    "tokenEnvSet": "टोकन एनवी सेट",
    "notSet": "सेट नहीं",
    "channelManifests": "क्षमता मैनिफेस्ट (channel-tagged):",
    "noChannelManifests": "कोई channel-tagged क्षमता मैनिफेस्ट नहीं मिला।",
    "codeTui": "कोड TUI:"
  },
  "command": {
    "home": {
      "description": "संक्षिप्त स्थिति और अगला कदम"
    },
    "chat": {
      "description": "एजेंट से चैट करें"
    },
    "channels": {
      "description": "जुड़े चैनल",
      "pair": "चैनल पेयर करें",
      "status": "चैनल स्थिति",
      "doctor": "चैनल निदान",
      "message": "चैनल संदेश भेजें",
      "webhooks": "चैनल वेबहुक",
      "gateway": "चैनल गेटवे"
    },
    "memory": {
      "description": "मेमोरी प्लेन",
      "search": "मेमोरी खोजें"
    },
    "install": {
      "description": "ऐड-ऑन इंस्टॉल करें",
      "plugins": "प्लगइन प्रबंधन",
      "skills": "कौशल प्रबंधन",
      "packages": "पैकेज प्रबंधन",
      "browse": "ऐड-ऑन ब्राउज़ करें"
    },
    "daemon": {
      "description": "डेमॉन जीवनचक्र",
      "start": "डेमॉन शुरू करें",
      "stop": "डेमॉन रोकें",
      "status": "डेमॉन स्थिति",
      "deploy": "डेमॉन तैनात करें"
    },
    "doctor": {
      "description": "सिस्टम निदान",
      "explain": "जांच समझाएँ",
      "dns": "DNS जांच",
      "proxy": "प्रॉक्सी जांच"
    },
    "tasks": {
      "description": "कार्य और स्वचालन",
      "board": "टास्क बोर्ड",
      "workflows": "वर्कफ़्लो",
      "goals": "लक्ष्य",
      "cron": "निर्धारित कार्य",
      "swarm": "समानांतर कार्य"
    },
    "config": {
      "description": "कॉन्फ़िगरेशन",
      "setup": "निर्देशित सेटअप",
      "locale": "भाषा सेटिंग्स",
      "skin": "रूप",
      "rules": "नियम"
    },
    "security": {
      "description": "सुरक्षा",
      "secrets": "सीक्रेट",
      "sandbox": "सैंडबॉक्स",
      "pairing": "पेयरिंग",
      "qr": "QR कोड"
    },
    "network": {
      "description": "नेटवर्क",
      "nodes": "मेश नोड्स",
      "satellite": "सैटेलाइट"
    },
    "docs": {
      "description": "दस्तावेज़ीकरण"
    },
    "backup": {
      "description": "बैकअप",
      "reset": "स्थिति रीसेट करें"
    },
    "help": {
      "description": "कमांड सहायता"
    },
    "version": {
      "description": "उत्पाद संस्करण"
    }
  },
  "cli": {
    "help": {
      "group": {
        "core": "मुख्य",
        "channels": "चैनल",
        "runtime": "रनटाइम",
        "plugins": "प्लगइन्स",
        "system": "सिस्टम",
        "operations": "संचालन",
        "config": "कॉन्फ़िगरेशन",
        "security": "सुरक्षा"
      }
    },
    "shell": {
      "placeholder": "Zavorth से पूछें",
      "multilineHint": "नई पंक्ति के लिए Shift+Enter",
      "dailyHint": "Enter भेजता है। Shift+Enter पंक्ति जोड़ता है। / कमांड खोलता है। v आवाज़ बदलता है।",
      "opsHint": "Tab सेक्शन बदलता है। a अनुमोदन करता है। r अस्वीकार करता है। d स्थगित करता है। Ctrl+C सुरक्षित रूप से बाधित करता है।",
      "section": {
        "chat": "चैट",
        "approvals": "अनुमोदन",
        "diffs": "डिफ़",
        "tasks": "कार्य",
        "memory": "मेमोरी",
        "providers": "प्रोवाइडर",
        "channels": "चैनल",
        "voice": "आवाज़",
        "sandbox": "सैंडबॉक्स",
        "logs": "लॉग"
      }
    },
    "command": {
      "zavorth": {
        "action": {
          "lookup": "कार्य खोजें",
          "preview": "कार्य प्रीव्यू"
        },
        "approvals": {
          "open": "अनुमोदन समीक्षा"
        },
        "diff": {
          "open": "डिफ़ खोलें"
        },
        "ide": {
          "open": "एडिटर में खोलें"
        },
        "providers": {
          "pick": "मॉडल चुनें"
        },
        "sandbox": {
          "status": "सैंडबॉक्स स्थिति"
        },
        "satellite": {
          "foundation": "डिवाइस नींव जांचें"
        },
        "swarm": {
          "cloud-pool": "स्वार्म क्लाउड पूल जांचें",
          "configure": "स्वार्म रन कॉन्फ़िगर करें",
          "plan": "समानांतर कार्य योजना बनाएँ"
        },
        "voice": {
          "toggle": "वॉइस वेक टॉगल करें"
        }
      }
    },
    "panel": {
      "chatStatus": "इंटरैक्टिव चैट सत्र एजेंट रनटाइम द्वारा शुरू किया जाता है।",
      "chatHint": "टर्मिनल चैट सतह शुरू करने के लिए `zavorth chat` चलाएँ।",
      "channelsStatus": "चैनल सूची नेटिव `zavorth channels` पथ से प्रदान की जाती है।",
      "channelsHint": "चैनल पेयर करने के लिए `zavorth channels <name> pair` चलाएँ।",
      "memoryHint": "मेमोरी खोज और निरीक्षण mnemos सेवा द्वारा किया जाता है।",
      "installHint": "ऐड-ऑन प्रबंधन के लिए `zavorth install plugins` या `zavorth install skills` चलाएँ।",
      "daemonStatus": "डेमॉन जीवनचक्र नेटिव `zavorth daemon` पथ से प्रदान किया जाता है।",
      "daemonHint": "24/7 रनटाइम शुरू करने के लिए `zavorth daemon start` चलाएँ।",
      "doctorStatus": "पूर्ण सिस्टम निदान नेटिव `zavorth doctor` पथ से प्रदान किया जाता है।",
      "doctorHint": "स्वास्थ्य, नेटवर्क और डेटाबेस जांच के लिए `zavorth doctor` चलाएँ।",
      "tasksHint": "टास्क बोर्ड, वर्कफ़्लो, लक्ष्य और cron यहाँ प्रबंधित हैं।",
      "configHint": "निर्देशित विज़ार्ड के लिए `zavorth config setup` चलाएँ।",
      "securityStatus": "वॉल्ट और सैंडबॉक्स स्थिति नेटिव सुरक्षा पथ्स से प्रदान की जाती है।",
      "securityHint": "लाइव स्थिति के लिए `zavorth secrets` या `zavorth sandbox` चलाएँ।",
      "networkHint": "मेश नोड्स, सैटेलाइट और DNS यहाँ जांचे जाते हैं।",
      "docsHint": "दस्तावेज़ निर्माण docs सेवा द्वारा किया जाता है।",
      "backupHint": "स्नैपशॉट बनाने के लिए `zavorth backup create` चलाएँ।",
      "helpHint": "`zavorth <command>` चलाएँ या चैट में / दबाएँ।",
      "versionStatus": "उत्पाद संस्करण नेटिव `zavorth --version` पथ से रिपोर्ट किया जाता है।",
      "versionHint": "पूर्ण सिस्टम निदान के लिए `zavorth doctor` चलाएँ।"
    }
  }
});
