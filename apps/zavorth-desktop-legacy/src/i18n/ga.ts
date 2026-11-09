import { defineLocale } from './define-locale'

export const ga = defineLocale({
  common: {
    connecting: 'Ag ceangal'
  },
  boot: {
    ready: 'Réidh',
    steps: {
      startingZavorthDesktop: 'Ag tosú Zavorth Desktop.',
      startingDesktopConnection: 'Ag tosú nasc deisce',
      connectingGateway: 'Ag ceangal leis an ngeata',
      loadingSettings: 'Socruithe Zavorth á lódáil',
      loadingSessions: 'Seisiúin le déanaí á lódáil'
    }
  },
  connectors: {
    title: 'Ceangail d’aipeanna',
    connect: 'Ceangail',
    connected: 'Ceangailte',
    notConnected: 'Gan cheangal',
    connectErrorFor: app => `Níorbh fhéidir údarú a thosú do ${app}.`,
    tokenPrompt: 'Comhartha rochtana'
  },
  sidebar: {
    nav: {
          "new-session": "Comhrá Nua",
          "workbench": "Binse Oibre IDE",
          "skills": "Scileanna",
          "messaging": "Teachtaireachtaí",
          "artifacts": "Déantúsáin",
          "capabilities": "Cumais",
          "cron": "Tascanna Sceidealta",
          "bots": "Botaí Ceannasacha",
          "sessions": "Saolré Seisiúin"
    }
  },
  workbench: {
      "title": "Binse Oibre",
      "subtitle": "Timpeallacht Forbartha Comhtháite",
      "openFolder": "Oscail Fillteán",
      "selectFolder": "Roghnaigh Fillteán Oibre",
      "files": "Comhaid",
      "editor": "Eagarthóir",
      "terminal": "Teirminéal",
      "save": "Sábháil",
      "saving": "Ag sábháil…",
      "saved": "Sábháilte"
  },

  studio: {
    exportTitle: 'Easpórtáil',
    exportHint: 'Easpórtáil an mhír stiúideo seo',
    exportFormatPdf: 'Cáipéis PDF',
    exportFormatPptx: 'Léiriú PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (réidh le hiompórtáil)',
    exportFormatCanva: 'Canva (réidh le hiompórtáil)',
    exportFormatZip: 'Beart (ZIP)',
    exportRunning: 'Ag easpórtáil…',
    exportFailed: 'Theip ar an easpórtáil'
  }
})
