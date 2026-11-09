import { defineLocale } from './define-locale'

export const he = defineLocale({
  common: {
    connecting: 'מתחבר'
  },
  boot: {
    ready: 'מוכן',
    steps: {
      startingZavorthDesktop: 'מפעיל את Zavorth Desktop...',
      startingDesktopConnection: 'מתחיל חיבור שולחן עבודה',
      connectingGateway: 'מתחבר לשער',
      loadingSettings: 'טוען הגדרות Zavorth',
      loadingSessions: 'טוען הפעלות אחרונות'
    }
  },
  connectors: {
    title: 'חבר את האפליקציות שלך',
    connect: 'חבר',
    connected: 'מחובר',
    notConnected: 'לא מחובר',
    connectErrorFor: app => `לא ניתן היה להתחיל הרשאה עבור ${app}.`,
    tokenPrompt: 'אסימון גישה'
  },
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
