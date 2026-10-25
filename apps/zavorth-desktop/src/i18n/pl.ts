import { defineLocale } from './define-locale'

export const pl = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Nowy czat",
          "workbench": "Warsztat IDE",
          "skills": "Umiejętności",
          "messaging": "Wiadomości",
          "artifacts": "Artefakty",
          "capabilities": "Możliwości",
          "cron": "Zaplanowane zadania",
          "bots": "Suwerenne boty",
          "sessions": "Cykl życia sesji"
    }
  },
  workbench: {
      "title": "Warsztat",
      "subtitle": "Zintegrowane środowisko programistyczne",
      "openFolder": "Otwórz folder",
      "selectFolder": "Wybierz folder roboczy",
      "files": "Pliki",
      "editor": "Edytor",
      "terminal": "Terminal",
      "save": "Zapisz",
      "saving": "Zapisywanie…",
      "saved": "Zapisano"
  }
})
