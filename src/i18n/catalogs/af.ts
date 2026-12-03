/**
 * Generated builtin catalog for "af" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const af: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth-kanale",
    "envReadiness": "Omgewingsgereedheid (tokens teenwoordig, waardes verborge):",
    "nextSteps": "Volgende:",
    "tokenEnvSet": "token-omgewing gestel",
    "notSet": "nie gestel nie",
    "channelManifests": "Vermoë-manifeste (kanaal-getagd):",
    "noChannelManifests": "Geen kanaal-getagde vermoë-manifeste gevind nie.",
    "tagline": "Plaaslike eerste beheerde KI-agent runtime",
    "usage": "Gebruik:",
    "usageHome": "produk-tuis (vanlyn)",
    "usageCapability": "voer 'n vermoë uit",
    "usageCode": "maak Code TUI oop",
    "usageHelp": "hierdie skerm",
    "usageVersion": "druk weergawe",
    "quickStart": "Vinnige begin:",
    "qsDoctor": "diagnoseer terminale gereedheid",
    "qsSetup": "stel verskaffers en vertroue op",
    "qsStart": "begin die beheerde runtime",
    "qsProviders": "verskafferstatus",
    "qsHome": "kort status en volgende stap",
    "qsCapabilities": "volledige opdraglys",
    "codeTui": "Kode-TUI:",
    "codeShell": "koderingsdop (interaktief)",
    "codeVersion": "Code TUI-weergawe",
    "commands": "Opdragte:",
    "moreCount": "+{count} meer",
    "more": "Meer: zavorth capabilities",
    "panelHelp": "Zavorth-hulp"
  },
  "common": {
    "save": "Stoor",
    "saving": "Stoor tans...",
    "cancel": "Kanselleer",
    "close": "Sluit",
    "confirm": "Bevestig",
    "delete": "Skrap",
    "refresh": "Verfris",
    "retry": "Probeer weer",
    "search": "Soek...",
    "loading": "Laai tans...",
    "create": "Skep",
    "creating": "Skep tans...",
    "clear": "Maak skoon",
    "enabled": "Geaktiveer",
    "disabled": "Gedeaktiveer",
    "active": "Aktief",
    "inactive": "Onaktief",
    "actions": "Aksies",
    "details": "Besonderhede",
    "error": "Fout",
    "success": "Sukses",
    "none": "Geen",
    "status": "Toestand"
  },
  "app": {
    "title": "Zavorth Lessenaar",
    "tagline": "Outonome KI-ontwikkelingsuite",
    "chat": "Gesels",
    "files": "Lêers",
    "approvals": "Goedkeurings",
    "memory": "Mnemos Geheue",
    "plugins": "Inproppe",
    "channels": "Kanale",
    "settings": "Instellings",
    "workboard": "Kanban-matriks",
    "automations": "Outomatisering",
    "analytics": "Analise"
  },
  "chat": {
    "placeholder": "Vra Zavorth enigiets of ken 'n koderingstaak toe...",
    "send": "Stuur",
    "clearHistory": "Vee geskiedenis uit",
    "emptyState": "Nog geen boodskappe nie. Stuur 'n prompt om te begin.",
    "thinking": "Dink...",
    "errorOccurred": "'n Fout het voorgekom tydens die opwekking van die antwoord.",
    "stop": "Staak",
    "tokens": "tekens"
  },
  "channels": {
    "title": "Multi-Kanaal Poort",
    "description": "Stel eksterne boodskapprogram-brûe op en monitor hulle.",
    "primaryChannel": "Primêre Kanaal",
    "telegram": "Telegram-poort",
    "discord": "Discord-poort",
    "slack": "Slack-poort",
    "whatsapp": "WhatsApp-poort",
    "web": "Webkonsole",
    "notConfigured": "Nie opgestel nie",
    "connected": "Gekoppel",
    "disconnected": "Ontkoppel"
  },
  "providers": {
    "title": "LLM Modelrouter",
    "description": "Stel primêre KI-verskaffers, API-bewyse en terugvalroetering op.",
    "primaryProvider": "Primêre Verskaffer",
    "primaryModel": "Primêre Model",
    "fallbackModel": "Terugvalmodel",
    "apiKey": "API-sleutel",
    "saveRoute": "Stoor Roete",
    "savedSuccessfully": "KI-roete suksesvol gestoor.",
    "saveFailed": "Kon nie die KI-roetekonfigurasie stoor nie.",
    "interview": {
      "choices": {
        "title": "Beskikbare Aksies:"
      },
      "unreachable": {
        "title": "Verskaffer-eindpunt Onbereikbaar",
        "desc": "Die gespesifiseerde basis-URL kon nie oor die netwerk bereik word nie. Verifieer asseblief die gasheer, poort of netwerkverbinding.",
        "choice": {
          "fix_base_url": "Werk basis-URL of hostname/port by",
          "retry_reachability": "Probeer verbinding weer",
          "delegate_agent_reachability": "Vra Zavorth-agent om te diagnoseer en op te stel"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL Handdrukfout",
        "desc": "Die SSL/TLS-sertifikaatverifiëring het misluk of die eindpunt bedien gewone HTTP op 'n HTTPS URL.",
        "choice": {
          "switch_to_http": "Skakel protokol oor na gewone HTTP",
          "allow_self_signed": "Aanvaar self-signed TLS-sertifikate vir hierdie verskaffer",
          "delegate_agent_tls": "Vra Zavorth-agent om TLS-parameters op te stel"
        }
      },
      "authRejected": {
        "title": "Verifikasie Geweier (HTTP 401)",
        "desc": "Die verskaffer het die versoekbewyse geweier. Die API-sleutel ontbreek, is ongeldig, of vereis 'n pasgemaakte magtigingkopformaat.",
        "choice": {
          "update_api_key": "Verskaf of werk API-sleutel by",
          "custom_auth_header": "Verander magtigingkopformaat",
          "disable_auth": "Gebruik ongeverifieerde modus (Plaaslik / Geen API-sleutel)"
        }
      },
      "forbidden": {
        "title": "Toegang Verbode (HTTP 403)",
        "desc": "Die bediener het die versoek ontvang, maar magtiging geweier. Dit kan onvoldoende API-krediete, ontbrekende organisasiekopstukke, of IP-beperkings aandui.",
        "choice": {
          "set_org_header": "Voeg organisasie- of projekkop by",
          "update_api_key_forbidden": "Gebruik 'n ander API-sleutel met verhoogde toestemmings",
          "delegate_agent_forbidden": "Vra Zavorth-agent om API-toestemmings te ondersoek"
        }
      },
      "nonJson": {
        "title": "Nie-JSON-antwoord ontvang",
        "desc": "Die eindpunt het HTML of gewone teks teruggestuur in plaas van JSON. Die basis-URL wys moontlik na 'n web-kontroleskerm in plaas van die API-wortel.",
        "choice": {
          "adjust_base_path": "Verstel basis URL API-pad",
          "switch_to_stdio": "Skakel oor na command-line stdio-prosesprotokol",
          "delegate_agent_nonjson": "Vra Zavorth Agent om pasgemaakte adapter te skryf"
        }
      },
      "noModelListing": {
        "title": "Modelontdekking het misluk (geen modelle gelys nie)",
        "desc": "Die eindpunt stel nie 'n standaard /v1/models-eindpunt bloot nie of het 'n leë modellys teruggestuur.",
        "choice": {
          "custom_models_endpoint": "Spesifiseer alternatiewe eindpuntpad vir modelontdekking",
          "manual_model_ids": "Voer model-ID('s) handmatig in",
          "test_direct_chat_model": "Toets direkte gesprek met 'n spesifieke model-ID",
          "delegate_agent_models": "Vra Zavorth Agent om beskikbare modelle te ondersoek"
        }
      },
      "unexpectedEnvelope": {
        "title": "Onverwagte versoek/antwoord-omslag",
        "desc": "Die eindpunt het met JSON geantwoord, maar die antwoordskema stem nie ooreen met die standaard OpenAI-versoenbare draadformaat nie.",
        "choice": {
          "declarative_wire_mapping": "Stel deklaratiewe veldkartering op (Wire Schema Compiler)",
          "switch_known_protocol": "Skakel oor na 'n bekende inheemse protokoladapter",
          "delegate_agent_envelope": "Vra Zavorth Agent om pasgemaakte adapter te skryf (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Persistente Geheue",
    "description": "Konteksfekte, semantiese vektorherroeping, en cross-session-kennisberging.",
    "searchFacts": "Soek onthoude feite...",
    "recall": "Herroep Kennis",
    "forget": "Vergeet Feit",
    "totalFacts": "Totale Feite",
    "noFactsRecorded": "Nog geen geheuefeite aangeteken nie."
  },
  "kanban": {
    "title": "Swerm Kanban-matriks",
    "description": "Intydse taak-DAG-vordering, werkerstoewysings en herstelstatusse.",
    "backlog": "Agterstand",
    "inProgress": "In uitvoering",
    "review": "Hersiening",
    "autoRepairLane": "Outo-herstel",
    "done": "Voltooi",
    "createTask": "Nuwe taak",
    "taskTitle": "Taaktitel",
    "priority": "Prioriteit"
  },
  "autoRepair": {
    "title": "Geslote-lus outo-herstel",
    "description": "Outonome diagnose, pleisteropwekking, toetsvalidering en terugrolherstel.",
    "resolvingFailure": "Besig om insidentfout op te los...",
    "patchApplied": "Chirurgiese pleister toegepas.",
    "testsPassing": "Verifikasietoetse slaag.",
    "rollbackRecovered": "Chirurgiese terugrol veilig herstel.",
    "incidentHistory": "Insidentgeskiedenis"
  },
  "codeGraph": {
    "title": "AST-kodebasisgrafiek",
    "description": "Simbooldefinisies, cross-file-oproepert-afhanklikhede en impakontleding.",
    "symbolsIndexed": "Simbole geïndekseer",
    "callGraph": "Oproepgrafiek",
    "impactAnalysis": "Impakontleding",
    "callerDependencies": "Oproeper-afhanklikhede"
  },
  "diffReview": {
    "title": "Spekulatiewe Vergelykingsoorsig",
    "description": "Vooraf-indiening risikotelling, kontrakbeskerming en sekuriteitsoudit.",
    "riskRating": "Risikogradering",
    "securityAudit": "Sekuriteitsoudit",
    "secretCheck": "Geheimlek-kontrole",
    "breakingChanges": "Kontrakbreuk-kontrole",
    "approved": "Goedgekeur",
    "rejected": "Afgekeur"
  },
  "approvals": {
    "title": "Uitvoeringsveiligheidshek",
    "description": "Hersien en keur sensitiewe werktuigoproepies, lêerskrywes en dopuitvoering goed.",
    "pendingApprovals": "Uitstaande Goedkeurings",
    "approve": "Keur Goed",
    "reject": "Verwerp",
    "riskLevel": "Risikovlak",
    "commandPreview": "Opdragvoorskou",
    "noPendingApprovals": "Geen uitstaande goedkeurings word vereis nie."
  },
  "settings": {
    "title": "Stelselinstellings",
    "language": "Taal",
    "theme": "Tema",
    "logLevel": "Logvlak",
    "resetDefaults": "Stel terug na Verstekwaardes"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — verw {ref}",
      "hint": "Gebruik die interaktiewe kontroles, antwoord met die opsienommer, of beskryf jou besluit in jou eie woorde.",
      "clarificationNeeded": "Ek kon jou besluit nie met sekerheid bepaal nie. Kies asseblief 'n opsienommer of klik op een van die knoppies."
    },
    "choices": {
      "header": "Kies hoe om hierdie aksie te hanteer:",
      "once": "Voer een keer uit",
      "session": "Hierdie sessie",
      "always": "Laat altyd toe",
      "defer": "Stel uit / Onderbreek",
      "deny": "Wys af",
      "other": "Pas aan / Pasgemaak",
      "descriptions": {
        "once": "Laat slegs hierdie uitvoering toe",
        "session": "Onthou vir die huidige sessie",
        "always": "Onthou permanent vir hierdie tool/pattern",
        "defer": "Onderbreek uitvoering sonder om te blokkeer of te kanselleer",
        "deny": "Blokkeer uitvoering onmiddellik",
        "other": "Verskaf stuurdirektiewe of gewysigde parameters"
      }
    },
    "receipt": {
      "approved": "Goedgekeur {ref} ({choice}).",
      "denied": "Goedkeuring {ref} af gewys.",
      "notFound": "Geen hangende goedkeuring vir {ref} gevind nie.",
      "resolvedApprovedElsewhere": "Elders opgelos: goedkeuring {ref} is op 'n ander oppervlak goedgekeur. Geen aksie is hier nodig nie.",
      "resolvedDeniedElsewhere": "Elders opgelos: goedkeuring {ref} is op 'n ander oppervlak af gewys. Geen aksie is hier nodig nie."
    },
    "bulk": {
      "approvedAll": "Alle {count} goedkeuring(s) goedgekeur ({choice}).",
      "deniedAll": "{count} goedkeuring(s) af gewys.",
      "approvedPartial": "{resolved} van {total} goedkeuring(s) goedgekeur ({choice}).",
      "deniedPartial": "{resolved} van {total} goedkeuring(s) af gewys.",
      "notFound": "Geen hangende goedkeuring vir almal gevind nie."
    },
    "other": {
      "armed": "Beskryf jou antwoord vir {count} hangende goedkeuring(s); jou volgende boodskap word as die besluitkonteks vasgevang.",
      "deniedWithReason": "{count} goedkeuring(s) af gewys. Jou antwoord is aan die agent oorgedra.",
      "referencedNotFound": "Geen hangende goedkeuring vir die verwysde goedkeurings gevind nie."
    }
  },
  "connections": {
    "title": "Universele Verbindingsubstelsel",
    "connectedSuccess": "Suksesvol gekoppel aan **{target}**!",
    "disconnectedSuccess": "Ontkoppel van **{target}**. Plaaslike geheime is uitgewis.",
    "alreadyConnected": "Teiken **{target}** is reeds gekoppel (status: `connected`).",
    "notConnected": "Nie gekoppel aan '{target}' nie.",
    "unrecognizedTarget": "Teiken '{target}' word nie herken nie.",
    "rateLimitExceeded": "Tempolimiet oorskry: Jy kan hoogstens 10 verbindingsopdragte per minuut uitvoer. Wag asseblief.",
    "apiKeyPrompt": "Om aan **{target}** te koppel, verskaf jou {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Om aan **{target}** te koppel, spesifiseer die plaaslike gidsadres:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Om toestelmagtiging vir **{target}** te voltooi:\n1. Maak oop: {url}\n2. Voer koppelkode in: `{code}`",
    "catalogTitle": "Beskikbare Verbindingskatalogus",
    "noActiveConnections": "Geen aktiewe verbindings gevind nie.\n\n• Koppel 'n integrasie: `/connect <target>`\n• Bekyk beskikbare katalogus: `/connections catalog`",
    "usageConnect": "**Verbindingsopdrag-gebruik:**\n`/connect <target> [credential]`\n\n**Voorbeelde:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nGebruik `/connections catalog` om alle beskikbare teikens te sien.",
    "usageDisconnect": "Gebruik: `/disconnect <target>`\nVoorbeeld: `/disconnect stripe`",
    "handshakeInProgress": "'n Verbindingshanddruk is reeds aan die gang vir hierdie teiken.",
    "pathVerificationFailed": "❌ Padverifikasie het misluk vir **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Verifikasie-ping het misluk vir **{target}**: {details}",
    "oauthClickLink": "🔗 **Koppel {target}:**\nKlik op die skakel hieronder om Zavorth te magtig:\n[Magtig {target}]({url})",
    "oauthEnded": "⚠️ OAuth-magtiging het geëindig vir **{target}**: {details}",
    "activeConnectionsHeader": "**Jou Aktiewe Verbindings ({count}):**",
    "catalogEmpty": "Geen teikens is tans beskikbaar in die verbindingskatalogus nie.",
    "statusHeader": "**Verbindingsgesondheidstatus:**",
    "statusEmpty": "Geen aktiewe verbindings om status oor te rapporteer nie.",
    "guidanceLabel": "💡 **Leiding:**",
    "reconnectHint": "• Om weer te koppel of geloofsbrief op te gradeer: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Om te ontkoppel: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Plaaslike gids geverifieer by: `{path}`",
    "credentialsVaultSuffix": "Geloofsbrief geënkripteer en veilig in die kluis gestoor.",
    "secretStoreFailed": "❌ Kon nie geënkripteerde geloofsbrief vir **{target}** stoor nie: {details}",
    "deviceCodeFlowInstructions": "🔑 **Koppel {target} (Toestelkodevloei):**\n1. Maak die magtigingsskakel oop: {url}\n2. Bevestig magtiging in jou blaaier.\n3. Zavorth sal die handdruk outomaties voltooi.",
    "missingDeviceVerificationUrl": "Ontbrekende toestelverifikasie URL",
    "oauthConnectedSuccess": "✅ Suksesvol gekoppel aan **{target}** via OAuth2!",
    "oauthExchangeFailed": "❌ OAuth-tokenruil het misluk vir **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Kon nie die OAuth-terugroep-luisteraar begin nie: {details}",
    "oauthConfigActive": "OAuth-konfigurasie vir **{target}** is aktief.",
    "catalogConnectHint": "Om enige teiken te koppel, tik: `/connect <target>`",
    "healthLabel": "Gesondheid",
    "connectedAtLabel": "Gekoppel Op",
    "disconnectServiceHint": "• Ontkoppel 'n diens: `/disconnect <target>`",
    "statusLabel": "Toestand",
    "authLabel": "Magtiging"
  },
  "bot": {
    "toneUpdated": "Persona-houding opgedateer vir {id}.",
    "memoryInspected": "Geheuegrafiek vir {id}: {count} inskrywings.",
    "memoryCleared": "Geheue uitgewis vir {id}.",
    "pipelineStarted": "Pyplyn geaktiveer: {chain}.",
    "invalidSyntax": "Ongeldige sintaksis. Verwagte formaat: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} nie in register gevind nie."
  },
  "commands": {
    "redeem": {
      "title": "Koeponinlossing",
      "missing_summary": "Koeponkode ontbreek.",
      "missing_code": "Verskaf asseblief die koeponkode: /redeem <CODE>",
      "failed_title": "Inlossing Misluk",
      "success_title": "Koepon Suksesvol Ingelos!",
      "permissions_granted": "Toestemmings Toegestaan",
      "view_menu": "Bekyk Nuwe Keuseslys",
      "usage_title": "Gebruiksinstruksies",
      "success": "Koepon \"{label}\" suksesvol ingelos. Toestemmings opgedateer.",
      "failed": "Inlossing misluk: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Goedkeuring benodig: {subject}",
      "ref": "Verw: {shortId}",
      "useButtons": "Gebruik die knoppies hieronder, of antwoord met {approve} · {reject}.",
      "noButtons": "Hierdie oppervlak het geen klikbare knoppies nie. Antwoord met:",
      "listPending": "/perm — lys hangende goedkeurings",
      "actions": {
        "approve": {
          "once": "✓ Keur goed",
          "session": "✓ Keur goed vir hierdie sessie",
          "workspace": "✓ Keur goed vir hierdie werksruimte",
          "persistent": "✓ Keur permanent goed"
        },
        "reject": "✗ Verwerp"
      },
      "queueTitle": "Hangende goedkeurings ({count})",
      "item": "Punt #{ordinal} · {subject}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Kon nie die verandering op {path} toepas nie. Lêers wat reeds geskryf is, is na hul vorige inhoud herstel.",
        "change_id_not_found": "Veranderings-ID nie gevind nie. Niks is teruggerol nie.",
        "change_id_other_user": "Hierdie verandering is deur 'n ander gemagtigde gebruiker geskep en kan nie hier teruggerol word nie.",
        "changeset_applied": "Veranderingstel toegepas oor {count} lêer(s).",
        "changeset_failed": "Kon nie die toepassing van die veranderingstel voltooi nie.",
        "file_changed": "Die lêer {path} het verander sedert die voorskou gegenereer is. Genereer 'n nuwe voorskou om te voorkom dat 'n verouderde pleister toegepas word.",
        "rollback_completed": "Terugrol voltooi: {count} lêer(s) herstel.",
        "rollback_interrupted": "Terugrol onderbreek by {path}: {reason}. Lêers wat reeds verwerk is, bly herstel.",
        "validation_failed_again": "Validering het weer misluk vir {path}. Die verandering is nie toegepas nie."
      },
      "preview": {
        "build_failed": "Diep bou-validering het misluk: {reason}",
        "change_blocked": "Verandering geblokkeer vir {path}: {reason}",
        "changeset_validation_failed": "Validering het misluk vir {path}; die voorskou is nie gegenereer nie.",
        "deep_validation_blocked": "Diep validering het die verandering vir {path} geblokkeer.",
        "inform_goal": "Beskryf die doel wat jy die selfmod wil laat bereik.",
        "no_safe_files": "Geen veilige lêers om te wysig is vir hierdie doel gevind nie.",
        "no_registry": "Voorskou aangeteken. Hierdie runtime het geen sentrale goedkeuringsregister nie, so daar is niks om hier te besluit nie."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Rugsteun",
      "reset": "Stel status terug"
    },
    "channels": {
      "description": "Gekoppelde kanale",
      "doctor": "Kanaal diagnostiek",
      "gateway": "Kanaalpoort",
      "message": "Stuur kanaalboodskap",
      "pair": "Koppel kanaal",
      "status": "Kanaalstatus",
      "webhooks": "Kanaal-webknoppe"
    },
    "chat": {
      "description": "Gesels met die agent"
    },
    "config": {
      "description": "Opstelling",
      "locale": "Taalinstellings",
      "rules": "Reëls",
      "setup": "Begeleide opstelling",
      "skin": "Voorkoms"
    },
    "daemon": {
      "deploy": "Ontplo daemon",
      "description": "Daemon-lewenssiklus",
      "start": "Begin daemon",
      "status": "Daemon-status",
      "stop": "Stop daemon"
    },
    "docs": {
      "description": "Dokumentasie"
    },
    "doctor": {
      "description": "Stelsel diagnostiek",
      "dns": "DNS-toets",
      "explain": "Verduidelik toets",
      "proxy": "Instaanbediener-toets"
    },
    "help": {
      "description": "Opdragte-hulp"
    },
    "home": {
      "description": "Kort status en volgende stap"
    },
    "install": {
      "browse": "Snuffel bykomendhede",
      "description": "Installeer bykomendhede",
      "packages": "Bestuur pakkette",
      "plugins": "Bestuur inproppe",
      "skills": "Bestuur vaardighede"
    },
    "memory": {
      "description": "Geheue-vlak",
      "search": "Soek in geheue"
    },
    "network": {
      "description": "Netwerk",
      "nodes": "Maas-nodusse",
      "satellite": "Satelliet"
    },
    "security": {
      "description": "Sekuriteit",
      "pairing": "Koppeling",
      "qr": "QR-kodes",
      "sandbox": "Sandbak",
      "secrets": "Geheime"
    },
    "tasks": {
      "board": "Taakbord",
      "cron": "Geskeduleerde take",
      "description": "Take en outomatisering",
      "goals": "Doelwitte",
      "swarm": "Parallelle werk",
      "workflows": "Werksvloei"
    },
    "version": {
      "description": "Produkweergawe"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Soek aksie",
          "preview": "Voorskou aksie"
        },
        "approvals": {
          "open": "Hersien goedkeurings"
        },
        "diff": {
          "open": "Maak verskille oop"
        },
        "ide": {
          "open": "Maak oop in redigeerder"
        },
        "providers": {
          "pick": "Kies model"
        },
        "sandbox": {
          "status": "Sandbakstatus"
        },
        "satellite": {
          "foundation": "Gaan toestelgrondslag na"
        },
        "swarm": {
          "cloud-pool": "Gaan swerm-wolkpoel na",
          "configure": "Stel swerm-loop op",
          "plan": "Beplan parallelle werk"
        },
        "voice": {
          "toggle": "Wissel stemopwek"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanale",
        "config": "Opstelling",
        "core": "Algemeen",
        "operations": "Bedryf",
        "plugins": "Inproppe",
        "runtime": "Looptyd",
        "security": "Sekuriteit",
        "system": "Stelsel"
      }
    },
    "panel": {
      "backupHint": "Voer `zavorth backup create` uit om 'n rugsteun te maak.",
      "channelsHint": "Voer `zavorth channels <name> pair` uit om 'n kanaal te koppel.",
      "channelsStatus": "Die kanaal-inventaris word deur die inheemse `zavorth channels`-roete verskaf.",
      "chatHint": "Voer `zavorth chat` uit om die terminaal-kantroppervlak te begin.",
      "chatStatus": "Die interaktiewe kantsessie word deur die agent-looptyd gelanceer.",
      "configHint": "Voer `zavorth config setup` uit vir die begeleide instrukteur.",
      "daemonHint": "Voer `zavorth daemon start` uit om die 24/7-looptyd te begin.",
      "daemonStatus": "Die daemon-lewenssiklus word deur die inheemse `zavorth daemon`-roete verskaf.",
      "docsHint": "Dokumentasie-generering word deur die docs-diens hanteer.",
      "doctorHint": "Voer `zavorth doctor` uit vir gesondheid-, netwerk- en databasetoetse.",
      "doctorStatus": "Volledige stelsel diagnostiek word deur die inheemse `zavorth doctor`-roete verskaf.",
      "helpHint": "Voer `zavorth <command>` uit of druk / binne die klets.",
      "installHint": "Voer `zavorth install plugins` of `zavorth install skills` uit om bykomendhede te bestuur.",
      "memoryHint": "Geheuesoek en -inspeksie word deur die mnemos-diens hanteer.",
      "networkHint": "Maas-nodusse, satelliete en DNS word hier geïnspekteer.",
      "securityHint": "Voer `zavorth secrets` of `zavorth sandbox` uit vir lewendige status.",
      "securityStatus": "Kluis- en sandbakstatus word deur die inheemse sekuriteitsroetes verskaf.",
      "tasksHint": "Taakborde, werksvloei, doelwitte en cron word hier bestuur.",
      "versionHint": "Voer `zavorth doctor` uit vir volledige stelsel diagnostiek.",
      "versionStatus": "Die produkweergawe word deur die inheemse `zavorth --version`-roete gerapporteer."
    },
    "shell": {
      "dailyHint": "Enter stuur. Shift+Enter voeg 'n reël by. / maak opdragte oop. v wissel stem.",
      "multilineHint": "Shift+Enter vir nuwe reël",
      "opsHint": "Tab wissel areas. a keur goed. r wys af. d stel uit. Ctrl+C onderbreek veilig.",
      "placeholder": "Vra Zavorth",
      "section": {
        "approvals": "Goedkeurings",
        "channels": "Kanale",
        "chat": "Klets",
        "diffs": "Verskille",
        "logs": "Lêers",
        "memory": "Geheue",
        "providers": "Verskaffers",
        "sandbox": "Sandbak",
        "tasks": "Take",
        "voice": "Stem"
      }
    }
  }
});
