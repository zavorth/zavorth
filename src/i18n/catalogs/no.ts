/**
 * Generated builtin catalog for "no" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const no: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth-kanaler",
    "envReadiness": "Miljøberedskap (tokens til stede, verdier skjult):",
    "nextSteps": "Neste:",
    "tokenEnvSet": "token-miljø satt",
    "notSet": "ikke satt",
    "channelManifests": "Kapabilitetsmanifester (kanal-tagg):",
    "noChannelManifests": "Ingen kanal-tagg kapabilitetsmanifester funnet.",
    "tagline": "Lokal-først styrt AI-agent-runtime",
    "usage": "Bruk:",
    "usageHome": "produktforside (frakoblet)",
    "usageCapability": "kjør en funksjon",
    "usageCode": "åpne Code TUI",
    "usageHelp": "denne skjermen",
    "usageVersion": "skriv ut versjon",
    "quickStart": "Rask start:",
    "qsDoctor": "diagnostiser terminalberedskap",
    "qsSetup": "konfigurer leverandører og tillit",
    "qsStart": "start den styrte runtime",
    "qsProviders": "leverandørstatus",
    "qsHome": "kort status og neste steg",
    "qsCapabilities": "fullstendig kommandoliste",
    "codeTui": "Kode-TUI:",
    "codeShell": "kodeskall (interaktiv)",
    "codeVersion": "Code TUI-versjon",
    "commands": "Kommandoer:",
    "moreCount": "+{count} flere",
    "more": "Mer: zavorth capabilities",
    "panelHelp": "Zavorth-hjelp"
  },
  "common": {
    "save": "Lagre",
    "saving": "Lagrer...",
    "cancel": "Avbryt",
    "close": "Lukk",
    "confirm": "Bekreft",
    "delete": "Slett",
    "refresh": "Oppdater",
    "retry": "Prøv igjen",
    "search": "Søk...",
    "loading": "Laster...",
    "create": "Opprett",
    "creating": "Oppretter...",
    "clear": "Tøm",
    "enabled": "Aktivert",
    "disabled": "Deaktivert",
    "active": "Aktiv",
    "inactive": "Inaktiv",
    "actions": "Handlinger",
    "details": "Detaljer",
    "error": "Feil",
    "success": "Vellykket",
    "none": "Ingen",
    "status": "Tilstand"
  },
  "app": {
    "tagline": "Selvstendig AI-utviklingssuite",
    "files": "Filer",
    "approvals": "Godkjenninger",
    "memory": "Mnemos-hukommelse",
    "channels": "Kanaler",
    "settings": "Innstillinger",
    "workboard": "Kanban-matrise",
    "automations": "Automatiseringer",
    "analytics": "Analyse",
    "title": "Zavorth Skrivebord",
    "chat": "Samtale",
    "plugins": "Programtillegg"
  },
  "chat": {
    "placeholder": "Spør Zavorth om hva som helst eller tildel en kodeoppgave ...",
    "stop": "Stopp",
    "clearHistory": "Tøm historikk",
    "emptyState": "Ingen meldinger ennå. Send en forespørsel for å begynne.",
    "thinking": "Tenker ...",
    "errorOccurred": "Det oppstod en feil under generering av svaret.",
    "send": "Send melding",
    "tokens": "tokener"
  },
  "channels": {
    "title": "Flerkanals gateway",
    "description": "Konfigurer og overvåk broer til eksterne meldingsplattformer.",
    "primaryChannel": "Primær kanal",
    "telegram": "Telegram-gateway",
    "discord": "Discord-gateway",
    "slack": "Slack-gateway",
    "whatsapp": "WhatsApp-gateway",
    "web": "Webkonsoll",
    "notConfigured": "Ikke konfigurert",
    "connected": "Tilkoblet",
    "disconnected": "Frakoblet"
  },
  "providers": {
    "title": "LLM Modellruter",
    "description": "Konfigurer primære AI-leverandører, API-legitimasjon og fallback-ruting.",
    "primaryProvider": "Primær leverandør",
    "primaryModel": "Primær modell",
    "fallbackModel": "Sikkerhetsmodell",
    "apiKey": "API-nøkkel",
    "saveRoute": "Lagre rute",
    "savedSuccessfully": "AI-ruten ble lagret.",
    "saveFailed": "Kunne ikke lagre AI-rutekonfigurasjonen.",
    "interview": {
      "choices": {
        "title": "Tilgjengelige handlinger:"
      },
      "unreachable": {
        "title": "Leverandørendepunkt utilgjengelig",
        "desc": "Den angitte base-URL kunne ikke nås over nettverket. Kontroller verten, porten eller nettverkstilkoblingen.",
        "choice": {
          "fix_base_url": "Oppdater base-URL eller hostname/port",
          "retry_reachability": "Prøv tilkoblingen på nytt",
          "delegate_agent_reachability": "Be Zavorth Agent om å diagnostisere og konfigurere"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL håndshakefeil",
        "desc": "Verifiseringen av SSL/TLS-sertifikatet feilet, eller endepunktet serverer ren HTTP på en HTTPS URL.",
        "choice": {
          "switch_to_http": "Bytt protokoll til ren HTTP",
          "allow_self_signed": "Godta self-signed TLS-sertifikater for denne leverandøren",
          "delegate_agent_tls": "Be Zavorth Agent om å konfigurere TLS-parametere"
        }
      },
      "authRejected": {
        "title": "Autentisering avvist (HTTP 401)",
        "desc": "Leverandøren avviste forespørselens legitimasjon. API-nøkkelen mangler, er ugyldig, eller krever et egendefinert autorisasjonshodeformat.",
        "choice": {
          "update_api_key": "Oppgi eller oppdater API-nøkkelen",
          "custom_auth_header": "Endre formatet på autorisasjonshodet",
          "disable_auth": "Bruk uautentisert modus (Lokal / Ingen API-nøkkel)"
        }
      },
      "forbidden": {
        "title": "Tilgang nektet (HTTP 403)",
        "desc": "Serveren mottok forespørselen, men nektet autorisasjon. Dette kan tyde på utilstrekkelige API-kreditter, manglende organisasjonshoder eller IP-restriksjoner.",
        "choice": {
          "set_org_header": "Legg til organisasjons- eller prosjekthode",
          "update_api_key_forbidden": "Bruk en annen API-nøkkel med utvidede rettigheter",
          "delegate_agent_forbidden": "Be Zavorth Agent om å undersøke API-rettigheter"
        }
      },
      "nonJson": {
        "title": "Ikke-JSON-svar mottatt",
        "desc": "Endepunktet returnerte HTML eller ren tekst i stedet for JSON. Basis-URL kan peke på et webdashbord i stedet for API-roten.",
        "choice": {
          "adjust_base_path": "Juster basis-URL API-bane",
          "switch_to_stdio": "Bytt til command-line stdio-prosessprotokoll",
          "delegate_agent_nonjson": "Be Zavorth Agent om å lage en tilpasset adapter"
        }
      },
      "noModelListing": {
        "title": "Modelloppdagelse mislyktes (ingen modeller oppført)",
        "desc": "Endepunktet eksponerer ikke et standard /v1/models-endepunkt, eller returnerte en tom modelliste.",
        "choice": {
          "custom_models_endpoint": "Angi alternativ bane for modelloppdagelsesendepunkt",
          "manual_model_ids": "Skriv inn modell-ID(er) manuelt",
          "test_direct_chat_model": "Test direkte chat med en spesifikk modell-ID",
          "delegate_agent_models": "Be Zavorth Agent om å undersøke tilgjengelige modeller"
        }
      },
      "unexpectedEnvelope": {
        "title": "Uventet forespørsels-/svar-konvolutt",
        "desc": "Endepunktet svarte med JSON, men svorskjemaet samsvarer ikke med standard OpenAI-kompatibelt wire-format.",
        "choice": {
          "declarative_wire_mapping": "Konfigurer deklarativ feltmapping (Wire Schema Compiler)",
          "switch_known_protocol": "Bytt til en kjent naturlig protokolladapter",
          "delegate_agent_envelope": "Be Zavorth Agent om å lage en tilpasset adapter (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Vedvarende Minne",
    "description": "Kontekstfakta, semantisk vektorhenting og cross-session kunnskapslagring.",
    "searchFacts": "Søk i huskede fakta...",
    "recall": "Hent Kunnskap",
    "forget": "Glem Faktum",
    "totalFacts": "Totalt Antall Fakta",
    "noFactsRecorded": "Ingen minnefakta registrert ennå."
  },
  "kanban": {
    "title": "Sverm Kanban-matrise",
    "description": "Sanntids progresjon av DAG-oppgaver, arbeiderfordeling og reparasjonstilstander.",
    "inProgress": "Pågår",
    "review": "Gjennomgang",
    "autoRepairLane": "Auto-reparasjon",
    "done": "Ferdig",
    "createTask": "Ny oppgave",
    "taskTitle": "Oppgavetittel",
    "priority": "Prioritet",
    "backlog": "Oppgavekø"
  },
  "autoRepair": {
    "title": "Lukket sløyfe automatisk reparasjon",
    "description": "Autonom diagnose, generering av patcher, testvalidering og gjenoppretting via tilbakerulling.",
    "resolvingFailure": "Løser hendelsesfeil...",
    "patchApplied": "Kirurgisk patch anvendt.",
    "testsPassing": "Verifikasjonstester bestått.",
    "rollbackRecovered": "Kirurgisk tilbakerulling trygt gjenopprettet.",
    "incidentHistory": "Hendelseshistorikk"
  },
  "codeGraph": {
    "title": "AST Kodebasegraf",
    "description": "Symboldefinisjoner, cross-file kalleravhengigheter og påvirkningsanalyse.",
    "symbolsIndexed": "Indekserte symboler",
    "callGraph": "Kallgraf",
    "impactAnalysis": "Påvirkningsanalyse",
    "callerDependencies": "Kalleravhengigheter"
  },
  "diffReview": {
    "title": "Spekulativ diff-gjennomgang",
    "description": "Risikovurdering før commit, kontraktsbeskyttelse og sikkerhetsrevisjon.",
    "riskRating": "Risikovurdering",
    "securityAudit": "Sikkerhetsrevisjon",
    "secretCheck": "Sjekk av hemmelighetslekkasje",
    "breakingChanges": "Sjekk av ødelagte kontrakter",
    "approved": "Godkjent",
    "rejected": "Avvist"
  },
  "approvals": {
    "title": "Utførelsessikkerhetsport",
    "description": "Gjennomgå og godkjenn sensitive verktøykall, filskrivinger og skallutførelse.",
    "pendingApprovals": "Ventende godkjenninger",
    "approve": "Godkjenn",
    "reject": "Avslå",
    "riskLevel": "Risikonivå",
    "commandPreview": "Kommandoforhåndsvisning",
    "noPendingApprovals": "Ingen ventende godkjenninger kreves."
  },
  "settings": {
    "title": "Systeminnstillinger",
    "language": "Språk",
    "theme": "Tema",
    "logLevel": "Loggnivå",
    "resetDefaults": "Tilbakestill til standardverdier"
  },
  "approval": {
    "prompt": {
      "hint": "Bruk de interaktive kontrollene, svar med alternativnummeret, eller beskriv avgjørelsen din med egne ord.",
      "clarificationNeeded": "Jeg kunne ikke fastslå avgjørelsen din med sikkerhet. Velg et alternativnummer eller klikk på en av knappene.",
      "entry": "{ordinal}[{risk}] {label} — ref. {ref}"
    },
    "choices": {
      "header": "Velg hvordan denne handlingen skal håndteres:",
      "once": "Kjør én gang",
      "session": "Denne økten",
      "always": "Alltid tillat",
      "defer": "Utsett / Pause",
      "deny": "Avslå",
      "other": "Juster / Tilpasset",
      "descriptions": {
        "once": "Tillat kun denne kjøringen",
        "session": "Husk for gjeldende økt",
        "always": "Husk permanent for denne tool/pattern",
        "defer": "Sett kjøringen på pause uten å blokkere eller avbryte",
        "deny": "Blokker kjøringen umiddelbart",
        "other": "Gi styringsdirektiver eller endrede parametere"
      }
    },
    "receipt": {
      "approved": "Godkjent {ref} ({choice}).",
      "denied": "Avslått godkjenning {ref}.",
      "notFound": "Ingen ventende godkjenning funnet for {ref}.",
      "resolvedApprovedElsewhere": "Løst et annet sted: godkjenning {ref} ble godkjent på et annet grensesnitt. Ingen handling er nødvendig her.",
      "resolvedDeniedElsewhere": "Løst et annet sted: godkjenning {ref} ble avslått på et annet grensesnitt. Ingen handling er nødvendig her."
    },
    "bulk": {
      "approvedAll": "Godkjente alle {count} godkjenning(er) ({choice}).",
      "deniedAll": "Avslo {count} godkjenning(er).",
      "approvedPartial": "Godkjente {resolved} av {total} godkjenning(er) ({choice}).",
      "deniedPartial": "Avslo {resolved} av {total} godkjenning(er).",
      "notFound": "Ingen ventende godkjenning funnet for alle."
    },
    "other": {
      "armed": "Beskriv svaret ditt for {count} ventende godkjenning(er); neste melding din fanges opp som beslutningskontekst.",
      "deniedWithReason": "Avslo {count} godkjenning(er). Svaret ditt ble videresendt til agenten.",
      "referencedNotFound": "Ingen ventende godkjenning funnet for de refererte godkjenningene."
    }
  },
  "connections": {
    "title": "Universelt Tilkoblingssystem",
    "connectedSuccess": "Koblet til **{target}** vellykket!",
    "disconnectedSuccess": "Koblet fra **{target}**. Lokale hemmeligheter er fjernet.",
    "alreadyConnected": "Målet **{target}** er allerede tilkoblet (status: `connected`).",
    "notConnected": "Ikke koblet til '{target}'.",
    "unrecognizedTarget": "Målet '{target}' gjenkjennes ikke.",
    "rateLimitExceeded": "Hastighetsgrense overskredet: Du kan utføre maksimalt 10 tilkoblingskommandoer per minutt. Vennligst vent.",
    "apiKeyPrompt": "For å koble til **{target}**, oppgi din {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "For å koble til **{target}**, spesifiser den lokale katalogstien:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "For å fullføre enhetsautorisasjon for **{target}**:\n1. Åpne: {url}\n2. Skriv inn parringskoden: `{code}`",
    "catalogTitle": "Tilgjengelig Tilkoblingskatalog",
    "noActiveConnections": "Ingen aktive tilkoblinger funnet.\n\n• Koble til en integrasjon: `/connect <target>`\n• Se tilgjengelig katalog: `/connections catalog`",
    "usageConnect": "**Bruk av Tilkoblingskommando:**\n`/connect <target> [credential]`\n\n**Eksempler:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nBruk `/connections catalog` for å se alle tilgjengelige mål.",
    "usageDisconnect": "Bruk: `/disconnect <target>`\nEksempel: `/disconnect stripe`",
    "handshakeInProgress": "En tilkoblingshåndshake pågår allerede for dette målet.",
    "pathVerificationFailed": "❌ Sti-verifisering mislyktes for **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Verifiseringsping mislyktes for **{target}**: {details}",
    "oauthClickLink": "🔗 **Koble til {target}:**\nKlikk på lenken nedenfor for å autorisere Zavorth:\n[Autoriser {target}]({url})",
    "oauthEnded": "⚠️ OAuth-autorisasjon avsluttet for **{target}**: {details}",
    "activeConnectionsHeader": "**Dine aktive tilkoblinger ({count}):**",
    "catalogEmpty": "Ingen mål er for øyeblikket tilgjengelige i tilkoblingskatalogen.",
    "statusHeader": "**Tilkoblingens helsetilstand:**",
    "statusEmpty": "Ingen aktive tilkoblinger å rapportere status for.",
    "guidanceLabel": "💡 **Veiledning:**",
    "reconnectHint": "• For å koble til på nytt eller oppgradere legitimasjon: `/connect {target} <new_credentials>`",
    "disconnectHint": "• For å koble fra: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Lokal katalog verifisert på: `{path}`",
    "credentialsVaultSuffix": "Legitimasjon er kryptert og lagret sikkert i hvelvet.",
    "secretStoreFailed": "❌ Kunne ikke lagre kryptert legitimasjon for **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Koble til {target} (Enhetskodeflyt):**\n1. Åpne autorisasjonslenken: {url}\n2. Bekreft autorisasjonen i nettleseren din.\n3. Zavorth vil fullføre håndshaken automatisk.",
    "missingDeviceVerificationUrl": "Mangler enhetsverifisering URL",
    "oauthConnectedSuccess": "✅ Koblet til **{target}** via OAuth2!",
    "oauthExchangeFailed": "❌ OAuth-tokenutveksling mislyktes for **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Kunne ikke starte OAuth-callback-lytter: {details}",
    "oauthConfigActive": "OAuth-konfigurasjon for **{target}** er aktiv.",
    "catalogConnectHint": "For å koble til et mål, skriv: `/connect <target>`",
    "healthLabel": "Helse",
    "authLabel": "Autentisering",
    "connectedAtLabel": "Koblet til",
    "disconnectServiceHint": "• Koble fra en tjeneste: `/disconnect <target>`",
    "statusLabel": "Tilstand"
  },
  "bot": {
    "toneUpdated": "Persona-posisjon oppdatert for {id}.",
    "memoryInspected": "Minnegraf for {id}: {count} oppføringer.",
    "memoryCleared": "Minne tømt for {id}.",
    "pipelineStarted": "Pipeline aktivert: {chain}.",
    "invalidSyntax": "Ugyldig syntaks. Forventet format: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} ble ikke funnet i registeret."
  },
  "commands": {
    "redeem": {
      "title": "Innløsning av kuponger",
      "missing_summary": "Mangler kupongkode.",
      "missing_code": "Vennligst oppgi kupongkoden: /redeem <CODE>",
      "failed_title": "Innløsning mislyktes",
      "success_title": "Kupongen er innløst!",
      "permissions_granted": "Tillatelser gitt",
      "view_menu": "Vis ny meny",
      "usage_title": "Bruksanvisning",
      "success": "Kupongen \"{label}\" er innløst. Tillatelser oppdatert.",
      "failed": "Innløsning mislyktes: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Godkjenning kreves: {subject}",
      "item": "Element #{ordinal} · {subject}",
      "useButtons": "Bruk knappene nedenfor, eller svar med {approve} · {reject}.",
      "noButtons": "Denne flaten har ingen klikkbare knapper. Svar med:",
      "listPending": "/perm — list opp ventende godkjenninger",
      "actions": {
        "approve": {
          "once": "✓ Godkjenn",
          "session": "✓ Godkjenn for denne økten",
          "workspace": "✓ Godkjenn for dette arbeidsområdet",
          "persistent": "✓ Godkjenn permanent"
        },
        "reject": "✗ Avvis"
      },
      "queueTitle": "Ventende godkjenninger ({count})",
      "ref": "Ref.: {shortId}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Kunne ikke bruke endringen på {path}. Filer som allerede var skrevet, ble gjenopprettet til sitt tidligere innhold.",
        "change_id_not_found": "Endrings-ID ble ikke funnet. Ingenting ble rullet tilbake.",
        "change_id_other_user": "Denne endringen ble opprettet av en annen autorisert bruker og kan ikke rullet tilbake her.",
        "changeset_applied": "Endringssett brukt på tvers av {count} fil(er).",
        "changeset_failed": "Kunne ikke fullføre bruken av endringssettet.",
        "file_changed": "Filen {path} er endret siden forhåndsvisningen ble generert. Generer en ny forhåndsvisning for å unngå å bruke en utdatert patch.",
        "rollback_completed": "Tilbakerulling fullført: {count} fil(er) gjenopprettet.",
        "rollback_interrupted": "Tilbakerulling avbrutt ved {path}: {reason}. Filer som allerede er behandlet, forblir gjenopprettet.",
        "validation_failed_again": "Validering mislyktes igjen for {path}. Endringen ble ikke brukt."
      },
      "preview": {
        "build_failed": "Dyp byggvalidering mislyktes: {reason}",
        "change_blocked": "Endring blokkert for {path}: {reason}",
        "changeset_validation_failed": "Validering mislyktes for {path}; forhåndsvisningen ble ikke generert.",
        "deep_validation_blocked": "Dyp validering blokkerte endringen for {path}.",
        "inform_goal": "Beskriv målet du vil at selfmod skal oppnå.",
        "no_safe_files": "Ingen trygge filer å endre ble funnet for dette målet.",
        "no_registry": "Forhåndsvisning registrert. Denne kjøretiden har ikke noe sentralt godkjenningsregister, så det er ingenting å bestemme her."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Sikkerhetskopi",
      "reset": "Tilbakestill tilstand"
    },
    "channels": {
      "description": "Tilkoblede kanaler",
      "doctor": "Kanaldiagnostikk",
      "gateway": "Kanalgateway",
      "message": "Send kanalmelding",
      "pair": "Par kanal",
      "status": "Kanalstatus",
      "webhooks": "Kanal-webhooks"
    },
    "chat": {
      "description": "Chat med agenten"
    },
    "config": {
      "description": "Konfigurasjon",
      "locale": "Språkinnstillinger",
      "rules": "Regler",
      "setup": "Guidet oppsett",
      "skin": "Utseende"
    },
    "daemon": {
      "deploy": "Rull ut daemon",
      "description": "Daemon-livssyklus",
      "start": "Start daemon",
      "status": "Daemonstatus",
      "stop": "Stopp daemon"
    },
    "docs": {
      "description": "Dokumentasjon"
    },
    "doctor": {
      "description": "Systemdiagnostikk",
      "dns": "DNS-kontroll",
      "explain": "Forklar en kontroll",
      "proxy": "Proxy-kontroll"
    },
    "help": {
      "description": "Kommando-hjelp"
    },
    "home": {
      "description": "Kort status og neste steg"
    },
    "install": {
      "browse": "Bla gjennom tillegg",
      "description": "Installer tillegg",
      "packages": "Administrer pakker",
      "plugins": "Administrer plugins",
      "skills": "Administrer ferdigheter"
    },
    "memory": {
      "description": "Minneplan",
      "search": "Søk i minne"
    },
    "network": {
      "description": "Nettverk",
      "nodes": "Mesh-noder",
      "satellite": "Satellitt"
    },
    "security": {
      "description": "Sikkerhet",
      "pairing": "Paring",
      "qr": "QR-koder",
      "sandbox": "Sandkasse",
      "secrets": "Hemmeligheter"
    },
    "tasks": {
      "board": "Oppgavetavle",
      "cron": "Planlagte oppgaver",
      "description": "Oppgaver og automatisering",
      "goals": "Mål",
      "swarm": "Parallelt arbeid",
      "workflows": "Arbeidsflyter"
    },
    "version": {
      "description": "Produktversjon"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Finn handling",
          "preview": "Forhåndsvis handling"
        },
        "approvals": {
          "open": "Gå gjennom godkjenninger"
        },
        "diff": {
          "open": "Åpne diff"
        },
        "ide": {
          "open": "Åpne i editor"
        },
        "providers": {
          "pick": "Velg modell"
        },
        "sandbox": {
          "status": "Sandkassestatus"
        },
        "satellite": {
          "foundation": "Kontroller enhetsgrunnlag"
        },
        "swarm": {
          "cloud-pool": "Kontroller swarm-skypool",
          "configure": "Konfigurer swarm-kjøring",
          "plan": "Planlegg parallelt arbeid"
        },
        "voice": {
          "toggle": "Bytt stemmevekking"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanaler",
        "config": "Konfigurasjon",
        "core": "Generelt",
        "operations": "Drift",
        "plugins": "Programtillegg",
        "runtime": "Kjøring",
        "security": "Sikkerhet",
        "system": "Systemet"
      }
    },
    "panel": {
      "backupHint": "Kjør `zavorth backup create` for å lage en sikkerhetskopi.",
      "channelsHint": "Kjør `zavorth channels <name> pair` for å pare en kanal.",
      "channelsStatus": "Kanaloversikten leveres via den innebygde `zavorth channels`-stien.",
      "chatHint": "Kjør `zavorth chat` for å starte terminalchatten.",
      "chatStatus": "Den interaktive chatten startes av agentkjøringen.",
      "configHint": "Kjør `zavorth config setup` for den guidede veiviseren.",
      "daemonHint": "Kjør `zavorth daemon start` for å starte 24/7-kjøringen.",
      "daemonStatus": "Daemon-livssyklusen leveres via den innebygde `zavorth daemon`-stien.",
      "docsHint": "Dokumentasjonsgenerering håndteres av docs-tjenesten.",
      "doctorHint": "Kjør `zavorth doctor` for helse-, nettverks- og databasekontroller.",
      "doctorStatus": "Full systemdiagnostikk leveres via den innebygde `zavorth doctor`-stien.",
      "helpHint": "Kjør `zavorth <command>` eller trykk på / i chatten.",
      "installHint": "Kjør `zavorth install plugins` eller `zavorth install skills` for å administrere tillegg.",
      "memoryHint": "Minnesøking og -inspeksjon håndteres av mnemos-tjenesten.",
      "networkHint": "Mesh-noder, satellitter og DNS inspiseres her.",
      "securityHint": "Kjør `zavorth secrets` eller `zavorth sandbox` for direkte status.",
      "securityStatus": "Status for hvelv og sandkasse leveres via de innebygde sikkerhetsstiene.",
      "tasksHint": "Oppgavetavler, arbeidsflyter, mål og cron administreres her.",
      "versionHint": "Kjør `zavorth doctor` for full systemdiagnostikk.",
      "versionStatus": "Produktversjonen rapporteres via den innebygde `zavorth --version`-stien."
    },
    "shell": {
      "dailyHint": "Enter sender. Shift+Enter legger til linje. / åpner kommandoer. v bytter stemme.",
      "multilineHint": "Shift+Enter for ny linje",
      "opsHint": "Tab bytter seksjon. a godkjenner. r avviser. d utsetter. Ctrl+C avbryter trygt.",
      "placeholder": "Spør Zavorth",
      "section": {
        "approvals": "Godkjenninger",
        "channels": "Kanaler",
        "chat": "Samtale",
        "diffs": "Diff",
        "logs": "Logger",
        "memory": "Minne",
        "providers": "Leverandører",
        "sandbox": "Sandkasse",
        "tasks": "Oppgaver",
        "voice": "Stemme"
      }
    }
  }
});
