import { defineLocale } from './define-locale'

export const tr = defineLocale({
  common: {
    connecting: 'Bağlanıyor'
  },
  boot: {
    ready: 'Hazır',
    steps: {
      startingZavorthDesktop: 'Zavorth Desktop başlatılıyor.',
      startingDesktopConnection: 'Masaüstü bağlantısı başlatılıyor',
      connectingGateway: 'Ağ geçidine bağlanıyor',
      loadingSettings: 'Zavorth ayarları yükleniyor',
      loadingSessions: 'Son oturumlar yükleniyor'
    }
  },
  connectors: {
    title: 'Uygulamalarını bağla',
    connect: 'Bağlan',
    connected: 'Bağlandı',
    notConnected: 'Bağlı değil',
    connectErrorFor: app => `${app} için yetkilendirme başlatılamadı.`,
    tokenPrompt: 'Erişim belirteci'
  },
  sidebar: {
    nav: {
          "new-session": "Yeni Sohbet",
          "workbench": "Çalışma Tezgahı",
          "skills": "Yetenekler",
          "messaging": "Mesajlaşma",
          "artifacts": "Yapay Nesneler",
          "capabilities": "Kapasiteler",
          "cron": "Zamanlanmış Görevler",
          "bots": "Egemen Botlar",
          "sessions": "Oturum Döngüsü"
    }
  },
  workbench: {
      "title": "Çalışma Tezgahı",
      "subtitle": "Entegre Geliştirme Ortamı",
      "openFolder": "Klasör Aç",
      "selectFolder": "Çalışma Klasörü Seç",
      "files": "Dosyalar",
      "editor": "Düzenleyici",
      "terminal": "Terminal",
      "save": "Kaydet",
      "saving": "Kaydediliyor…",
      "saved": "Kaydedildi"
  },

  studio: {
    exportTitle: 'Dışa aktar',
    exportHint: 'Bu stüdyo öğesini dışa aktar',
    exportFormatPdf: 'PDF belgesi',
    exportFormatPptx: 'PowerPoint sunumu',
    exportFormatGoogleSlides: 'Google Slides (içe aktarmaya hazır)',
    exportFormatCanva: 'Canva (içe aktarmaya hazır)',
    exportFormatZip: 'Paket (ZIP)',
    exportRunning: 'Dışa aktarılıyor…',
    exportFailed: 'Dışa aktarma başarısız oldu'
  }
})
