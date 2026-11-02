import { defineLocale } from './define-locale'

export const nl = defineLocale({
  common: {
    connecting: 'Verbinden'
  },
  boot: {
    ready: 'Gereed',
    steps: {
      startingZavorthDesktop: 'Zavorth Desktop starten.',
      startingDesktopConnection: 'Desktopverbinding starten',
      connectingGateway: 'Verbinden met gateway',
      loadingSettings: 'Zavorth-instellingen laden',
      loadingSessions: 'Recente sessies laden'
    }
  },
  connectors: {
    title: 'Verbind je apps',
    connect: 'Verbinden',
    connected: 'Verbonden',
    notConnected: 'Niet verbonden',
    connectErrorFor: app => `Kon autorisatie voor ${app} niet starten.`,
    tokenPrompt: 'Toegangstoken'
  },
  sidebar: {
    nav: {
          "new-session": "Nieuwe chat",
          "workbench": "Werkbank IDE",
          "skills": "Vaardigheden",
          "messaging": "Berichten",
          "artifacts": "Artefacten",
          "capabilities": "Capaciteiten",
          "cron": "Geplande taken",
          "bots": "Soevereine bots",
          "sessions": "Sessiecyclus"
    }
  },
  workbench: {
      "title": "Werkbank",
      "subtitle": "Geïntegreerde ontwikkelomgeving",
      "openFolder": "Map openen",
      "selectFolder": "Selecteer werkmap",
      "files": "Bestanden",
      "editor": "Bewerker",
      "terminal": "Terminal",
      "save": "Opslaan",
      "saving": "Opslaan…",
      "saved": "Opgeslagen"
  },

  studio: {
    exportTitle: 'Exporteren',
    exportHint: 'Dit studio-item exporteren',
    exportFormatPdf: 'PDF-document',
    exportFormatPptx: 'PowerPoint-presentatie',
    exportFormatGoogleSlides: 'Google Slides (klaar om te importeren)',
    exportFormatCanva: 'Canva (klaar om te importeren)',
    exportFormatZip: 'Bundel (ZIP)',
    exportRunning: 'Bezig met exporteren…',
    exportFailed: 'Exporteren mislukt'
  }
})
