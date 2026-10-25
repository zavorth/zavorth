import { defineLocale } from './define-locale'

export const cs = defineLocale({
  connectors: {
    title: 'Připojte své aplikace',
    connect: 'Připojit',
    connected: 'Připojeno',
    notConnected: 'Nepřipojeno',
    connectErrorFor: app => `Nepodařilo se spustit autorizaci pro ${app}.`,
    tokenPrompt: 'Přístupový token'
  },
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
  },

  studio: {
    exportTitle: 'Exportovat',
    exportHint: 'Exportovat tuto položku studia',
    exportFormatPdf: 'PDF dokument',
    exportFormatPptx: 'Prezentace PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (připraveno k importu)',
    exportFormatCanva: 'Canva (připraveno k importu)',
    exportFormatZip: 'Balíček (ZIP)',
    exportRunning: 'Exportuji…',
    exportFailed: 'Export se nezdařil'
  }
})
