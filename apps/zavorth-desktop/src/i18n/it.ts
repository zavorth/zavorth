import { defineLocale } from './define-locale'

export const it = defineLocale({
  sidebar: {
    nav: {
      'new-session': 'Nuova conversazione',
      workbench: 'Banco di lavoro IDE',
      skills: 'Competenze',
      messaging: 'Messaggistica',
      artifacts: 'Artefatti',
      capabilities: 'Capacità',
      cron: 'Attività pianificate',
      bots: 'Bot sovrani',
      sessions: 'Ciclo di sessione'
    }
  },

  workbench: {
    title: 'Banco di Lavoro',
    subtitle: 'Ambiente di sviluppo integrato',
    openFolder: 'Apri Cartella',
    selectFolder: 'Seleziona Cartella di Lavoro',
    noFolderSelected: 'Nessuna cartella selezionata',
    noFolderDescription: 'Seleziona una cartella di progetto per esplorare file, modificare codice ed eseguire comandi.',
    noFileOpen: 'Nessun File Selezionato',
    noFileDescription: 'Seleziona un file dall’esplora risorse a sinistra per visualizzarne il contenuto.',
    files: 'File',
    editor: 'Editor',
    terminal: 'Terminale',
    inspector: 'Ispettore',
    save: 'Salva',
    saving: 'Salvataggio…',
    saved: 'Salvato',
    unsavedChanges: 'Modifiche non salvate',
    closeTab: 'Chiudi Scheda',
    newFile: 'Nuovo File',
    refresh: 'Aggiorna',
    toggleTerminal: 'Attiva/disattiva Terminale',
    toggleExplorer: 'Attiva/disattiva Esplora risorse',
    toggleInspector: 'Attiva/disattiva Ispettore',
    fileSize: 'Dimensione',
    lines: 'righe',
    chatMode: 'Chat',
    workbenchMode: 'Banco di Lavoro',
    agentsMode: 'Agenti',
    switchModeTip: 'Passa tra Chat e Banco di Lavoro',
    runCommand: 'Esegui Comando',
    terminalHelp: 'Terminale interattivo collegato allo spazio di lavoro.',
    projectDetails: 'Dettagli Progetto',
    activeFile: 'File Attivo',
    gitStatus: 'Stato Git',
    cleanWorkingTree: 'Albero di lavoro pulito'
  },

  capabilities: {
    title: 'Hub Universale di Capacità e Introspezione',
    subtitle: 'Autoconsapevolezza attiva dell’agente, introspezione dinamica e test in sandbox',
    ready: 'Pronto',
    mcp: 'Protocolli MCP',
    skills: 'Competenze Autonome',
    governed: 'Strumenti Governati',
    synthesizeSkill: 'Sintetizza Competenza',
    sandboxConsole: 'Console Sandbox',
    runTest: 'Esegui Test in Sandbox',
    emptyTitle: 'Nessuna capacità trovata',
    emptyDescription: 'Nessuna capacità registrata corrisponde ai parametri di ricerca.'
  },

  bots: {
    title: 'Bot Sovrani',
    subtitle: 'Forgia universale di identità con sincronizzazione multi-superficie',
    forgeBot: 'Forgia Bot',
    createIntent: 'Crea per Intento',
    emptyTitle: 'Nessun Bot Sovrano Trovato',
    emptyDescription: 'Crea agenti autonomi personalizzati in linguaggio naturale o configura capacità mirate.',
    inspectInRail: 'Ispeziona nel Pannello',
    addToSwarm: 'Aggiungi allo Sciame',
    editPersona: 'Modifica Persona',
    deletePersona: 'Elimina Persona'
  },

  sessions: {
    exportBundle: 'Esporta Pacchetto .zsession',
    importBundle: 'Importa Pacchetto .zsession',
    exporting: 'Compressione della sessione…',
    importing: 'Decompressione della sessione…',
    bundleExportSuccess: 'Pacchetto di sessione esportato con successo',
    bundleImportSuccess: 'Sessione ripristinata con successo dal pacchetto',
    bundleError: 'Errore durante l’elaborazione del pacchetto di sessione',
    offlineQueueTitle: 'Coda Messaggi Fuori Linea',
    offlineQueuePending: (count: number) => `${count} messaggio/i in attesa di invio`,
    offlineQueueSyncing: 'Sincronizzazione dei messaggi in corso…',
    offlineQueueSynced: 'Tutti i messaggi sono stati recapitati con successo',
    retryFailedJobs: 'Riprova Messaggi Non Riusciti',
    clearQueue: 'Svuota Coda',
    sessionSnapshotTitle: 'Istantanee & Punti di Controllo'
  }
})
