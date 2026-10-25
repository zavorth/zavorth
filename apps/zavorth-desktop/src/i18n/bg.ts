import { defineLocale } from './define-locale'

export const bg = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Нов чат",
          "workbench": "Работна маса IDE",
          "skills": "Умения",
          "messaging": "Съобщения",
          "artifacts": "Артефакти",
          "capabilities": "Възможности",
          "cron": "Планирани задачи",
          "bots": "Суверенни ботове",
          "sessions": "Жизнен цикъл на сесиите"
    }
  },
  workbench: {
      "title": "Работна маса",
      "subtitle": "Интегрирана среда за разработка",
      "openFolder": "Отвори папка",
      "selectFolder": "Избери работна папка",
      "files": "Файлове",
      "editor": "Редактор",
      "terminal": "Терминал",
      "save": "Запази",
      "saving": "Запазване…",
      "saved": "Запазено"
  }
})
