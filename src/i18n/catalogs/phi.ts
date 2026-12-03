/**
 * Generated builtin catalog for "phi" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const phi: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Mga channel ng Zavorth",
    "envReadiness": "Kahandaan ng environment (mga token nandyan, mga value nakatago):",
    "nextSteps": "Susunod:",
    "tokenEnvSet": "token ng environment naka-set",
    "notSet": "hindi naka-set",
    "channelManifests": "Mga manifest ng kapabilidad (may tag ng channel):",
    "noChannelManifests": "Walang nahanap na manifest ng kapabilidad na may tag ng channel.",
    "tagline": "Lokal-munang pinamamahalaang AI agent runtime",
    "usage": "Paggamit:",
    "usageHome": "home ng produkto (offline)",
    "usageCapability": "patakbuhin ang isang kapabilidad",
    "usageCode": "bukas ang Code TUI",
    "usageHelp": "ang screen na ito",
    "usageVersion": "i-print ang bersyon",
    "quickStart": "Mabilis na simula:",
    "qsDoctor": "diynostikahin ang kahandaan ng terminal",
    "qsSetup": "i-configure ang mga provider at pagkakatiwala",
    "qsStart": "simulan ang pinamamahalaang runtime",
    "qsProviders": "status ng provider",
    "qsHome": "maikling status at susunod na hakbang",
    "qsCapabilities": "kumpletong listahan ng mga utos",
    "codeTui": "TUI ng Code:",
    "codeShell": "coding shell (interaktibo)",
    "codeVersion": "bersyon ng Code TUI",
    "commands": "Mga Utos:",
    "moreCount": "+{count} pa",
    "more": "Higit pa: zavorth capabilities",
    "panelHelp": "Tulong sa Zavorth"
  },
  "common": {
    "save": "I-save",
    "saving": "Nagsasave...",
    "cancel": "Kanselahin",
    "close": "Isara",
    "confirm": "Kumpirmahin",
    "delete": "Burahin",
    "refresh": "I-refresh",
    "retry": "Subukang muli",
    "search": "Maghanap...",
    "loading": "Naglo-load...",
    "create": "Gumawa",
    "creating": "Gumagawa...",
    "clear": "Burahin",
    "enabled": "Naka-enable",
    "disabled": "Naka-disable",
    "active": "Aktibo",
    "inactive": "Hindi aktibo",
    "status": "Katayuan",
    "actions": "Mga aksyon",
    "details": "Mga detalye",
    "success": "Tagumpay",
    "none": "Wala",
    "error": "Kamalian"
  },
  "app": {
    "tagline": "Autonomous na AI Development Suite",
    "files": "Mga File",
    "approvals": "Mga Aprobasyon",
    "memory": "Memorya ng Mnemos",
    "plugins": "Mga Plugin",
    "channels": "Mga Channel",
    "settings": "Mga Setting",
    "automations": "Mga Automation",
    "title": "Aplikasyon sa Desktop ng Zavorth",
    "chat": "Usapan",
    "workboard": "Matris ng Kanban",
    "analytics": "Analitika"
  },
  "chat": {
    "placeholder": "Magtanong kay Zavorth ng anuman o magtalaga ng coding mission...",
    "send": "Ipadala",
    "stop": "Itigil",
    "clearHistory": "Burahin ang Kasaysayan",
    "emptyState": "Wala pang mensahe. Magpadala ng prompt upang magsimula.",
    "tokens": "mga token",
    "thinking": "Nag-iisip...",
    "errorOccurred": "Nagkaroon ng error habang ginagawa ang tugon."
  },
  "channels": {
    "description": "I-configure at subaybayan ang mga bridge ng panlabas na messaging platform.",
    "primaryChannel": "Pangunahing Channel",
    "notConfigured": "Hindi Na-configure",
    "connected": "Nakakonekta",
    "disconnected": "Nadiskonekta",
    "title": "Multi-Channel na Gateway",
    "telegram": "Gateway ng Telegram",
    "discord": "Gateway ng Discord",
    "slack": "Gateway ng Slack",
    "whatsapp": "Gateway ng WhatsApp",
    "web": "Konsol sa Web"
  },
  "providers": {
    "description": "I-configure ang mga pangunahing AI provider, API credentials, at fallback routing.",
    "primaryProvider": "Pangunahing Provider",
    "primaryModel": "Pangunahing Model",
    "saveRoute": "I-save ang Route",
    "savedSuccessfully": "Matagumpay na na-save ang AI route.",
    "saveFailed": "Nabigong i-save ang configuration ng AI route.",
    "interview": {
      "choices": {
        "title": "Mga Available na Aksyon:"
      },
      "unreachable": {
        "title": "Hindi Maabot ang Endpoint ng Provider",
        "desc": "Hindi maabot sa network ang tinukoy na base URL. Paki-verify ang host, port, o connectivity ng network.",
        "choice": {
          "fix_base_url": "I-update ang base URL o hostname/port",
          "retry_reachability": "Subukang muli ang koneksyon",
          "delegate_agent_reachability": "Hilingin sa Zavorth Agent na i-diagnose at i-configure"
        }
      },
      "tlsFailure": {
        "title": "Kabiguan ng Handshake ng TLS / SSL",
        "desc": "Nabigo ang verification ng certificate ng SSL/TLS o nagse-serve ang endpoint ng plain HTTP sa isang HTTPS URL.",
        "choice": {
          "switch_to_http": "Palitan ang protocol ng plain HTTP",
          "allow_self_signed": "Tanggapin ang mga self-signed TLS certificate para sa provider na ito",
          "delegate_agent_tls": "Hilingin sa Zavorth Agent na i-configure ang mga parameter ng TLS"
        }
      },
      "authRejected": {
        "title": "Tinanggihan ang Authentication (HTTP 401)",
        "desc": "Tinanggihan ng provider ang credentials ng request. Ang API key ay kulang, invalid, o nangangailangan ng custom na format ng authorization header.",
        "choice": {
          "update_api_key": "Magbigay o mag-update ng API key",
          "custom_auth_header": "Palitan ang format ng authorization header",
          "disable_auth": "Gumamit ng unauthenticated mode (Local / Walang API key)"
        }
      },
      "forbidden": {
        "title": "Ipinagbabawal ang Access (HTTP 403)",
        "desc": "Natanggap ng server ang request ngunit tinanggihan ang authorization. Maaaring ito ay dahil sa kulang na API credits, nawawalang organization headers, o mga restriction sa IP.",
        "choice": {
          "set_org_header": "Magdagdag ng organization o project header",
          "update_api_key_forbidden": "Gumamit ng ibang API key na may mataas na permissions",
          "delegate_agent_forbidden": "Hilingin sa Zavorth Agent na imbestigahan ang mga permission ng API"
        }
      },
      "nonJson": {
        "title": "Tinanggap ang Hindi-JSON na Tugon",
        "desc": "Nagbalik ang endpoint ng HTML o plain text sa halip na JSON. Maaaring itinuturo ng base URL ang isang web dashboard sa halip na API root.",
        "choice": {
          "adjust_base_path": "Ayusin ang base URL API path",
          "switch_to_stdio": "Lumipat sa command-line stdio process protocol",
          "delegate_agent_nonjson": "Hilingin sa Zavorth Agent na gumawa ng custom adapter"
        }
      },
      "noModelListing": {
        "title": "Nabigo ang Model Discovery (Walang Nakalistang Models)",
        "desc": "Hindi naglalantad ang endpoint ng standard na /v1/models endpoint o nagbalik ng walang lamang model list.",
        "choice": {
          "custom_models_endpoint": "Tukuyin ang alternatibong path ng models discovery endpoint",
          "manual_model_ids": "Manu-manong maglagay ng model ID(s)",
          "test_direct_chat_model": "Subukan ang direct chat gamit ang isang partikular na model ID",
          "delegate_agent_models": "Hilingin sa Zavorth Agent na saliksikin ang mga available na models"
        }
      },
      "unexpectedEnvelope": {
        "title": "Hindi Inaasahang Request/Response Envelope",
        "desc": "Tumugon ang endpoint gamit ang JSON, ngunit hindi tugma ang response schema sa standard na OpenAI-compatible wire format.",
        "choice": {
          "declarative_wire_mapping": "I-configure ang declarative field mapping (Wire Schema Compiler)",
          "switch_known_protocol": "Lumipat sa isang kilalang native protocol adapter",
          "delegate_agent_envelope": "Hilingin sa Zavorth Agent na gumawa ng custom adapter (Door 3)"
        }
      }
    },
    "title": "Tagapagruta ng Modelo ng LLM",
    "fallbackModel": "Reserbang Modelo",
    "apiKey": "Susi ng API"
  },
  "mnemos": {
    "description": "Mga katotohanan ng konteksto, semantic vector recall, at cross-session knowledge storage.",
    "searchFacts": "Maghanap ng mga naalalang katotohanan...",
    "recall": "I-recall ang Kaalaman",
    "forget": "Kalimutan ang Katotohanan",
    "totalFacts": "Kabuuang mga Katotohanan",
    "noFactsRecorded": "Wala pang naitalang memory facts.",
    "title": "Permanenteng Memorya ng Mnemos"
  },
  "kanban": {
    "description": "Real-time na pag-usad ng DAG na gawain, pagkakatalaga ng mga worker, at mga estado ng pag-aayos.",
    "backlog": "Nakabinbin",
    "inProgress": "Isinasagawa",
    "review": "Pagsusuri",
    "autoRepairLane": "Awtomatikong Pag-aayos",
    "done": "Tapos",
    "createTask": "Bagong Gawain",
    "taskTitle": "Pamagat ng Gawain",
    "priority": "Prayoridad",
    "title": "Matris ng Kanban ng Swarm"
  },
  "autoRepair": {
    "title": "Awtomatikong Pag-aayos na Closed-Loop",
    "description": "Awtonomous na diagnosis, paggawa ng patch, pagpapatunay sa pamamagitan ng test, at rollback recovery.",
    "resolvingFailure": "Inaayos ang kabiguan ng insidente...",
    "patchApplied": "Naiapat ang surgical patch.",
    "testsPassing": "Pumapasa ang mga verification test.",
    "rollbackRecovered": "Ligtas na naibalik ang surgical rollback.",
    "incidentHistory": "Kasaysayan ng mga Insidente"
  },
  "codeGraph": {
    "title": "Graph ng Codebase ng AST",
    "description": "Mga kahulugan ng simbolo, mga dependency ng caller ng cross-file, at pagsusuri ng epekto.",
    "symbolsIndexed": "Mga Simbolong Naka-index",
    "callGraph": "Graph ng Pagtawag",
    "impactAnalysis": "Pagsusuri ng Epekto",
    "callerDependencies": "Mga Dependency ng Caller"
  },
  "diffReview": {
    "description": "Pagmamarka ng panganib bago mag-commit, pagprotekta sa kontrata, at pag-audit ng seguridad.",
    "riskRating": "Speculative Diff Review",
    "securityAudit": "Pag-audit sa Seguridad",
    "secretCheck": "Pagsusuri sa Pagtagas ng Lihim",
    "breakingChanges": "Pagsusuri sa Pagsira ng Kontrata",
    "approved": "Aprubado",
    "rejected": "Tinanggihan",
    "title": "Ispekulatibong Pagsusuri ng Diff"
  },
  "approvals": {
    "title": "Gate ng Kaligtasan sa Pagpapatupad",
    "description": "Suriin at aprubahan ang mga sensitibong tool call, pagsulat ng file, at pagpapatupad ng shell.",
    "pendingApprovals": "Mga Nakabinbing Aprobasyon",
    "approve": "Aprubahan",
    "reject": "Tanggihan",
    "riskLevel": "Antas ng Panganib",
    "commandPreview": "Preview ng Command",
    "noPendingApprovals": "Walang mga nakabinbing aprobasyon na kinakailangan."
  },
  "settings": {
    "title": "Mga Setting ng Sistema",
    "language": "Wika",
    "theme": "Tema",
    "logLevel": "Antas ng Log",
    "resetDefaults": "I-reset sa Mga Default"
  },
  "approval": {
    "prompt": {
      "hint": "Gamitin ang mga interactive na kontrol, sumagot gamit ang numero ng opsyon, o ilarawan ang iyong desisyon sa sarili mong mga salita.",
      "clarificationNeeded": "Hindi ko matiyak ang iyong desisyon nang may katiyakan. Pakipili ang numero ng isang opsyon o i-click ang isa sa mga button.",
      "entry": "{ordinal}[{risk}] {label} — sanggunian {ref}"
    },
    "choices": {
      "header": "Piliin kung paano haharapin ang aksyon na ito:",
      "once": "Isang beses lang",
      "session": "Sa session na ito",
      "always": "Palaging payagan",
      "defer": "I-defer / I-pause",
      "deny": "Tanggihan",
      "other": "I-adjust / Custom",
      "descriptions": {
        "once": "Payagan lamang ang pagpapatupad na ito",
        "session": "Tandaan para sa kasalukuyang session",
        "always": "Tandaan nang permanente para sa tool/pattern na ito",
        "defer": "I-pause ang pagpapatupad nang hindi hinaharang o kinakansela",
        "deny": "Harangin agad ang pagpapatupad",
        "other": "Magbigay ng mga steering directive o binagong mga parameter"
      }
    },
    "receipt": {
      "approved": "Aprubado ang {ref} ({choice}).",
      "denied": "Tinanggihan ang pag-apruba {ref}.",
      "notFound": "Walang nahanap na nakabinbing pag-apruba para sa {ref}.",
      "resolvedApprovedElsewhere": "Nalutas sa ibang lugar: ang pag-apruba {ref} ay inaprubahan sa ibang surface. Walang kinakailangang aksyon dito.",
      "resolvedDeniedElsewhere": "Nalutas sa ibang lugar: ang pag-apruba {ref} ay tinanggihan sa ibang surface. Walang kinakailangang aksyon dito."
    },
    "bulk": {
      "approvedAll": "Inaprubahan ang lahat ng {count} na pag-apruba ({choice}).",
      "deniedAll": "Tinanggihan ang {count} na pag-apruba.",
      "approvedPartial": "Inaprubahan ang {resolved} sa {total} na pag-apruba ({choice}).",
      "deniedPartial": "Tinanggihan ang {resolved} sa {total} na pag-apruba.",
      "notFound": "Walang nahanap na nakabinbing pag-apruba para sa lahat."
    },
    "other": {
      "armed": "Ilarawan ang iyong sagot para sa {count} na nakabinbing pag-apruba; ang susunod mong mensahe ay kukunin bilang konteksto ng desisyon.",
      "deniedWithReason": "Tinanggihan ang {count} na pag-apruba. Naipasa ang iyong sagot sa agent.",
      "referencedNotFound": "Walang nahanap na nakabinbing pag-apruba para sa mga tinukoy na pag-apruba."
    }
  },
  "connections": {
    "title": "Universal na Subsystem ng Koneksyon",
    "connectedSuccess": "Matagumpay na nakakonekta sa **{target}**!",
    "disconnectedSuccess": "Nadiskonekta mula sa **{target}**. Na-purge ang mga lokal na secret.",
    "alreadyConnected": "Nakakonekta na ang target na **{target}** (status: `connected`).",
    "notConnected": "Hindi nakakonekta sa '{target}'.",
    "unrecognizedTarget": "Hindi kinikilala ang target na '{target}'.",
    "rateLimitExceeded": "Lumampas sa rate limit: Maaari kang magpatakbo ng hanggang 10 connection command kada minuto. Mangyaring maghintay.",
    "apiKeyPrompt": "Upang kumonekta sa **{target}**, ibigay ang iyong {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Upang kumonekta sa **{target}**, tukuyin ang lokal na path ng directory:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Upang makumpleto ang device authorization para sa **{target}**:\n1. Buksan: {url}\n2. Ilagay ang pairing code: `{code}`",
    "catalogTitle": "Available na Catalog ng mga Koneksyon",
    "noActiveConnections": "Walang nahanap na mga aktibong koneksyon.\n\n• Kumonekta ng integration: `/connect <target>`\n• Tingnan ang available na catalog: `/connections catalog`",
    "usageConnect": "**Paggamit ng Connect Command:**\n`/connect <target> [credential]`\n\n**Mga Halimbawa:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nGamitin ang `/connections catalog` upang makita ang lahat ng available na target.",
    "usageDisconnect": "Paggamit: `/disconnect <target>`\nHalimbawa: `/disconnect stripe`",
    "handshakeInProgress": "May connection handshake na kasalukuyang isinasagawa para sa target na ito.",
    "pathVerificationFailed": "❌ Nabigo ang pag-verify ng path para sa **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Nabigo ang verification ping para sa **{target}**: {details}",
    "oauthClickLink": "🔗 **Ikonekta ang {target}:**\nI-click ang link sa ibaba upang i-authorize ang Zavorth:\n[I-authorize ang {target}]({url})",
    "oauthEnded": "⚠️ Natapos ang authorization ng OAuth para sa **{target}**: {details}",
    "activeConnectionsHeader": "**Ang Iyong mga Aktibong Koneksyon ({count}):**",
    "catalogEmpty": "Walang mga target na kasalukuyang available sa connection catalog.",
    "statusHeader": "**Kalagayan ng Kalusugan ng Koneksyon:**",
    "statusEmpty": "Walang mga aktibong koneksyon na maaaring iulat ang status.",
    "guidanceLabel": "💡 **Gabay:**",
    "reconnectHint": "• Upang muling kumonekta o i-upgrade ang mga credential: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Upang magdiskonekta: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Na-verify ang lokal na directory sa: `{path}`",
    "credentialsVaultSuffix": "Naka-encrypt at ligtas na naka-imbak sa vault ang mga credential.",
    "secretStoreFailed": "❌ Nabigo ang pag-imbak ng mga naka-encrypt na credential para sa **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Ikonekta ang {target} (Device Code Flow):**\n1. Buksan ang authorization link: {url}\n2. Kumpirmahin ang authorization sa iyong browser.\n3. Awtomatikong makukumpleto ng Zavorth ang handshake.",
    "missingDeviceVerificationUrl": "Nawawala ang device verification URL",
    "oauthConnectedSuccess": "✅ Matagumpay na nakakonekta sa **{target}** sa pamamagitan ng OAuth2!",
    "oauthExchangeFailed": "❌ Nabigo ang token exchange ng OAuth para sa **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Nabigong simulan ang callback listener ng OAuth: {details}",
    "oauthConfigActive": "Aktibo ang OAuth configuration para sa **{target}**.",
    "catalogConnectHint": "Upang ikonekta ang anumang target, i-type: `/connect <target>`",
    "statusLabel": "Katayuan",
    "healthLabel": "Kalusugan",
    "authLabel": "Awtentikasyon",
    "connectedAtLabel": "Oras ng Pagkakakonekta",
    "disconnectServiceHint": "• I-disconnect ang isang serbisyo: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Na-update ang persona posture para sa {id}.",
    "memoryInspected": "Memory graph para sa {id}: {count} entries.",
    "memoryCleared": "Na-purge ang memory para sa {id}.",
    "pipelineStarted": "Naka-engage ang pipeline: {chain}.",
    "invalidSyntax": "Invalid syntax. Inaasahang format: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Hindi natagpuan ang persona {id} sa registry."
  },
  "commands": {
    "redeem": {
      "title": "Pagtubos ng Kupon",
      "missing_summary": "Nawawalang coupon code.",
      "missing_code": "Pakibigay ang coupon code: /redeem <CODE>",
      "failed_title": "Nabigo ang Pagkuha",
      "success_title": "Matagumpay na Na-redeem ang Kupon!",
      "permissions_granted": "Ipinagkaloob ang mga Pahintulot",
      "view_menu": "Tingnan ang Bagong Menu",
      "usage_title": "Mga Tagubilin sa Paggamit",
      "success": "Matagumpay na na-redeem ang kupon na \"{label}\". Na-update ang mga pahintulot.",
      "failed": "Nabigo ang pagkuha: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Kailangan ng aprubasyon: {subject}",
      "item": "Aytem #{ordinal} · {subject}",
      "ref": "Sanggunian: {shortId}",
      "useButtons": "Gamitin ang mga button sa ibaba, o sumagot gamit ang {approve} · {reject}.",
      "noButtons": "Walang mga button na puwedeng i-click sa surface na ito. Sumagot gamit ang:",
      "listPending": "/perm — ilista ang mga nakabinbing aprubasyon",
      "actions": {
        "approve": {
          "once": "✓ Aprubahan",
          "session": "✓ Aprubahan para sa session na ito",
          "workspace": "✓ Aprubahan para sa workspace na ito",
          "persistent": "✓ Aprubahan nang permanente"
        },
        "reject": "✗ Tanggihan"
      },
      "queueTitle": "Mga nakabinbing pag-apruba ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Hindi naipatupad ang pagbabago sa {path}. Naibalik sa dating nilalaman ang mga file na nasulat na.",
        "change_id_not_found": "Hindi natagpuan ang change id. Hindi naisagawa ang anumang rollback.",
        "change_id_other_user": "Ang pagbabagong ito ay nilikha ng ibang awtorisadong user at hindi ito maaaring i-rollback dito.",
        "changeset_applied": "Na-apply ang changeset sa {count} file(s).",
        "changeset_failed": "Hindi nakumpleto ang pag-apply ng changeset.",
        "file_changed": "Nagbago ang file na {path} mula noong mabuo ang preview. Gumawa ng bagong preview upang maiwasan ang pag-apply ng patch na hindi na napapanahon.",
        "rollback_completed": "Nakumpleto ang rollback: naibalik ang {count} file(s).",
        "rollback_interrupted": "Naputol ang rollback sa {path}: {reason}. Nanatiling naibalik ang mga file na naproseso na.",
        "validation_failed_again": "Muling nabigo ang validation para sa {path}. Hindi na-apply ang pagbabago."
      },
      "preview": {
        "build_failed": "Nabigo ang malalim na validation ng build: {reason}",
        "change_blocked": "Hinarangan ang pagbabago para sa {path}: {reason}",
        "changeset_validation_failed": "Nabigo ang validation para sa {path}; hindi nabuo ang preview.",
        "deep_validation_blocked": "Hinarangan ng malalim na validation ang pagbabago para sa {path}.",
        "inform_goal": "Ilarawan ang layunin na nais mong makamit ng selfmod.",
        "no_safe_files": "Walang natagpuang ligtas na mga file na maaaring baguhin para sa layuning ito.",
        "no_registry": "Naitala ang pag-preview. Ang runtime na ito ay walang sentral na rehistro ng pag-apruba, kaya walang dapat pagpasyahan dito."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Kopyang pang-backup",
      "reset": "I-reset ang estado"
    },
    "channels": {
      "description": "Mga nakakonektang channel",
      "doctor": "Diagnostika ng channel",
      "gateway": "Gateway ng channel",
      "message": "Magpadala ng mensahe sa channel",
      "pair": "I-pair ang channel",
      "status": "Status ng channel",
      "webhooks": "Mga webhook ng channel"
    },
    "chat": {
      "description": "Kumausap sa agent"
    },
    "config": {
      "description": "Konfigurasyon",
      "locale": "Mga setting ng wika",
      "rules": "Mga patakaran",
      "setup": "Ginabayang setup",
      "skin": "Anyo"
    },
    "daemon": {
      "deploy": "I-deploy ang daemon",
      "description": "Lifecycle ng daemon",
      "start": "Simulan ang daemon",
      "status": "Status ng daemon",
      "stop": "Itigil ang daemon"
    },
    "docs": {
      "description": "Dokumentasyon"
    },
    "doctor": {
      "description": "Diagnostika ng sistema",
      "dns": "Pagsusuri ng DNS",
      "explain": "Ipaliwanag ang pagsusuri",
      "proxy": "Pagsusuri ng proxy"
    },
    "help": {
      "description": "Tulong sa mga utos"
    },
    "home": {
      "description": "Maikling status at susunod na hakbang"
    },
    "install": {
      "browse": "Mag-browse ng mga add-on",
      "description": "Mag-install ng mga add-on",
      "packages": "Pamahalaan ang mga package",
      "plugins": "Pamahalaan ang mga plugin",
      "skills": "Pamahalaan ang mga kasanayan"
    },
    "memory": {
      "description": "Layer ng memorya",
      "search": "Maghanap sa memorya"
    },
    "network": {
      "description": "Network",
      "nodes": "Mga mesh node",
      "satellite": "Satelayt"
    },
    "security": {
      "description": "Seguridad",
      "pairing": "Pag-papair",
      "qr": "Mga QR code",
      "sandbox": "Lugar ng pagsubok",
      "secrets": "Mga lihim"
    },
    "tasks": {
      "board": "Talaan ng gawain",
      "cron": "Mga naka-schedule na gawain",
      "description": "Mga gawain at automation",
      "goals": "Mga layunin",
      "swarm": "Parallel na trabaho",
      "workflows": "Mga workflow"
    },
    "version": {
      "description": "Bersyon ng produkto"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Maghanap ng aksyon",
          "preview": "I-preview ang aksyon"
        },
        "approvals": {
          "open": "Suriin ang mga pag-aprub"
        },
        "diff": {
          "open": "Buksan ang mga diff"
        },
        "ide": {
          "open": "Buksan sa editor"
        },
        "providers": {
          "pick": "Pumili ng modelo"
        },
        "sandbox": {
          "status": "Status ng sandbox"
        },
        "satellite": {
          "foundation": "Suriin ang pundasyon ng device"
        },
        "swarm": {
          "cloud-pool": "Suriin ang swarm cloud pool",
          "configure": "I-configure ang swarm run",
          "plan": "Magplano ng parallel na trabaho"
        },
        "voice": {
          "toggle": "I-toggle ang voice wake"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Mga channel",
        "config": "Konfigurasyon",
        "core": "Pangunahin",
        "operations": "Operasyon",
        "plugins": "Mga plugin",
        "runtime": "Oras ng pagtakbo",
        "security": "Seguridad",
        "system": "Sistema"
      }
    },
    "panel": {
      "backupHint": "Patakbuhin ang `zavorth backup create` para makagawa ng snapshot.",
      "channelsHint": "Patakbuhin ang `zavorth channels <name> pair` para mag-pair ng channel.",
      "channelsStatus": "Ang inventory ng channel ay mula sa native na `zavorth channels` path.",
      "chatHint": "Patakbuhin ang `zavorth chat` para simulan ang terminal chat.",
      "chatStatus": "Ang interactive na chat session ay sinisimulan ng agent runtime.",
      "configHint": "Patakbuhin ang `zavorth config setup` para sa ginabayang wizard.",
      "daemonHint": "Patakbuhin ang `zavorth daemon start` para simulan ang 24/7 runtime.",
      "daemonStatus": "Ang lifecycle ng daemon ay mula sa native na `zavorth daemon` path.",
      "docsHint": "Ang pagbuo ng dokumentasyon ay hawak ng docs service.",
      "doctorHint": "Patakbuhin ang `zavorth doctor` para sa mga pagsusuri ng kalusugan, network at database.",
      "doctorStatus": "Ang buong diagnostika ng sistema ay mula sa native na `zavorth doctor` path.",
      "helpHint": "Patakbuhin ang `zavorth <command>` o pindutin ang / sa loob ng chat.",
      "installHint": "Patakbuhin ang `zavorth install plugins` o `zavorth install skills` para pamahalaan ang mga add-on.",
      "memoryHint": "Ang paghahanap at inspeksyon ng memorya ay hawak ng mnemos service.",
      "networkHint": "Ang mga mesh node, satelayt at DNS ay sinisiyasat dito.",
      "securityHint": "Patakbuhin ang `zavorth secrets` o `zavorth sandbox` para sa live na status.",
      "securityStatus": "Ang status ng vault at sandbox ay mula sa mga native na path ng seguridad.",
      "tasksHint": "Ang mga task board, workflow, layunin at cron ay pinamamahalaan dito.",
      "versionHint": "Patakbuhin ang `zavorth doctor` para sa buong diagnostika ng sistema.",
      "versionStatus": "Ang bersyon ng produkto ay iniuulat mula sa native na `zavorth --version` path."
    },
    "shell": {
      "dailyHint": "Ipapadala ng Enter. Nagdadagdag ng linya ang Shift+Enter. Buklukin ng / ang mga utos. Ini-toggle ng v ang boses.",
      "multilineHint": "Shift+Enter para sa bagong linya",
      "opsHint": "Nagpapalit ng section ang Tab. Aprubahan ng a. Tinatanggihan ng r. Inaantala ng d. Ligtas na pumapatay ng Ctrl+C.",
      "placeholder": "Magtanong kay Zavorth",
      "section": {
        "approvals": "Mga pag-aprub",
        "channels": "Mga channel",
        "chat": "Usapan",
        "diffs": "Mga diff",
        "logs": "Mga log",
        "memory": "Memorya",
        "providers": "Mga provider",
        "sandbox": "Lugar ng pagsubok",
        "tasks": "Mga gawain",
        "voice": "Boses"
      }
    }
  }
});
