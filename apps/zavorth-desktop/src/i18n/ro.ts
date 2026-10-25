import { defineLocale } from './define-locale'

export const ro = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Conversație nouă",
          "workbench": "Banc de lucru IDE",
          "skills": "Abilități",
          "messaging": "Mesagerie",
          "artifacts": "Artefacte",
          "capabilities": "Capacități",
          "cron": "Sarcini programate",
          "bots": "Boți suverani",
          "sessions": "Ciclul de viață al sesiunii"
    }
  },
  workbench: {
      "title": "Banc de lucru",
      "subtitle": "Mediu de dezvoltare integrat",
      "openFolder": "Deschide folderul",
      "selectFolder": "Selectează folderul de lucru",
      "files": "Fișiere",
      "editor": "Editor",
      "terminal": "Terminal",
      "save": "Salvează",
      "saving": "Salvare…",
      "saved": "Salvat"
  }
})
