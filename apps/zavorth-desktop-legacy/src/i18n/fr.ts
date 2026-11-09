import { defineLocale } from './define-locale'

export const fr = defineLocale({
  common: {
    connecting: 'Connexion'
  },
  boot: {
    ready: 'Prêt',
    steps: {
      startingZavorthDesktop: 'Démarrage de Zavorth Desktop.',
      startingDesktopConnection: 'Démarrage de la connexion bureau',
      connectingGateway: 'Connexion à la passerelle',
      loadingSettings: 'Chargement des paramètres de Zavorth',
      loadingSessions: 'Chargement des sessions récentes'
    }
  },
  connectors: {
    title: 'Connectez vos applications',
    connect: 'Connecter',
    connected: 'Connecté',
    notConnected: 'Non connecté',
    connectErrorFor: app => `Impossible de démarrer l'autorisation pour ${app}.`,
    tokenPrompt: "Jeton d'accès"
  },
  sidebar: {
    nav: {
      'new-session': 'Nouvelle conversation',
      workbench: 'Établi IDE',
      skills: 'Compétences',
      messaging: 'Messagerie',
      artifacts: 'Artefacts',
      capabilities: 'Capacités',
      cron: 'Tâches planifiées',
      bots: 'Bots souverains',
      sessions: 'Cycle de sessions'
    }
  },

  workbench: {
    title: 'Établi de Travail',
    subtitle: 'Environnement de développement intégré',
    openFolder: 'Ouvrir un Dossier',
    selectFolder: 'Sélectionner le Dossier de Travail',
    noFolderSelected: 'Aucun dossier sélectionné',
    noFolderDescription: 'Sélectionnez un répertoire de projet pour explorer les fichiers, éditer du code et exécuter des commandes.',
    noFileOpen: 'Aucun Fichier Sélectionné',
    noFileDescription: 'Sélectionnez un fichier dans l’explorateur pour afficher son contenu.',
    files: 'Fichiers',
    editor: 'Éditeur',
    terminal: 'Terminal',
    inspector: 'Inspecteur',
    save: 'Enregistrer',
    saving: 'Enregistrement…',
    saved: 'Enregistré',
    unsavedChanges: 'Modifications non enregistrées',
    closeTab: 'Fermer l’Onglet',
    newFile: 'Nouveau Fichier',
    refresh: 'Actualiser',
    toggleTerminal: 'Basculer le Terminal',
    toggleExplorer: 'Basculer l’Explorateur',
    toggleInspector: 'Basculer l’Inspecteur',
    fileSize: 'Taille',
    lines: 'lignes',
    chatMode: 'Discussion',
    workbenchMode: 'Établi IDE',
    agentsMode: 'Agents',
    switchModeTip: 'Basculer entre Discussion et Établi IDE',
    runCommand: 'Exécuter la Commande',
    terminalHelp: 'Terminal interactif lié à l’espace de travail.',
    projectDetails: 'Détails du Projet',
    activeFile: 'Fichier Actif',
    gitStatus: 'État Git',
    cleanWorkingTree: 'Arbre de travail propre'
  },

  capabilities: {
    title: 'Hub Universel des Capacités & Introspection',
    subtitle: 'Connaissance de soi en direct, introspection dynamique d’outils et tests en bac à sable',
    ready: 'Prêt',
    mcp: 'Protocoles MCP',
    skills: 'Compétences Autonomes',
    governed: 'Outils Gouvernés',
    synthesizeSkill: 'Synthétiser une Compétence',
    sandboxConsole: 'Console Bac à Sable',
    runTest: 'Exécuter le Test en Bac à Sable',
    emptyTitle: 'Aucune capacité trouvée',
    emptyDescription: 'Aucune capacité enregistrée ne correspond à vos filtres de recherche.'
  },

  bots: {
    title: 'Bots Souverains',
    subtitle: 'Forge universelle de personas avec synchronisation multi-surfaces',
    forgeBot: 'Forger un Bot',
    createIntent: 'Créer par Intention',
    emptyTitle: 'Aucun Bot Souverain Trouvé',
    emptyDescription: 'Créez des agents autonomes personnalisés en langage naturel ou spécifiez des capacités précises.',
    inspectInRail: 'Inspecter dans le Volet',
    addToSwarm: 'Ajouter à l’Essaim',
    editPersona: 'Modifier le Persona',
    deletePersona: 'Supprimer le Persona'
  },

  sessions: {
    exportBundle: 'Exporter le Paquet .zsession',
    importBundle: 'Importer le Paquet .zsession',
    exporting: 'Compression de la session…',
    importing: 'Décompression de la session…',
    bundleExportSuccess: 'Paquet de session exporté avec succès',
    bundleImportSuccess: 'Session restaurée avec succès à partir du paquet',
    bundleError: 'Erreur lors du traitement du paquet de session',
    offlineQueueTitle: 'File d’Attente Hors Ligne',
    offlineQueuePending: (count: number) => `${count} message(s) en attente d’envoi`,
    offlineQueueSyncing: 'Synchronisation des messages avec le moteur…',
    offlineQueueSynced: 'Tous les messages ont été transmis avec succès',
    retryFailedJobs: 'Réessayer les Messages Échoués',
    clearQueue: 'Vider la File',
    sessionSnapshotTitle: 'Instantanés & Points de Contrôle'
  }
,
  tokenomics: {
    title: 'Inspecteur Tokenomics & Raisonnement',
    reasoning: 'Trace Interne de Raisonnement',
    thinkingActive: 'Raisonnement en cours…',
    thinkingComplete: 'Raisonné',
    phaseAnalyzing: 'Analyse du contexte',
    phasePlanning: 'Planification des actions',
    phaseExecuting: 'Exécution des outils',
    phaseReflecting: 'Réflexion',
    phaseSynthesizing: 'Synthèse de la réponse',
    phaseIdle: 'Inactif',
    tokens: 'Total des Tokens',
    inputTokens: 'Tokens d’Entrée',
    outputTokens: 'Tokens de Sortie',
    cacheTokens: 'Tokens en Cache',
    estimatedCost: 'Coût Estimé',
    tokensPerSecond: 'Vitesse (TPS)',
    contextWindow: 'Allocation Fenêtre de Contexte',
    remainingCapacity: 'Capacité Restante',
    savingsCompaction: 'Tokens Économisés',
    turnHistory: 'Historique de Télémétrie par Tour',
    inspectDetails: 'Inspecter les Tokenomics dans le Volet',
    collapseReasoning: 'Réduire la trace de raisonnement',
    expandReasoning: 'Développer la trace de raisonnement',
    burnRate: 'Taux de Consommation',
    riskLow: 'Optimal',
    riskModerate: 'Modéré',
    riskCritical: 'Critique',
    unmetered: 'Non facturé',
    setRates: 'Définir les tarifs du modèle',
    inputRatePrompt: 'Entrée ($ / 1M)',
    outputRatePrompt: 'Sortie ($ / 1M)',
    saveRates: 'Enregistrer',
    cancelRates: 'Annuler',
    ratePerMillion: 'Tarif par 1M de jetons'
  },
  radar: {
      "title": "Radar de Latence & Santé des Fournisseurs",
      "description": "Ping réseau en temps réel, estimation TTFT et santé des points de terminaison des fournisseurs IA.",
      "probing": "Test en cours...",
      "probeAll": "Tester tous les points de terminaison",
      "activeEndpoints": "Fournisseurs surveillés",
      "averageLatency": "Latence moyenne",
      "optimalHealth": "Points de terminaison optimaux (<250ms)",
      "noResults": "Aucune métrique de fournisseur ne correspond au filtre sélectionné.",
      "probeSingle": "Retester ce fournisseur"
  },
  folders: {
      "title": "Dossiers Déclaratifs de Modèles",
      "description": "Organisez les modèles IA en catégories intelligentes pour un routage rapide basé sur les profils.",
      "createFolder": "Nouveau dossier",
      "delete": "Supprimer",
      "assignedModels": "Modèles attribués",
      "noModelsAssigned": "Aucun modèle attribué à ce dossier pour le moment.",
      "modelPlaceholder": "ex. gpt-4o, claude-3-5-sonnet, gemini-2.0-flash",
      "addModel": "Ajouter un modèle",
      "selectFolder": "Sélectionnez un dossier pour inspecter ou gérer ses modèles attribués.",
      "folderName": "Nom du dossier",
      "folderDescription": "Description (facultatif)",
      "accentColor": "Couleur d'accentuation",
      "cancel": "Annuler",
      "saveFolder": "Créer"
  },

  studio: {
    exportTitle: 'Exporter',
    exportHint: 'Exporter cet élément du studio',
    exportFormatPdf: 'Document PDF',
    exportFormatPptx: 'Présentation PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (prêt à importer)',
    exportFormatCanva: 'Canva (prêt à importer)',
    exportFormatZip: 'Paquet (ZIP)',
    exportRunning: 'Exportation…',
    exportFailed: "Échec de l'exportation"
  }
})
