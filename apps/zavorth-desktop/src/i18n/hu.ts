import { defineLocale } from './define-locale'

export const hu = defineLocale({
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
  }
})
