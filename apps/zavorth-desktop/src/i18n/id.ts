import { defineLocale } from './define-locale'

export const id = defineLocale({
  common: {
    connecting: 'Menghubungkan'
  },
  boot: {
    ready: 'Siap',
    steps: {
      startingZavorthDesktop: 'Memulai Zavorth Desktop.',
      startingDesktopConnection: 'Memulai koneksi desktop',
      connectingGateway: 'Menghubungkan ke gateway',
      loadingSettings: 'Memuat pengaturan Zavorth',
      loadingSessions: 'Memuat sesi terkini'
    }
  },
  connectors: {
    title: 'Hubungkan aplikasi Anda',
    connect: 'Hubungkan',
    connected: 'Terhubung',
    notConnected: 'Belum terhubung',
    connectErrorFor: app => `Tidak dapat memulai otorisasi untuk ${app}.`,
    tokenPrompt: 'Token akses'
  },
  sidebar: {
    nav: {
          "new-session": "Obrolan Baru",
          "workbench": "Meja Kerja IDE",
          "skills": "Keterampilan",
          "messaging": "Pesan",
          "artifacts": "Artefak",
          "capabilities": "Kemampuan",
          "cron": "Tugas Terjadwal",
          "bots": "Bot Berdaulat",
          "sessions": "Siklus Hidup Sesi"
    }
  },
  workbench: {
      "title": "Meja Kerja",
      "subtitle": "Lingkungan Pengembangan Terpadu",
      "openFolder": "Buka Folder",
      "selectFolder": "Pilih Folder Kerja",
      "files": "Berkas",
      "editor": "Editor",
      "terminal": "Terminal",
      "save": "Simpan",
      "saving": "Menyimpan…",
      "saved": "Tersimpan"
  },

  studio: {
    exportTitle: 'Ekspor',
    exportHint: 'Ekspor item studio ini',
    exportFormatPdf: 'Dokumen PDF',
    exportFormatPptx: 'Presentasi PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (siap diimpor)',
    exportFormatCanva: 'Canva (siap diimpor)',
    exportFormatZip: 'Bundel (ZIP)',
    exportRunning: 'Mengekspor…',
    exportFailed: 'Ekspor gagal'
  }
})
