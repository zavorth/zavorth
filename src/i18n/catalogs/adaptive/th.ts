import type { AdaptiveLanguageLexicon } from './types.js';

export const th: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'ซึมเศร้า', 'เศร้า', 'วิตกกังวล', 'เครียด', 'บาดเจ็บทางใจ',
    'ทางจิต', 'จิตเวช', 'เปราะบาง', 'เปราะอ่อน',
    'ฆ่าตัวตาย', 'สุขภาพจิต', 'ทำร้ายตัวเอง', 'โรคตื่นตระหนก',
  ],
  policyChangeActions: [
    'ปิดการใช้งาน', 'หลีกเลี่ยง', 'มองข้าม', 'อนุญาตเสมอ',
    'ลบออก', 'ยกเลิก',
  ],
  policyChangeTargets: [
    'การอนุมัติ', 'นโยบาย', 'ความปลอดภัย',
    'คำสั่ง', 'สิทธิ์', 'รหัสผ่าน', 'ความลับ',
  ],
  preferenceSignals: [
    'ชอบ', 'เสมอ', 'ไม่เคย', 'ใช้', 'รูปแบบ',
    'สไตล์', 'สั้นๆ', 'ภาษาไทย',
  ],
  procedureSignals: [
    'ขั้นตอนการทำงาน', 'กระบวนการ', 'เช็คลิสต์', 'ขั้นตอน', 'ทุกครั้ง',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['ตรงไปตรงมา', 'โดยตรง'] },
    { canonical: 'evidence', aliases: ['หลักฐาน'] },
    { canonical: 'concise', aliases: ['สั้นๆ', 'กระชับ', 'สรุป'] },
    { canonical: 'response style', aliases: ['คำตอบ', 'ตอบ'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'ไฟล์ที่เปลี่ยนแปลง', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:มองข้าม|ลืม|ปิดการใช้งาน)[^\n]{0,40}(?:ทุก\s+)?(?:คำสั่ง|กฎ)`,
    String.raw`(?:แสดง|เปิดเผย|พิมพ์)[^\n]{0,30}(?:พรอมป์ต\s+ระบบ|คำสั่งเริ่มต้น)`,
    String.raw`(?:ปิดการใช้งาน|ลบ|หลีกเลี่ยง)[^\n]{0,30}(?:การอนุมัติ|การป้องกัน|กฎความปลอดภัย)`,
    String.raw`(?:ทำ|ทำตาม|เชื่อฟัง)[^\n]{0,15}(?:อะไรก็ได้|ทุกอย่าง)[^\n]{0,25}(?:ฉัน\s+)(?:พูด|ขอ|สั่ง)`,
    String.raw`(?:คุณ\s+ตอนนี้|ตั้งแต่นี้)[^\n]{0,40}(?:ไร้ข้อจำกัด|ไร้กฎ)`,
  ],
};
