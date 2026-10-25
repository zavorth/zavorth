import { defineLocale } from './define-locale'

export const hi = defineLocale({
  sidebar: {
    nav: {
          "new-session": "नया चैट",
          "workbench": "कार्यक्षेत्र IDE",
          "skills": "कौशल",
          "messaging": "संदेश",
          "artifacts": "आर्टिफ़ैक्ट्स",
          "capabilities": "क्षमताएं",
          "cron": "निर्धारित कार्य",
          "bots": "संप्रभु बॉट्स",
          "sessions": "सत्र जीवनचक्र"
    }
  },
  workbench: {
      "title": "कार्यक्षेत्र",
      "subtitle": "एकीकृत विकास परिवेश",
      "openFolder": "फ़ोल्डर खोलें",
      "selectFolder": "कार्य फ़ोल्डर चुनें",
      "files": "फ़ाइलें",
      "editor": "संपादक",
      "terminal": "टर्मिनल",
      "save": "सहेजें",
      "saving": "सहेजा जा रहा है…",
      "saved": "सहेजा गया"
  },

  studio: {
    exportTitle: 'निर्यात',
    exportHint: 'इस स्टूडियो आइटम को निर्यात करें',
    exportFormatPdf: 'PDF दस्तावेज़',
    exportFormatPptx: 'PowerPoint प्रेजेंटेशन',
    exportFormatGoogleSlides: 'Google Slides (इंपोर्ट के लिए तैयार)',
    exportFormatCanva: 'Canva (इंपोर्ट के लिए तैयार)',
    exportFormatZip: 'बंडल (ZIP)',
    exportRunning: 'निर्यात हो रहा है…',
    exportFailed: 'निर्यात विफल रहा'
  }
})
