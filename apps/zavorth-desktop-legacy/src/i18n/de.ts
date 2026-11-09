import { defineLocale } from './define-locale'

export const de = defineLocale({
  common: {
    connecting: 'Verbinden'
  },
  boot: {
    ready: 'Bereit',
    steps: {
      startingZavorthDesktop: 'Zavorth Desktop wird gestartet.',
      startingDesktopConnection: 'Verbindung wird gestartet',
      connectingGateway: 'Verbindung zum Gateway wird hergestellt',
      loadingSettings: 'Zavorth-Einstellungen werden geladen',
      loadingSessions: 'Letzte Sitzungen werden geladen'
    }
  },
  connectors: {
    title: 'Verbinde deine Apps',
    connect: 'Verbinden',
    connected: 'Verbunden',
    notConnected: 'Nicht verbunden',
    connectErrorFor: app => `Autorisierung für ${app} konnte nicht gestartet werden.`,
    tokenPrompt: 'Zugriffstoken'
  },
  sidebar: {
    nav: {
      'new-session': 'Neuer Chat',
      workbench: 'Werkbank IDE',
      skills: 'Fähigkeiten',
      messaging: 'Nachrichten',
      artifacts: 'Artefakte',
      capabilities: 'Kapazitäten',
      cron: 'Geplante Aufgaben',
      bots: 'Souveräne Bots',
      sessions: 'Sitzungslebenszyklus'
    }
  },

  workbench: {
    title: 'Werkbank',
    subtitle: 'Integrierte Entwicklungsumgebung',
    openFolder: 'Ordner öffnen',
    selectFolder: 'Arbeitsbereich auswählen',
    noFolderSelected: 'Kein Arbeitsbereich ausgewählt',
    noFolderDescription: 'Wählen Sie einen Projektordner aus, um Dateien zu verwalten, Code zu bearbeiten und Befehle auszuführen.',
    noFileOpen: 'Keine Datei ausgewählt',
    noFileDescription: 'Wählen Sie eine Datei im Explorer links aus, um den Inhalt anzuzeigen.',
    files: 'Dateien',
    editor: 'Editor',
    terminal: 'Terminal',
    inspector: 'Inspektor',
    save: 'Speichern',
    saving: 'Speichern…',
    saved: 'Gespeichert',
    unsavedChanges: 'Ungespeicherte Änderungen',
    closeTab: 'Tab schließen',
    newFile: 'Neue Datei',
    refresh: 'Aktualisieren',
    toggleTerminal: 'Terminal umschalten',
    toggleExplorer: 'Explorer umschalten',
    toggleInspector: 'Inspektor umschalten',
    fileSize: 'Größe',
    lines: 'Zeilen',
    chatMode: 'Chat',
    workbenchMode: 'Werkbank',
    agentsMode: 'Agenten',
    switchModeTip: 'Zwischen Chat und Werkbank wechseln',
    runCommand: 'Befehl ausführen',
    terminalHelp: 'Interaktive Konsole im Arbeitsverzeichnis.',
    projectDetails: 'Projektdetails',
    activeFile: 'Aktive Datei',
    gitStatus: 'Git-Status',
    cleanWorkingTree: 'Arbeitsbereich sauber'
  },

  capabilities: {
    title: 'Universelles Kapazitäten- und Introspektions-Hub',
    subtitle: 'Aktive Selbsterkenntnis, dynamische Werkzeug-Introspektion und Sandbox-Tests',
    ready: 'Bereit',
    mcp: 'MCP-Protokolle',
    skills: 'Autonome Fähigkeiten',
    governed: 'Geregelte Werkzeuge',
    synthesizeSkill: 'Fähigkeit synthetisieren',
    sandboxConsole: 'Sandbox-Konsole',
    runTest: 'Sandbox-Test ausführen',
    emptyTitle: 'Keine Kapazitäten gefunden',
    emptyDescription: 'Keine registrierten Kapazitäten entsprechen Ihren Suchkriterien.'
  },

  bots: {
    title: 'Souveräne Bots',
    subtitle: 'Universelle Persona-Schmiede mit Multi-Oberflächen-Synchronisation',
    forgeBot: 'Bot schmieden',
    createIntent: 'Nach Absicht erstellen',
    emptyTitle: 'Keine souveränen Bots gefunden',
    emptyDescription: 'Erstellen Sie autonome Agenten in natürlicher Sprache oder konfigurieren Sie Domänenkapazitäten.',
    inspectInRail: 'Im Seitenbereich prüfen',
    addToSwarm: 'Zum Schwarm hinzufügen',
    editPersona: 'Persona bearbeiten',
    deletePersona: 'Persona löschen'
  },

  sessions: {
    exportBundle: '.zsession-Paket exportieren',
    importBundle: '.zsession-Paket importieren',
    exporting: 'Sitzung wird gepackt…',
    importing: 'Sitzung wird entpackt…',
    bundleExportSuccess: 'Sitzungspaket erfolgreich exportiert',
    bundleImportSuccess: 'Sitzung erfolgreich aus Paket wiederhergestellt',
    bundleError: 'Fehler bei der Verarbeitung des Sitzungspakets',
    offlineQueueTitle: 'Offline-Warteschlange',
    offlineQueuePending: (count: number) => `${count} ausstehende Nachricht(en)`,
    offlineQueueSyncing: 'Nachrichten werden synchronisiert…',
    offlineQueueSynced: 'Alle Nachrichten erfolgreich zugestellt',
    retryFailedJobs: 'Fehlgeschlagene Nachrichten wiederholen',
    clearQueue: 'Warteschlange leeren',
    sessionSnapshotTitle: 'Snapshots & Prüfpunkte'
  }
,
  tokenomics: {
    title: 'Tokenomics- und Denk-Inspektor',
    reasoning: 'Interner Denkprozess',
    thinkingActive: 'Denkt nach…',
    thinkingComplete: 'Fertig nachgedacht',
    phaseAnalyzing: 'Kontext analysieren',
    phasePlanning: 'Aktionen planen',
    phaseExecuting: 'Werkzeuge ausführen',
    phaseReflecting: 'Reflektieren',
    phaseSynthesizing: 'Antwort synthetisieren',
    phaseIdle: 'Inaktiv',
    tokens: 'Gesamte Tokens',
    inputTokens: 'Eingabe-Tokens',
    outputTokens: 'Ausgabe-Tokens',
    cacheTokens: 'Cache-Tokens',
    estimatedCost: 'Geschätzte Kosten',
    tokensPerSecond: 'Geschwindigkeit (TPS)',
    contextWindow: 'Kontextfenster-Zuweisung',
    remainingCapacity: 'Verbleibende Kapazität',
    savingsCompaction: 'Gesparte Tokens',
    turnHistory: 'Runden-Telemetrie-Verlauf',
    inspectDetails: 'Tokenomics im Seitenbereich prüfen',
    collapseReasoning: 'Denkprozess einklappen',
    expandReasoning: 'Denkprozess ausklappen',
    burnRate: 'Verbrauchsrate',
    riskLow: 'Optimal',
    riskModerate: 'Moderat',
    riskCritical: 'Kritisch',
    unmetered: 'Nicht abgerechnet',
    setRates: 'Modellpreise festlegen',
    inputRatePrompt: 'Eingabe ($ / 1M)',
    outputRatePrompt: 'Ausgabe ($ / 1M)',
    saveRates: 'Speichern',
    cancelRates: 'Abbrechen',
    ratePerMillion: 'Preis pro 1M Tokens'
  },
  radar: {
      "title": "Anbieter-Latenz- & Integritäts-Radar",
      "description": "Echtzeit-Netzwerk-Ping, TTFT-Schätzung und Endpunkt-Integrität über alle KI-Anbieter hinweg.",
      "probing": "Wird getestet...",
      "probeAll": "Alle Endpunkte testen",
      "activeEndpoints": "Überwachte Anbieter",
      "averageLatency": "Durchschnittliche Latenz",
      "optimalHealth": "Optimale Endpunkte (<250ms)",
      "noResults": "Keine Anbietermetriken stimmen mit dem ausgewählten Filter überein.",
      "probeSingle": "Diesen Anbieter erneut testen"
  },
  folders: {
      "title": "Deklarative Modell-Ordner",
      "description": "Organisieren Sie KI-Modelle in intelligente Kategorien und Workflows für schnelles profilbasiertes Routing.",
      "createFolder": "Neuer Ordner",
      "delete": "Löschen",
      "assignedModels": "Zugewiesene Modelle",
      "noModelsAssigned": "Diesem Ordner sind noch keine Modelle zugewiesen.",
      "modelPlaceholder": "z. B. gpt-4o, claude-3-5-sonnet, gemini-2.0-flash",
      "addModel": "Modell hinzufügen",
      "selectFolder": "Wählen Sie einen Modellordner aus, um dessen Modelle zu verwalten.",
      "folderName": "Ordnername",
      "folderDescription": "Beschreibung (Optional)",
      "accentColor": "Akzentfarbe",
      "cancel": "Abbrechen",
      "saveFolder": "Erstellen"
  },

  studio: {
    exportTitle: 'Exportieren',
    exportHint: 'Dieses Studio-Element exportieren',
    exportFormatPdf: 'PDF-Dokument',
    exportFormatPptx: 'PowerPoint-Präsentation',
    exportFormatGoogleSlides: 'Google Slides (importbereit)',
    exportFormatCanva: 'Canva (importbereit)',
    exportFormatZip: 'Paket (ZIP)',
    exportRunning: 'Wird exportiert…',
    exportFailed: 'Export fehlgeschlagen'
  }
})
