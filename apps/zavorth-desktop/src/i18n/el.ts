import { defineLocale } from './define-locale'

export const el = defineLocale({
  common: {
    connecting: 'Σύνδεση'
  },
  boot: {
    ready: 'Έτοιμο',
    steps: {
      startingZavorthDesktop: 'Εκκίνηση του Zavorth Desktop.',
      startingDesktopConnection: 'Έναρξη σύνδεσης επιφάνειας εργασίας',
      connectingGateway: 'Σύνδεση στην πύλη',
      loadingSettings: 'Φόρτωση ρυθμίσεων Zavorth',
      loadingSessions: 'Φόρτωση πρόσφατων συνεδριών'
    }
  },
  connectors: {
    title: 'Συνδέστε τις εφαρμογές σας',
    connect: 'Σύνδεση',
    connected: 'Συνδεδεμένο',
    notConnected: 'Μη συνδεδεμένο',
    connectErrorFor: app => `Δεν ήταν δυνατή η εκκίνηση εξουσιοδότησης για ${app}.`,
    tokenPrompt: 'Token πρόσβασης'
  },
  sidebar: {
    nav: {
          "new-session": "Νέα συνομιλία",
          "workbench": "Πάγκος εργασίας IDE",
          "skills": "Δεξιότητες",
          "messaging": "Μηνύματα",
          "artifacts": "Τεχνουργήματα",
          "capabilities": "Δυνατότητες",
          "cron": "Προγραμματισμένες εργασίες",
          "bots": "Κυρίαρχα μποτ",
          "sessions": "Κύκλος ζωής συνεδριών"
    }
  },
  workbench: {
      "title": "Πάγκος εργασίας",
      "subtitle": "Ολοκληρωμένο περιβάλλον ανάπτυξης",
      "openFolder": "Άνοιγμα φακέλου",
      "selectFolder": "Επιλογή φακέλου εργασίας",
      "files": "Αρχεία",
      "editor": "Επεξεργαστής",
      "terminal": "Τερματικό",
      "save": "Αποθήκευση",
      "saving": "Αποθήκευση…",
      "saved": "Αποθηκεύτηκε"
  },

  studio: {
    exportTitle: 'Εξαγωγή',
    exportHint: 'Εξαγωγή αυτού του στοιχείου στούντιο',
    exportFormatPdf: 'Έγγραφο PDF',
    exportFormatPptx: 'Παρουσίαση PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (έτοιμο για εισαγωγή)',
    exportFormatCanva: 'Canva (έτοιμο για εισαγωγή)',
    exportFormatZip: 'Πακέτο (ZIP)',
    exportRunning: 'Εξαγωγή σε εξέλιξη…',
    exportFailed: 'Η εξαγωγή απέτυχε'
  }
})
