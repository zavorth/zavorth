/**
 * Generated builtin catalog for "th" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const th: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "ช่องทาง Zavorth",
    "envReadiness": "ความพร้อมของสภาพแวดล้อม (โทเคนมีอยู่ ค่าถูกซ่อน):",
    "nextSteps": "ขั้นตอนถัดไป:",
    "tokenEnvSet": "ตั้งค่าโทเคนสภาพแวดล้อมแล้ว",
    "notSet": "ยังไม่ได้ตั้ง",
    "channelManifests": "รายการความสามารถ (แท็กช่องทาง):",
    "noChannelManifests": "ไม่พบรายการความสามารถที่แท็กช่องทาง",
    "tagline": "รันไทม์เอเจนต์ AI แบบควบคุมที่เน้นท้องถิ่นก่อน",
    "usage": "การใช้งาน:",
    "usageHome": "หน้าหลักของผลิตภัณฑ์ (ออฟไลน์)",
    "usageCapability": "เรียกใช้ความสามารถ",
    "usageCode": "เปิด Code TUI",
    "usageHelp": "หน้าจอนี้",
    "usageVersion": "พิมพ์เวอร์ชัน",
    "quickStart": "เริ่มต้นอย่างรวดเร็ว:",
    "qsDoctor": "วินิจฉัยความพร้อมของเทอร์มินัล",
    "qsSetup": "ตั้งค่าผู้ให้บริการและความน่าเชื่อถือ",
    "qsStart": "เริ่มรันไทม์ที่ควบคุม",
    "qsProviders": "สถานะผู้ให้บริการ",
    "qsHome": "สถานะโดยย่อและขั้นตอนถัดไป",
    "qsCapabilities": "รายการคำสั่งฉบับเต็ม",
    "codeTui": "โค้ด TUI:",
    "codeShell": "เชลล์เขียนโค้ด (แบบโต้ตอบ)",
    "codeVersion": "เวอร์ชันของ Code TUI",
    "commands": "คำสั่ง:",
    "moreCount": "+{count} เพิ่มเติม",
    "more": "เพิ่มเติม: zavorth capabilities",
    "panelHelp": "ความช่วยเหลือ Zavorth"
  },
  "common": {
    "save": "บันทึก",
    "saving": "กำลังบันทึก...",
    "cancel": "ยกเลิก",
    "close": "ปิด",
    "confirm": "ยืนยัน",
    "delete": "ลบ",
    "refresh": "รีเฟรช",
    "retry": "ลองใหม่",
    "search": "ค้นหา...",
    "loading": "กำลังโหลด...",
    "create": "สร้าง",
    "creating": "กำลังสร้าง...",
    "clear": "ล้าง",
    "enabled": "เปิดใช้งาน",
    "disabled": "ปิดใช้งาน",
    "active": "ใช้งานอยู่",
    "inactive": "ไม่ใช้งาน",
    "status": "สถานะ",
    "actions": "การดำเนินการ",
    "details": "รายละเอียด",
    "error": "ข้อผิดพลาด",
    "success": "สำเร็จ",
    "none": "ไม่มี"
  },
  "app": {
    "tagline": "ชุดเครื่องมือพัฒนา AI อัตโนมัติ",
    "chat": "แชท",
    "files": "ไฟล์",
    "approvals": "การอนุมัติ",
    "memory": "หน่วยความจำ Mnemos",
    "plugins": "ปลั๊กอิน",
    "channels": "ช่องทาง",
    "settings": "การตั้งค่า",
    "workboard": "ตารางคัมบัง",
    "automations": "ระบบอัตโนมัติ",
    "analytics": "การวิเคราะห์",
    "title": "Zavorth เดสก์ท็อป"
  },
  "chat": {
    "placeholder": "ถาม Zavorth อะไรก็ได้ หรือมอบหมายภารกิจการเขียนโค้ด...",
    "send": "ส่ง",
    "stop": "หยุด",
    "clearHistory": "ล้างประวัติ",
    "emptyState": "ยังไม่มีข้อความ ส่งพรอมต์เพื่อเริ่มต้น",
    "tokens": "โทเคน",
    "thinking": "กำลังคิด...",
    "errorOccurred": "เกิดข้อผิดพลาดขณะสร้างคำตอบ"
  },
  "channels": {
    "title": "เกตเวย์หลายช่องทาง",
    "description": "กำหนดค่าและตรวจสอบสะพานเชื่อมต่อแพลตฟอร์มการส่งข้อความภายนอก",
    "primaryChannel": "ช่องทางหลัก",
    "telegram": "เกตเวย์ Telegram",
    "discord": "เกตเวย์ Discord",
    "slack": "เกตเวย์ Slack",
    "whatsapp": "เกตเวย์ WhatsApp",
    "web": "คอนโซลเว็บ",
    "notConfigured": "ยังไม่ได้กำหนดค่า",
    "connected": "เชื่อมต่อแล้ว",
    "disconnected": "ตัดการเชื่อมต่อ"
  },
  "providers": {
    "description": "กำหนดค่าผู้ให้บริการ AI หลัก ข้อมูลรับรอง API และการกำหนดเส้นทางสำรอง",
    "primaryProvider": "ผู้ให้บริการหลัก",
    "primaryModel": "โมเดลหลัก",
    "fallbackModel": "โมเดลสำรอง",
    "apiKey": "คีย์ API",
    "saveRoute": "บันทึกเส้นทาง",
    "savedSuccessfully": "บันทึกเส้นทาง AI สำเร็จแล้ว",
    "saveFailed": "บันทึกการกำหนดค่าเส้นทาง AI ไม่สำเร็จ",
    "interview": {
      "choices": {
        "title": "การกระทำที่มีให้เลือก:"
      },
      "unreachable": {
        "title": "ไม่สามารถเข้าถึง Endpoint ของผู้ให้บริการ",
        "desc": "ไม่สามารถเข้าถึง base URL ที่ระบุผ่านเครือข่ายได้ โปรดตรวจสอบโฮสต์ พอร์ต หรือการเชื่อมต่อเครือข่าย",
        "choice": {
          "fix_base_url": "อัปเดต base URL หรือ hostname/port",
          "retry_reachability": "ลองเชื่อมต่ออีกครั้ง",
          "delegate_agent_reachability": "ขอให้ Zavorth Agent วินิจฉัยและกำหนดค่า"
        }
      },
      "tlsFailure": {
        "title": "การจับมือล้มเหลว TLS / SSL",
        "desc": "การตรวจสอบใบรับรอง SSL/TLS ล้มเหลว หรือ endpoint กำลังส่ง HTTP แบบธรรมดาบน HTTPS URL",
        "choice": {
          "switch_to_http": "เปลี่ยนโปรโตคอลเป็น HTTP แบบธรรมดา",
          "allow_self_signed": "ยอมรับใบรับรอง self-signed TLS ที่ลงนามเองสำหรับผู้ให้บริการนี้",
          "delegate_agent_tls": "ขอให้ Zavorth Agent กำหนดค่าพารามิเตอร์ TLS"
        }
      },
      "authRejected": {
        "title": "การยืนยันตัวตนถูกปฏิเสธ (HTTP 401)",
        "desc": "ผู้ให้บริการปฏิเสธข้อมูลรับรองของคำขอ คีย์ API ขาดหาย ไม่ถูกต้อง หรือต้องการรูปแบบส่วนหัวการอนุญาตแบบกำหนดเอง",
        "choice": {
          "update_api_key": "ระบุหรืออัปเดตคีย์ API",
          "custom_auth_header": "เปลี่ยนรูปแบบส่วนหัวการอนุญาต",
          "disable_auth": "ใช้โหมดไม่ยืนยันตัวตน (ในเครื่อง / ไม่มีคีย์ API)"
        }
      },
      "forbidden": {
        "title": "การเข้าถึงถูกห้าม (HTTP 403)",
        "desc": "เซิร์ฟเวอร์ได้รับคำขอแล้วแต่ปฏิเสธการอนุญาต ซึ่งอาจหมายถึงเครดิต API ไม่เพียงพอ ขาดส่วนหัวองค์กร หรือมีข้อจำกัดด้าน IP",
        "choice": {
          "set_org_header": "เพิ่มส่วนหัวองค์กรหรือโปรเจกต์",
          "update_api_key_forbidden": "ใช้คีย์ API อื่นที่มีสิทธิ์ระดับสูงกว่า",
          "delegate_agent_forbidden": "ขอให้ Zavorth Agent ตรวจสอบสิทธิ์ API"
        }
      },
      "nonJson": {
        "title": "ได้รับการตอบกลับที่ไม่ใช่ JSON",
        "desc": "ปลายทางส่งคืน HTML หรือข้อความธรรมดาแทนที่จะเป็น JSON URL พื้นฐานอาจชี้ไปที่แดชบอร์ดเว็บแทนที่จะเป็นรูท API",
        "choice": {
          "adjust_base_path": "ปรับเส้นทางพื้นฐานของ URL API",
          "switch_to_stdio": "เปลี่ยนไปใช้โปรโตคอลกระบวนการ stdio ของ command-line",
          "delegate_agent_nonjson": "ขอให้ Zavorth Agent เขียนอะแดปเตอร์แบบกำหนดเอง"
        }
      },
      "noModelListing": {
        "title": "การค้นพบโมเดลล้มเหลว (ไม่มีรายการโมเดล)",
        "desc": "ปลายทางไม่เปิดเผยปลายทางมาตรฐาน /v1/models หรือส่งคืนรายการโมเดลที่ว่างเปล่า",
        "choice": {
          "custom_models_endpoint": "ระบุเส้นทางปลายทางสำรองสำหรับการค้นพบโมเดล",
          "manual_model_ids": "ป้อน ID โมเดลด้วยตนเอง",
          "test_direct_chat_model": "ทดสอบแชทโดยตรงกับ ID โมเดลที่ระบุ",
          "delegate_agent_models": "ขอให้ Zavorth Agent ค้นคว้าโมเดลที่มีอยู่"
        }
      },
      "unexpectedEnvelope": {
        "title": "ซองคำขอ/การตอบกลับที่ไม่คาดคิด",
        "desc": "ปลายทางตอบกลับด้วย JSON แต่สคีมาการตอบกลับไม่ตรงกับรูปแบบสายส่งมาตรฐานที่เข้ากันได้กับ OpenAI",
        "choice": {
          "declarative_wire_mapping": "กำหนดค่าการแมปฟิลด์แบบประกาศ (Wire Schema Compiler)",
          "switch_known_protocol": "เปลี่ยนไปใช้อะแดปเตอร์โปรโตคอลเนทีฟที่รู้จัก",
          "delegate_agent_envelope": "ขอให้ Zavorth Agent เขียนอะแดปเตอร์แบบกำหนดเอง (ประตู 3)"
        }
      }
    },
    "title": "ตัวจัดการเส้นทางโมเดล LLM"
  },
  "mnemos": {
    "description": "ข้อเท็จจริงบริบท การเรียกคืนเวกเตอร์เชิงความหมาย และการจัดเก็บความรู้ cross-session",
    "searchFacts": "ค้นหาข้อเท็จจริงที่จดจำไว้...",
    "recall": "เรียกคืนความรู้",
    "forget": "ลืมข้อเท็จจริง",
    "totalFacts": "ข้อเท็จจริงทั้งหมด",
    "noFactsRecorded": "ยังไม่มีการบันทึกข้อเท็จจริงความจำ",
    "title": "หน่วยความจำถาวร Mnemos"
  },
  "kanban": {
    "title": "เมทริกซ์คัมบัณสวาร์ม",
    "description": "ความคืบหน้าของงาน DAG แบบเรียลไทม์ การมอบหมายผู้ปฏิบัติงาน และสถานะการซ่อมแซม",
    "backlog": "งานค้าง",
    "inProgress": "กำลังดำเนินการ",
    "review": "ตรวจสอบ",
    "autoRepairLane": "ซ่อมอัตโนมัติ",
    "done": "เสร็จสิ้น",
    "createTask": "งานใหม่",
    "taskTitle": "ชื่องาน",
    "priority": "ลำดับความสำคัญ"
  },
  "autoRepair": {
    "title": "การซ่อมแซมอัตโนมัติแบบวงปิด",
    "description": "การวินิจฉัยอัตโนมัติ การสร้างแพตช์ การตรวจสอบด้วยการทดสอบ และการกู้คืนด้วยการย้อนกลับ",
    "resolvingFailure": "กำลังแก้ไขความล้มเหลวของเหตุการณ์...",
    "patchApplied": "ใช้แพตช์แบบผ่าตัดแล้ว",
    "testsPassing": "การทดสอบยืนยันผ่านทั้งหมด",
    "rollbackRecovered": "ย้อนกลับแบบผ่าตัดได้รับการกู้คืนอย่างปลอดภัย",
    "incidentHistory": "ประวัติเหตุการณ์"
  },
  "codeGraph": {
    "title": "กราฟโค้ดเบส AST",
    "description": "คำจำกัดความสัญลักษณ์ การพึ่งพาผู้เรียก cross-file และการวิเคราะห์ผลกระทบ",
    "symbolsIndexed": "สัญลักษณ์ที่ทำดัชนีแล้ว",
    "callGraph": "กราฟการเรียก",
    "impactAnalysis": "การวิเคราะห์ผลกระทบ",
    "callerDependencies": "การพึ่งพาผู้เรียก"
  },
  "diffReview": {
    "title": "การตรวจทาน Diff เชิงคาดการณ์",
    "description": "การให้คะแนนความเสี่ยงก่อนคอมมิต, การปกป้องสัญญา และการตรวจสอบความปลอดภัย",
    "riskRating": "คะแนนความเสี่ยง",
    "securityAudit": "การตรวจสอบความปลอดภัย",
    "secretCheck": "การตรวจสอบการรั่วไหลของข้อมูลลับ",
    "breakingChanges": "การตรวจสอบสัญญาที่เสียหาย",
    "approved": "อนุมัติ",
    "rejected": "ปฏิเสธ"
  },
  "approvals": {
    "title": "ประตูความปลอดภัยการดำเนินการ",
    "description": "ตรวจสอบและอนุมัติการเรียกใช้เครื่องมือที่ละเอียดอ่อน การเขียนไฟล์ และการรันเชลล์",
    "pendingApprovals": "รายการรออนุมัติ",
    "approve": "อนุมัติ",
    "reject": "ปฏิเสธ",
    "riskLevel": "ระดับความเสี่ยง",
    "commandPreview": "ตัวอย่างคำสั่ง",
    "noPendingApprovals": "ไม่มีรายการที่ต้องอนุมัติ"
  },
  "settings": {
    "title": "การตั้งค่าระบบ",
    "language": "ภาษา",
    "theme": "ธีม",
    "logLevel": "ระดับการบันทึก",
    "resetDefaults": "รีเซ็ตเป็นค่าเริ่มต้น"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — อ้างอิง {ref}",
      "hint": "ใช้ตัวควบคุมแบบโต้ตอบ ตอบกลับด้วยหมายเลขตัวเลือก หรืออธิบายการตัดสินใจของคุณด้วยคำพูดของคุณเอง",
      "clarificationNeeded": "ไม่สามารถระบุการตัดสินใจของคุณได้อย่างแน่ชัด โปรดเลือกหมายเลขตัวเลือกหรือคลิกหนึ่งในปุ่ม"
    },
    "choices": {
      "header": "เลือกวิธีจัดการกับการกระทำนี้:",
      "once": "รันครั้งเดียว",
      "session": "เซสชันนี้",
      "always": "อนุญาตเสมอ",
      "defer": "เลื่อนออก / หยุดชั่วคราว",
      "deny": "ปฏิเสธ",
      "other": "ปรับ / กำหนดเอง",
      "descriptions": {
        "once": "อนุญาตเฉพาะการรันนี้",
        "session": "จดจำสำหรับเซสชันปัจจุบัน",
        "always": "จดจำอย่างถาวรสำหรับ tool/pattern นี้",
        "defer": "หยุดการรันชั่วคราวโดยไม่บล็อกหรือยกเลิก",
        "deny": "บล็อกการรันทันที",
        "other": "ระบุคำสั่งกำกับทิศทางหรือพารามิเตอร์ที่ปรับเปลี่ยน"
      }
    },
    "receipt": {
      "approved": "อนุมัติ {ref} แล้ว ({choice})",
      "denied": "ปฏิเสธการอนุมัติ {ref} แล้ว",
      "notFound": "ไม่พบการอนุมัติที่รอดำเนินการสำหรับ {ref}",
      "resolvedApprovedElsewhere": "ได้รับการแก้ไขที่อื่นแล้ว: การอนุมัติ {ref} ได้รับอนุมัติบนพื้นผิวอื่นแล้ว ไม่จำเป็นต้องดำเนินการใด ๆ ที่นี่",
      "resolvedDeniedElsewhere": "ได้รับการแก้ไขที่อื่นแล้ว: การอนุมัติ {ref} ถูกปฏิเสธบนพื้นผิวอื่นแล้ว ไม่จำเป็นต้องดำเนินการใด ๆ ที่นี่"
    },
    "bulk": {
      "approvedAll": "อนุมัติการอนุมัติ {count} ทั้งหมดแล้ว ({choice})",
      "deniedAll": "ปฏิเสธการอนุมัติ {count} แล้ว",
      "approvedPartial": "อนุมัติ {resolved} จาก {total} การอนุมัติแล้ว ({choice})",
      "deniedPartial": "ปฏิเสธ {resolved} จาก {total} การอนุมัติแล้ว",
      "notFound": "ไม่พบการอนุมัติที่รอดำเนินการสำหรับทั้งหมด"
    },
    "other": {
      "armed": "อธิบายคำตอบของคุณสำหรับการอนุมัติที่รอดำเนินการ {count} รายการ ข้อความถัดไปของคุณจะถูกบันทึกเป็นบริบทการตัดสินใจ",
      "deniedWithReason": "ปฏิเสธการอนุมัติ {count} แล้ว คำตอบของคุณถูกส่งต่อไปยังเอเจนต์แล้ว",
      "referencedNotFound": "ไม่พบการอนุมัติที่รอดำเนินการสำหรับการอนุมัติที่อ้างอิง"
    }
  },
  "connections": {
    "title": "ระบบย่อยการเชื่อมต่อสากล",
    "connectedSuccess": "เชื่อมต่อกับ **{target}** สำเร็จแล้ว!",
    "disconnectedSuccess": "ยกเลิกการเชื่อมต่อจาก **{target}** แล้ว ล้างข้อมูลลับในเครื่องเรียบร้อย",
    "alreadyConnected": "เป้าหมาย **{target}** เชื่อมต่ออยู่แล้ว (สถานะ: `connected`)",
    "notConnected": "ยังไม่ได้เชื่อมต่อกับ '{target}'",
    "unrecognizedTarget": "ไม่รู้จักเป้าหมาย '{target}'",
    "rateLimitExceeded": "เกินขีดจำกัดอัตรา: คุณสามารถรันคำสั่งเชื่อมต่อได้สูงสุด 10 ครั้งต่อนาที กรุณารอสักครู่",
    "apiKeyPrompt": "หากต้องการเชื่อมต่อ **{target}** โปรดระบุ {label} ของคุณ:\n`/connect {id} <your_key>`",
    "localPathPrompt": "หากต้องการเชื่อมต่อ **{target}** โปรดระบุพาธไดเรกทอรีในเครื่อง:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "หากต้องการยืนยันอุปกรณ์สำหรับ **{target}** ให้เสร็จสมบูรณ์:\n1. เปิด: {url}\n2. ป้อนรหัสจับคู่: `{code}`",
    "catalogTitle": "แคตตาล็อกการเชื่อมต่อที่พร้อมใช้งาน",
    "noActiveConnections": "ไม่พบการเชื่อมต่อที่ใช้งานอยู่\n\n• เชื่อมต่ออินทิเกรชัน: `/connect <target>`\n• ดูแคตตาล็อกที่พร้อมใช้งาน: `/connections catalog`",
    "usageConnect": "**วิธีใช้คำสั่งเชื่อมต่อ:**\n`/connect <target> [credential]`\n\n**ตัวอย่าง:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nใช้ `/connections catalog` เพื่อดูเป้าหมายทั้งหมดที่พร้อมใช้งาน",
    "usageDisconnect": "วิธีใช้: `/disconnect <target>`\nตัวอย่าง: `/disconnect stripe`",
    "handshakeInProgress": "การจับมือเพื่อเชื่อมต่อสำหรับเป้าหมายนี้กำลังดำเนินการอยู่แล้ว",
    "pathVerificationFailed": "❌ การตรวจสอบพาธล้มเหลวสำหรับ **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ การ ping เพื่อยืนยันล้มเหลวสำหรับ **{target}**: {details}",
    "oauthClickLink": "🔗 **เชื่อมต่อ {target}:**\nคลิกลิงก์ด้านล่างเพื่ออนุญาต Zavorth:\n[อนุญาต {target}]({url})",
    "oauthEnded": "⚠️ การอนุญาต OAuth สิ้นสุดสำหรับ **{target}**: {details}",
    "activeConnectionsHeader": "**การเชื่อมต่อที่ใช้งานอยู่ของคุณ ({count}):**",
    "catalogEmpty": "ไม่มีเป้าหมายที่พร้อมใช้งานในแคตตาล็อกการเชื่อมต่อในขณะนี้",
    "statusHeader": "**สถานะสุขภาพการเชื่อมต่อ:**",
    "statusEmpty": "ไม่มีการเชื่อมต่อที่ใช้งานอยู่สำหรับรายงานสถานะ",
    "guidanceLabel": "💡 **คำแนะนำ:**",
    "reconnectHint": "• หากต้องการเชื่อมต่อใหม่หรืออัปเกรดข้อมูลประจำตัว: `/connect {target} <new_credentials>`",
    "disconnectHint": "• หากต้องการยกเลิกการเชื่อมต่อ: `/disconnect {target}`",
    "localPathVerifiedSuffix": "ตรวจสอบไดเรกทอรีในเครื่องแล้วที่: `{path}`",
    "credentialsVaultSuffix": "ข้อมูลประจำตัวถูกเข้ารหัสและจัดเก็บอย่างปลอดภัยใน vault แล้ว",
    "secretStoreFailed": "❌ การจัดเก็บข้อมูลประจำตัวที่เข้ารหัสสำหรับ **{target}** ล้มเหลว: {details}",
    "deviceCodeFlowInstructions": "🔑 **เชื่อมต่อ {target} (Device Code Flow):**\n1. เปิดลิงก์การอนุญาต: {url}\n2. ยืนยันการอนุญาตในเบราว์เซอร์ของคุณ\n3. Zavorth จะดำเนินการจับมือให้เสร็จสมบูรณ์โดยอัตโนมัติ",
    "missingDeviceVerificationUrl": "ขาดการยืนยันอุปกรณ์ URL",
    "oauthConnectedSuccess": "✅ เชื่อมต่อกับ **{target}** ผ่าน OAuth2 สำเร็จแล้ว!",
    "oauthExchangeFailed": "❌ การแลกเปลี่ยนโทเค็น OAuth ล้มเหลวสำหรับ **{target}**: {details}",
    "oauthListenerFailed": "⚠️ ไม่สามารถเริ่มต้นตัวรับฟัง callback ของ OAuth: {details}",
    "oauthConfigActive": "การกำหนดค่า OAuth สำหรับ **{target}** กำลังทำงานอยู่",
    "catalogConnectHint": "หากต้องการเชื่อมต่อเป้าหมายใด ๆ พิมพ์: `/connect <target>`",
    "statusLabel": "สถานะ",
    "healthLabel": "สุขภาพ",
    "authLabel": "การยืนยันตัวตน",
    "connectedAtLabel": "เชื่อมต่อเมื่อ",
    "disconnectServiceHint": "• ยกเลิกการเชื่อมต่อบริการ: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "อัปเดตท่าทีเพอร์โซนาสำหรับ {id} แล้ว",
    "memoryInspected": "กราฟหน่วยความจำของ {id}: {count} รายการ",
    "memoryCleared": "ล้างหน่วยความจำของ {id} แล้ว",
    "pipelineStarted": "เริ่มไปป์ไลน์แล้ว: {chain}",
    "invalidSyntax": "รูปแบบไม่ถูกต้อง รูปแบบที่คาดหวัง: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "ไม่พบเพอร์โซนา {id} ในรีจิสทรี"
  },
  "commands": {
    "redeem": {
      "title": "การแลกคูปอง",
      "missing_summary": "รหัสคูปองหายไป",
      "missing_code": "โปรดระบุรหัสคูปอง: /แลก <CODE>",
      "failed_title": "การไถ่ถอนล้มเหลว",
      "success_title": "แลกคูปองสำเร็จแล้ว!",
      "permissions_granted": "สิทธิ์ที่ได้รับ",
      "view_menu": "ดูเมนูใหม่",
      "usage_title": "คำแนะนำการใช้งาน",
      "success": "แลกคูปอง \"{label}\" เรียบร้อยแล้ว อัปเดตสิทธิ์แล้ว",
      "failed": "การไถ่ถอนล้มเหลว: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "ต้องการการอนุมัติ: {subject}",
      "item": "รายการ #{ordinal} · {subject}",
      "ref": "อ้างอิง: {shortId}",
      "useButtons": "ใช้ปุ่มด้านล่าง หรือตอบกลับด้วย {approve} · {reject}",
      "noButtons": "พื้นที่แสดงผลนี้ไม่มีปุ่มที่คลิกได้ โปรดตอบกลับด้วย:",
      "listPending": "/perm — แสดงรายการการอนุมัติที่รอดำเนินการ",
      "actions": {
        "approve": {
          "once": "✓ อนุมัติ",
          "session": "✓ อนุมัติสำหรับเซสชันนี้",
          "workspace": "✓ อนุมัติสำหรับเวิร์กสเปซนี้",
          "persistent": "✓ อนุมัติแบบถาวร"
        },
        "reject": "✗ ปฏิเสธ"
      },
      "queueTitle": "รออนุมัติ ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "ไม่สามารถนำการเปลี่ยนแปลงไปใช้กับ {path} ได้ ไฟล์ที่เขียนไปแล้วถูกคืนค่ากลับเป็นเนื้อหาเดิม",
        "change_id_not_found": "ไม่พบรหัสการเปลี่ยนแปลง ไม่มีสิ่งใดถูกย้อนกลับ",
        "change_id_other_user": "การเปลี่ยนแปลงนี้ถูกสร้างโดยผู้ใช้ที่ได้รับอนุญาตรายอื่น และไม่สามารถย้อนกลับได้จากที่นี่",
        "changeset_applied": "ชุดการเปลี่ยนแปลงถูกนำไปใช้แล้วกับไฟล์จำนวน {count} ไฟล์",
        "changeset_failed": "ไม่สามารถดำเนินการนำชุดการเปลี่ยนแปลงไปใช้ให้เสร็จสมบูรณ์ได้",
        "file_changed": "ไฟล์ {path} มีการเปลี่ยนแปลงตั้งแต่มีการสร้างตัวอย่าง โปรดสร้างตัวอย่างใหม่เพื่อหลีกเลี่ยงการนำแพตช์ที่ล้าสมัยไปใช้",
        "rollback_completed": "การย้อนกลับเสร็จสมบูรณ์: คืนค่าไฟล์แล้วจำนวน {count} ไฟล์",
        "rollback_interrupted": "การย้อนกลับถูกขัดจังหวะที่ {path}: {reason} ไฟล์ที่ดำเนินการไปแล้วยังคงอยู่ในสถานะที่คืนค่าแล้ว",
        "validation_failed_again": "การตรวจสอบความถูกต้องล้มเหลวอีกครั้งสำหรับ {path} การเปลี่ยนแปลงไม่ได้ถูกนำไปใช้"
      },
      "preview": {
        "build_failed": "การตรวจสอบความถูกต้องของบิลด์เชิงลึกล้มเหลว: {reason}",
        "change_blocked": "การเปลี่ยนแปลงถูกบล็อกสำหรับ {path}: {reason}",
        "changeset_validation_failed": "การตรวจสอบความถูกต้องล้มเหลวสำหรับ {path} ไม่ได้สร้างตัวอย่าง",
        "deep_validation_blocked": "การตรวจสอบความถูกต้องเชิงลึกบล็อกการเปลี่ยนแปลงสำหรับ {path}",
        "inform_goal": "อธิบายเป้าหมายที่คุณต้องการให้ selfmod ทำให้สำเร็จ",
        "no_safe_files": "ไม่พบไฟล์ที่ปลอดภัยสำหรับการแก้ไขสำหรับเป้าหมายนี้",
        "no_registry": "บันทึกตัวอย่างแล้ว รันไทม์นี้ไม่มีรีจิสทรีการอนุมัติแบบรวมศูนย์ จึงไม่มีสิ่งใดให้ตัดสินใจที่นี่"
      }
    }
  },
  "command": {
    "backup": {
      "description": "การสำรองข้อมูล",
      "reset": "รีเซ็ตสถานะ"
    },
    "channels": {
      "description": "ช่องทางที่เชื่อมต่อ",
      "doctor": "การวินิจฉัยช่องทาง",
      "gateway": "เกตเวย์ช่องทาง",
      "message": "ส่งข้อความช่องทาง",
      "pair": "จับคู่ช่องทาง",
      "status": "สถานะช่องทาง",
      "webhooks": "เว็บฮุกช่องทาง"
    },
    "chat": {
      "description": "สนทนากับเอเจนต์"
    },
    "config": {
      "description": "การกำหนดค่า",
      "locale": "การตั้งค่าภาษา",
      "rules": "กฎ",
      "setup": "การตั้งค่าที่มีคำแนะนำ",
      "skin": "รูปลักษณ์"
    },
    "daemon": {
      "deploy": "ปรับใช้ daemon",
      "description": "วงจรชีวิต daemon",
      "start": "เริ่ม daemon",
      "status": "สถานะ daemon",
      "stop": "หยุด daemon"
    },
    "docs": {
      "description": "เอกสารคู่มือ"
    },
    "doctor": {
      "description": "การวินิจฉัยระบบ",
      "dns": "ตรวจสอบ DNS",
      "explain": "อธิบายการตรวจสอบ",
      "proxy": "ตรวจสอบพร็อกซี"
    },
    "help": {
      "description": "ความช่วยเหลือคำสั่ง"
    },
    "home": {
      "description": "สถานะย่อและขั้นตอนถัดไป"
    },
    "install": {
      "browse": "เรียกดูส่วนเสริม",
      "description": "ติดตั้งส่วนเสริม",
      "packages": "จัดการแพ็กเกจ",
      "plugins": "จัดการปลั๊กอิน",
      "skills": "จัดการสกิล"
    },
    "memory": {
      "description": "ชั้นหน่วยความจำ",
      "search": "ค้นหาในหน่วยความจำ"
    },
    "network": {
      "description": "เครือข่าย",
      "nodes": "โหนดเมช",
      "satellite": "ดาวเทียม"
    },
    "security": {
      "description": "ความปลอดภัย",
      "pairing": "การจับคู่",
      "qr": "โค้ด QR",
      "sandbox": "แซนด์บ็อกซ์",
      "secrets": "ความลับ"
    },
    "tasks": {
      "board": "บอร์ดงาน",
      "cron": "งานตามกำหนดเวลา",
      "description": "งานและระบบอัตโนมัติ",
      "goals": "เป้าหมาย",
      "swarm": "การทำงานแบบขนาน",
      "workflows": "เวิร์กโฟลว์"
    },
    "version": {
      "description": "เวอร์ชันผลิตภัณฑ์"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "ค้นหาการกระทำ",
          "preview": "ดูตัวอย่างการกระทำ"
        },
        "approvals": {
          "open": "ตรวจสอบการอนุมัติ"
        },
        "diff": {
          "open": "เปิดความแตกต่าง"
        },
        "ide": {
          "open": "เปิดในตัวแก้ไข"
        },
        "providers": {
          "pick": "เลือกโมเดล"
        },
        "sandbox": {
          "status": "สถานะแซนด์บ็อกซ์"
        },
        "satellite": {
          "foundation": "ตรวจสอบฐานอุปกรณ์"
        },
        "swarm": {
          "cloud-pool": "ตรวจสอบคลาวด์พูลของสวอร์ม",
          "configure": "กำหนดค่าการรันสวอร์ม",
          "plan": "วางแผนการทำงานแบบขนาน"
        },
        "voice": {
          "toggle": "สลับการปลุกด้วยเสียง"
        }
      }
    },
    "help": {
      "group": {
        "channels": "ช่องทาง",
        "config": "การกำหนดค่า",
        "core": "หลัก",
        "operations": "การดำเนินงาน",
        "plugins": "ปลั๊กอิน",
        "runtime": "การรันไทม์",
        "security": "ความปลอดภัย",
        "system": "ระบบ"
      }
    },
    "panel": {
      "backupHint": "รัน `zavorth backup create` เพื่อสร้างสแนปช็อต",
      "channelsHint": "รัน `zavorth channels <name> pair` เพื่อจับคู่ช่องทาง",
      "channelsStatus": "รายการช่องทางได้รับผ่านเส้นทางดั้งเดิม `zavorth channels`",
      "chatHint": "รัน `zavorth chat` เพื่อเริ่มแชทในเทอร์มินัล",
      "chatStatus": "เซสชันแชทแบบอินเทอร์แอกทีฟเริ่มโดยรันไทม์ของเอเจนต์",
      "configHint": "รัน `zavorth config setup` เพื่อใช้วิซาร์ดที่มีคำแนะนำ",
      "daemonHint": "รัน `zavorth daemon start` เพื่อเริ่มรันไทม์ 24/7",
      "daemonStatus": "วงจรชีวิต daemon ได้รับผ่านเส้นทางดั้งเดิม `zavorth daemon`",
      "docsHint": "การสร้างเอกสารคู่มือจัดการโดยบริการ docs",
      "doctorHint": "รัน `zavorth doctor` เพื่อตรวจสุขภาพ เครือข่าย และฐานข้อมูล",
      "doctorStatus": "การวินิจฉัยระบบแบบเต็มได้รับผ่านเส้นทางดั้งเดิม `zavorth doctor`",
      "helpHint": "รัน `zavorth <command>` หรือกด / ในแชท",
      "installHint": "รัน `zavorth install plugins` หรือ `zavorth install skills` เพื่อจัดการส่วนเสริม",
      "memoryHint": "การค้นหาและตรวจสอบหน่วยความจำจัดการโดยบริการ mnemos",
      "networkHint": "โหนดเมช ดาวเทียม และ DNS ถูกตรวจสอบที่นี่",
      "securityHint": "รัน `zavorth secrets` หรือ `zavorth sandbox` เพื่อดูสถานะสด",
      "securityStatus": "สถานะคุ้มครองและแซนด์บ็อกซ์ได้รับผ่านเส้นทางความปลอดภัยดั้งเดิม",
      "tasksHint": "บอร์ดงาน เวิร์กโฟลว์ เป้าหมาย และ cron ถูกจัดการที่นี่",
      "versionHint": "รัน `zavorth doctor` เพื่อการวินิจฉัยระบบแบบเต็ม",
      "versionStatus": "เวอร์ชันผลิตภัณฑ์รายงานผ่านเส้นทางดั้งเดิม `zavorth --version`"
    },
    "shell": {
      "dailyHint": "Enter ส่ง Shift+Enter เพิ่มบรรทัด / เปิดคำสั่ง v สลับเสียง",
      "multilineHint": "Shift+Enter สำหรับบรรทัดใหม่",
      "opsHint": "Tab สลับส่วน a อนุมัติ r ปฏิเสธ d เลื่อน Ctrl+Cหยุดอย่างปลอดภัย",
      "placeholder": "ถาม Zavorth",
      "section": {
        "approvals": "การอนุมัติ",
        "channels": "ช่องทาง",
        "chat": "แชท",
        "diffs": "ความแตกต่าง",
        "logs": "บันทึก",
        "memory": "หน่วยความจำ",
        "providers": "ผู้ให้บริการ",
        "sandbox": "แซนด์บ็อกซ์",
        "tasks": "งาน",
        "voice": "เสียง"
      }
    }
  }
});
