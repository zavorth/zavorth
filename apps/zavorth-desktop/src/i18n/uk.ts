import { defineLocale } from './define-locale'

export const uk = defineLocale({
  common: {
    connecting: 'Підключення'
  },
  boot: {
    ready: 'Готово',
    steps: {
      startingZavorthDesktop: 'Запуск Zavorth Desktop…',
      startingDesktopConnection: 'Початок підключення робочого столу',
      connectingGateway: 'Підключення до шлюзу',
      loadingSettings: 'Завантаження налаштувань Zavorth',
      loadingSessions: 'Завантаження останніх сеансів'
    }
  },
  connectors: {
    title: 'Підключіть свої застосунки',
    connect: 'Підключити',
    connected: 'Підключено',
    notConnected: 'Не підключено',
    connectErrorFor: app => `Не вдалося почати авторизацію для ${app}.`,
    tokenPrompt: 'Токен доступу'
  },
  sidebar: {
    nav: {
          "new-session": "Новий чат",
          "workbench": "Верстат IDE",
          "skills": "Навички",
          "messaging": "Повідомлення",
          "artifacts": "Артефакти",
          "capabilities": "Можливості",
          "cron": "Заплановані завдання",
          "bots": "Суверенні боти",
          "sessions": "Життєвий цикл сесій"
    }
  },
  workbench: {
      "title": "Верстат",
      "subtitle": "Інтегроване середовище розробки",
      "openFolder": "Відкрити папку",
      "selectFolder": "Обрати робочу папку",
      "files": "Файли",
      "editor": "Редактор",
      "terminal": "Термінал",
      "save": "Зберегти",
      "saving": "Збереження…",
      "saved": "Збережено"
  },

  studio: {
    exportTitle: 'Експорт',
    exportHint: 'Експортувати цей елемент студії',
    exportFormatPdf: 'Документ PDF',
    exportFormatPptx: 'Презентація PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (готово до імпорту)',
    exportFormatCanva: 'Canva (готово до імпорту)',
    exportFormatZip: 'Пакет (ZIP)',
    exportRunning: 'Триває експорт…',
    exportFailed: 'Не вдалося виконати експорт'
  }
})
