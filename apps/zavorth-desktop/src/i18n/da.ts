import { defineLocale } from './define-locale'

export const da = defineLocale({
  common: {
    connecting: 'Forbinder'
  },
  boot: {
    ready: 'Klar',
    steps: {
      startingZavorthDesktop: 'Starter Zavorth Desktop.',
      startingDesktopConnection: 'Starter desktop-forbindelse',
      connectingGateway: 'Forbinder til gateway',
      loadingSettings: 'Indlæser Zavorth-indstillinger',
      loadingSessions: 'Indlæser seneste sessioner'
    }
  },
  connectors: {
    title: 'Tilslut dine apps',
    connect: 'Tilslut',
    connected: 'Tilsluttet',
    notConnected: 'Ikke tilsluttet',
    connectErrorFor: app => `Kunne ikke starte godkendelse for ${app}.`,
    tokenPrompt: 'Adgangstoken'
  },
  sidebar: {
    nav: {
          "new-session": "Ny samtale",
          "workbench": "Arbejdsbænk IDE",
          "skills": "Færdigheder",
          "messaging": "Beskeder",
          "artifacts": "Artefakter",
          "capabilities": "Kapaciteter",
          "cron": "Planlagte opgaver",
          "bots": "Suveræne botter",
          "sessions": "Sessionslivscyklus"
    }
  },
  workbench: {
      "title": "Arbejdsbænk",
      "subtitle": "Integreret udviklingsmiljø",
      "openFolder": "Åbn mappe",
      "selectFolder": "Vælg arbejdsmappe",
      "files": "Filer",
      "editor": "Redaktør",
      "terminal": "Terminal",
      "save": "Gem",
      "saving": "Gemmer…",
      "saved": "Gemt"
  },

  studio: {
    exportTitle: 'Eksportér',
    exportHint: 'Eksportér dette studio-element',
    exportFormatPdf: 'PDF-dokument',
    exportFormatPptx: 'PowerPoint-præsentation',
    exportFormatGoogleSlides: 'Google Slides (klar til import)',
    exportFormatCanva: 'Canva (klar til import)',
    exportFormatZip: 'Pakke (ZIP)',
    exportRunning: 'Eksporterer…',
    exportFailed: 'Eksport mislykkedes'
  }
})
