import { defineLocale } from './define-locale'

export const da = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Ny samtale",
          "workbench": "Arbejdsbænk IDE",
          "skills": "Færdigheder",
          "messaging": "Beskeder",
          "artifacts": "Artefakter",
          "capabilities": "Kapaciteter",
          "cron": "Planlagte opgaver",
          "bots": "Suveræne botter",
          "sessions": "Sessionslivscyklus"
    }
  },
  workbench: {
      "title": "Arbejdsbænk",
      "subtitle": "Integreret udviklingsmiljø",
      "openFolder": "Åbn mappe",
      "selectFolder": "Vælg arbejdsmappe",
      "files": "Filer",
      "editor": "Redaktør",
      "terminal": "Terminal",
      "save": "Gem",
      "saving": "Gemmer…",
      "saved": "Gemt"
  }
})
