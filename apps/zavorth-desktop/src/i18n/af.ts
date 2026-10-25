import { defineLocale } from './define-locale'

export const af = defineLocale({
  sidebar: {
    nav: {
          "new-session": "Nuwe klets",
          "workbench": "Werkbank IDE",
          "skills": "Vaardighede",
          "messaging": "Boodskappe",
          "artifacts": "Artefakte",
          "capabilities": "Kapasiteite",
          "cron": "Geaikte take",
          "bots": "Soewereine bots",
          "sessions": "Sessielewensiklus"
    }
  },
  workbench: {
      "title": "Werkbank",
      "subtitle": "Geïntegreerde ontwikkelingsomgewing",
      "openFolder": "Maak vouer oop",
      "selectFolder": "Kies werkvouer",
      "files": "Lêers",
      "editor": "Redigeerder",
      "terminal": "Terminaal",
      "save": "Stoor",
      "saving": "Stoor tans…",
      "saved": "Gestoor"
  },

  studio: {
    exportTitle: 'Eksporteer',
    exportHint: 'Eksporteer hierdie studio-item',
    exportFormatPdf: 'PDF-dokument',
    exportFormatPptx: 'PowerPoint-aanbieding',
    exportFormatGoogleSlides: 'Google Slides (gereed om te invoer)',
    exportFormatCanva: 'Canva (gereed om te invoer)',
    exportFormatZip: 'Bundel (ZIP)',
    exportRunning: 'Besig met uitvoer…',
    exportFailed: 'Uitvoer het gefaal'
  }
})
