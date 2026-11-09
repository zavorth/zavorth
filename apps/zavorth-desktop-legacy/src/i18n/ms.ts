import { defineLocale } from './define-locale'

export const ms = defineLocale({
  common: {
    connecting: 'Menyambung'
  },
  boot: {
    ready: 'Sedia',
    steps: {
      startingZavorthDesktop: 'Memulakan Zavorth Desktop.',
      startingDesktopConnection: 'Memulakan sambungan desktop',
      connectingGateway: 'Menyambung ke gerbang',
      loadingSettings: 'Memuatkan tetapan Zavorth',
      loadingSessions: 'Memuatkan sesi terkini'
    }
  },
  connectors: {
    title: 'Sambungkan aplikasi anda',
    connect: 'Sambung',
    connected: 'Disambungkan',
    notConnected: 'Tidak disambungkan',
    connectErrorFor: app => `Tidak dapat memulakan kebenaran untuk ${app}.`,
    tokenPrompt: 'Token akses'
  },
  sidebar: {
    nav: {
          "new-session": "Sembang Baharu",
          "workbench": "Meja Kerja IDE",
          "skills": "Kemahiran",
          "messaging": "Mesej",
          "artifacts": "Artifak",
          "capabilities": "Keupayaan",
          "cron": "Tugas Berjadual",
          "bots": "Bot Berdaulat",
          "sessions": "Kitaran Hayat Sesi"
    }
  },
  workbench: {
      "title": "Meja Kerja",
      "subtitle": "Persekitaran Pembangunan Bersepadu",
      "openFolder": "Buka Folder",
      "selectFolder": "Pilih Folder Kerja",
      "files": "Fail",
      "editor": "Editor",
      "terminal": "Terminal",
      "save": "Simpan",
      "saving": "Menyimpan…",
      "saved": "Disimpan"
  },

  studio: {
    exportTitle: 'Eksport',
    exportHint: 'Eksport item studio ini',
    exportFormatPdf: 'Dokumen PDF',
    exportFormatPptx: 'Persembahan PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (sedia untuk import)',
    exportFormatCanva: 'Canva (sedia untuk import)',
    exportFormatZip: 'Bungkusan (ZIP)',
    exportRunning: 'Sedang mengeksport…',
    exportFailed: 'Eksport gagal'
  }
})
