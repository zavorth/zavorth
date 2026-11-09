import { defineLocale } from './define-locale'

export const no = defineLocale({
  common: {
    connecting: 'Kobler til'
  },
  boot: {
    ready: 'Klar',
    steps: {
      startingZavorthDesktop: 'Starter Zavorth Desktop.',
      startingDesktopConnection: 'Starter skrivebordsforbindelse',
      connectingGateway: 'Kobler til gateway',
      loadingSettings: 'Laster inn Zavorth-innstillinger',
      loadingSessions: 'Laster inn nylige økter'
    }
  },
  connectors: {
    title: 'Koble til appene dine',
    connect: 'Koble til',
    connected: 'Tilkoblet',
    notConnected: 'Ikke tilkoblet',
    connectErrorFor: app => `Kunne ikke starte autorisering for ${app}.`,
    tokenPrompt: 'Tilgangstoken'
  },
  sidebar: {
    nav: {
          "new-session": "Ny samtale",
          "workbench": "Arbeidsbenk IDE",
          "skills": "Ferdigheter",
          "messaging": "Meldinger",
          "artifacts": "Gjenstander",
          "capabilities": "Kapaciteter",
          "cron": "Planlagte oppgaver",
          "bots": "Suverene boter",
          "sessions": "Sesjonslivssyklus"
    }
  },
  workbench: {
      "title": "Arbeidsbenk",
      "subtitle": "Integrert utviklingsmiljø",
      "openFolder": "Åpne mappe",
      "selectFolder": "Velg arbeidsmappe",
      "files": "Filer",
      "editor": "Redaktør",
      "terminal": "Terminal",
      "save": "Lagre",
      "saving": "Lagrer…",
      "saved": "Lagret"
  },

  studio: {
    exportTitle: 'Eksporter',
    exportHint: 'Eksporter dette studioelementet',
    exportFormatPdf: 'PDF-dokument',
    exportFormatPptx: 'PowerPoint-presentasjon',
    exportFormatGoogleSlides: 'Google Slides (klar til import)',
    exportFormatCanva: 'Canva (klar til import)',
    exportFormatZip: 'Pakke (ZIP)',
    exportRunning: 'Eksporterer…',
    exportFailed: 'Eksport mislyktes'
  }
})
