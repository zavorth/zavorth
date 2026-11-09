import { defineLocale } from './define-locale'

export const phi = defineLocale({
  common: {
    connecting: 'Kumokonekta'
  },
  boot: {
    ready: 'Handa',
    steps: {
      startingZavorthDesktop: 'Sinisimulan ang Zavorth Desktop.',
      startingDesktopConnection: 'Sinisimulan ang koneksyon sa desktop',
      connectingGateway: 'Kumokonekta sa gateway',
      loadingSettings: 'Niloload ang mga setting ng Zavorth',
      loadingSessions: 'Niloload ang kamakailang mga session'
    }
  },
  connectors: {
    title: 'Iugnay ang iyong mga app',
    connect: 'Iugnay',
    connected: 'Nakaugnay',
    notConnected: 'Hindi nakaugnay',
    connectErrorFor: app => `Hindi masimulan ang awtorisasyon para sa ${app}.`,
    tokenPrompt: 'Token ng pag-access'
  },
  sidebar: {
    nav: {
          "new-session": "Bagong Chat",
          "workbench": "Mesa ng Trabaho IDE",
          "skills": "Mga Kasanayan",
          "messaging": "Pagmemensahe",
          "artifacts": "Mga Artepakto",
          "capabilities": "Mga Kakayahan",
          "cron": "Naka-iskedyul na Gawain",
          "bots": "Mga Sovereign Bot",
          "sessions": "Siklo ng Buhay ng Sesyon"
    }
  },
  workbench: {
      "title": "Mesa ng Trabaho",
      "subtitle": "Pinagsamang Kapaligiran sa Pag-unlad",
      "openFolder": "Buksan ang Folder",
      "selectFolder": "Piliin ang Folder ng Trabaho",
      "files": "Mga File",
      "editor": "Editor",
      "terminal": "Terminal",
      "save": "I-save",
      "saving": "Nagse-save…",
      "saved": "Nai-save"
  },

  studio: {
    exportTitle: 'I-export',
    exportHint: 'I-export ang studio item na ito',
    exportFormatPdf: 'PDF na dokumento',
    exportFormatPptx: 'PowerPoint na presentasyon',
    exportFormatGoogleSlides: 'Google Slides (handa nang i-import)',
    exportFormatCanva: 'Canva (handa nang i-import)',
    exportFormatZip: 'Bundle (ZIP)',
    exportRunning: 'Nag-e-export…',
    exportFailed: 'Nabigo ang pag-export'
  }
})
