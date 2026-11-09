import { defineLocale } from './define-locale'

export const vi = defineLocale({
  common: {
    connecting: 'Đang kết nối'
  },
  boot: {
    ready: 'Sẵn sàng',
    steps: {
      startingZavorthDesktop: 'Đang khởi động Zavorth Desktop.',
      startingDesktopConnection: 'Bắt đầu kết nối máy tính để bàn',
      connectingGateway: 'Đang kết nối với cổng gateway',
      loadingSettings: 'Đang tải cài đặt Zavorth',
      loadingSessions: 'Đang tải các phiên gần đây'
    }
  },
  connectors: {
    title: 'Kết nối các ứng dụng của bạn',
    connect: 'Kết nối',
    connected: 'Đã kết nối',
    notConnected: 'Chưa kết nối',
    connectErrorFor: app => `Không thể bắt đầu cấp quyền cho ${app}.`,
    tokenPrompt: 'Mã truy cập'
  },
  sidebar: {
    nav: {
          "new-session": "Cuộc trò chuyện mới",
          "workbench": "Bàn làm việc IDE",
          "skills": "Kỹ năng",
          "messaging": "Tin nhắn",
          "artifacts": "Cổ vật",
          "capabilities": "Năng lực",
          "cron": "Tác vụ định kỳ",
          "bots": "Bot tự chủ",
          "sessions": "Vòng đời phiên"
    }
  },
  workbench: {
      "title": "Bàn làm việc",
      "subtitle": "Môi trường phát triển tích hợp",
      "openFolder": "Mở thư mục",
      "selectFolder": "Chọn thư mục làm việc",
      "files": "Tệp",
      "editor": "Trình soạn thảo",
      "terminal": "Thiết bị đầu cuối",
      "save": "Lưu",
      "saving": "Đang lưu…",
      "saved": "Đã lưu"
  },

  studio: {
    exportTitle: 'Xuất',
    exportHint: 'Xuất mục studio này',
    exportFormatPdf: 'Tài liệu PDF',
    exportFormatPptx: 'Bản trình bày PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (sẵn sàng để nhập)',
    exportFormatCanva: 'Canva (sẵn sàng để nhập)',
    exportFormatZip: 'Gói (ZIP)',
    exportRunning: 'Đang xuất…',
    exportFailed: 'Xuất không thành công'
  }
})
