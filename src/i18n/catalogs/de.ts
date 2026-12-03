/**
 * Generated builtin catalog for "de" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const de: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth-Kanäle",
    "envReadiness": "Umgebungsbereitschaft (Tokens vorhanden, Werte verborgen):",
    "nextSteps": "Nächste Schritte:",
    "tokenEnvSet": "Token-Umgebung gesetzt",
    "notSet": "nicht gesetzt",
    "channelManifests": "Fähigkeitsmanifeste (kanal-getaggt):",
    "noChannelManifests": "Keine kanal-getaggten Fähigkeitsmanifeste gefunden.",
    "tagline": "Lokal-first geführte KI-Agenten-Runtime",
    "usage": "Verwendung:",
    "usageHome": "Produkt-Startseite (offline)",
    "usageCapability": "Fähigkeit ausführen",
    "usageCode": "Code TUI öffnen",
    "usageHelp": "dieser Bildschirm",
    "usageVersion": "Version ausgeben",
    "quickStart": "Schnellstart:",
    "qsDoctor": "Terminal-Bereitschaft diagnostizieren",
    "qsSetup": "Anbieter und Vertrauen konfigurieren",
    "qsStart": "die geführte Runtime starten",
    "qsProviders": "Anbieterstatus",
    "qsHome": "Kurzstatus und nächster Schritt",
    "qsCapabilities": "vollständige Befehlsliste",
    "codeTui": "Code-TUI:",
    "codeShell": "Coding-Shell (interaktiv)",
    "codeVersion": "Code-TUI-Version",
    "commands": "Befehle:",
    "moreCount": "+{count} weitere",
    "more": "Mehr: zavorth capabilities",
    "panelHelp": "Zavorth-Hilfe"
  },
  "common": {
    "save": "Speichern",
    "saving": "Speichern...",
    "cancel": "Abbrechen",
    "close": "Schließen",
    "confirm": "Bestätigen",
    "delete": "Löschen",
    "refresh": "Aktualisieren",
    "retry": "Erneut versuchen",
    "search": "Suchen...",
    "loading": "Laden...",
    "create": "Erstellen",
    "creating": "Wird erstellt...",
    "clear": "Löschen",
    "enabled": "Aktiviert",
    "disabled": "Deaktiviert",
    "active": "Aktiv",
    "inactive": "Inaktiv",
    "actions": "Aktionen",
    "error": "Fehler",
    "success": "Erfolg",
    "none": "Keine",
    "status": "Zustand",
    "details": "Einzelheiten"
  },
  "app": {
    "tagline": "Autonome KI-Entwicklungssuite",
    "files": "Dateien",
    "approvals": "Genehmigungen",
    "memory": "Mnemos-Speicher",
    "channels": "Kanäle",
    "settings": "Einstellungen",
    "workboard": "Kanban-Matrix",
    "automations": "Automatisierungen",
    "analytics": "Analysen",
    "title": "Zavorth Arbeitsfläche",
    "chat": "Unterhaltung",
    "plugins": "Erweiterungen"
  },
  "chat": {
    "placeholder": "Fragen Sie Zavorth etwas oder weisen Sie eine Programmiermission zu...",
    "send": "Senden",
    "stop": "Stopp",
    "clearHistory": "Verlauf löschen",
    "emptyState": "Noch keine Nachrichten. Senden Sie eine Eingabe, um zu beginnen.",
    "tokens": "Token",
    "thinking": "Nachdenken...",
    "errorOccurred": "Beim Generieren der Antwort ist ein Fehler aufgetreten."
  },
  "channels": {
    "title": "Mehrkanal-Gateway",
    "description": "Konfigurieren und überwachen Sie Bridges zu externen Messaging-Plattformen.",
    "primaryChannel": "Primärer Kanal",
    "telegram": "Telegram-Gateway",
    "discord": "Discord-Gateway",
    "slack": "Slack-Gateway",
    "whatsapp": "WhatsApp-Gateway",
    "web": "Web-Konsole",
    "notConfigured": "Nicht konfiguriert",
    "connected": "Verbunden",
    "disconnected": "Getrennt"
  },
  "providers": {
    "title": "LLM Modell-Router",
    "description": "Konfigurieren Sie primäre KI-Anbieter, API-Anmeldedaten und Fallback-Routing.",
    "primaryProvider": "Primärer Anbieter",
    "primaryModel": "Primäres Modell",
    "fallbackModel": "Fallback-Modell",
    "apiKey": "API-Schlüssel",
    "saveRoute": "Route speichern",
    "savedSuccessfully": "KI-Route erfolgreich gespeichert.",
    "saveFailed": "Speichern der KI-Routenkonfiguration fehlgeschlagen.",
    "interview": {
      "choices": {
        "title": "Verfügbare Aktionen:"
      },
      "unreachable": {
        "title": "Anbieter-Endpunkt nicht erreichbar",
        "desc": "Die angegebene Basis-URL konnte über das Netzwerk nicht erreicht werden. Bitte überprüfen Sie Host, Port oder Netzwerkverbindung.",
        "choice": {
          "fix_base_url": "Basis-URL oder hostname/port aktualisieren",
          "retry_reachability": "Verbindung erneut versuchen",
          "delegate_agent_reachability": "Zavorth-Agenten zur Diagnose und Konfiguration beauftragen"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL Handshake-Fehler",
        "desc": "Die SSL/TLS-Zertifikatsprüfung ist fehlgeschlagen oder der Endpunkt liefert reines HTTP auf einem HTTPS URL.",
        "choice": {
          "switch_to_http": "Protokoll auf reines HTTP umstellen",
          "allow_self_signed": "self-signed TLS-Zertifikate für diesen Anbieter akzeptieren",
          "delegate_agent_tls": "Zavorth-Agenten zur Konfiguration der TLS-Parameter beauftragen"
        }
      },
      "authRejected": {
        "title": "Authentifizierung abgelehnt (HTTP 401)",
        "desc": "Der Anbieter hat die Anmeldedaten der Anfrage abgelehnt. Der API-Schlüssel fehlt, ist ungültig oder erfordert ein benutzerdefiniertes Autorisierungs-Header-Format.",
        "choice": {
          "update_api_key": "API-Schlüssel bereitstellen oder aktualisieren",
          "custom_auth_header": "Autorisierungs-Header-Format ändern",
          "disable_auth": "Unauthentifizierten Modus verwenden (Lokal / Kein API-Schlüssel)"
        }
      },
      "forbidden": {
        "title": "Zugriff verweigert (HTTP 403)",
        "desc": "Der Server hat die Anfrage erhalten, die Autorisierung jedoch verweigert. Dies kann auf unzureichendes API-Guthaben, fehlende Organisations-Header oder IP-Einschränkungen hinweisen.",
        "choice": {
          "set_org_header": "Organisations- oder Projekt-Header hinzufügen",
          "update_api_key_forbidden": "Einen anderen API-Schlüssel mit erweiterten Berechtigungen verwenden",
          "delegate_agent_forbidden": "Zavorth-Agenten zur Untersuchung der API-Berechtigungen beauftragen"
        }
      },
      "nonJson": {
        "title": "Nicht-JSON-Antwort empfangen",
        "desc": "Der Endpunkt hat HTML oder reinen Text anstelle von JSON zurückgegeben. Die Basis-URL zeigt möglicherweise auf ein Web-Dashboard anstatt auf die API-Wurzel.",
        "choice": {
          "adjust_base_path": "Basis-URL-API-Pfad anpassen",
          "switch_to_stdio": "Zum command-line-Stdio-Prozessprotokoll wechseln",
          "delegate_agent_nonjson": "Zavorth-Agent bitten, einen benutzerdefinierten Adapter zu erstellen"
        }
      },
      "noModelListing": {
        "title": "Modellerkennung fehlgeschlagen (keine Modelle aufgelistet)",
        "desc": "Der Endpunkt stellt keinen Standard-Endpunkt /v1/models bereit oder hat eine leere Modellliste zurückgegeben.",
        "choice": {
          "custom_models_endpoint": "Alternativen Endpunktpfad zur Modellerkennung angeben",
          "manual_model_ids": "Modell-ID(s) manuell eingeben",
          "test_direct_chat_model": "Direkten Chat mit einer bestimmten Modell-ID testen",
          "delegate_agent_models": "Zavorth-Agent bitten, verfügbare Modelle zu recherchieren"
        }
      },
      "unexpectedEnvelope": {
        "title": "Unerwarteter Anfrage-/Antwort-Envelope",
        "desc": "Der Endpunkt hat mit JSON geantwortet, aber das Antwortschema entspricht nicht dem standardmäßigen OpenAI-kompatiblen Wire-Format.",
        "choice": {
          "declarative_wire_mapping": "Deklarative Feldzuordnung konfigurieren (Wire Schema Compiler)",
          "switch_known_protocol": "Zu einem bekannten nativen Protokolladapter wechseln",
          "delegate_agent_envelope": "Zavorth-Agent bitten, einen benutzerdefinierten Adapter zu erstellen (Tür 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos Persistenter Speicher",
    "description": "Kontextfakten, semantische Vektorsuche und cross-session-Wissensspeicher.",
    "searchFacts": "Gespeicherte Fakten durchsuchen...",
    "recall": "Wissen abrufen",
    "forget": "Fakt vergessen",
    "totalFacts": "Fakten insgesamt",
    "noFactsRecorded": "Noch keine Speicherfakten aufgezeichnet."
  },
  "kanban": {
    "title": "Swarm-Kanban-Matrix",
    "description": "Echtzeit-Aufgaben-DAG-Fortschritt, Worker-Zuweisungen und Reparaturzustände.",
    "inProgress": "In Bearbeitung",
    "review": "Überprüfung",
    "autoRepairLane": "Auto-Reparatur",
    "done": "Erledigt",
    "createTask": "Neue Aufgabe",
    "taskTitle": "Aufgabentitel",
    "priority": "Priorität",
    "backlog": "Aufgabenstapel"
  },
  "autoRepair": {
    "title": "Automatische Reparatur im geschlossenen Regelkreis",
    "description": "Autonome Diagnose, Patch-Erzeugung, Testvalidierung und Rollback-Wiederherstellung.",
    "resolvingFailure": "Vorfallsfehler wird behoben...",
    "patchApplied": "Gezielter Patch angewendet.",
    "testsPassing": "Verifizierungstests bestanden.",
    "rollbackRecovered": "Gezieltes Rollback sicher wiederhergestellt.",
    "incidentHistory": "Vorfallhistorie"
  },
  "codeGraph": {
    "title": "AST-Codebasis-Graph",
    "description": "Symboldefinitionen, cross-file-Aufruferabhängigkeiten und Auswirkungsanalyse.",
    "symbolsIndexed": "Indizierte Symbole",
    "callGraph": "Aufrufgraph",
    "impactAnalysis": "Auswirkungsanalyse",
    "callerDependencies": "Aufruferabhängigkeiten"
  },
  "diffReview": {
    "title": "Spekulative Diff-Überprüfung",
    "description": "Risikobewertung vor dem Commit, Vertragsschutz und Sicherheitsaudit.",
    "riskRating": "Risikobewertung",
    "securityAudit": "Sicherheitsaudit",
    "secretCheck": "Prüfung auf Secret-Leaks",
    "breakingChanges": "Prüfung auf Vertragsbrüche",
    "approved": "Genehmigt",
    "rejected": "Abgelehnt"
  },
  "approvals": {
    "title": "Ausführungs-Sicherheitsgatter",
    "description": "Prüfen und genehmigen Sie sensible Tool-Aufrufe, Dateischreibvorgänge und Shell-Ausführungen.",
    "pendingApprovals": "Ausstehende Genehmigungen",
    "approve": "Genehmigen",
    "reject": "Ablehnen",
    "riskLevel": "Risikostufe",
    "commandPreview": "Befehlsvorschau",
    "noPendingApprovals": "Keine ausstehenden Genehmigungen erforderlich."
  },
  "settings": {
    "title": "Systemeinstellungen",
    "language": "Sprache",
    "theme": "Design",
    "logLevel": "Protokollstufe",
    "resetDefaults": "Auf Standard zurücksetzen"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — Ref. {ref}",
      "hint": "Verwenden Sie die interaktiven Steuerelemente, antworten Sie mit der Optionsnummer oder beschreiben Sie Ihre Entscheidung in eigenen Worten.",
      "clarificationNeeded": "Ich konnte Ihre Entscheidung nicht eindeutig erkennen. Bitte wählen Sie eine Optionsnummer oder klicken Sie auf eine der Schaltflächen."
    },
    "choices": {
      "header": "Wählen Sie, wie mit dieser Aktion verfahren werden soll:",
      "once": "Einmalig ausführen",
      "session": "Diese Sitzung",
      "always": "Immer erlauben",
      "defer": "Zurückstellen / Pausieren",
      "deny": "Ablehnen",
      "other": "Anpassen / Benutzerdefiniert",
      "descriptions": {
        "once": "Nur diese Ausführung erlauben",
        "session": "Für die aktuelle Sitzung merken",
        "always": "Dauerhaft für diesen tool/pattern merken",
        "defer": "Ausführung pausieren, ohne zu blockieren oder abzubrechen",
        "deny": "Ausführung sofort blockieren",
        "other": "Steuerungsanweisungen oder geänderte Parameter angeben"
      }
    },
    "receipt": {
      "approved": "{ref} genehmigt ({choice}).",
      "denied": "Genehmigung {ref} abgelehnt.",
      "notFound": "Keine ausstehende Genehmigung für {ref} gefunden.",
      "resolvedApprovedElsewhere": "Anderswo erledigt: Genehmigung {ref} wurde auf einer anderen Oberfläche genehmigt. Hier ist keine Aktion erforderlich.",
      "resolvedDeniedElsewhere": "Anderswo erledigt: Genehmigung {ref} wurde auf einer anderen Oberfläche abgelehnt. Hier ist keine Aktion erforderlich."
    },
    "bulk": {
      "approvedAll": "Alle {count} Genehmigung(en) genehmigt ({choice}).",
      "deniedAll": "{count} Genehmigung(en) abgelehnt.",
      "approvedPartial": "{resolved} von {total} Genehmigung(en) genehmigt ({choice}).",
      "deniedPartial": "{resolved} von {total} Genehmigung(en) abgelehnt.",
      "notFound": "Keine ausstehende Genehmigung für alle gefunden."
    },
    "other": {
      "armed": "Beschreiben Sie Ihre Antwort für {count} ausstehende Genehmigung(en); Ihre nächste Nachricht wird als Entscheidungskontext erfasst.",
      "deniedWithReason": "{count} Genehmigung(en) abgelehnt. Ihre Antwort wurde an den Agenten weitergeleitet.",
      "referencedNotFound": "Keine ausstehende Genehmigung für die referenzierten Genehmigungen gefunden."
    }
  },
  "connections": {
    "title": "Universelles Verbindungs-Subsystem",
    "connectedSuccess": "Erfolgreich mit **{target}** verbunden!",
    "disconnectedSuccess": "Verbindung zu **{target}** getrennt. Lokale Secrets wurden gelöscht.",
    "alreadyConnected": "Ziel **{target}** ist bereits verbunden (Status: `connected`).",
    "notConnected": "Nicht mit '{target}' verbunden.",
    "unrecognizedTarget": "Ziel '{target}' wird nicht erkannt.",
    "rateLimitExceeded": "Ratenlimit überschritten: Sie können höchstens 10 Verbindungsbefehle pro Minute ausführen. Bitte warten Sie.",
    "apiKeyPrompt": "Um **{target}** zu verbinden, geben Sie Ihren {label} an:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Um **{target}** zu verbinden, geben Sie den lokalen Verzeichnispfad an:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Um die Geräteautorisierung für **{target}** abzuschließen:\n1. Öffnen Sie: {url}\n2. Geben Sie den Kopplungscode ein: `{code}`",
    "catalogTitle": "Verfügbarer Verbindungskatalog",
    "noActiveConnections": "Keine aktiven Verbindungen gefunden.\n\n• Eine Integration verbinden: `/connect <target>`\n• Verfügbaren Katalog anzeigen: `/connections catalog`",
    "usageConnect": "**Verwendung des Verbindungsbefehls:**\n`/connect <target> [credential]`\n\n**Beispiele:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nVerwenden Sie `/connections catalog`, um alle verfügbaren Ziele anzuzeigen.",
    "usageDisconnect": "Verwendung: `/disconnect <target>`\nBeispiel: `/disconnect stripe`",
    "handshakeInProgress": "Für dieses Ziel läuft bereits ein Verbindungs-Handshake.",
    "pathVerificationFailed": "❌ Pfadüberprüfung für **{target}** fehlgeschlagen: {details}",
    "apiKeyVerificationFailed": "❌ Verifizierungs-Ping für **{target}** fehlgeschlagen: {details}",
    "oauthClickLink": "🔗 **{target} verbinden:**\nKlicken Sie auf den untenstehenden Link, um Zavorth zu autorisieren:\n[{target} autorisieren]({url})",
    "oauthEnded": "⚠️ OAuth-Autorisierung für **{target}** beendet: {details}",
    "activeConnectionsHeader": "**Ihre aktiven Verbindungen ({count}):**",
    "catalogEmpty": "Im Verbindungskatalog sind derzeit keine Ziele verfügbar.",
    "statusHeader": "**Verbindungsgesundheitsstatus:**",
    "statusEmpty": "Keine aktiven Verbindungen zum Melden des Status.",
    "guidanceLabel": "💡 **Hinweis:**",
    "reconnectHint": "• Zum erneuten Verbinden oder Aktualisieren der Anmeldedaten: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Zum Trennen: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Lokales Verzeichnis verifiziert unter: `{path}`",
    "credentialsVaultSuffix": "Anmeldedaten verschlüsselt und sicher im Tresor gespeichert.",
    "secretStoreFailed": "❌ Speichern der verschlüsselten Anmeldedaten für **{target}** fehlgeschlagen: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} verbinden (Gerätecode-Ablauf):**\n1. Öffnen Sie den Autorisierungslink: {url}\n2. Bestätigen Sie die Autorisierung in Ihrem Browser.\n3. Zavorth schließt den Handshake automatisch ab.",
    "missingDeviceVerificationUrl": "Geräteverifizierungs-URL URL fehlt",
    "oauthConnectedSuccess": "✅ Erfolgreich mit **{target}** über OAuth2 verbunden!",
    "oauthExchangeFailed": "❌ OAuth-Token-Austausch für **{target}** fehlgeschlagen: {details}",
    "oauthListenerFailed": "⚠️ Starten des OAuth-Callback-Listeners fehlgeschlagen: {details}",
    "oauthConfigActive": "OAuth-Konfiguration für **{target}** ist aktiv.",
    "catalogConnectHint": "Um ein beliebiges Ziel zu verbinden, geben Sie ein: `/connect <target>`",
    "healthLabel": "Zustand",
    "authLabel": "Authentifizierung",
    "connectedAtLabel": "Verbunden am",
    "disconnectServiceHint": "• Einen Dienst trennen: `/disconnect <target>`",
    "statusLabel": "Zustand"
  },
  "bot": {
    "toneUpdated": "Persona-Haltung für {id} aktualisiert.",
    "memoryInspected": "Speichergraph für {id}: {count} Einträge.",
    "memoryCleared": "Speicher für {id} gelöscht.",
    "pipelineStarted": "Pipeline aktiviert: {chain}.",
    "invalidSyntax": "Ungültige Syntax. Erwartetes Format: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Persona {id} nicht im Register gefunden."
  },
  "commands": {
    "redeem": {
      "title": "Gutschein-Einlösung",
      "missing_summary": "Gutscheincode fehlt.",
      "missing_code": "Bitte gib den Gutscheincode an: /redeem <CODE>",
      "failed_title": "Einlösung fehlgeschlagen",
      "success_title": "Gutschein erfolgreich eingelöst!",
      "permissions_granted": "Berechtigungen erteilt",
      "view_menu": "Neues Menü anzeigen",
      "usage_title": "Nutzungshinweise",
      "success": "Gutschein \"{label}\" erfolgreich eingelöst. Berechtigungen aktualisiert.",
      "failed": "Einlösung fehlgeschlagen: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Genehmigung erforderlich: {subject}",
      "item": "Element #{ordinal} · {subject}",
      "useButtons": "Verwenden Sie die Schaltflächen unten oder antworten Sie mit {approve} · {reject}.",
      "noButtons": "Diese Oberfläche hat keine klickbaren Schaltflächen. Antworten Sie mit:",
      "listPending": "/perm — ausstehende Genehmigungen auflisten",
      "actions": {
        "approve": {
          "once": "✓ Genehmigen",
          "session": "✓ Für diese Sitzung genehmigen",
          "workspace": "✓ Für diesen Arbeitsbereich genehmigen",
          "persistent": "✓ Dauerhaft genehmigen"
        },
        "reject": "✗ Ablehnen"
      },
      "queueTitle": "Ausstehende Genehmigungen ({count})",
      "ref": "Ref.: {shortId}"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Die Änderung konnte nicht auf {path} angewendet werden. Bereits geschriebene Dateien wurden auf ihren vorherigen Inhalt zurückgesetzt.",
        "change_id_not_found": "Änderungs-ID nicht gefunden. Es wurde nichts zurückgesetzt.",
        "change_id_other_user": "Diese Änderung wurde von einem anderen autorisierten Benutzer erstellt und kann hier nicht zurückgesetzt werden.",
        "changeset_applied": "Änderungssatz auf {count} Datei(en) angewendet.",
        "changeset_failed": "Der Änderungssatz konnte nicht vollständig angewendet werden.",
        "file_changed": "Die Datei {path} hat sich seit der Erstellung der Vorschau geändert. Erstellen Sie eine neue Vorschau, um das Anwenden eines veralteten Patches zu vermeiden.",
        "rollback_completed": "Rollback abgeschlossen: {count} Datei(en) wiederhergestellt.",
        "rollback_interrupted": "Rollback bei {path} unterbrochen: {reason}. Bereits verarbeitete Dateien bleiben wiederhergestellt.",
        "validation_failed_again": "Die Validierung für {path} ist erneut fehlgeschlagen. Die Änderung wurde nicht angewendet."
      },
      "preview": {
        "build_failed": "Tiefgehende Build-Validierung fehlgeschlagen: {reason}",
        "change_blocked": "Änderung für {path} blockiert: {reason}",
        "changeset_validation_failed": "Validierung für {path} fehlgeschlagen; die Vorschau wurde nicht erstellt.",
        "deep_validation_blocked": "Die tiefgehende Validierung hat die Änderung für {path} blockiert.",
        "inform_goal": "Beschreiben Sie das Ziel, das die Selbstmodifikation erreichen soll.",
        "no_safe_files": "Für dieses Ziel wurden keine sicheren zu ändernden Dateien gefunden.",
        "no_registry": "Vorschau aufgezeichnet. Diese Laufzeitumgebung hat keine zentrale Genehmigungsregistry, daher gibt es hier nichts zu entscheiden."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Sicherung",
      "reset": "Zurücksetzen"
    },
    "channels": {
      "description": "Verbundene Kanäle",
      "doctor": "Kanal-Diagnose",
      "gateway": "Kanal-Gateway",
      "message": "Kanalnachricht senden",
      "pair": "Kanal koppeln",
      "status": "Kanalstatus",
      "webhooks": "Kanal-Webhooks"
    },
    "chat": {
      "description": "Mit dem Agent chatten"
    },
    "config": {
      "description": "Konfiguration",
      "locale": "Spracheinstellungen",
      "rules": "Regeln",
      "setup": "Geführte Einrichtung",
      "skin": "Erscheinungsbild"
    },
    "daemon": {
      "deploy": "Daemon bereitstellen",
      "description": "Daemon-Lebenszyklus",
      "start": "Daemon starten",
      "status": "Daemon-Status",
      "stop": "Daemon stoppen"
    },
    "docs": {
      "description": "Dokumentation"
    },
    "doctor": {
      "description": "Systemdiagnose",
      "dns": "DNS-Prüfung",
      "explain": "Prüfung erklären",
      "proxy": "Proxy-Prüfung"
    },
    "help": {
      "description": "Befehlsübersicht"
    },
    "home": {
      "description": "Kurzstatus und nächster Schritt"
    },
    "install": {
      "browse": "Add-ons durchsuchen",
      "description": "Add-ons installieren",
      "packages": "Pakete verwalten",
      "plugins": "Plugins verwalten",
      "skills": "Skills verwalten"
    },
    "memory": {
      "description": "Speicherebene",
      "search": "Speicher durchsuchen"
    },
    "network": {
      "description": "Netzwerk",
      "nodes": "Mesh-Knoten",
      "satellite": "Satellit"
    },
    "security": {
      "description": "Sicherheit",
      "pairing": "Kopplung",
      "qr": "QR-Codes",
      "sandbox": "Sandkasten",
      "secrets": "Geheimnisse"
    },
    "tasks": {
      "board": "Aufgabenboard",
      "cron": "Geplante Aufgaben",
      "description": "Aufgaben und Automatisierung",
      "goals": "Ziele",
      "swarm": "Parallele Arbeit",
      "workflows": "Arbeitsabläufe"
    },
    "version": {
      "description": "Produktversion"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Aktion suchen",
          "preview": "Aktion vorschau"
        },
        "approvals": {
          "open": "Freigaben prüfen"
        },
        "diff": {
          "open": "Diffs öffnen"
        },
        "ide": {
          "open": "Im Editor öffnen"
        },
        "providers": {
          "pick": "Modell wählen"
        },
        "sandbox": {
          "status": "Sandbox-Status"
        },
        "satellite": {
          "foundation": "Gerätebasis prüfen"
        },
        "swarm": {
          "cloud-pool": "Swarm-Cloud-Pool prüfen",
          "configure": "Swarm-Lauf konfigurieren",
          "plan": "Parallele Arbeit planen"
        },
        "voice": {
          "toggle": "Sprachsteuerung umschalten"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kanäle",
        "config": "Konfiguration",
        "core": "Allgemein",
        "operations": "Betrieb",
        "plugins": "Erweiterungen",
        "runtime": "Laufzeit",
        "security": "Sicherheit",
        "system": "Systembereich"
      }
    },
    "panel": {
      "backupHint": "Führe `zavorth backup create` aus, um eine Sicherung zu erstellen.",
      "channelsHint": "Führe `zavorth channels <name> pair` aus, um einen Kanal zu koppeln.",
      "channelsStatus": "Die Kanalübersicht wird über den nativen `zavorth channels`-Pfad bereitgestellt.",
      "chatHint": "Führe `zavorth chat` aus, um die Terminal-Chat-Oberfläche zu starten.",
      "chatStatus": "Die interaktive Chat-Sitzung wird vom Agent-Laufzeit gestartet.",
      "configHint": "Führe `zavorth config setup` für den geführten Assistenten aus.",
      "daemonHint": "Führe `zavorth daemon start` aus, um die 24/7-Laufzeit zu starten.",
      "daemonStatus": "Der Daemon-Lebenszyklus wird über den nativen `zavorth daemon`-Pfad bereitgestellt.",
      "docsHint": "Die Dokumentationserstellung übernimmt der Docs-Dienst.",
      "doctorHint": "Führe `zavorth doctor` für Integritäts-, Netzwerk- und Datenbankprüfungen aus.",
      "doctorStatus": "Die vollständige Systemdiagnose wird über den nativen `zavorth doctor`-Pfad bereitgestellt.",
      "helpHint": "Führe `zavorth <command>` aus oder drücke / im Chat.",
      "installHint": "Führe `zavorth install plugins` oder `zavorth install skills` aus, um Add-ons zu verwalten.",
      "memoryHint": "Speichersuche und -inspektion übernimmt der Mnemos-Dienst.",
      "networkHint": "Mesh-Knoten, Satelliten und DNS werden hier inspiziert.",
      "securityHint": "Führe `zavorth secrets` oder `zavorth sandbox` für den Live-Status aus.",
      "securityStatus": "Der Status von Tresor und Sandbox wird über die nativen Sicherheitspfade bereitgestellt.",
      "tasksHint": "Aufgabenboards, Workflows, Ziele und Cron werden hier verwaltet.",
      "versionHint": "Führe `zavorth doctor` für die vollständige Systemdiagnose aus.",
      "versionStatus": "Die Produktversion wird über den nativen `zavorth --version`-Pfad ausgegeben."
    },
    "shell": {
      "dailyHint": "Enter sendet. Shift+Enter fügt eine Zeile hinzu. / öffnet Befehle. v schaltet die Sprache um.",
      "multilineHint": "Shift+Enter für neue Zeile",
      "opsHint": "Tab wechselt Bereiche. a genehmigt. r lehnt ab. d verschiebt. Strg+C unterbricht sicher.",
      "placeholder": "Frag Zavorth",
      "section": {
        "approvals": "Freigaben",
        "channels": "Kanäle",
        "chat": "Unterhaltung",
        "diffs": "Unterschiede",
        "logs": "Protokolle",
        "memory": "Speicher",
        "providers": "Anbieter",
        "sandbox": "Sandkasten",
        "tasks": "Aufgaben",
        "voice": "Sprache"
      }
    }
  }
});
