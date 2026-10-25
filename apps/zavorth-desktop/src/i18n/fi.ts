import { defineLocale } from './define-locale'

export const fi = defineLocale({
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
  }
})
