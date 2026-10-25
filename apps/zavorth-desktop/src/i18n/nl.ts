import { defineLocale } from './define-locale'

export const nl = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Nieuwe chat",
          "workbench": "Werkbank IDE",
          "skills": "Vaardigheden",
          "messaging": "Berichten",
          "artifacts": "Artefacten",
          "capabilities": "Capaciteiten",
          "cron": "Geplande taken",
          "bots": "Soevereine bots",
          "sessions": "Sessiecyclus"
    }
  },
  workbench: {
      "title": "Werkbank",
      "subtitle": "Geïntegreerde ontwikkelomgeving",
      "openFolder": "Map openen",
      "selectFolder": "Selecteer werkmap",
      "files": "Bestanden",
      "editor": "Bewerker",
      "terminal": "Terminal",
      "save": "Opslaan",
      "saving": "Opslaan…",
      "saved": "Opgeslagen"
  }
})
