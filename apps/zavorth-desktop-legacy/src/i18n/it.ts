import { defineLocale } from './define-locale'

export const it = defineLocale({
  common: {
    connecting: 'Connessione'
  },
  boot: {
    ready: 'Pronto',
    steps: {
      startingZavorthDesktop: 'Avvio di Zavorth Desktop.',
      startingDesktopConnection: 'Avvio della connessione desktop',
      connectingGateway: 'Connessione al gateway',
      loadingSettings: 'Caricamento delle impostazioni di Zavorth',
      loadingSessions: 'Caricamento delle sessioni recenti'
    }
  },
  connectors: {
    title: 'Connetti le tue app',
    connect: 'Connetti',
    connected: 'Connesso',
    notConnected: 'Non connesso',
    connectErrorFor: app => `Impossibile avviare l'autorizzazione per ${app}.`,
    tokenPrompt: 'Token di accesso'
  },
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
,
  tokenomics: {
    title: 'Ispettore Tokenomics & Ragionamento',
    reasoning: 'Traccia Interna del Ragionamento',
    thinkingActive: 'Ragionamento in corso…',
    thinkingComplete: 'Ragionato',
    phaseAnalyzing: 'Analisi del contesto',
    phasePlanning: 'Pianificazione azioni',
    phaseExecuting: 'Esecuzione strumenti',
    phaseReflecting: 'Riflessione',
    phaseSynthesizing: 'Sintesi della risposta',
    phaseIdle: 'Inattivo',
    tokens: 'Token Totali',
    inputTokens: 'Token di Input',
    outputTokens: 'Token di Output',
    cacheTokens: 'Token in Cache',
    estimatedCost: 'Costo Stimato',
    tokensPerSecond: 'Velocità (TPS)',
    contextWindow: 'Allocazione Finestra di Contesto',
    remainingCapacity: 'Capacità Rimanente',
    savingsCompaction: 'Token Risparmiati',
    turnHistory: 'Cronologia Telemetria del Turno',
    inspectDetails: 'Ispeziona Tokenomics nel Pannello',
    collapseReasoning: 'Comprimi traccia del ragionamento',
    expandReasoning: 'Espandi traccia del ragionamento',
    burnRate: 'Tasso di Consumo',
    riskLow: 'Ottimale',
    riskModerate: 'Moderato',
    riskCritical: 'Critico',
    unmetered: 'Non tariffato',
    setRates: 'Imposta tariffe modello',
    inputRatePrompt: 'Input ($ / 1M)',
    outputRatePrompt: 'Output ($ / 1M)',
    saveRates: 'Salva',
    cancelRates: 'Annulla',
    ratePerMillion: 'Tariffa per 1M di token'
  },
  radar: {
      "title": "Radar di Latenza e Stato dei Provider",
      "description": "Ping di rete in tempo reale, stima del TTFT e stato degli endpoint tra i provider di IA.",
      "probing": "Test in corso...",
      "probeAll": "Testa tutti gli endpoint",
      "activeEndpoints": "Provider monitorati",
      "averageLatency": "Latenza media",
      "optimalHealth": "Endpoint ottimali (<250ms)",
      "noResults": "Nessuna metrica del provider corrisponde al filtro selezionato.",
      "probeSingle": "Riesegui test per questo provider"
  },
  folders: {
      "title": "Cartelle Dichiarative dei Modelli",
      "description": "Organizza i modelli di intelligenza artificiale in categorie intelligenti per un instradamento rapido basato sul profilo.",
      "createFolder": "Nuova cartella",
      "delete": "Elimina",
      "assignedModels": "Modelli assegnati",
      "noModelsAssigned": "Nessun modello ancora assegnato a questa cartella.",
      "modelPlaceholder": "es. gpt-4o, claude-3-5-sonnet, gemini-2.0-flash",
      "addModel": "Aggiungi modello",
      "selectFolder": "Seleziona una cartella per esaminare o gestire i modelli assegnati.",
      "folderName": "Nome cartella",
      "folderDescription": "Descrizione (opzionale)",
      "accentColor": "Colore principale",
      "cancel": "Annulla",
      "saveFolder": "Crea"
  },

  studio: {
    exportTitle: 'Esporta',
    exportHint: "Esporta questo elemento dello studio",
    exportFormatPdf: 'Documento PDF',
    exportFormatPptx: 'Presentazione PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (pronto per l\'importazione)',
    exportFormatCanva: "Canva (pronto per l'importazione)",
    exportFormatZip: 'Pacchetto (ZIP)',
    exportRunning: 'Esportazione in corso…',
    exportFailed: 'Esportazione non riuscita'
  }
})
