import { defineLocale } from './define-locale'

export const th = defineLocale({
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
  }
})
