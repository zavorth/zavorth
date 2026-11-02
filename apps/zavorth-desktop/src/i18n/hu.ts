import { defineLocale } from './define-locale'

export const hu = defineLocale({
  common: {
    connecting: 'Csatlakozás'
  },
  boot: {
    ready: 'Kész',
    steps: {
      startingZavorthDesktop: 'A Zavorth Desktop indítása.',
      startingDesktopConnection: 'Asztali kapcsolat indítása',
      connectingGateway: 'Csatlakozás az átjáróhoz',
      loadingSettings: 'Zavorth beállítások betöltése',
      loadingSessions: 'Legutóbbi munkamenetek betöltése'
    }
  },
  connectors: {
    title: 'Csatlakoztasd az alkalmazásaidat',
    connect: 'Csatlakozás',
    connected: 'Csatlakoztatva',
    notConnected: 'Nincs csatlakoztatva',
    connectErrorFor: app => `Nem sikerült elindítani az engedélyezést ehhez: ${app}.`,
    tokenPrompt: 'Hozzáférési token'
  },
  sidebar: {
    nav: {
          "new-session": "Új csevegés",
          "workbench": "Munkaasztal IDE",
          "skills": "Képességek",
          "messaging": "Üzenetek",
          "artifacts": "Műtárgyak",
          "capabilities": "Kapacitások",
          "cron": "Ütemezett feladatok",
          "bots": "Szuverén botok",
          "sessions": "Munkamenet életciklus"
    }
  },
  workbench: {
      "title": "Munkaasztal",
      "subtitle": "Integrált fejlesztői környezet",
      "openFolder": "Mappa megnyitása",
      "selectFolder": "Munkamappa kiválasztása",
      "files": "Fájlok",
      "editor": "Szerkesztő",
      "terminal": "Terminál",
      "save": "Mentés",
      "saving": "Mentés…",
      "saved": "Mentve"
  },

  studio: {
    exportTitle: 'Exportálás',
    exportHint: 'Studio-elem exportálása',
    exportFormatPdf: 'PDF-dokumentum',
    exportFormatPptx: 'PowerPoint-prezentáció',
    exportFormatGoogleSlides: 'Google Slides (importálásra kész)',
    exportFormatCanva: 'Canva (importálásra kész)',
    exportFormatZip: 'Csomag (ZIP)',
    exportRunning: 'Exportálás folyamatban…',
    exportFailed: 'Az exportálás sikertelen'
  }
})
