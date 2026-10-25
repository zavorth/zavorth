import { defineLocale } from './define-locale'

export const he = defineLocale({
  sidebar: {
    nav: {
          "new-session": "שיחה חדשה",
          "workbench": "שולחן עבודה IDE",
          "skills": "מיומנויות",
          "messaging": "הודעות",
          "artifacts": "תוצרים",
          "capabilities": "יכולות",
          "cron": "משימות מתוזמנות",
          "bots": "בוטים ריבוניים",
          "sessions": "מחזור חיי הפעלה"
    }
  },
  workbench: {
      "title": "שולחן עבודה",
      "subtitle": "סביבת פיתוח משולבת",
      "openFolder": "פתח תיקייה",
      "selectFolder": "בחר תיקיית עבודה",
      "files": "קבצים",
      "editor": "עורך",
      "terminal": "מסוף",
      "save": "שמור",
      "saving": "שומר…",
      "saved": "נשמר"
  },

  studio: {
    exportTitle: 'ייצוא',
    exportHint: 'ייצא את פריט הסטודיו הזה',
    exportFormatPdf: 'מסמך PDF',
    exportFormatPptx: 'מצגת PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (מוכן לייבוא)',
    exportFormatCanva: 'Canva (מוכן לייבוא)',
    exportFormatZip: 'חבילה (ZIP)',
    exportRunning: 'מייצא…',
    exportFailed: 'הייצוא נכשל'
  }
})
