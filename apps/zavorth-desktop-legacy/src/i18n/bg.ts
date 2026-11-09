import { defineLocale } from './define-locale'

export const bg = defineLocale({
  common: {
    connecting: 'Свързване'
  },
  boot: {
    ready: 'Готово',
    steps: {
      startingZavorthDesktop: 'Стартиране на Zavorth Desktop.',
      startingDesktopConnection: 'Стартиране на връзка',
      connectingGateway: 'Свързване с шлюза',
      loadingSettings: 'Зареждане на настройките на Zavorth',
      loadingSessions: 'Зареждане на скорошни сесии'
    }
  },
  connectors: {
    title: 'Свържете вашите приложения',
    connect: 'Свързване',
    connected: 'Свързано',
    notConnected: 'Не е свързано',
    connectErrorFor: app => `Не успя да стартира упълномощаване за ${app}.`,
    tokenPrompt: 'Код за достъп'
  },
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
  },

  studio: {
    exportTitle: 'Експортиране',
    exportHint: 'Експортирай този елемент от студиото',
    exportFormatPdf: 'PDF документ',
    exportFormatPptx: 'Презентация PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (готов за импортиране)',
    exportFormatCanva: 'Canva (готов за импортиране)',
    exportFormatZip: 'Пакет (ZIP)',
    exportRunning: 'Експортиране…',
    exportFailed: 'Експортирането се провали'
  }
})
