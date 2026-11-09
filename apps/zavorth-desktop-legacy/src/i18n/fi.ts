import { defineLocale } from './define-locale'

export const fi = defineLocale({
  common: {
    connecting: 'Yhdistetään'
  },
  boot: {
    ready: 'Valmis',
    steps: {
      startingZavorthDesktop: 'Käynnistetään Zavorth Desktop.',
      startingDesktopConnection: 'Käynnistetään työpöytäyhteys',
      connectingGateway: 'Yhdistetään yhdyskäytävään',
      loadingSettings: 'Ladataan Zavorth-asetuksia',
      loadingSessions: 'Ladataan viimeisimpiä istuntoja'
    }
  },
  connectors: {
    title: 'Yhdistä sovelluksesi',
    connect: 'Yhdistä',
    connected: 'Yhdistetty',
    notConnected: 'Ei yhdistetty',
    connectErrorFor: app => `Käyttöoikeuden käynnistäminen kohteelle ${app} epäonnistui.`,
    tokenPrompt: 'Pääsytunnus'
  },
  sidebar: {
    nav: {
          "new-session": "Uusi keskustelu",
          "workbench": "Työpöytä IDE",
          "skills": "Taidot",
          "messaging": "Viestit",
          "artifacts": "Artefaktit",
          "capabilities": "Kapasiteetit",
          "cron": "Ajastetut tehtävät",
          "bots": "Suvereenit botit",
          "sessions": "Istunnon elinkaari"
    }
  },
  workbench: {
      "title": "Työpöytä",
      "subtitle": "Integroitu kehitysympäristö",
      "openFolder": "Avaa kansio",
      "selectFolder": "Valitse työkansio",
      "files": "Tiedostot",
      "editor": "Muokkain",
      "terminal": "Pääte",
      "save": "Tallenna",
      "saving": "Tallennetaan…",
      "saved": "Tallennettu"
  },

  studio: {
    exportTitle: 'Vie',
    exportHint: 'Vie tämä studio-kohta',
    exportFormatPdf: 'PDF-asiakirja',
    exportFormatPptx: 'PowerPoint-esitys',
    exportFormatGoogleSlides: 'Google Slides (valmis tuotavaksi)',
    exportFormatCanva: 'Canva (valmis tuotavaksi)',
    exportFormatZip: 'Nippu (ZIP)',
    exportRunning: 'Viedään…',
    exportFailed: 'Vienti epäonnistui'
  }
})
