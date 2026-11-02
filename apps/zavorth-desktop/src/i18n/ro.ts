import { defineLocale } from './define-locale'

export const ro = defineLocale({
  common: {
    connecting: 'Conectare'
  },
  boot: {
    ready: 'Gata',
    steps: {
      startingZavorthDesktop: 'Se pornește Zavorth Desktop.',
      startingDesktopConnection: 'Pornire conexiune desktop',
      connectingGateway: 'Conectare la gateway',
      loadingSettings: 'Se încarcă setările Zavorth',
      loadingSessions: 'Se încarcă sesiunile recente'
    }
  },
  connectors: {
    title: 'Conectează-ți aplicațiile',
    connect: 'Conectează',
    connected: 'Conectat',
    notConnected: 'Neconectat',
    connectErrorFor: app => `Nu s-a putut porni autorizarea pentru ${app}.`,
    tokenPrompt: 'Jeton de acces'
  },
  sidebar: {
    nav: {
          "new-session": "Conversație nouă",
          "workbench": "Banc de lucru IDE",
          "skills": "Abilități",
          "messaging": "Mesagerie",
          "artifacts": "Artefacte",
          "capabilities": "Capacități",
          "cron": "Sarcini programate",
          "bots": "Boți suverani",
          "sessions": "Ciclul de viață al sesiunii"
    }
  },
  workbench: {
      "title": "Banc de lucru",
      "subtitle": "Mediu de dezvoltare integrat",
      "openFolder": "Deschide folderul",
      "selectFolder": "Selectează folderul de lucru",
      "files": "Fișiere",
      "editor": "Editor",
      "terminal": "Terminal",
      "save": "Salvează",
      "saving": "Salvare…",
      "saved": "Salvat"
  },

  studio: {
    exportTitle: 'Exportă',
    exportHint: 'Exportă acest element de studio',
    exportFormatPdf: 'Document PDF',
    exportFormatPptx: 'Prezentare PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (gata de import)',
    exportFormatCanva: 'Canva (gata de import)',
    exportFormatZip: 'Pachet (ZIP)',
    exportRunning: 'Se exportă…',
    exportFailed: 'Exportul a eșuat'
  }
})
