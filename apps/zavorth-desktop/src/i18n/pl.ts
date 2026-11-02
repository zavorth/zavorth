import { defineLocale } from './define-locale'

export const pl = defineLocale({
  common: {
    connecting: 'Łączenie'
  },
  boot: {
    ready: 'Gotowe',
    steps: {
      startingZavorthDesktop: 'Uruchamianie Zavorth Desktop.',
      startingDesktopConnection: 'Rozpoczynanie połączenia pulpitu',
      connectingGateway: 'Łączenie z bramą',
      loadingSettings: 'Ładowanie ustawień Zavorth',
      loadingSessions: 'Ładowanie ostatnich sesji'
    }
  },
  connectors: {
    title: 'Połącz swoje aplikacje',
    connect: 'Połącz',
    connected: 'Połączono',
    notConnected: 'Nie połączono',
    connectErrorFor: app => `Nie udało się rozpocząć autoryzacji dla ${app}.`,
    tokenPrompt: 'Token dostępu'
  },
  sidebar: {
    nav: {
          "new-session": "Nowy czat",
          "workbench": "Warsztat IDE",
          "skills": "Umiejętności",
          "messaging": "Wiadomości",
          "artifacts": "Artefakty",
          "capabilities": "Możliwości",
          "cron": "Zaplanowane zadania",
          "bots": "Suwerenne boty",
          "sessions": "Cykl życia sesji"
    }
  },
  workbench: {
      "title": "Warsztat",
      "subtitle": "Zintegrowane środowisko programistyczne",
      "openFolder": "Otwórz folder",
      "selectFolder": "Wybierz folder roboczy",
      "files": "Pliki",
      "editor": "Edytor",
      "terminal": "Terminal",
      "save": "Zapisz",
      "saving": "Zapisywanie…",
      "saved": "Zapisano"
  },

  studio: {
    exportTitle: 'Eksportuj',
    exportHint: 'Wyeksportuj ten element studia',
    exportFormatPdf: 'Dokument PDF',
    exportFormatPptx: 'Prezentacja PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (gotowe do zaimportowania)',
    exportFormatCanva: 'Canva (gotowe do zaimportowania)',
    exportFormatZip: 'Pakiet (ZIP)',
    exportRunning: 'Eksportowanie…',
    exportFailed: 'Eksport nie powiódł się'
  }
})
