/**
 * Generated builtin catalog for "it" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const it: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Canali Zavorth",
    "envReadiness": "Disponibilità dell'ambiente (token presenti, valori nascosti):",
    "nextSteps": "Passi successivi:",
    "tokenEnvSet": "token ambiente impostato",
    "notSet": "non impostato",
    "channelManifests": "Manifesti di capacità (etichettati per canale):",
    "noChannelManifests": "Nessun manifesto di capacità etichettato per canale trovato.",
    "tagline": "Runtime di agente AI governato, locale per primo",
    "usage": "Utilizzo:",
    "usageHome": "home del prodotto (offline)",
    "usageCapability": "esegui una capacità",
    "usageCode": "apri Code TUI",
    "usageHelp": "questa schermata",
    "usageVersion": "stampa la versione",
    "quickStart": "Avvio rapido:",
    "qsDoctor": "diagnostica la preparazione del terminale",
    "qsSetup": "configura provider e fiducia",
    "qsStart": "avvia il runtime governato",
    "qsProviders": "stato dei provider",
    "qsHome": "stato breve e passo successivo",
    "qsCapabilities": "elenco completo dei comandi",
    "codeTui": "TUI del codice:",
    "codeShell": "shell di codifica (interattiva)",
    "codeVersion": "versione di Code TUI",
    "commands": "Comandi:",
    "moreCount": "+{count} altri",
    "more": "Altro: zavorth capabilities",
    "panelHelp": "Guida Zavorth"
  },
  "common": {
    "save": "Salva",
    "saving": "Salvataggio...",
    "cancel": "Annulla",
    "close": "Chiudi",
    "confirm": "Conferma",
    "delete": "Elimina",
    "refresh": "Aggiorna",
    "retry": "Riprova",
    "search": "Cerca...",
    "loading": "Caricamento...",
    "create": "Crea",
    "creating": "Creazione...",
    "clear": "Cancella",
    "enabled": "Abilitato",
    "disabled": "Disabilitato",
    "active": "Attivo",
    "inactive": "Inattivo",
    "status": "Stato",
    "actions": "Azioni",
    "details": "Dettagli",
    "error": "Errore",
    "success": "Successo",
    "none": "Nessuno"
  },
  "app": {
    "tagline": "Suite di Sviluppo Autonomo con IA",
    "files": "File",
    "approvals": "Approvazioni",
    "memory": "Memoria Mnemos",
    "plugins": "Plugin",
    "channels": "Canali",
    "settings": "Impostazioni",
    "workboard": "Matrice Kanban",
    "automations": "Automazioni",
    "analytics": "Analisi",
    "title": "Zavorth Scrivania",
    "chat": "Conversazione"
  },
  "chat": {
    "placeholder": "Chiedi qualsiasi cosa a Zavorth o assegna una missione di programmazione...",
    "send": "Invia",
    "stop": "Ferma",
    "clearHistory": "Cancella cronologia",
    "emptyState": "Nessun messaggio ancora. Invia un prompt per iniziare.",
    "tokens": "token",
    "thinking": "Sto pensando...",
    "errorOccurred": "Si è verificato un errore durante la generazione della risposta."
  },
  "channels": {
    "title": "Gateway Multicanale",
    "description": "Configura e monitora i bridge delle piattaforme di messaggistica esterne.",
    "primaryChannel": "Canale Principale",
    "telegram": "Gateway Telegram",
    "discord": "Gateway Discord",
    "slack": "Gateway Slack",
    "whatsapp": "Gateway WhatsApp",
    "web": "Console Web",
    "notConfigured": "Non Configurato",
    "connected": "Connesso",
    "disconnected": "Disconnesso"
  },
  "providers": {
    "title": "Router del modello LLM",
    "description": "Configura i provider AI principali, le credenziali API e il routing di fallback.",
    "primaryProvider": "Provider principale",
    "primaryModel": "Modello principale",
    "fallbackModel": "Modello di fallback",
    "apiKey": "Chiave API",
    "saveRoute": "Salva percorso",
    "savedSuccessfully": "Percorso AI salvato con successo.",
    "saveFailed": "Impossibile salvare la configurazione del percorso AI.",
    "interview": {
      "choices": {
        "title": "Azioni disponibili:"
      },
      "unreachable": {
        "title": "Endpoint del provider irraggiungibile",
        "desc": "Non è stato possibile raggiungere il URL base specificato tramite la rete. Verifica l'host, la porta o la connettività di rete.",
        "choice": {
          "fix_base_url": "Aggiorna il URL o hostname/port di base",
          "retry_reachability": "Riprova la connessione",
          "delegate_agent_reachability": "Chiedi all'agente Zavorth di diagnosticare e configurare"
        }
      },
      "tlsFailure": {
        "title": "Errore di handshake TLS / SSL",
        "desc": "La verifica del certificato SSL/TLS non è riuscita oppure l'endpoint sta servendo HTTP in chiaro su un URL HTTPS.",
        "choice": {
          "switch_to_http": "Passa al protocollo HTTP in chiaro",
          "allow_self_signed": "Accetta i certificati self-signed TLS per questo provider",
          "delegate_agent_tls": "Chiedi all'agente Zavorth di configurare i parametri TLS"
        }
      },
      "authRejected": {
        "title": "Autenticazione rifiutata (HTTP 401)",
        "desc": "Il provider ha rifiutato le credenziali della richiesta. La chiave API è mancante, non valida o richiede un formato di intestazione di autorizzazione personalizzato.",
        "choice": {
          "update_api_key": "Fornisci o aggiorna la chiave API",
          "custom_auth_header": "Cambia il formato dell'intestazione di autorizzazione",
          "disable_auth": "Usa la modalità non autenticata (locale / nessuna chiave API)"
        }
      },
      "forbidden": {
        "title": "Accesso vietato (HTTP 403)",
        "desc": "Il server ha ricevuto la richiesta ma ha rifiutato l'autorizzazione. Ciò potrebbe indicare crediti API insufficienti, intestazioni di organizzazione mancanti o restrizioni IP.",
        "choice": {
          "set_org_header": "Aggiungi l'intestazione di organizzazione o progetto",
          "update_api_key_forbidden": "Usa una chiave API diversa con permessi elevati",
          "delegate_agent_forbidden": "Chiedi all'agente Zavorth di indagare sui permessi API"
        }
      },
      "nonJson": {
        "title": "Risposta non JSON ricevuta",
        "desc": "L'endpoint ha restituito HTML o testo semplice invece di JSON. Il URL di base potrebbe puntare a una dashboard web invece che alla radice API.",
        "choice": {
          "adjust_base_path": "Modifica il percorso API del URL di base",
          "switch_to_stdio": "Passa al protocollo di processo stdio command-line",
          "delegate_agent_nonjson": "Chiedi all'Agente Zavorth di creare un adattatore personalizzato"
        }
      },
      "noModelListing": {
        "title": "Individuazione dei modelli non riuscita (nessun modello elencato)",
        "desc": "L'endpoint non espone un endpoint standard /v1/models oppure ha restituito un elenco di modelli vuoto.",
        "choice": {
          "custom_models_endpoint": "Specifica un percorso alternativo per l'endpoint di individuazione dei modelli",
          "manual_model_ids": "Inserisci manualmente gli ID dei modelli",
          "test_direct_chat_model": "Testa una chat diretta con un ID modello specifico",
          "delegate_agent_models": "Chiedi all'Agente Zavorth di ricercare i modelli disponibili"
        }
      },
      "unexpectedEnvelope": {
        "title": "Envelope di richiesta/risposta imprevisto",
        "desc": "L'endpoint ha risposto con JSON, ma lo schema della risposta non corrisponde al formato wire standard compatibile con OpenAI.",
        "choice": {
          "declarative_wire_mapping": "Configura la mappatura dichiarativa dei campi (Wire Schema Compiler)",
          "switch_known_protocol": "Passa a un adattatore di protocollo nativo noto",
          "delegate_agent_envelope": "Chiedi all'Agente Zavorth di creare un adattatore personalizzato (Porta 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Memoria Persistente Mnemos",
    "description": "Fatti contestuali, richiamo semantico vettoriale e archiviazione della conoscenza cross-session.",
    "searchFacts": "Cerca fatti memorizzati...",
    "recall": "Richiama Conoscenza",
    "forget": "Dimentica Fatto",
    "totalFacts": "Fatti Totali",
    "noFactsRecorded": "Nessun fatto di memoria ancora registrato."
  },
  "kanban": {
    "title": "Matrice Kanban Swarm",
    "description": "Progressione in tempo reale delle attività DAG, assegnazioni dei worker e stati di riparazione.",
    "inProgress": "In corso",
    "review": "Revisione",
    "autoRepairLane": "Auto-riparazione",
    "done": "Completato",
    "createTask": "Nuova attività",
    "taskTitle": "Titolo dell'attività",
    "priority": "Priorità",
    "backlog": "Arretrato"
  },
  "autoRepair": {
    "title": "Riparazione automatica a circuito chiuso",
    "description": "Diagnosi autonoma, generazione di patch, convalida dei test e ripristino tramite rollback.",
    "resolvingFailure": "Risoluzione del guasto dell'incidente in corso...",
    "patchApplied": "Patch chirurgica applicata.",
    "testsPassing": "Test di verifica superati.",
    "rollbackRecovered": "Rollback chirurgico ripristinato in sicurezza.",
    "incidentHistory": "Cronologia degli incidenti"
  },
  "codeGraph": {
    "title": "Grafo del Codebase AST",
    "description": "Definizioni dei simboli, dipendenze dei chiamanti cross-file e analisi dell'impatto.",
    "symbolsIndexed": "Simboli indicizzati",
    "callGraph": "Grafo delle chiamate",
    "impactAnalysis": "Analisi dell'impatto",
    "callerDependencies": "Dipendenze dei chiamanti"
  },
  "diffReview": {
    "title": "Revisione Speculativa delle Differenze",
    "description": "Punteggio del rischio pre-commit, protezione dei contratti e audit di sicurezza.",
    "riskRating": "Valutazione del Rischio",
    "securityAudit": "Audit di Sicurezza",
    "secretCheck": "Controllo di Fuga di Segreti",
    "breakingChanges": "Controllo di Violazione dei Contratti",
    "approved": "Approvato",
    "rejected": "Rifiutato"
  },
  "approvals": {
    "title": "Cancello di Sicurezza dell'Esecuzione",
    "description": "Rivedi e approva le chiamate a strumenti sensibili, le scritture di file e l'esecuzione di comandi shell.",
    "pendingApprovals": "Approvazioni in Sospeso",
    "approve": "Approva",
    "reject": "Rifiuta",
    "riskLevel": "Livello di Rischio",
    "commandPreview": "Anteprima del Comando",
    "noPendingApprovals": "Nessuna approvazione in sospeso richiesta."
  },
  "settings": {
    "title": "Impostazioni di sistema",
    "language": "Lingua",
    "theme": "Tema",
    "logLevel": "Livello di log",
    "resetDefaults": "Ripristina impostazioni predefinite"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — rif. {ref}",
      "hint": "Usa i controlli interattivi, rispondi con il numero dell'opzione oppure descrivi la tua decisione con parole tue.",
      "clarificationNeeded": "Non sono riuscito a determinare la tua decisione con certezza. Seleziona il numero di un'opzione o fai clic su uno dei pulsanti."
    },
    "choices": {
      "header": "Scegli come gestire questa azione:",
      "once": "Esegui una volta",
      "session": "Questa sessione",
      "always": "Consenti sempre",
      "defer": "Rinvia / Metti in pausa",
      "deny": "Nega",
      "other": "Regola / Personalizzato",
      "descriptions": {
        "once": "Consenti solo questa esecuzione",
        "session": "Ricorda per la sessione corrente",
        "always": "Ricorda permanentemente per questo tool/pattern",
        "defer": "Metti in pausa l'esecuzione senza bloccarla o annullarla",
        "deny": "Blocca immediatamente l'esecuzione",
        "other": "Fornisci direttive di guida o parametri modificati"
      }
    },
    "receipt": {
      "approved": "{ref} approvato ({choice}).",
      "denied": "Approvazione {ref} negata.",
      "notFound": "Nessuna approvazione in sospeso trovata per {ref}.",
      "resolvedApprovedElsewhere": "Risolto altrove: l'approvazione {ref} è stata approvata su un'altra superficie. Non è richiesta alcuna azione qui.",
      "resolvedDeniedElsewhere": "Risolto altrove: l'approvazione {ref} è stata negata su un'altra superficie. Non è richiesta alcuna azione qui."
    },
    "bulk": {
      "approvedAll": "Approvate tutte le {count} approvazioni ({choice}).",
      "deniedAll": "Negate {count} approvazioni.",
      "approvedPartial": "Approvate {resolved} di {total} approvazioni ({choice}).",
      "deniedPartial": "Negate {resolved} di {total} approvazioni.",
      "notFound": "Nessuna approvazione in sospeso trovata."
    },
    "other": {
      "armed": "Descrivi la tua risposta per le {count} approvazioni in sospeso; il tuo prossimo messaggio verrà acquisito come contesto della decisione.",
      "deniedWithReason": "Negate {count} approvazioni. La tua risposta è stata inoltrata all'agente.",
      "referencedNotFound": "Nessuna approvazione in sospeso trovata per le approvazioni indicate."
    }
  },
  "connections": {
    "title": "Sottosistema di Connessione Universale",
    "connectedSuccess": "Connesso a **{target}** con successo!",
    "disconnectedSuccess": "Disconnesso da **{target}**. Segreti locali eliminati.",
    "alreadyConnected": "Il target **{target}** è già connesso (stato: `connected`).",
    "notConnected": "Non connesso a '{target}'.",
    "unrecognizedTarget": "Il target '{target}' non è riconosciuto.",
    "rateLimitExceeded": "Limite di richieste superato: puoi eseguire al massimo 10 comandi di connessione al minuto. Attendi.",
    "apiKeyPrompt": "Per connettere **{target}**, fornisci il tuo {label}:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Per connettere **{target}**, specifica il percorso della directory locale:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Per completare l'autorizzazione del dispositivo per **{target}**:\n1. Apri: {url}\n2. Inserisci il codice di accoppiamento: `{code}`",
    "catalogTitle": "Catalogo delle Connessioni Disponibili",
    "noActiveConnections": "Nessuna connessione attiva trovata.\n\n• Connetti un'integrazione: `/connect <target>`\n• Visualizza il catalogo disponibile: `/connections catalog`",
    "usageConnect": "**Utilizzo del comando Connessione:**\n`/connect <target> [credential]`\n\n**Esempi:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nUsa `/connections catalog` per visualizzare tutti i target disponibili.",
    "usageDisconnect": "Utilizzo: `/disconnect <target>`\nEsempio: `/disconnect stripe`",
    "handshakeInProgress": "Un handshake di connessione è già in corso per questo target.",
    "pathVerificationFailed": "❌ Verifica del percorso non riuscita per **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Ping di verifica non riuscito per **{target}**: {details}",
    "oauthClickLink": "🔗 **Connetti {target}:**\nClicca sul link qui sotto per autorizzare Zavorth:\n[Autorizza {target}]({url})",
    "oauthEnded": "⚠️ Autorizzazione OAuth terminata per **{target}**: {details}",
    "activeConnectionsHeader": "**Le tue Connessioni Attive ({count}):**",
    "catalogEmpty": "Nessun target attualmente disponibile nel catalogo delle connessioni.",
    "statusHeader": "**Stato di Salute delle Connessioni:**",
    "statusEmpty": "Nessuna connessione attiva di cui riportare lo stato.",
    "guidanceLabel": "💡 **Guida:**",
    "reconnectHint": "• Per riconnetterti o aggiornare le credenziali: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Per disconnetterti: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Directory locale verificata in: `{path}`",
    "credentialsVaultSuffix": "Credenziali crittografate e archiviate in modo sicuro nel vault.",
    "secretStoreFailed": "❌ Impossibile archiviare le credenziali crittografate per **{target}**: {details}",
    "deviceCodeFlowInstructions": "🔑 **Connetti {target} (Flusso con Codice Dispositivo):**\n1. Apri il link di autorizzazione: {url}\n2. Conferma l'autorizzazione nel tuo browser.\n3. Zavorth completerà automaticamente l'handshake.",
    "missingDeviceVerificationUrl": "Verifica dispositivo mancante URL",
    "oauthConnectedSuccess": "✅ Connessione a **{target}** tramite OAuth2 riuscita!",
    "oauthExchangeFailed": "❌ Scambio di token OAuth non riuscito per **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Avvio del listener di callback OAuth non riuscito: {details}",
    "oauthConfigActive": "Configurazione OAuth per **{target}** attiva.",
    "catalogConnectHint": "Per connettere qualsiasi destinazione, digita: `/connect <target>`",
    "statusLabel": "Stato",
    "healthLabel": "Salute",
    "authLabel": "Autenticazione",
    "connectedAtLabel": "Connesso il",
    "disconnectServiceHint": "• Disconnetti un servizio: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Postura della persona aggiornata per {id}.",
    "memoryInspected": "Grafo di memoria per {id}: {count} voci.",
    "memoryCleared": "Memoria eliminata per {id}.",
    "pipelineStarted": "Pipeline attivata: {chain}.",
    "invalidSyntax": "Sintassi non valida. Formato previsto: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} non trovata nel registro."
  },
  "commands": {
    "redeem": {
      "title": "Riscatto del coupon",
      "missing_summary": "Codice coupon mancante.",
      "missing_code": "Fornisci il codice coupon: /redeem <CODE>",
      "failed_title": "Riscatto non riuscito",
      "success_title": "Coupon riscattato con successo!",
      "permissions_granted": "Permessi concessi",
      "view_menu": "Visualizza nuovo menu",
      "usage_title": "Istruzioni per l'uso",
      "success": "Coupon \"{label}\" riscattato con successo. Permessi aggiornati.",
      "failed": "Riscatto non riuscito: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Approvazione necessaria: {subject}",
      "item": "Elemento n. {ordinal} · {subject}",
      "ref": "Rif: {shortId}",
      "useButtons": "Usa i pulsanti qui sotto, oppure rispondi con {approve} · {reject}.",
      "noButtons": "Questa superficie non ha pulsanti cliccabili. Rispondi con:",
      "listPending": "/perm — elenca le approvazioni in sospeso",
      "actions": {
        "approve": {
          "once": "✓ Approva",
          "session": "✓ Approva per questa sessione",
          "workspace": "✓ Approva per questo workspace",
          "persistent": "✓ Approva permanentemente"
        },
        "reject": "✗ Rifiuta"
      },
      "queueTitle": "Approvazioni in sospeso ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Impossibile applicare la modifica a {path}. I file già scritti sono stati ripristinati al contenuto precedente.",
        "change_id_not_found": "ID della modifica non trovato. Nessun rollback è stato eseguito.",
        "change_id_other_user": "Questa modifica è stata creata da un altro utente autorizzato e non può essere annullata qui.",
        "changeset_applied": "Changeset applicato a {count} file.",
        "changeset_failed": "Impossibile completare l'applicazione del changeset.",
        "file_changed": "Il file {path} è cambiato da quando è stata generata l'anteprima. Genera una nuova anteprima per evitare di applicare una patch obsoleta.",
        "rollback_completed": "Rollback completato: {count} file ripristinati.",
        "rollback_interrupted": "Rollback interrotto a {path}: {reason}. I file già elaborati restano ripristinati.",
        "validation_failed_again": "La convalida è fallita di nuovo per {path}. La modifica non è stata applicata."
      },
      "preview": {
        "build_failed": "Convalida approfondita della build fallita: {reason}",
        "change_blocked": "Modifica bloccata per {path}: {reason}",
        "changeset_validation_failed": "Convalida fallita per {path}; l'anteprima non è stata generata.",
        "deep_validation_blocked": "La convalida approfondita ha bloccato la modifica per {path}.",
        "inform_goal": "Descrivi l'obiettivo che vuoi far raggiungere al selfmod.",
        "no_safe_files": "Nessun file sicuro da modificare è stato trovato per questo obiettivo.",
        "no_registry": "Anteprima registrata. Questo runtime non ha un registro centrale delle approvazioni, quindi qui non c'è nulla da decidere."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Copia di sicurezza",
      "reset": "Reimposta lo stato"
    },
    "channels": {
      "description": "Canali connessi",
      "doctor": "Diagnostica canali",
      "gateway": "Gateway del canale",
      "message": "Invia un messaggio al canale",
      "pair": "Associa un canale",
      "status": "Stato dei canali",
      "webhooks": "Webhook del canale"
    },
    "chat": {
      "description": "Chatta con l agente"
    },
    "config": {
      "description": "Configurazione",
      "locale": "Impostazioni lingua",
      "rules": "Regole",
      "setup": "Configurazione guidata",
      "skin": "Aspetto"
    },
    "daemon": {
      "deploy": "Distribuisci il daemon",
      "description": "Ciclo di vita del daemon",
      "start": "Avvia il daemon",
      "status": "Stato del daemon",
      "stop": "Ferma il daemon"
    },
    "docs": {
      "description": "Documentazione"
    },
    "doctor": {
      "description": "Diagnostica di sistema",
      "dns": "Verifica DNS",
      "explain": "Spiega una verifica",
      "proxy": "Verifica proxy"
    },
    "help": {
      "description": "Guida ai comandi"
    },
    "home": {
      "description": "Stato rapido e passo successivo"
    },
    "install": {
      "browse": "Sfoglia i componenti",
      "description": "Installa componenti",
      "packages": "Gestisci i pacchetti",
      "plugins": "Gestisci i plugin",
      "skills": "Gestisci le skill"
    },
    "memory": {
      "description": "Piano di memoria",
      "search": "Cerca nella memoria"
    },
    "network": {
      "description": "Rete",
      "nodes": "Nodi mesh",
      "satellite": "Satellite"
    },
    "security": {
      "description": "Sicurezza",
      "pairing": "Associazione",
      "qr": "Codici QR",
      "sandbox": "Area di prova",
      "secrets": "Segreti"
    },
    "tasks": {
      "board": "Bacheca delle attività",
      "cron": "Attività programmate",
      "description": "Attività e automazione",
      "goals": "Obiettivi",
      "swarm": "Lavoro parallelo",
      "workflows": "Flussi di lavoro"
    },
    "version": {
      "description": "Versione del prodotto"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Cerca azione",
          "preview": "Anteprima azione"
        },
        "approvals": {
          "open": "Rivedi approvazioni"
        },
        "diff": {
          "open": "Apri diff"
        },
        "ide": {
          "open": "Apri nell editor"
        },
        "providers": {
          "pick": "Scegli il modello"
        },
        "sandbox": {
          "status": "Stato del sandbox"
        },
        "satellite": {
          "foundation": "Verifica la base dei dispositivi"
        },
        "swarm": {
          "cloud-pool": "Verifica il pool cloud dello swarm",
          "configure": "Configura l esecuzione swarm",
          "plan": "Pianifica il lavoro parallelo"
        },
        "voice": {
          "toggle": "Attiva la voce"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Canali",
        "config": "Configurazione",
        "core": "Principale",
        "operations": "Operazioni",
        "plugins": "Plugin",
        "runtime": "Esecuzione",
        "security": "Sicurezza",
        "system": "Sistema"
      }
    },
    "panel": {
      "backupHint": "Esegui `zavorth backup create` per creare uno snapshot.",
      "channelsHint": "Esegui `zavorth channels <name> pair` per associare un canale.",
      "channelsStatus": "L inventario dei canali è fornito dal percorso nativo `zavorth channels`.",
      "chatHint": "Esegui `zavorth chat` per avviare la superficie di chat del terminale.",
      "chatStatus": "La sessione di chat interattiva è avviata dal runtime dell agente.",
      "configHint": "Esegui `zavorth config setup` per la configurazione guidata.",
      "daemonHint": "Esegui `zavorth daemon start` per avviare il runtime 24/7.",
      "daemonStatus": "Il ciclo di vita del daemon è fornito dal percorso nativo `zavorth daemon`.",
      "docsHint": "La generazione della documentazione è gestita dal servizio docs.",
      "doctorHint": "Esegui `zavorth doctor` per i controlli di salute, rete e database.",
      "doctorStatus": "La diagnostica completa è fornita dal percorso nativo `zavorth doctor`.",
      "helpHint": "Esegui `zavorth <command>` oppure premi / dentro la chat.",
      "installHint": "Esegui `zavorth install plugins` o `zavorth install skills` per gestire i componenti.",
      "memoryHint": "La ricerca e l ispezione della memoria sono gestite dal servizio mnemos.",
      "networkHint": "Nodi mesh, satelliti e DNS vengono ispezionati qui.",
      "securityHint": "Esegui `zavorth secrets` o `zavorth sandbox` per lo stato live.",
      "securityStatus": "Lo stato del caveau e del sandbox è fornito dai percorsi nativi di sicurezza.",
      "tasksHint": "Bacheche delle attività, flussi, obiettivi e cron sono gestiti qui.",
      "versionHint": "Esegui `zavorth doctor` per la diagnostica completa.",
      "versionStatus": "La versione del prodotto è riportata dal percorso nativo `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Invio invia. Shift+Invio aggiunge una riga. / apre i comandi. v attiva la voce.",
      "multilineHint": "Shift+Invio per una nuova riga",
      "opsHint": "Tab cambia sezione. a approva. r rifiuta. d rimanda. Ctrl+C interrompe in sicurezza.",
      "placeholder": "Chiedi a Zavorth",
      "section": {
        "approvals": "Approvazioni",
        "channels": "Canali",
        "chat": "Conversazione",
        "diffs": "Diff",
        "logs": "Registri",
        "memory": "Memoria",
        "providers": "Provider",
        "sandbox": "Area di prova",
        "tasks": "Attività",
        "voice": "Voce"
      }
    }
  }
});
