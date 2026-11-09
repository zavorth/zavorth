import { defineLocale } from './define-locale'

export const bn = defineLocale({
  common: {
    connecting: 'সংযুক্ত হচ্ছে'
  },
  boot: {
    ready: 'প্রস্তুত',
    steps: {
      startingZavorthDesktop: 'Zavorth Desktop শুরু হচ্ছে।',
      startingDesktopConnection: 'সংযোগ শুরু হচ্ছে',
      connectingGateway: 'গেটওয়ের সাথে সংযুক্ত হচ্ছে',
      loadingSettings: 'Zavorth সেটিংস লোড হচ্ছে',
      loadingSessions: 'সাম্প্রতিক সেশন লোড হচ্ছে'
    }
  },
  connectors: {
    title: 'আপনার অ্যাপ সংযুক্ত করুন',
    connect: 'সংযুক্ত করুন',
    connected: 'সংযুক্ত',
    notConnected: 'সংযুক্ত নয়',
    connectErrorFor: app => `${app}-এর জন্য অনুমোদন শুরু করা যায়নি।`,
    tokenPrompt: 'অ্যাক্সেস টোকেন'
  },
  sidebar: {
    nav: {
          "new-session": "নতুন চ্যাট",
          "workbench": "ওয়ার্কবেঞ্চ IDE",
          "skills": "দক্ষতা",
          "messaging": "বার্তা",
          "artifacts": "শিল্পকর্ম",
          "capabilities": "সক্ষমতা",
          "cron": "নির্ধারিত কাজ",
          "bots": "সার্বভৌম বট",
          "sessions": "সেশন জীবনচক্র"
    }
  },
  workbench: {
      "title": "ওয়ার্কবেঞ্চ",
      "subtitle": "সমন্বিত উন্নয়ন পরিবেশ",
      "openFolder": "ফোল্ডার খুলুন",
      "selectFolder": "কাজের ফোল্ডার নির্বাচন করুন",
      "files": "ফাইল",
      "editor": "সম্পাদক",
      "terminal": "টার্মিনাল",
      "save": "সংরক্ষণ",
      "saving": "সংরক্ষণ করা হচ্ছে…",
      "saved": "সংরক্ষিত"
  },

  studio: {
    exportTitle: 'এক্সপোর্ট',
    exportHint: 'এই স্টুডিও আইটেমটি এক্সপোর্ট করুন',
    exportFormatPdf: 'PDF ডকুমেন্ট',
    exportFormatPptx: 'PowerPoint উপস্থাপনা',
    exportFormatGoogleSlides: 'Google Slides (ইমপোর্টের জন্য প্রস্তুত)',
    exportFormatCanva: 'Canva (ইমপোর্টের জন্য প্রস্তুত)',
    exportFormatZip: 'বান্ডেল (ZIP)',
    exportRunning: 'এক্সপোর্ট চলছে…',
    exportFailed: 'এক্সপোর্ট ব্যর্থ হয়েছে'
  }
})
