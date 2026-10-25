import { defineLocale } from './define-locale'

export const cs = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Nový chat",
          "workbench": "Pracovní stůl IDE",
          "skills": "Dovednosti",
          "messaging": "Zprávy",
          "artifacts": "Artefakty",
          "capabilities": "Možnosti",
          "cron": "Naplánované úlohy",
          "bots": "Suverénní boti",
          "sessions": "Životní cyklus relace"
    }
  },
  workbench: {
      "title": "Pracovní stůl",
      "subtitle": "Integrované vývojové prostředí",
      "openFolder": "Otevřít složku",
      "selectFolder": "Vybrat pracovní složku",
      "files": "Soubory",
      "editor": "Editor",
      "terminal": "Terminál",
      "save": "Uložit",
      "saving": "Ukládání…",
      "saved": "Uloženo"
  }
})
