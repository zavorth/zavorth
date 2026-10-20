/**
 * Generated builtin catalog for "sv" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const sv: LocalizationCatalog = overlayOnEnglish({
  "common": {
    "save": "Spara",
    "saving": "Sparar...",
    "cancel": "Avbryt",
    "close": "Stäng",
    "confirm": "Bekräfta",
    "delete": "Ta bort",
    "refresh": "Uppdatera",
    "retry": "Försök igen",
    "search": "Sök...",
    "loading": "Laddar...",
    "create": "Skapa",
    "creating": "Skapar...",
    "clear": "Rensa",
    "enabled": "Aktiverad",
    "disabled": "Inaktiverad",
    "active": "Aktiv",
    "inactive": "Inaktiv",
    "actions": "Åtgärder",
    "details": "Detaljer",
    "error": "Fel",
    "success": "Lyckades",
    "none": "Ingen"
  },
  "app": {
    "tagline": "Självständig AI-utvecklingssvit",
    "chat": "Chatt",
    "files": "Filer",
    "approvals": "Godkännanden",
    "memory": "Mnemos-minne",
    "channels": "Kanaler",
    "settings": "Inställningar",
    "workboard": "Kanban-matris",
    "automations": "Automatiseringar",
    "analytics": "Analys"
  },
  "chat": {
    "placeholder": "Fråga Zavorth vad som helst eller tilldela en kodningsuppdrag...",
    "send": "Skicka",
    "stop": "Stoppa",
    "clearHistory": "Rensa historik",
    "emptyState": "Inga meddelanden än. Skicka en prompt för att börja.",
    "thinking": "Tänker...",
    "errorOccurred": "Ett fel uppstod när svaret genererades."
  },
  "channels": {
    "title": "Flerkanalsgateway",
    "description": "Konfigurera och övervaka bryggor till externa meddelandeplattformar.",
    "primaryChannel": "Primär kanal",
    "telegram": "Telegram-gateway",
    "discord": "Discord-gateway",
    "slack": "Slack-gateway",
    "whatsapp": "WhatsApp-gateway",
    "web": "Webbkonsol",
    "notConfigured": "Inte konfigurerad",
    "connected": "Ansluten",
    "disconnected": "Frånkopplad"
  },
  "providers": {
    "title": "LLM Modellrouter",
    "description": "Konfigurera primära AI-leverantörer, API-autentiseringsuppgifter och reservroutning.",
    "primaryProvider": "Primär leverantör",
    "primaryModel": "Primär modell",
    "fallbackModel": "Reservmodell",
    "apiKey": "API-nyckel",
    "saveRoute": "Spara rutt",
    "savedSuccessfully": "AI-rutten sparades.",
    "saveFailed": "Det gick inte att spara AI-ruttkonfigurationen.",
    "interview": {
      "choices": {
        "title": "Tillgängliga åtgärder:"
      },
      "unreachable": {
        "title": "Leverantörsslutpunkt onåbar",
        "desc": "Den angivna bas-URL kunde inte nås över nätverket. Kontrollera värden, porten eller nätverksanslutningen.",
        "choice": {
          "fix_base_url": "Uppdatera bas-URL eller hostname/port",
          "retry_reachability": "Försök ansluta igen",
          "delegate_agent_reachability": "Be Zavorth Agent att diagnostisera och konfigurera"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL-handskakningsfel",
        "desc": "Verifieringen av SSL/TLS-certifikatet misslyckades, eller så serverar slutpunkten vanlig HTTP på en HTTPS URL.",
        "choice": {
          "switch_to_http": "Växla protokoll till vanlig HTTP",
          "allow_self_signed": "Acceptera self-signed TLS-certifikat för denna leverantör",
          "delegate_agent_tls": "Be Zavorth Agent att konfigurera TLS-parametrar"
        }
      },
      "authRejected": {
        "title": "Autentisering avvisad (HTTP 401)",
        "desc": "Leverantören avvisade förfrågans autentiseringsuppgifter. API-nyckeln saknas, är ogiltig, eller kräver ett anpassat format för auktoriseringshuvudet.",
        "choice": {
          "update_api_key": "Ange eller uppdatera API-nyckel",
          "custom_auth_header": "Ändra format på auktoriseringshuvudet",
          "disable_auth": "Använd oautentiserat läge (Lokal / Ingen API-nyckel)"
        }
      },
      "forbidden": {
        "title": "Åtkomst nekad (HTTP 403)",
        "desc": "Servern tog emot förfrågan men vägrade auktorisera. Detta kan bero på otillräckliga API-krediter, saknade organisationshuvuden eller IP-begränsningar.",
        "choice": {
          "set_org_header": "Lägg till organisations- eller projekthuvud",
          "update_api_key_forbidden": "Använd en annan API-nyckel med utökade behörigheter",
          "delegate_agent_forbidden": "Be Zavorth Agent att undersöka API-behörigheter"
        }
      },
      "nonJson": {
        "title": "Svar som inte är JSON togs emot",
        "desc": "Slutpunkten returnerade HTML eller vanlig text istället för JSON. Bas-URL kan peka på en webbpanel istället för API-roten.",
        "choice": {
          "adjust_base_path": "Justera bas-URL API-sökväg",
          "switch_to_stdio": "Växla till command-line stdio-processprotokoll",
          "delegate_agent_nonjson": "Be Zavorth Agent att skapa en anpassad adapter"
        }
      },
      "noModelListing": {
        "title": "Modellidentifiering misslyckades (inga modeller listade)",
        "desc": "Slutpunkten exponerar inte en standard-/v1/models-slutpunkt eller returnerade en tom modellista.",
        "choice": {
          "custom_models_endpoint": "Ange alternativ sökväg för modellidentifieringsslutpunkt",
          "manual_model_ids": "Ange modell-ID(n) manuellt",
          "test_direct_chat_model": "Testa direktchatt med ett specifikt modell-ID",
          "delegate_agent_models": "Be Zavorth Agent att undersöka tillgängliga modeller"
        }
      },
      "unexpectedEnvelope": {
        "title": "Oväntat förfrågnings-/svarskuvert",
        "desc": "Slutpunkten svarade med JSON, men svarets schema matchar inte det standardiserade OpenAI-kompatibla överföringsformatet.",
        "choice": {
          "declarative_wire_mapping": "Konfigurera deklarativ fältmappning (Wire Schema Compiler)",
          "switch_known_protocol": "Växla till en känd inbyggd protokolladapter",
          "delegate_agent_envelope": "Be Zavorth Agent att skapa en anpassad adapter (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos beständigt minne",
    "description": "Kontextfakta, semantisk vektoråterkallning och cross-session kunskapslagring.",
    "searchFacts": "Sök i sparade fakta...",
    "recall": "Återkalla kunskap",
    "forget": "Glöm faktum",
    "totalFacts": "Totalt antal fakta",
    "noFactsRecorded": "Inga minnesfakta har registrerats ännu."
  },
  "kanban": {
    "title": "Svarm Kanban-matris",
    "description": "Realtidsutveckling av DAG-uppgifter, arbetartilldelningar och reparationsstatus.",
    "inProgress": "Pågår",
    "review": "Granskning",
    "autoRepairLane": "Auto-reparation",
    "done": "Klar",
    "createTask": "Ny uppgift",
    "taskTitle": "Uppgiftstitel",
    "priority": "Prioritet"
  },
  "autoRepair": {
    "title": "Sluten återkopplingsloop för automatisk reparation",
    "description": "Autonom diagnos, generering av patchar, testvalidering och återställning via rollback.",
    "resolvingFailure": "Löser incidentfel...",
    "patchApplied": "Kirurgisk patch tillämpad.",
    "testsPassing": "Verifieringstester godkända.",
    "rollbackRecovered": "Kirurgisk rollback har säkert återställts.",
    "incidentHistory": "Incidenthistorik"
  },
  "codeGraph": {
    "title": "AST-kodbasgraf",
    "description": "Symboldefinitioner, cross-file-anroparberoenden och påverkansanalys.",
    "symbolsIndexed": "Indexerade symboler",
    "callGraph": "Anropsgraf",
    "impactAnalysis": "Påverkansanalys",
    "callerDependencies": "Anroparberoenden"
  },
  "diffReview": {
    "title": "Spekulativ diff-granskning",
    "description": "Riskbedömning före commit, kontraktskydd och säkerhetsgranskning.",
    "riskRating": "Riskbedömning",
    "securityAudit": "Säkerhetsgranskning",
    "secretCheck": "Kontroll av hemlighetsläckage",
    "breakingChanges": "Kontroll av brytande kontrakt",
    "approved": "Godkänd",
    "rejected": "Avvisad"
  },
  "approvals": {
    "title": "Säkerhetsgrind för exekvering",
    "description": "Granska och godkänn känsliga verktygsanrop, filskrivningar och skalkörning.",
    "pendingApprovals": "Väntande godkännanden",
    "approve": "Godkänn",
    "reject": "Avvisa",
    "riskLevel": "Risknivå",
    "commandPreview": "Kommandoförhandsvisning",
    "noPendingApprovals": "Inga väntande godkännanden krävs."
  },
  "settings": {
    "title": "Systeminställningar",
    "language": "Språk",
    "theme": "Tema",
    "logLevel": "Loggnivå",
    "resetDefaults": "Återställ till standardvärden"
  },
  "approval": {
    "prompt": {
      "hint": "Använd de interaktiva kontrollerna, svara med alternativnumret, eller beskriv ditt beslut med egna ord.",
      "clarificationNeeded": "Jag kunde inte fastställa ditt beslut med säkerhet. Välj ett alternativnummer eller klicka på en av knapparna."
    },
    "choices": {
      "header": "Välj hur denna åtgärd ska hanteras:",
      "once": "Kör en gång",
      "session": "Denna session",
      "always": "Tillåt alltid",
      "defer": "Skjut upp / Pausa",
      "deny": "Neka",
      "other": "Justera / Anpassa",
      "descriptions": {
        "once": "Tillåt endast denna körning",
        "session": "Kom ihåg för den aktuella sessionen",
        "always": "Kom ihåg permanent för denna tool/pattern",
        "defer": "Pausa körningen utan att blockera eller avbryta",
        "deny": "Blockera körningen omedelbart",
        "other": "Ange styrningsdirektiv eller ändrade parametrar"
      }
    },
    "receipt": {
      "approved": "Godkände {ref} ({choice}).",
      "denied": "Nekade godkännande {ref}.",
      "notFound": "Inget väntande godkännande hittades för {ref}.",
      "resolvedApprovedElsewhere": "Löst på annan plats: godkännande {ref} godkändes på en annan yta. Ingen åtgärd behövs här.",
      "resolvedDeniedElsewhere": "Löst på annan plats: godkännande {ref} nekades på en annan yta. Ingen åtgärd behövs här."
    },
    "bulk": {
      "approvedAll": "Godkände alla {count} godkännanden ({choice}).",
      "deniedAll": "Nekade {count} godkännanden.",
      "approvedPartial": "Godkände {resolved} av {total} godkännanden ({choice}).",
      "deniedPartial": "Nekade {resolved} av {total} godkännanden.",
      "notFound": "Inget väntande godkännande hittades för alla."
    },
    "other": {
      "armed": "Beskriv ditt svar för {count} väntande godkännanden; ditt nästa meddelande fångas som beslutscontext.",
      "deniedWithReason": "Nekade {count} godkännanden. Ditt svar vidarebefordrades till agenten.",
      "referencedNotFound": "Inget väntande godkännande hittades för de refererade godkännandena."
    }
  },
  "connections": {
    "title": "Universellt anslutningssystem",
    "connectedSuccess": "Ansluten till **{target}** utan problem!",
    "disconnectedSuccess": "Kopplade från **{target}**. Lokala hemligheter rensades.",
    "alreadyConnected": "Målet **{target}** är redan anslutet (status: `connected`).",
    "notConnected": "Inte ansluten till '{target}'.",
    "unrecognizedTarget": "Målet '{target}' känns inte igen.",
    "rateLimitExceeded": "Hastighetsgränsen överskriden: Du kan köra högst 10 anslutningskommandon per minut. Vänligen vänta.",
    "apiKeyPrompt": "För att ansluta **{target}**, ange din {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "För att ansluta **{target}**, ange den lokala katalogsökvägen:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "För att slutföra enhetsauktorisering för **{target}**:\n1. Öppna: {url}\n2. Ange parningskoden: `{code}`",
    "catalogTitle": "Tillgänglig anslutningskatalog",
    "noActiveConnections": "Inga aktiva anslutningar hittades.\n\n• Anslut en integration: `/connect <target>`\n• Visa tillgänglig katalog: `/connections catalog`",
    "usageConnect": "**Användning av anslutningskommando:**\n`/connect <target> [credential]`\n\n**Exempel:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nAnvänd `/connections catalog` för att se alla tillgängliga mål.",
    "usageDisconnect": "Användning: `/disconnect <target>`\nExempel: `/disconnect stripe`",
    "handshakeInProgress": "En anslutningshandshake pågår redan för detta mål.",
    "pathVerificationFailed": "❌ Verifiering av sökvägen misslyckades för **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Verifieringsping misslyckades för **{target}**: {details}",
    "oauthClickLink": "🔗 **Anslut {target}:**\nKlicka på länken nedan för att auktorisera Zavorth:\n[Auktorisera {target}]({url})",
    "oauthEnded": "⚠️ OAuth-auktoriseringen avslutades för **{target}**: {details}",
    "activeConnectionsHeader": "**Dina aktiva anslutningar ({count}):**",
    "catalogEmpty": "Inga mål är för närvarande tillgängliga i anslutningskatalogen.",
    "statusHeader": "**Status för anslutningshälsa:**",
    "statusEmpty": "Inga aktiva anslutningar att rapportera status för.",
    "guidanceLabel": "💡 **Vägledning:**",
    "reconnectHint": "• För att återansluta eller uppgradera autentiseringsuppgifter: `/connect {target} <new_credentials>`",
    "disconnectHint": "• För att koppla från: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Lokal katalog verifierad på: `{path}`",
    "credentialsVaultSuffix": "Autentiseringsuppgifter krypterade och lagrade säkert i valvet.",
    "secretStoreFailed": "❌ Misslyckades med att lagra krypterade autentiseringsuppgifter för **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Anslut {target} (enhetskodflöde):**\n1. Öppna auktoriseringslänken: {url}\n2. Bekräfta auktoriseringen i din webbläsare.\n3. Zavorth kommer att slutföra handshaken automatiskt.",
    "missingDeviceVerificationUrl": "Saknar enhetsverifiering URL",
    "oauthConnectedSuccess": "✅ Ansluten till **{target}** via OAuth2!",
    "oauthExchangeFailed": "❌ Tokenutbyte för OAuth misslyckades för **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Det gick inte att starta återanropslyssnare för OAuth: {details}",
    "oauthConfigActive": "OAuth-konfiguration för **{target}** är aktiv.",
    "catalogConnectHint": "För att ansluta ett mål, skriv: `/connect <target>`",
    "healthLabel": "Hälsa",
    "authLabel": "Autentisering",
    "connectedAtLabel": "Ansluten vid",
    "disconnectServiceHint": "• Koppla från en tjänst: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Persona-hållning uppdaterad för {id}.",
    "memoryInspected": "Minnesgraf för {id}: {count} poster.",
    "memoryCleared": "Minnet rensat för {id}.",
    "pipelineStarted": "Pipeline aktiverad: {chain}.",
    "invalidSyntax": "Ogiltig syntax. Förväntat format: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Personan {id} hittades inte i registret."
  },
  "commands": {
    "redeem": {
      "title": "Kuponginlösen",
      "missing_summary": "Kupongkod saknas.",
      "missing_code": "Ange kupongkoden: /redeem <CODE>",
      "failed_title": "Inlösen misslyckades",
      "success_title": "Kupongen har lösts in framgångsrikt!",
      "permissions_granted": "Behörigheter beviljade",
      "view_menu": "Visa ny meny",
      "usage_title": "Användningsinstruktioner",
      "success": "Kupongen \"{label}\" har lösts in. Behörigheter uppdaterade.",
      "failed": "Inlösen misslyckades: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Godkännande krävs: {subject}",
      "item": "Objekt #{ordinal} · {subject}",
      "useButtons": "Använd knapparna nedan, eller svara med {approve} · {reject}.",
      "noButtons": "Den här ytan har inga klickbara knappar. Svara med:",
      "listPending": "/perm — lista väntande godkännanden",
      "actions": {
        "approve": {
          "once": "✓ Godkänn",
          "session": "✓ Godkänn för den här sessionen",
          "workspace": "✓ Godkänn för den här arbetsytan",
          "persistent": "✓ Godkänn permanent"
        },
        "reject": "✗ Avvisa"
      },
      "queueTitle": "Väntande godkännanden ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Det gick inte att tillämpa ändringen på {path}. Filer som redan hade skrivits återställdes till sitt tidigare innehåll.",
        "change_id_not_found": "Ändrings-id hittades inte. Inget rullades tillbaka.",
        "change_id_other_user": "Den här ändringen skapades av en annan auktoriserad användare och kan inte rullas tillbaka här.",
        "changeset_applied": "Ändringsuppsättning tillämpad på {count} fil(er).",
        "changeset_failed": "Det gick inte att slutföra tillämpningen av ändringsuppsättningen.",
        "file_changed": "Filen {path} har ändrats sedan förhandsgranskningen genererades. Generera en ny förhandsgranskning för att undvika att tillämpa en inaktuell patch.",
        "rollback_completed": "Tillbakarullning slutförd: {count} fil(er) återställda.",
        "rollback_interrupted": "Tillbakarullningen avbröts vid {path}: {reason}. Filer som redan har bearbetats förblir återställda.",
        "validation_failed_again": "Valideringen misslyckades igen för {path}. Ändringen tillämpades inte."
      },
      "preview": {
        "build_failed": "Djup byggvalidering misslyckades: {reason}",
        "change_blocked": "Ändring blockerad för {path}: {reason}",
        "changeset_validation_failed": "Valideringen misslyckades för {path}; förhandsgranskningen genererades inte.",
        "deep_validation_blocked": "Djup validering blockerade ändringen för {path}.",
        "inform_goal": "Beskriv målet du vill att selfmod ska uppnå.",
        "no_safe_files": "Inga säkra filer att ändra hittades för det här målet.",
        "no_registry": "Granskning sparad. Denna runtime har inget centralt godkännanderegister, så det finns inget att besluta här."
      }
    }
  },
  "native": {
    "tagline": "Lokalt först styrning av AI-agentruntime",
    "usage": "Användning:",
    "usageHome": "produktens startsida (offline)",
    "usageCapability": "kör en kapabilitet",
    "usageCode": "öppna Code TUI",
    "usageHelp": "denna skärm",
    "usageVersion": "skriv ut version",
    "quickStart": "Snabbstart:",
    "qsDoctor": "diagnostisera terminalberedskap",
    "qsSetup": "konfigurera leverantörer & förtroende",
    "qsStart": "starta den styrda runtimen",
    "qsProviders": "leverantörsstatus",
    "qsHome": "kort status & nästa steg",
    "qsCapabilities": "fullständig kommandolista",
    "codeShell": "kodskal (interaktivt)",
    "codeVersion": "Kod TUI version",
    "commands": "Kommandon:",
    "moreCount": "+{count} mer",
    "more": "Mer: zavorth funktioner",
    "panelHelp": "Zavorth hjälp",
    "panelChannels": "Zavorth kanaler",
    "envReadiness": "Miljöberedskap (token närvarande, värden dolda):",
    "nextSteps": "Nästa:",
    "tokenEnvSet": "token-miljö satt",
    "notSet": "inte inställd",
    "channelManifests": "Funktionsmanifest (channel-tagged):",
    "noChannelManifests": "Inga channel-tagged funktionsmanifest hittades.",
    "codeTui": "Kod TUI:"
  },
  "command": {
    "home": {
      "description": "Kort status och nästa steg"
    },
    "chat": {
      "description": "Chatta med agenten"
    },
    "channels": {
      "description": "Anslutna kanaler",
      "pair": "Parkoppla kanal",
      "status": "Kanalstatus",
      "doctor": "Kanaldiagnostik",
      "message": "Skicka kanalmeddelande",
      "webhooks": "Kanalwebbhooks",
      "gateway": "Kanalgateway"
    },
    "memory": {
      "description": "Minnesskikt",
      "search": "Sök i minnet"
    },
    "install": {
      "description": "Installera tillägg",
      "plugins": "Hantera plugins",
      "skills": "Hantera färdigheter",
      "packages": "Hantera paket",
      "browse": "Bläddra bland tillägg"
    },
    "daemon": {
      "description": "Daemon-livscykel",
      "start": "Starta daemon",
      "stop": "Stoppa daemon",
      "status": "Daemonstatus",
      "deploy": "Distribuera daemon"
    },
    "doctor": {
      "description": "Systemdiagnostik",
      "explain": "Förklara en kontroll",
      "dns": "DNS-kontroll",
      "proxy": "Proxykontroll"
    },
    "tasks": {
      "description": "Uppgifter och automatisering",
      "board": "Uppgiftstavla",
      "workflows": "Arbetsflöden",
      "goals": "Mål",
      "cron": "Schemalagda uppgifter",
      "swarm": "Parallellt arbete"
    },
    "config": {
      "description": "Konfiguration",
      "setup": "Guidad installation",
      "locale": "Språkinställningar",
      "skin": "Utseende",
      "rules": "Regler"
    },
    "security": {
      "description": "Säkerhet",
      "secrets": "Hemligheter",
      "sandbox": "Sandlåda",
      "pairing": "Parkoppling",
      "qr": "QR-koder"
    },
    "network": {
      "description": "Nätverk",
      "nodes": "Mesh-noder",
      "satellite": "Satellit"
    },
    "docs": {
      "description": "Dokumentation"
    },
    "backup": {
      "description": "Säkerhetskopia",
      "reset": "Återställ tillstånd"
    },
    "help": {
      "description": "Kommandohelp"
    },
    "version": {
      "description": "Produktversion"
    }
  },
  "cli": {
    "help": {
      "group": {
        "core": "Allmänt",
        "channels": "Kanaler",
        "runtime": "Körning",
        "operations": "Drift",
        "config": "Konfiguration",
        "security": "Säkerhet"
      }
    },
    "shell": {
      "placeholder": "Fråga Zavorth",
      "multilineHint": "Shift+Enter för ny rad",
      "dailyHint": "Enter skickar. Shift+Enter lägger till rad. / öppnar kommandon. v växlar röst.",
      "opsHint": "Tab växlar sektioner. a godkänner. r avvisar. d skjuter upp. Ctrl+C avbryter säkert.",
      "section": {
        "chat": "Chatt",
        "approvals": "Godkännanden",
        "diffs": "Diffar",
        "tasks": "Uppgifter",
        "memory": "Minne",
        "providers": "Leverantörer",
        "channels": "Kanaler",
        "voice": "Röst",
        "sandbox": "Sandlåda",
        "logs": "Loggar"
      }
    },
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Hitta åtgärd",
          "preview": "Förhandsgranska åtgärd"
        },
        "approvals": {
          "open": "Granska godkännanden"
        },
        "diff": {
          "open": "Öppna diffar"
        },
        "ide": {
          "open": "Öppna i editor"
        },
        "providers": {
          "pick": "Välj modell"
        },
        "sandbox": {
          "status": "Sandlådestatus"
        },
        "satellite": {
          "foundation": "Kontrollera enhetsgrund"
        },
        "swarm": {
          "cloud-pool": "Kontrollera swarm-molnpool",
          "configure": "Konfigurera swarm-körning",
          "plan": "Planera parallellt arbete"
        },
        "voice": {
          "toggle": "Växla röstuppvakning"
        }
      }
    },
    "panel": {
      "chatStatus": "Den interaktiva chattsessionen startas av agentkörningen.",
      "chatHint": "Kör `zavorth chat` för att starta terminalchatten.",
      "channelsStatus": "Kanalöversikten levereras via den inbyggda `zavorth channels`-vägen.",
      "channelsHint": "Kör `zavorth channels <name> pair` för att parkoppla en kanal.",
      "memoryHint": "Minnessökning och -inspektion hanteras av mnemos-tjänsten.",
      "installHint": "Kör `zavorth install plugins` eller `zavorth install skills` för att hantera tillägg.",
      "daemonStatus": "Daemon-livscykeln levereras via den inbyggda `zavorth daemon`-vägen.",
      "daemonHint": "Kör `zavorth daemon start` för att starta dygnet-runt-körningen.",
      "doctorStatus": "Fullständig systemdiagnostik levereras via den inbyggda `zavorth doctor`-vägen.",
      "doctorHint": "Kör `zavorth doctor` för hälsa-, nätverks- och databaskontroller.",
      "tasksHint": "Uppgiftstavlor, arbetsflöden, mål och cron hanteras här.",
      "configHint": "Kör `zavorth config setup` för den guidade guiden.",
      "securityStatus": "Status för valv och sandlåda levereras via de inbyggda säkerhetsvägarna.",
      "securityHint": "Kör `zavorth secrets` eller `zavorth sandbox` för live-status.",
      "networkHint": "Mesh-noder, satelliter och DNS inspekteras här.",
      "docsHint": "Dokumentationsgenerering hanteras av docs-tjänsten.",
      "backupHint": "Kör `zavorth backup create` för att skapa en säkerhetskopia.",
      "helpHint": "Kör `zavorth <command>` eller tryck på / i chatten.",
      "versionStatus": "Produktversionen rapporteras via den inbyggda `zavorth --version`-vägen.",
      "versionHint": "Kör `zavorth doctor` för fullständig systemdiagnostik."
    }
  }
});
