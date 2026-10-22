import { defineLocale } from './define-locale'

export const de = defineLocale({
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
})
