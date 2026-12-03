/**
 * Generated builtin catalog for "da" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const da: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth-kanaler",
    "envReadiness": "Miljøberedskab (tokens til stede, værdier skjult):",
    "nextSteps": "Næste:",
    "tokenEnvSet": "token-miljø sat",
    "notSet": "ikke sat",
    "channelManifests": "Kapabilitetsmanifester (kanal-tagget):",
    "noChannelManifests": "Ingen kanal-taggede kapabilitetsmanifester fundet.",
    "tagline": "Lokal-først styret AI-agent-runtime",
    "usage": "Anvendelse:",
    "usageHome": "produktforside (offline)",
    "usageCapability": "kør en kapabilitet",
    "usageCode": "åbn Code TUI",
    "usageHelp": "denne skærm",
    "usageVersion": "udskriv version",
    "quickStart": "Hurtig start:",
    "qsDoctor": "diagnosticér terminalberedskab",
    "qsSetup": "konfigurér udbydere og tillid",
    "qsStart": "start den styrede runtime",
    "qsProviders": "udbyderstatus",
    "qsHome": "kort status og næste skridt",
    "qsCapabilities": "fuld kommandoliste",
    "codeTui": "Kode-TUI:",
    "codeShell": "kodningskal (interaktiv)",
    "codeVersion": "Code TUI-version",
    "commands": "Kommandoer:",
    "moreCount": "+{count} flere",
    "more": "Mere: zavorth capabilities",
    "panelHelp": "Zavorth-hjælp"
  },
  "common": {
    "save": "Gem",
    "saving": "Gemmer...",
    "cancel": "Annuller",
    "close": "Luk",
    "confirm": "Bekræft",
    "delete": "Slet",
    "refresh": "Opdater",
    "retry": "Prøv igen",
    "search": "Søg...",
    "loading": "Indlæser...",
    "create": "Opret",
    "creating": "Opretter...",
    "clear": "Ryd",
    "enabled": "Aktiveret",
    "disabled": "Deaktiveret",
    "active": "Aktiv",
    "inactive": "Inaktiv",
    "actions": "Handlinger",
    "details": "Detaljer",
    "error": "Fejl",
    "success": "Succes",
    "none": "Ingen",
    "status": "Tilstand"
  },
  "app": {
    "tagline": "Autonom AI-udviklingssuite",
    "files": "Filer",
    "approvals": "Godkendelser",
    "memory": "Mnemos-hukommelse",
    "channels": "Kanaler",
    "settings": "Indstillinger",
    "workboard": "Kanban-matrix",
    "automations": "Automatiseringer",
    "analytics": "Analyse",
    "title": "Zavorth Skrivebord",
    "chat": "Samtale",
    "plugins": "Udvidelser"
  },
  "chat": {
    "placeholder": "Spørg Zavorth om hvad som helst eller tildel en kodeopgave...",
    "clearHistory": "Ryd historik",
    "emptyState": "Ingen beskeder endnu. Send en prompt for at begynde.",
    "thinking": "Tænker...",
    "errorOccurred": "Der opstod en fejl under generering af svaret.",
    "send": "Afsend",
    "stop": "Stands",
    "tokens": "tegn"
  },
  "channels": {
    "title": "Multikanal-gateway",
    "description": "Konfigurer og overvåg broer til eksterne beskedplatforme.",
    "primaryChannel": "Primær kanal",
    "telegram": "Telegram-gateway",
    "discord": "Discord-gateway",
    "slack": "Slack-gateway",
    "whatsapp": "WhatsApp-gateway",
    "web": "Webkonsol",
    "notConfigured": "Ikke konfigureret",
    "connected": "Forbundet",
    "disconnected": "Afbrudt"
  },
  "providers": {
    "title": "LLM Modelrouter",
    "description": "Konfigurer primære AI-udbydere, API-legitimationsoplysninger og fallback-routing.",
    "primaryProvider": "Primær udbyder",
    "primaryModel": "Primær model",
    "fallbackModel": "Fallback-model",
    "apiKey": "API-nøgle",
    "saveRoute": "Gem rute",
    "savedSuccessfully": "AI-ruten blev gemt.",
    "saveFailed": "Kunne ikke gemme AI-rutekonfigurationen.",
    "interview": {
      "choices": {
        "title": "Tilgængelige handlinger:"
      },
      "unreachable": {
        "title": "Udbyderens endpoint kan ikke nås",
        "desc": "Den angivne base-URL kunne ikke nås over netværket. Kontrollér venligst værten, porten eller netværksforbindelsen.",
        "choice": {
          "fix_base_url": "Opdater base-URL eller hostname/port",
          "retry_reachability": "Prøv forbindelsen igen",
          "delegate_agent_reachability": "Bed Zavorth Agent om at diagnosticere og konfigurere"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL-handshakefejl",
        "desc": "Verificeringen af SSL/TLS-certifikatet mislykkedes, eller endpointet serverer klart HTTP på en HTTPS URL.",
        "choice": {
          "switch_to_http": "Skift protokol til klart HTTP",
          "allow_self_signed": "Acceptér self-signed TLS-certifikater for denne udbyder",
          "delegate_agent_tls": "Bed Zavorth Agent om at konfigurere TLS-parametre"
        }
      },
      "authRejected": {
        "title": "Godkendelse afvist (HTTP 401)",
        "desc": "Udbyderen afviste anmodningens legitimationsoplysninger. API-nøglen mangler, er ugyldig, eller kræver et brugerdefineret autorisationsheaderformat.",
        "choice": {
          "update_api_key": "Angiv eller opdater API-nøglen",
          "custom_auth_header": "Skift autorisationsheaderformat",
          "disable_auth": "Brug uautentificeret tilstand (Lokal / Ingen API-nøgle)"
        }
      },
      "forbidden": {
        "title": "Adgang nægtet (HTTP 403)",
        "desc": "Serveren modtog anmodningen men nægtede godkendelse. Dette kan skyldes utilstrækkelige API-credits, manglende organisationsheadere eller IP-restriktioner.",
        "choice": {
          "set_org_header": "Tilføj organisations- eller projektheader",
          "update_api_key_forbidden": "Brug en anden API-nøgle med forhøjede rettigheder",
          "delegate_agent_forbidden": "Bed Zavorth Agent om at undersøge API-rettigheder"
        }
      },
      "nonJson": {
        "title": "Ikke-JSON-svar modtaget",
        "desc": "Endpointet returnerede HTML eller ren tekst i stedet for JSON. Basis-URL peger muligvis på et webdashboard i stedet for API-roden.",
        "choice": {
          "adjust_base_path": "Juster basis-URL API-sti",
          "switch_to_stdio": "Skift til command-line stdio-procesprotokol",
          "delegate_agent_nonjson": "Bed Zavorth Agent om at skrive en brugerdefineret adapter"
        }
      },
      "noModelListing": {
        "title": "Modelregistrering mislykkedes (ingen modeller vist)",
        "desc": "Endpointet eksponerer ikke et standard-/v1/models-endpoint eller returnerede en tom modelliste.",
        "choice": {
          "custom_models_endpoint": "Angiv alternativ sti til endpoint til modelregistrering",
          "manual_model_ids": "Indtast model-ID('er) manuelt",
          "test_direct_chat_model": "Test direkte chat med et specifikt model-ID",
          "delegate_agent_models": "Bed Zavorth Agent om at undersøge tilgængelige modeller"
        }
      },
      "unexpectedEnvelope": {
        "title": "Uventet request/response-kuvert",
        "desc": "Endpointet svarede med JSON, men response-skemaet matcher ikke standardformatet for OpenAI-kompatibel wire-format.",
        "choice": {
          "declarative_wire_mapping": "Konfigurer deklarativ feltmapping (Wire Schema Compiler)",
          "switch_known_protocol": "Skift til en kendt native protokoladapter",
          "delegate_agent_envelope": "Bed Zavorth Agent om at skrive en brugerdefineret adapter (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Vedvarende Hukommelse",
    "description": "Kontekstfakta, semantisk vektorgenkaldelse og cross-session videnslager.",
    "searchFacts": "Søg i huskede fakta...",
    "recall": "Genkald Viden",
    "forget": "Glem Faktum",
    "totalFacts": "Samlede Fakta",
    "noFactsRecorded": "Ingen hukommelsesfakta registreret endnu."
  },
  "kanban": {
    "title": "Sværm Kanban-matrix",
    "description": "Realtidsprogression af DAG-opgaver, arbejderfordeling og reparationstilstande.",
    "inProgress": "I gang",
    "review": "Gennemgang",
    "autoRepairLane": "Auto-reparation",
    "done": "Færdig",
    "createTask": "Ny opgave",
    "taskTitle": "Opgavetitel",
    "priority": "Prioritet",
    "backlog": "Efterslæb"
  },
  "autoRepair": {
    "title": "Lukket kredsløb automatisk reparation",
    "description": "Autonom diagnose, patchgenerering, testvalidering og rollback-gendannelse.",
    "resolvingFailure": "Løser hændelsesfejl...",
    "patchApplied": "Kirurgisk patch anvendt.",
    "testsPassing": "Verifikationstest bestået.",
    "rollbackRecovered": "Kirurgisk rollback sikkert gendannet.",
    "incidentHistory": "Hændelseshistorik"
  },
  "codeGraph": {
    "title": "AST Kodebasegraf",
    "description": "Symboldefinitioner, cross-file afhængigheder af kaldere og påvirkningsanalyse.",
    "symbolsIndexed": "Indekserede symboler",
    "callGraph": "Kaldgraf",
    "impactAnalysis": "Påvirkningsanalyse",
    "callerDependencies": "Afhængigheder af kaldere"
  },
  "diffReview": {
    "title": "Spekulativ diff-gennemgang",
    "description": "Risikovurdering før commit, kontraktbeskyttelse og sikkerhedsaudit.",
    "riskRating": "Risikovurdering",
    "securityAudit": "Sikkerhedsaudit",
    "secretCheck": "Tjek for hemmelighedslækage",
    "breakingChanges": "Tjek for brydende kontrakter",
    "approved": "Godkendt",
    "rejected": "Afvist"
  },
  "approvals": {
    "title": "Sikkerhedsgate for udførelse",
    "description": "Gennemgå og godkend følsomme værktøjskald, filskrivninger og shell-udførelse.",
    "pendingApprovals": "Afventende godkendelser",
    "approve": "Godkend",
    "reject": "Afvis",
    "riskLevel": "Risikoniveau",
    "commandPreview": "Kommandoforhåndsvisning",
    "noPendingApprovals": "Ingen afventende godkendelser krævet."
  },
  "settings": {
    "title": "Systemindstillinger",
    "language": "Sprog",
    "theme": "Tema",
    "logLevel": "Logniveau",
    "resetDefaults": "Nulstil til standardværdier"
  },
  "approval": {
    "prompt": {
      "hint": "Brug de interaktive kontroller, svar med optionsnummeret, eller beskriv din beslutning med dine egne ord.",
      "clarificationNeeded": "Jeg kunne ikke fastslå din beslutning med sikkerhed. Vælg venligst et optionsnummer eller klik på en af knapperne.",
      "entry": "{ordinal}[{risk}] {label} — ref. {ref}"
    },
    "choices": {
      "header": "Vælg hvordan denne handling skal håndteres:",
      "once": "Kør én gang",
      "session": "Denne session",
      "always": "Tillad altid",
      "defer": "Udsæt / Sæt på pause",
      "deny": "Afvis",
      "other": "Justér / Tilpasset",
      "descriptions": {
        "once": "Tillad kun denne kørsel",
        "session": "Husk for den aktuelle session",
        "always": "Husk permanent for denne tool/pattern",
        "defer": "Sæt kørslen på pause uden at blokere eller annullere",
        "deny": "Bloker kørslen straks",
        "other": "Angiv styringsdirektiver eller ændrede parametre"
      }
    },
    "receipt": {
      "approved": "Godkendt {ref} ({choice}).",
      "denied": "Afvist godkendelse {ref}.",
      "notFound": "Ingen ventende godkendelse fundet for {ref}.",
      "resolvedApprovedElsewhere": "Løst et andet sted: godkendelse {ref} blev godkendt på en anden flade. Ingen handling er nødvendig her.",
      "resolvedDeniedElsewhere": "Løst et andet sted: godkendelse {ref} blev afvist på en anden flade. Ingen handling er nødvendig her."
    },
    "bulk": {
      "approvedAll": "Godkendte alle {count}-godkendelse(r) ({choice}).",
      "deniedAll": "Afviste {count}-godkendelse(r).",
      "approvedPartial": "Godkendte {resolved} af {total}-godkendelse(r) ({choice}).",
      "deniedPartial": "Afviste {resolved} af {total}-godkendelse(r).",
      "notFound": "Ingen ventende godkendelse fundet for alle."
    },
    "other": {
      "armed": "Beskriv dit svar for {count} ventende godkendelse(r); din næste besked registreres som beslutningskonteksten.",
      "deniedWithReason": "Afviste {count}-godkendelse(r). Dit svar blev videresendt til agenten.",
      "referencedNotFound": "Ingen ventende godkendelse fundet for de refererede godkendelser."
    }
  },
  "connections": {
    "title": "Universelt Forbindelsessubsystem",
    "connectedSuccess": "Forbundet til **{target}** med succes!",
    "disconnectedSuccess": "Afbrudt fra **{target}**. Lokale hemmeligheder er slettet.",
    "alreadyConnected": "Målet **{target}** er allerede forbundet (status: `connected`).",
    "notConnected": "Ikke forbundet til '{target}'.",
    "unrecognizedTarget": "Målet '{target}' genkendes ikke.",
    "rateLimitExceeded": "Hastighedsgrænse overskredet: Du kan højst udføre 10 forbindelseskommandoer i minuttet. Vent venligst.",
    "apiKeyPrompt": "For at forbinde **{target}** skal du angive din {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "For at forbinde **{target}** skal du angive stien til den lokale mappe:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "For at fuldføre enhedsautorisation for **{target}**:\n1. Åbn: {url}\n2. Indtast parringskoden: `{code}`",
    "catalogTitle": "Tilgængelig Forbindelseskatalog",
    "noActiveConnections": "Ingen aktive forbindelser fundet.\n\n• Forbind en integration: `/connect <target>`\n• Se tilgængeligt katalog: `/connections catalog`",
    "usageConnect": "**Brug af forbindelseskommando:**\n`/connect <target> [credential]`\n\n**Eksempler:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nBrug `/connections catalog` for at se alle tilgængelige mål.",
    "usageDisconnect": "Brug: `/disconnect <target>`\nEksempel: `/disconnect stripe`",
    "handshakeInProgress": "En forbindelseshåndtryk er allerede i gang for dette mål.",
    "pathVerificationFailed": "❌ Stiverifikation mislykkedes for **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Verifikationsping mislykkedes for **{target}**: {details}",
    "oauthClickLink": "🔗 **Forbind {target}:**\nKlik på linket nedenfor for at autorisere Zavorth:\n[Autoriser {target}]({url})",
    "oauthEnded": "⚠️ OAuth-autorisation afsluttet for **{target}**: {details}",
    "activeConnectionsHeader": "**Dine aktive forbindelser ({count}):**",
    "catalogEmpty": "Ingen mål er i øjeblikket tilgængelige i forbindelseskataloget.",
    "statusHeader": "**Sundhedstilstand for forbindelser:**",
    "statusEmpty": "Ingen aktive forbindelser at rapportere status for.",
    "guidanceLabel": "💡 **Vejledning:**",
    "reconnectHint": "• For at genoprette forbindelsen eller opgradere legitimationsoplysninger: `/connect {target} <new_credentials>`",
    "disconnectHint": "• For at afbryde forbindelsen: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Lokal mappe verificeret på: `{path}`",
    "credentialsVaultSuffix": "Legitimationsoplysninger krypteret og opbevaret sikkert i boksen.",
    "secretStoreFailed": "❌ Kunne ikke gemme krypterede legitimationsoplysninger for **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Forbind {target} (enhedskodeflow):**\n1. Åbn autorisationslinket: {url}\n2. Bekræft autorisationen i din browser.\n3. Zavorth fuldfører håndtrykket automatisk.",
    "missingDeviceVerificationUrl": "Mangler enhedsverifikation URL",
    "oauthConnectedSuccess": "✅ Forbundet til **{target}** via OAuth2!",
    "oauthExchangeFailed": "❌ OAuth-tokenudveksling mislykkedes for **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Kunne ikke starte OAuth-callback-lytter: {details}",
    "oauthConfigActive": "OAuth-konfigurationen for **{target}** er aktiv.",
    "catalogConnectHint": "For at forbinde et mål skal du skrive: `/connect <target>`",
    "healthLabel": "Sundhed",
    "authLabel": "Godkendelse",
    "connectedAtLabel": "Forbundet kl.",
    "disconnectServiceHint": "• Afbryd en tjeneste: `/disconnect <target>`",
    "statusLabel": "Tilstand"
  },
  "bot": {
    "toneUpdated": "Persona-holdning opdateret for {id}.",
    "memoryInspected": "Hukommelsesgraf for {id}: {count} poster.",
    "memoryCleared": "Hukommelse ryddet for {id}.",
    "pipelineStarted": "Pipeline aktiveret: {chain}.",
    "invalidSyntax": "Ugyldig syntaks. Forventet format: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} blev ikke fundet i registret."
  },
  "commands": {
    "redeem": {
      "title": "Kuponindløsning",
      "missing_summary": "Manglende kuponkode.",
      "missing_code": "Angiv venligst kuponkoden: /indløs <CODE>",
      "failed_title": "Indløsning mislykkedes",
      "success_title": "Kuponen er blevet indløst!",
      "permissions_granted": "Tilladelser givet",
      "view_menu": "Se ny menu",
      "usage_title": "Brugsvejledning",
      "success": "Kuponen \"{label}\" blev indløst. Tilladelser opdateret.",
      "failed": "Indløsning mislykkedes: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Godkendelse påkrævet: {subject}",
      "item": "Punkt #{ordinal} · {subject}",
      "useButtons": "Brug knapperne nedenfor, eller svar med {approve} · {reject}.",
      "noButtons": "Denne overflade har ingen klikbare knapper. Svar med:",
      "listPending": "/perm — vis ventende godkendelser",
      "actions": {
        "approve": {
          "once": "✓ Godkend",
          "session": "✓ Godkend for denne session",
          "workspace": "✓ Godkend for dette arbejdsområde",
          "persistent": "✓ Godkend permanent"
        },
        "reject": "✗ Afvis"
      },
      "queueTitle": "Afventende godkendelser ({count})",
      "ref": "Reference: {shortId}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Kunne ikke anvende ændringen på {path}. Filer, der allerede var skrevet, blev gendannet til deres tidligere indhold.",
        "change_id_not_found": "Ændrings-id blev ikke fundet. Intet blev rullet tilbage.",
        "change_id_other_user": "Denne ændring blev oprettet af en anden autoriseret bruger og kan ikke rulles tilbage her.",
        "changeset_applied": "Ændringssæt anvendt på tværs af {count} fil(er).",
        "changeset_failed": "Kunne ikke fuldføre anvendelsen af ændringssættet.",
        "file_changed": "Filen {path} er ændret, siden forhåndsvisningen blev genereret. Generér en ny forhåndsvisning for at undgå at anvende en forældet patch.",
        "rollback_completed": "Tilbageførsel fuldført: {count} fil(er) gendannet.",
        "rollback_interrupted": "Tilbageførsel afbrudt ved {path}: {reason}. Filer, der allerede er behandlet, forbliver gendannet.",
        "validation_failed_again": "Validering mislykkedes igen for {path}. Ændringen blev ikke anvendt."
      },
      "preview": {
        "build_failed": "Dyb buildvalidering mislykkedes: {reason}",
        "change_blocked": "Ændring blokeret for {path}: {reason}",
        "changeset_validation_failed": "Validering mislykkedes for {path}; forhåndsvisningen blev ikke genereret.",
        "deep_validation_blocked": "Dyb validering blokerede ændringen for {path}.",
        "inform_goal": "Beskriv det mål, du ønsker, at selfmod skal opnå.",
        "no_safe_files": "Der blev ikke fundet nogen sikre filer at ændre til dette mål.",
        "no_registry": "Forhåndsvisning registreret. Denne runtime har intet centralt godkendelsesregister, så der er intet at beslutte her."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Sikkerhedskopi",
      "reset": "Nulstil tilstand"
    },
    "channels": {
      "description": "Forbundne kanaler",
      "doctor": "Kanaldiagnostik",
      "gateway": "Kanalgateway",
      "message": "Send kanalbesked",
      "pair": "Par kanal",
      "status": "Kanalstatus",
      "webhooks": "Kanal-webhooks"
    },
    "chat": {
      "description": "Chat med agenten"
    },
    "config": {
      "description": "Konfiguration",
      "locale": "Sprogindstillinger",
      "rules": "Regler",
      "setup": "Guidet opsætning",
      "skin": "Udseende"
    },
    "daemon": {
      "deploy": "Udrul daemon",
      "description": "Daemon-livscyklus",
      "start": "Start daemon",
      "status": "Daemonstatus",
      "stop": "Stop daemon"
    },
    "docs": {
      "description": "Dokumentation"
    },
    "doctor": {
      "description": "Systemdiagnostik",
      "dns": "DNS-kontrol",
      "explain": "Forklar en kontrol",
      "proxy": "Proxykontrol"
    },
    "help": {
      "description": "Kommandohjælp"
    },
    "home": {
      "description": "Kort status og næste skridt"
    },
    "install": {
      "browse": "Gennemse tilføjelser",
      "description": "Installer tilføjelser",
      "packages": "Administrer pakker",
      "plugins": "Administrer plugins",
      "skills": "Administrer færdigheder"
    },
    "memory": {
      "description": "Hukommelseslag",
      "search": "Søg i hukommelse"
    },
    "network": {
      "description": "Nettværk",
      "nodes": "Mesh-noder",
      "satellite": "Satellit"
    },
    "security": {
      "description": "Sikkerhed",
      "pairing": "Parring",
      "qr": "QR-koder",
      "sandbox": "Sandkasse",
      "secrets": "Hemmeligheder"
    },
    "tasks": {
      "board": "Opgavetavle",
      "cron": "Planlagte opgaver",
      "description": "Opgaver og automatisering",
      "goals": "Mål",
      "swarm": "Parallelt arbejde",
      "workflows": "Arbejdsgange"
    },
    "version": {
      "description": "Produktversion"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Find handling",
          "preview": "Forhåndsvis handling"
        },
        "approvals": {
          "open": "Gennemgå godkendelser"
        },
        "diff": {
          "open": "Åbn diff"
        },
        "ide": {
          "open": "Åbn i editor"
        },
        "providers": {
          "pick": "Vælg model"
        },
        "sandbox": {
          "status": "Sandkassestatus"
        },
        "satellite": {
          "foundation": "Kontroller enhedsgrundlag"
        },
        "swarm": {
          "cloud-pool": "Kontroller swarm-cloudpool",
          "configure": "Konfigurer swarm-kørsel",
          "plan": "Planlæg parallelt arbejde"
        },
        "voice": {
          "toggle": "Skift stemmevækning"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanaler",
        "config": "Konfiguration",
        "core": "Generelt",
        "operations": "Drift",
        "plugins": "Udvidelser",
        "runtime": "Kørsel",
        "security": "Sikkerhed",
        "system": "Systemet"
      }
    },
    "panel": {
      "backupHint": "Kør `zavorth backup create` for at oprette en sikkerhedskopi.",
      "channelsHint": "Kør `zavorth channels <name> pair` for at parre en kanal.",
      "channelsStatus": "Kanaloversigten leveres via den indbyggede `zavorth channels`-sti.",
      "chatHint": "Kør `zavorth chat` for at starte terminalchatten.",
      "chatStatus": "Den interaktive chatsession startes af agentkørslen.",
      "configHint": "Kør `zavorth config setup` for den guidede guide.",
      "daemonHint": "Kør `zavorth daemon start` for at starte 24/7-kørslen.",
      "daemonStatus": "Daemon-livscyklen leveres via den indbyggede `zavorth daemon`-sti.",
      "docsHint": "Dokumentationsgenerering håndteres af docs-tjenesten.",
      "doctorHint": "Kør `zavorth doctor` for helbreds-, netværks- og databasekontroller.",
      "doctorStatus": "Fuld systemdiagnostik leveres via den indbyggede `zavorth doctor`-sti.",
      "helpHint": "Kør `zavorth <command>` eller tryk på / i chatten.",
      "installHint": "Kør `zavorth install plugins` eller `zavorth install skills` for at administrere tilføjelser.",
      "memoryHint": "Hukommelsessøgning og -inspektion håndteres af mnemos-tjenesten.",
      "networkHint": "Mesh-noder, satellitter og DNS inspiceres her.",
      "securityHint": "Kør `zavorth secrets` eller `zavorth sandbox` for live-status.",
      "securityStatus": "Status for vault og sandkasse leveres via de indbyggede sikkerhedsstier.",
      "tasksHint": "Opgavetavler, arbejdsgange, mål og cron administreres her.",
      "versionHint": "Kør `zavorth doctor` for fuld systemdiagnostik.",
      "versionStatus": "Produktversionen rapporteres via den indbyggede `zavorth --version`-sti."
    },
    "shell": {
      "dailyHint": "Enter sender. Shift+Enter tilføjer linje. / åbner kommandoer. v skifter stemme.",
      "multilineHint": "Shift+Enter for ny linje",
      "opsHint": "Tab skifter sektion. a godkender. r afviser. d udsætter. Ctrl+C afbryder sikkert.",
      "placeholder": "Spørg Zavorth",
      "section": {
        "approvals": "Godkendelser",
        "channels": "Kanaler",
        "chat": "Samtale",
        "diffs": "Diff",
        "logs": "Logge",
        "memory": "Hukommelse",
        "providers": "Leverandører",
        "sandbox": "Sandkasse",
        "tasks": "Opgaver",
        "voice": "Stemme"
      }
    }
  }
});
