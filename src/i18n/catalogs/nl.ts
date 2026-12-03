/**
 * Generated builtin catalog for "nl" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const nl: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth-kanalen",
    "envReadiness": "Omgevingsgereedheid (tokens aanwezig, waarden verborgen):",
    "nextSteps": "Volgende stappen:",
    "tokenEnvSet": "token-omgeving ingesteld",
    "notSet": "niet ingesteld",
    "channelManifests": "Mogelijkheidsmanifesten (kanaal-getagd):",
    "noChannelManifests": "Geen kanaal-getagde mogelijkheidsmanifesten gevonden.",
    "tagline": "Lokaal-eerst beheerde AI-agentruntime",
    "usage": "Gebruik:",
    "usageHome": "productstartpagina (offline)",
    "usageCapability": "voer een mogelijkheid uit",
    "usageCode": "Code TUI openen",
    "usageHelp": "dit scherm",
    "usageVersion": "versie weergeven",
    "quickStart": "Snel aan de slag:",
    "qsDoctor": "terminalgereedheid diagnosticeren",
    "qsSetup": "providers en vertrouwen configureren",
    "qsStart": "de beheerde runtime starten",
    "qsProviders": "providerstatus",
    "qsHome": "korte status en volgende stap",
    "qsCapabilities": "volledige opdrachtenlijst",
    "codeTui": "Code-TUI:",
    "codeShell": "coderings-shell (interactief)",
    "codeVersion": "Code TUI-versie",
    "commands": "Opdrachten:",
    "moreCount": "+{count} meer",
    "more": "Meer: zavorth capabilities",
    "panelHelp": "Zavorth-hulp"
  },
  "common": {
    "save": "Opslaan",
    "saving": "Opslaan...",
    "cancel": "Annuleren",
    "close": "Sluiten",
    "confirm": "Bevestigen",
    "delete": "Verwijderen",
    "refresh": "Vernieuwen",
    "retry": "Opnieuw proberen",
    "search": "Zoeken...",
    "loading": "Laden...",
    "create": "Maken",
    "creating": "Maken...",
    "clear": "Wissen",
    "enabled": "Ingeschakeld",
    "disabled": "Uitgeschakeld",
    "active": "Actief",
    "inactive": "Inactief",
    "actions": "Acties",
    "error": "Fout",
    "success": "Succes",
    "none": "Geen",
    "status": "Toestand",
    "details": "Bijzonderheden"
  },
  "app": {
    "tagline": "Autonome AI-ontwikkelingssuite",
    "files": "Bestanden",
    "approvals": "Goedkeuringen",
    "memory": "Mnemos Geheugen",
    "channels": "Kanalen",
    "settings": "Instellingen",
    "workboard": "Kanban-matrix",
    "automations": "Automatiseringen",
    "analytics": "Analyse",
    "title": "Zavorth Bureaublad",
    "chat": "Gesprek",
    "plugins": "Plug-ins"
  },
  "chat": {
    "placeholder": "Vraag Zavorth alles of wijs een codeermissie toe...",
    "send": "Versturen",
    "stop": "Stoppen",
    "clearHistory": "Geschiedenis wissen",
    "emptyState": "Nog geen berichten. Stuur een prompt om te beginnen.",
    "thinking": "Denken...",
    "errorOccurred": "Er is een fout opgetreden bij het genereren van het antwoord.",
    "tokens": "tekens"
  },
  "channels": {
    "title": "Multi-Kanaal Gateway",
    "description": "Configureer en monitor externe berichtenplatform-bruggen.",
    "primaryChannel": "Primair Kanaal",
    "web": "Webconsole",
    "notConfigured": "Niet geconfigureerd",
    "connected": "Verbonden",
    "disconnected": "Verbinding verbroken",
    "telegram": "Telegram-gateway",
    "discord": "Discord-gateway",
    "slack": "Slack-gateway",
    "whatsapp": "WhatsApp-gateway"
  },
  "providers": {
    "title": "LLM Modelrouter",
    "description": "Configureer primaire AI-providers, API-referenties en fallback-routing.",
    "primaryProvider": "Primaire provider",
    "primaryModel": "Primair model",
    "fallbackModel": "Fallback-model",
    "apiKey": "API-sleutel",
    "saveRoute": "Route opslaan",
    "savedSuccessfully": "AI-route succesvol opgeslagen.",
    "saveFailed": "Opslaan van de AI-routeconfiguratie is mislukt.",
    "interview": {
      "choices": {
        "title": "Beschikbare acties:"
      },
      "unreachable": {
        "title": "Provider-eindpunt onbereikbaar",
        "desc": "Het opgegeven basis-URL kon niet via het netwerk worden bereikt. Controleer de host, poort of netwerkverbinding.",
        "choice": {
          "fix_base_url": "Basis-URL of hostname/port bijwerken",
          "retry_reachability": "Verbinding opnieuw proberen",
          "delegate_agent_reachability": "Zavorth Agent vragen om te diagnosticeren en te configureren"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL-handshake mislukt",
        "desc": "De certificaatverificatie van SSL/TLS is mislukt of het eindpunt serveert plain HTTP op een HTTPS URL.",
        "choice": {
          "switch_to_http": "Protocol wijzigen naar plain HTTP",
          "allow_self_signed": "self-signed TLS-certificaten accepteren voor deze provider",
          "delegate_agent_tls": "Zavorth Agent vragen om TLS-parameters te configureren"
        }
      },
      "authRejected": {
        "title": "Authenticatie geweigerd (HTTP 401)",
        "desc": "De provider heeft de aanvraagreferenties geweigerd. De API-sleutel ontbreekt, is ongeldig of vereist een aangepast formaat voor de autorisatieheader.",
        "choice": {
          "update_api_key": "API-sleutel opgeven of bijwerken",
          "custom_auth_header": "Formaat van autorisatieheader wijzigen",
          "disable_auth": "Niet-geauthenticeerde modus gebruiken (lokaal / geen API-sleutel)"
        }
      },
      "forbidden": {
        "title": "Toegang geweigerd (HTTP 403)",
        "desc": "De server heeft het verzoek ontvangen maar de autorisatie geweigerd. Dit kan duiden op onvoldoende API-credits, ontbrekende organisatieheaders of IP-beperkingen.",
        "choice": {
          "set_org_header": "Organisatie- of projectheader toevoegen",
          "update_api_key_forbidden": "Een andere API-sleutel met verhoogde rechten gebruiken",
          "delegate_agent_forbidden": "Zavorth Agent vragen om API-rechten te onderzoeken"
        }
      },
      "nonJson": {
        "title": "Niet-JSON Antwoord Ontvangen",
        "desc": "Het endpoint gaf HTML of platte tekst terug in plaats van JSON. De basis-URL verwijst mogelijk naar een webdashboard in plaats van naar de API-root.",
        "choice": {
          "adjust_base_path": "Basis-URL API-pad aanpassen",
          "switch_to_stdio": "Overschakelen naar command-line stdio-procesprotocol",
          "delegate_agent_nonjson": "Zavorth Agent vragen een aangepaste adapter te schrijven"
        }
      },
      "noModelListing": {
        "title": "Modelontdekking Mislukt (Geen Modellen Vermeld)",
        "desc": "Het endpoint stelt geen standaard /v1/models-endpoint bloot of gaf een lege modellenlijst terug.",
        "choice": {
          "custom_models_endpoint": "Alternatief pad voor modellenontdekking opgeven",
          "manual_model_ids": "Model-ID('s) handmatig invoeren",
          "test_direct_chat_model": "Directe chat met een specifieke model-ID testen",
          "delegate_agent_models": "Zavorth Agent vragen beschikbare modellen te onderzoeken"
        }
      },
      "unexpectedEnvelope": {
        "title": "Onverwachte Request/Response-Envelope",
        "desc": "Het endpoint reageerde met JSON, maar het antwoordschema komt niet overeen met het standaard OpenAI-compatibele wire-formaat.",
        "choice": {
          "declarative_wire_mapping": "Declaratieve veldtoewijzing configureren (Wire Schema Compiler)",
          "switch_known_protocol": "Overschakelen naar een bekende native protocoladapter",
          "delegate_agent_envelope": "Zavorth Agent vragen een aangepaste adapter te schrijven (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Persistent Geheugen",
    "description": "Contextfeiten, semantische vectorherinnering en cross-session kennisopslag.",
    "searchFacts": "Zoek onthouden feiten...",
    "recall": "Kennis Terughalen",
    "forget": "Feit Vergeten",
    "totalFacts": "Totaal Feiten",
    "noFactsRecorded": "Nog geen geheugenfeiten vastgelegd."
  },
  "kanban": {
    "title": "Zwerm Kanban Matrix",
    "description": "Realtime taak DAG voortgang, werknemerstoewijzingen en reparatiestatussen.",
    "inProgress": "In Uitvoering",
    "review": "Beoordeling",
    "autoRepairLane": "Auto-Reparatie",
    "done": "Klaar",
    "createTask": "Nieuwe Taak",
    "taskTitle": "Taaktitel",
    "priority": "Prioriteit",
    "backlog": "Werkvoorraad"
  },
  "autoRepair": {
    "title": "Gesloten-lus Auto-Reparatie",
    "description": "Autonome diagnose, patchgeneratie, testvalidatie en rollback-herstel.",
    "resolvingFailure": "Incidentfout wordt opgelost...",
    "patchApplied": "Chirurgische patch toegepast.",
    "testsPassing": "Verificatietests slagen.",
    "rollbackRecovered": "Chirurgische rollback veilig hersteld.",
    "incidentHistory": "Incidentgeschiedenis"
  },
  "codeGraph": {
    "title": "AST Codebase-grafiek",
    "description": "Symbooldefinities, cross-file aanroeperafhankelijkheden en impactanalyse.",
    "symbolsIndexed": "Geïndexeerde symbolen",
    "callGraph": "Aanroepgrafiek",
    "impactAnalysis": "Impactanalyse",
    "callerDependencies": "Aanroeperafhankelijkheden"
  },
  "diffReview": {
    "title": "Speculatieve Diff Review",
    "description": "Risicoscoring vóór commit, contractbescherming en securityaudit.",
    "riskRating": "Risicobeoordeling",
    "securityAudit": "Securityaudit",
    "secretCheck": "Controle op gelekte geheimen",
    "breakingChanges": "Controle op brekende contracten",
    "approved": "Goedgekeurd",
    "rejected": "Afgewezen"
  },
  "approvals": {
    "title": "Uitvoeringsveiligheidspoort",
    "description": "Beoordeel en keur gevoelige tool-aanroepen, bestandsschrijfacties en shell-uitvoering goed.",
    "pendingApprovals": "In behandeling zijnde goedkeuringen",
    "approve": "Goedkeuren",
    "reject": "Afwijzen",
    "riskLevel": "Risiconiveau",
    "commandPreview": "Opdrachtvoorbeeld",
    "noPendingApprovals": "Geen goedkeuringen in behandeling vereist."
  },
  "settings": {
    "title": "Systeeminstellingen",
    "language": "Taal",
    "theme": "Thema",
    "logLevel": "Logniveau",
    "resetDefaults": "Standaardwaarden herstellen"
  },
  "approval": {
    "prompt": {
      "hint": "Gebruik de interactieve bedieningselementen, antwoord met het nummer van de optie, of beschrijf je beslissing in je eigen woorden.",
      "clarificationNeeded": "Ik kon je beslissing niet met zekerheid vaststellen. Kies een optienummer of klik op een van de knoppen.",
      "entry": "{ordinal}[{risk}] {label} — verw. {ref}"
    },
    "choices": {
      "header": "Kies hoe je met deze actie omgaat:",
      "once": "Eenmalig uitvoeren",
      "session": "Deze sessie",
      "always": "Altijd toestaan",
      "defer": "Uitstellen / Pauzeren",
      "deny": "Weigeren",
      "other": "Aanpassen / Aangepast",
      "descriptions": {
        "once": "Alleen deze uitvoering toestaan",
        "session": "Onthouden voor de huidige sessie",
        "always": "Permanent onthouden voor deze tool/pattern",
        "defer": "Uitvoering pauzeren zonder te blokkeren of te annuleren",
        "deny": "Uitvoering onmiddellijk blokkeren",
        "other": "Stuurinstructies of gewijzigde parameters opgeven"
      }
    },
    "receipt": {
      "approved": "{ref} goedgekeurd ({choice}).",
      "denied": "Goedkeuring {ref} geweigerd.",
      "notFound": "Geen openstaande goedkeuring gevonden voor {ref}.",
      "resolvedApprovedElsewhere": "Elders afgehandeld: goedkeuring {ref} is op een ander oppervlak goedgekeurd. Hier is geen actie nodig.",
      "resolvedDeniedElsewhere": "Elders afgehandeld: goedkeuring {ref} is op een ander oppervlak geweigerd. Hier is geen actie nodig."
    },
    "bulk": {
      "approvedAll": "Alle {count}-goedkeuring(en) goedgekeurd ({choice}).",
      "deniedAll": "{count}-goedkeuring(en) geweigerd.",
      "approvedPartial": "{resolved} van {total} goedkeuring(en) goedgekeurd ({choice}).",
      "deniedPartial": "{resolved} van {total} goedkeuring(en) geweigerd.",
      "notFound": "Geen openstaande goedkeuring gevonden voor alles."
    },
    "other": {
      "armed": "Beschrijf je antwoord voor {count} openstaande goedkeuring(en); je volgende bericht wordt vastgelegd als de beslissingscontext.",
      "deniedWithReason": "{count}-goedkeuring(en) geweigerd. Je antwoord is doorgegeven aan de agent.",
      "referencedNotFound": "Geen openstaande goedkeuring gevonden voor de gerefereerde goedkeuringen."
    }
  },
  "connections": {
    "title": "Universeel Verbindingssubsysteem",
    "connectedSuccess": "Succesvol verbonden met **{target}**!",
    "disconnectedSuccess": "Verbinding met **{target}** verbroken. Lokale geheimen gewist.",
    "alreadyConnected": "Doel **{target}** is al verbonden (status: `connected`).",
    "notConnected": "Niet verbonden met '{target}'.",
    "unrecognizedTarget": "Doel '{target}' wordt niet herkend.",
    "rateLimitExceeded": "Snelheidslimiet overschreden: u kunt maximaal 10 verbindingsopdrachten per minuut uitvoeren. Even geduld alstublieft.",
    "apiKeyPrompt": "Om **{target}** te verbinden, geeft u uw {label} op:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Om **{target}** te verbinden, geeft u het lokale mappad op:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Om de apparaatautorisatie voor **{target}** te voltooien:\n1. Open: {url}\n2. Voer de koppelingscode in: `{code}`",
    "catalogTitle": "Beschikbare Verbindingscatalogus",
    "noActiveConnections": "Geen actieve verbindingen gevonden.\n\n• Verbind een integratie: `/connect <target>`\n• Bekijk de beschikbare catalogus: `/connections catalog`",
    "usageConnect": "**Gebruik Verbindingsopdracht:**\n`/connect <target> [credential]`\n\n**Voorbeelden:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nGebruik `/connections catalog` om alle beschikbare doelen te bekijken.",
    "usageDisconnect": "Gebruik: `/disconnect <target>`\nVoorbeeld: `/disconnect stripe`",
    "handshakeInProgress": "Er is al een verbindingshandshake gaande voor dit doel.",
    "pathVerificationFailed": "❌ Padverificatie mislukt voor **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Verificatieping mislukt voor **{target}**: {details}",
    "oauthClickLink": "🔗 **{target} verbinden:**\nKlik op de onderstaande link om Zavorth te autoriseren:\n[{target} autoriseren]({url})",
    "oauthEnded": "⚠️ OAuth-autorisatie beëindigd voor **{target}**: {details}",
    "activeConnectionsHeader": "**Uw Actieve Verbindingen ({count}):**",
    "catalogEmpty": "Er zijn momenteel geen doelen beschikbaar in de verbindingscatalogus.",
    "statusHeader": "**Verbindingsstatus:**",
    "statusEmpty": "Geen actieve verbindingen om de status van te rapporteren.",
    "guidanceLabel": "💡 **Begeleiding:**",
    "reconnectHint": "• Om opnieuw te verbinden of referenties bij te werken: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Om te verbreken: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Lokale map geverifieerd op: `{path}`",
    "credentialsVaultSuffix": "Referenties versleuteld en veilig opgeslagen in de kluis.",
    "secretStoreFailed": "❌ Opslaan van versleutelde referenties voor **{target}** mislukt: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} verbinden (Device Code Flow):**\n1. Open de autorisatielink: {url}\n2. Bevestig de autorisatie in uw browser.\n3. Zavorth voltooit de handshake automatisch.",
    "missingDeviceVerificationUrl": "Apparaatverificatie URL ontbreekt",
    "oauthConnectedSuccess": "✅ Succesvol verbonden met **{target}** via OAuth2!",
    "oauthExchangeFailed": "❌ OAuth-tokenuitwisseling mislukt voor **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Kon OAuth callback-listener niet starten: {details}",
    "oauthConfigActive": "OAuth-configuratie voor **{target}** is actief.",
    "catalogConnectHint": "Typ het volgende om verbinding te maken met een doel: `/connect <target>`",
    "healthLabel": "Gezondheid",
    "connectedAtLabel": "Verbonden op",
    "disconnectServiceHint": "• Verbreek verbinding met een service: `/disconnect <target>`",
    "statusLabel": "Toestand",
    "authLabel": "Authenticatie"
  },
  "bot": {
    "toneUpdated": "Persona-houding bijgewerkt voor {id}.",
    "memoryInspected": "Geheugengraaf voor {id}: {count} items.",
    "memoryCleared": "Geheugen gewist voor {id}.",
    "pipelineStarted": "Pipeline gestart: {chain}.",
    "invalidSyntax": "Ongeldige syntaxis. Verwacht formaat: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} niet gevonden in het register."
  },
  "commands": {
    "redeem": {
      "title": "Couponverzilvering",
      "missing_summary": "Ontbrekende couponcode.",
      "missing_code": "Geef de couponcode op: /redeem <CODE>",
      "failed_title": "Inwisseling mislukt",
      "success_title": "Coupon succesvol ingewisseld!",
      "permissions_granted": "Machtigingen verleend",
      "view_menu": "Bekijk nieuw menu",
      "usage_title": "Gebruiksinstructies",
      "success": "Coupon \"{label}\" succesvol ingewisseld. Machtigingen bijgewerkt.",
      "failed": "Inwisseling mislukt: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Goedkeuring vereist: {subject}",
      "ref": "Referentie: {shortId}",
      "useButtons": "Gebruik de onderstaande knoppen, of antwoord met {approve} · {reject}.",
      "noButtons": "Dit oppervlak heeft geen klikbare knoppen. Antwoord met:",
      "listPending": "/perm — openstaande goedkeuringen weergeven",
      "actions": {
        "approve": {
          "once": "✓ Goedkeuren",
          "session": "✓ Goedkeuren voor deze sessie",
          "workspace": "✓ Goedkeuren voor deze werkruimte",
          "persistent": "✓ Permanent goedkeuren"
        },
        "reject": "✗ Afwijzen"
      },
      "queueTitle": "Openstaande goedkeuringen ({count})",
      "item": "Onderdeel #{ordinal} · {subject}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Kon de wijziging niet toepassen op {path}. Bestanden die al waren geschreven, zijn hersteld naar hun eerdere inhoud.",
        "change_id_not_found": "Wijzigings-id niet gevonden. Er is niets teruggedraaid.",
        "change_id_other_user": "Deze wijziging is aangemaakt door een andere geautoriseerde gebruiker en kan hier niet worden teruggedraaid.",
        "changeset_applied": "Changeset toegepast op {count} bestand(en).",
        "changeset_failed": "Het toepassen van de changeset kon niet worden voltooid.",
        "file_changed": "Het bestand {path} is gewijzigd sinds de preview is gegenereerd. Genereer een nieuwe preview om te voorkomen dat een verouderde patch wordt toegepast.",
        "rollback_completed": "Rollback voltooid: {count} bestand(en) hersteld.",
        "rollback_interrupted": "Rollback onderbroken bij {path}: {reason}. Bestanden die al zijn verwerkt, blijven hersteld.",
        "validation_failed_again": "Validatie opnieuw mislukt voor {path}. De wijziging is niet toegepast."
      },
      "preview": {
        "build_failed": "Diepe buildvalidatie mislukt: {reason}",
        "change_blocked": "Wijziging geblokkeerd voor {path}: {reason}",
        "changeset_validation_failed": "Validatie mislukt voor {path}; de preview is niet gegenereerd.",
        "deep_validation_blocked": "Diepe validatie heeft de wijziging voor {path} geblokkeerd.",
        "inform_goal": "Beschrijf het doel dat je wilt bereiken met de selfmod.",
        "no_safe_files": "Er zijn geen veilige bestanden om te wijzigen gevonden voor dit doel.",
        "no_registry": "Voorbeeld opgenomen. Deze runtime heeft geen centraal goedkeuringsregister, dus er is hier niets te beslissen."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Back-up",
      "reset": "Status terugzetten"
    },
    "channels": {
      "description": "Verbonden kanalen",
      "doctor": "Kanaaldiagnose",
      "gateway": "Kanaalgateway",
      "message": "Kanaalbericht versturen",
      "pair": "Kanaal koppelen",
      "status": "Kanaalstatus",
      "webhooks": "Kanaal-webhooks"
    },
    "chat": {
      "description": "Chat met de agent"
    },
    "config": {
      "description": "Configuratie",
      "locale": "Taalinstellingen",
      "rules": "Regels",
      "setup": "Begeleide installatie",
      "skin": "Uiterlijk"
    },
    "daemon": {
      "deploy": "Daemon uitrollen",
      "description": "Daemon-levenscyclus",
      "start": "Daemon starten",
      "status": "Daemonstatus",
      "stop": "Daemon stoppen"
    },
    "docs": {
      "description": "Documentatie"
    },
    "doctor": {
      "description": "Systeemdiagnose",
      "dns": "DNS-controle",
      "explain": "Controle uitleggen",
      "proxy": "Proxycontrole"
    },
    "help": {
      "description": "Commandohulp"
    },
    "home": {
      "description": "Korte status en volgende stap"
    },
    "install": {
      "browse": "Add-ons bladeren",
      "description": "Add-ons installeren",
      "packages": "Pakketten beheren",
      "plugins": "Plugins beheren",
      "skills": "Skills beheren"
    },
    "memory": {
      "description": "Geheugenlaag",
      "search": "Geheugen doorzoeken"
    },
    "network": {
      "description": "Netwerk",
      "nodes": "Mesh-knooppunten",
      "satellite": "Satelliet"
    },
    "security": {
      "description": "Beveiliging",
      "pairing": "Koppeling",
      "qr": "QR-codes",
      "sandbox": "Zandbak",
      "secrets": "Geheimen"
    },
    "tasks": {
      "board": "Takenbord",
      "cron": "Geplande taken",
      "description": "Taken en automatisering",
      "goals": "Doelen",
      "swarm": "Parallel werk",
      "workflows": "Werkstromen"
    },
    "version": {
      "description": "Productversie"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Actie zoeken",
          "preview": "Actie voorvertonen"
        },
        "approvals": {
          "open": "Goedkeuringen beoordelen"
        },
        "diff": {
          "open": "Diffs openen"
        },
        "ide": {
          "open": "In editor openen"
        },
        "providers": {
          "pick": "Model kiezen"
        },
        "sandbox": {
          "status": "Sandboxstatus"
        },
        "satellite": {
          "foundation": "Apparaatfundament controleren"
        },
        "swarm": {
          "cloud-pool": "Swarm-cloudpool controleren",
          "configure": "Swarm-run configureren",
          "plan": "Parallel werk plannen"
        },
        "voice": {
          "toggle": "Spraakwaking schakelen"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanalen",
        "config": "Configuratie",
        "core": "Algemeen",
        "operations": "Beheer",
        "plugins": "Plug-ins",
        "runtime": "Looptijd",
        "security": "Beveiliging",
        "system": "Systeem"
      }
    },
    "panel": {
      "backupHint": "Voer `zavorth backup create` uit om een back-up te maken.",
      "channelsHint": "Voer `zavorth channels <name> pair` uit om een kanaal te koppelen.",
      "channelsStatus": "De kanaalinventaris wordt geleverd via het native `zavorth channels`-pad.",
      "chatHint": "Voer `zavorth chat` uit om het terminal-chatoppervlak te starten.",
      "chatStatus": "De interactieve chatsessie wordt gestart door de agent-runtime.",
      "configHint": "Voer `zavorth config setup` uit voor de begeleide wizard.",
      "daemonHint": "Voer `zavorth daemon start` uit om de 24/7-runtime te starten.",
      "daemonStatus": "De daemon-levenscyclus wordt geleverd via het native `zavorth daemon`-pad.",
      "docsHint": "Documentatiegeneratie wordt uitgevoerd door de docs-service.",
      "doctorHint": "Voer `zavorth doctor` uit voor gezondheids-, netwerk- en databasecontroles.",
      "doctorStatus": "De volledige systeemdiagnose wordt geleverd via het native `zavorth doctor`-pad.",
      "helpHint": "Voer `zavorth <command>` uit of druk op / in de chat.",
      "installHint": "Voer `zavorth install plugins` of `zavorth install skills` uit om add-ons te beheren.",
      "memoryHint": "Geheugen doorzoeken en inspecteren wordt uitgevoerd door de mnemos-service.",
      "networkHint": "Mesh-knooppunten, satellieten en DNS worden hier geïnspecteerd.",
      "securityHint": "Voer `zavorth secrets` of `zavorth sandbox` uit voor live status.",
      "securityStatus": "De status van kluis en sandbox wordt geleverd via de native beveiligingspaden.",
      "tasksHint": "Takenborden, workflows, doelen en cron worden hier beheerd.",
      "versionHint": "Voer `zavorth doctor` uit voor de volledige systeemdiagnose.",
      "versionStatus": "De productversie wordt gerapporteerd via het native `zavorth --version`-pad."
    },
    "shell": {
      "dailyHint": "Enter verzendt. Shift+Enter voegt een regel toe. / opent commandos. v schakelt spraak.",
      "multilineHint": "Shift+Enter voor nieuwe regel",
      "opsHint": "Tab wisselt secties. a keurt goed. r wijst af. d stelt uit. Ctrl+C onderbreekt veilig.",
      "placeholder": "Vraag het Zavorth",
      "section": {
        "approvals": "Goedkeuringen",
        "channels": "Kanalen",
        "chat": "Gesprek",
        "diffs": "Verschillen",
        "logs": "Logboeken",
        "memory": "Geheugen",
        "providers": "Aanbieders",
        "sandbox": "Zandbak",
        "tasks": "Taken",
        "voice": "Spraak"
      }
    }
  }
});
