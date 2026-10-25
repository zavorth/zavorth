import { defineLocale } from './define-locale'

export const th = defineLocale({
  connectors: {
    title: 'เชื่อมต่อแอปของคุณ',
    connect: 'เชื่อมต่อ',
    connected: 'เชื่อมต่อแล้ว',
    notConnected: 'ยังไม่เชื่อมต่อ',
    connectErrorFor: app => `เริ่มการให้สิทธิ์สำหรับ ${app} ไม่สำเร็จ`,
    tokenPrompt: 'โทเคนการเข้าถึง'
  },
  sidebar: {
    nav: {
          "new-session": "การสนทนาใหม่",
          "workbench": "โต๊ะทำงาน IDE",
          "skills": "ทักษะ",
          "messaging": "ข้อความ",
          "artifacts": "อาร์ติแฟกต์",
          "capabilities": "ความสามารถ",
          "cron": "งานตามกำหนดการ",
          "bots": "บอทอธิปไตย",
          "sessions": "วงจรชีวิตของเซสชัน"
    }
  },
  workbench: {
      "title": "โต๊ะทำงาน",
      "subtitle": "สภาพแวดล้อมการพัฒนาแบบรวม",
      "openFolder": "เปิดโฟลเดอร์",
      "selectFolder": "เลือกโฟลเดอร์ทำงาน",
      "files": "ไฟล์",
      "editor": "ตัวแก้ไข",
      "terminal": "เทอร์มินัล",
      "save": "บันทึก",
      "saving": "กำลังบันทึก…",
      "saved": "บันทึกแล้ว"
  },

  studio: {
    exportTitle: 'ส่งออก',
    exportHint: 'ส่งออกรายการสตูดิโอนี้',
    exportFormatPdf: 'เอกสาร PDF',
    exportFormatPptx: 'งานนำเสนอ PowerPoint',
    exportFormatGoogleSlides: 'Google Slides (พร้อมนำเข้า)',
    exportFormatCanva: 'Canva (พร้อมนำเข้า)',
    exportFormatZip: 'แพ็กเกจ (ZIP)',
    exportRunning: 'กำลังส่งออก…',
    exportFailed: 'การส่งออกล้มเหลว'
  }
})
