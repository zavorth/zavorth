import { defineLocale } from './define-locale'

export const fa = defineLocale({
  common: {
    connecting: 'در حال اتصال'
  },
  boot: {
    ready: 'آماده',
    steps: {
      startingZavorthDesktop: 'در حال راه‌اندازی Zavorth Desktop...',
      startingDesktopConnection: 'شروع اتصال دسکتاپ',
      connectingGateway: 'در حال اتصال به درگاه',
      loadingSettings: 'در حال بارگذاری تنظیمات Zavorth',
      loadingSessions: 'در حال بارگذاری جلسات اخیر'
    }
  },
  connectors: {
    title: 'اپ‌های خود را متصل کنید',
    connect: 'اتصال',
    connected: 'متصل',
    notConnected: 'متصل نیست',
    connectErrorFor: app => `شروع مجوز برای ${app} ممکن نشد.`,
    tokenPrompt: 'توکن دسترسی'
  },
  sidebar: {
    nav: {
          "new-session": "گفتگوی جدید",
          "workbench": "میز کار IDE",
          "skills": "مهارت‌ها",
          "messaging": "پیام‌ها",
          "artifacts": "آرتیفکت‌ها",
          "capabilities": "قابلیت‌ها",
          "cron": "وظایف زمان‌بندی شده",
          "bots": "ربات‌های حاکم",
          "sessions": "چرخه حیات جلسه"
    }
  },
  workbench: {
      "title": "میز کار",
      "subtitle": "محیط توسعه یکپارچه",
      "openFolder": "باز کردن پوشه",
      "selectFolder": "انتخاب پوشه کاری",
      "files": "فایل‌ها",
      "editor": "ویرایشگر",
      "terminal": "ترمینال",
      "save": "ذخیره",
      "saving": "در حال ذخیره…",
      "saved": "ذخیره شد"
  },

  studio: {
    exportTitle: 'صادر کردن',
    exportHint: 'این آیتم استودیو را صادر کنید',
    exportFormatPdf: 'سند PDF',
    exportFormatPptx: 'ارائه PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (آماده برای درون‌ریزی)',
    exportFormatCanva: 'Canva (آماده برای درون‌ریزی)',
    exportFormatZip: 'بسته (ZIP)',
    exportRunning: 'در حال صادر کردن…',
    exportFailed: 'صادر کردن ناموفق بود'
  }
})
