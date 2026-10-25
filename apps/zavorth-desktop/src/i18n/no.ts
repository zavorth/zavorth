import { defineLocale } from './define-locale'

export const no = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Ny samtale",
          "workbench": "Arbeidsbenk IDE",
          "skills": "Ferdigheter",
          "messaging": "Meldinger",
          "artifacts": "Gjenstander",
          "capabilities": "Kapaciteter",
          "cron": "Planlagte oppgaver",
          "bots": "Suverene boter",
          "sessions": "Sesjonslivssyklus"
    }
  },
  workbench: {
      "title": "Arbeidsbenk",
      "subtitle": "Integrert utviklingsmiljø",
      "openFolder": "Åpne mappe",
      "selectFolder": "Velg arbeidsmappe",
      "files": "Filer",
      "editor": "Redaktør",
      "terminal": "Terminal",
      "save": "Lagre",
      "saving": "Lagrer…",
      "saved": "Lagret"
  }
})
