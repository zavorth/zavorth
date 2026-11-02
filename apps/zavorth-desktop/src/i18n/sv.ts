import { defineLocale } from './define-locale'

export const sv = defineLocale({
  common: {
    connecting: 'Ansluter'
  },
  boot: {
    ready: 'Klar',
    steps: {
      startingZavorthDesktop: 'Startar Zavorth Desktop.',
      startingDesktopConnection: 'Startar skrivbordsanslutning',
      connectingGateway: 'Ansluter till gateway',
      loadingSettings: 'Läser in Zavorth-inställningar',
      loadingSessions: 'Läser in senaste sessioner'
    }
  },
  connectors: {
    title: 'Anslut dina appar',
    connect: 'Anslut',
    connected: 'Ansluten',
    notConnected: 'Inte ansluten',
    connectErrorFor: app => `Kunde inte starta auktorisering för ${app}.`,
    tokenPrompt: 'Åtkomsttoken'
  },
  sidebar: {
    nav: {
          "new-session": "Ny chatt",
          "workbench": "Arbetsbänk IDE",
          "skills": "Färdigheter",
          "messaging": "Meddelanden",
          "artifacts": "Artefakter",
          "capabilities": "Kapaciteter",
          "cron": "Schemalagda uppgifter",
          "bots": "Suveräna botar",
          "sessions": "Sessionslivscykel"
    }
  },
  workbench: {
      "title": "Arbetsbänk",
      "subtitle": "Integrerad utvecklingsmiljö",
      "openFolder": "Öppna mapp",
      "selectFolder": "Välj arbetsmapp",
      "files": "Filer",
      "editor": "Redigerare",
      "terminal": "Terminal",
      "save": "Spara",
      "saving": "Sparar…",
      "saved": "Sparad"
  },

  studio: {
    exportTitle: 'Exportera',
    exportHint: 'Exportera det här studioobjektet',
    exportFormatPdf: 'PDF-dokument',
    exportFormatPptx: 'PowerPoint-presentation',
    exportFormatGoogleSlides: 'Google Slides (klar att importera)',
    exportFormatCanva: 'Canva (klar att importera)',
    exportFormatZip: 'Paket (ZIP)',
    exportRunning: 'Exporterar…',
    exportFailed: 'Exporten misslyckades'
  }
})
