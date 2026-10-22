import { defineLocale } from './define-locale'

export const fr = defineLocale({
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
})
