import { defineLocale } from './define-locale'

export const sk = defineLocale({
  common: {
    connecting: 'Pripája sa'
  },
  boot: {
    ready: 'Pripravené',
    steps: {
      startingZavorthDesktop: 'Spúšťanie Zavorth Desktop.',
      startingDesktopConnection: 'Spúšťanie pripojenia pracovnej plochy',
      connectingGateway: 'Pripájanie k bráne',
      loadingSettings: 'Načítavanie nastavení Zavorth',
      loadingSessions: 'Načítavanie nedávnych relácií'
    }
  },
  connectors: {
    title: 'Pripojte svoje aplikácie',
    connect: 'Pripojiť',
    connected: 'Pripojené',
    notConnected: 'Nepripojené',
    connectErrorFor: app => `Nepodarilo sa spustiť autorizáciu pre ${app}.`,
    tokenPrompt: 'Prístupový token'
  },
  sidebar: {
    nav: {
          "new-session": "Nový čet",
          "workbench": "Pracovný stôl IDE",
          "skills": "Schopnosti",
          "messaging": "Správy",
          "artifacts": "Artefakty",
          "capabilities": "Možnosti",
          "cron": "Naplánované úlohy",
          "bots": "Suverénni boti",
          "sessions": "Životný cyklus relácie"
    }
  },
  workbench: {
      "title": "Pracovný stôl",
      "subtitle": "Integrované vývojové prostredie",
      "openFolder": "Otvoriť priečinok",
      "selectFolder": "Vybrať pracovný priečinok",
      "files": "Súbory",
      "editor": "Editor",
      "terminal": "Terminál",
      "save": "Uložiť",
      "saving": "Ukladanie…",
      "saved": "Uložené"
  },

  studio: {
    exportTitle: 'Exportovať',
    exportHint: 'Exportovať túto položku štúdia',
    exportFormatPdf: 'PDF dokument',
    exportFormatPptx: 'Prezentácia PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (pripravené na import)',
    exportFormatCanva: 'Canva (pripravené na import)',
    exportFormatZip: 'Balík (ZIP)',
    exportRunning: 'Exportuje sa…',
    exportFailed: 'Export zlyhal'
  }
})
