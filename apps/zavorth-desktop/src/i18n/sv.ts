import { defineLocale } from './define-locale'

export const sv = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Ny chatt",
          "workbench": "Arbetsbänk IDE",
          "skills": "Färdigheter",
          "messaging": "Meddelanden",
          "artifacts": "Artefakter",
          "capabilities": "Kapaciteter",
          "cron": "Schemalagda uppgifter",
          "bots": "Suveräna botar",
          "sessions": "Sessionslivscykel"
    }
  },
  workbench: {
      "title": "Arbetsbänk",
      "subtitle": "Integrerad utvecklingsmiljö",
      "openFolder": "Öppna mapp",
      "selectFolder": "Välj arbetsmapp",
      "files": "Filer",
      "editor": "Redigerare",
      "terminal": "Terminal",
      "save": "Spara",
      "saving": "Sparar…",
      "saved": "Sparad"
  }
})
