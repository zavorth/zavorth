/**
 * Generated builtin catalog for "zh-hant" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const zhHant: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Zavorth 頻道",
    "envReadiness": "環境就緒狀態(權杖存在,值已隱藏):",
    "nextSteps": "下一步:",
    "tokenEnvSet": "權杖環境已設定",
    "notSet": "未設定",
    "channelManifests": "能力清單(頻道標籤):",
    "noChannelManifests": "未找到帶頻道標籤的能力清單。",
    "tagline": "本地優先的受管 AI 智能體執行環境",
    "usage": "用法:",
    "usageHome": "產品首頁(離線)",
    "usageCapability": "執行一項能力",
    "usageCode": "開啟 Code TUI",
    "usageHelp": "本畫面",
    "usageVersion": "列印版本",
    "quickStart": "快速開始:",
    "qsDoctor": "診斷終端機就緒狀態",
    "qsSetup": "設定供應商與信任",
    "qsStart": "啟動受管執行環境",
    "qsProviders": "供應商狀態",
    "qsHome": "簡要狀態與下一步",
    "qsCapabilities": "完整命令清單",
    "codeTui": "程式碼 TUI:",
    "codeShell": "編碼終端機(互動式)",
    "codeVersion": "Code TUI 版本",
    "commands": "命令:",
    "moreCount": "+{count} 更多",
    "more": "更多: zavorth capabilities",
    "panelHelp": "Zavorth 說明"
  },
  "common": {
    "save": "儲存",
    "saving": "儲存中...",
    "cancel": "取消",
    "close": "關閉",
    "confirm": "確認",
    "delete": "刪除",
    "refresh": "重新整理",
    "retry": "重試",
    "search": "搜尋...",
    "loading": "載入中...",
    "create": "建立",
    "creating": "建立中...",
    "clear": "清除",
    "enabled": "已啟用",
    "disabled": "已停用",
    "active": "啟用中",
    "inactive": "未啟用",
    "status": "狀態",
    "actions": "動作",
    "details": "詳細資訊",
    "error": "錯誤",
    "success": "成功",
    "none": "無"
  },
  "app": {
    "title": "Zavorth 桌面版",
    "tagline": "自主 AI 開發套件",
    "chat": "聊天",
    "files": "檔案",
    "approvals": "核准",
    "memory": "Mnemos 記憶",
    "plugins": "外掛",
    "channels": "頻道",
    "settings": "設定",
    "workboard": "看板矩陣",
    "automations": "自動化",
    "analytics": "分析"
  },
  "chat": {
    "placeholder": "向 Zavorth 提出任何問題，或指派編碼任務...",
    "send": "傳送",
    "stop": "停止",
    "clearHistory": "清除歷史記錄",
    "emptyState": "尚無訊息。傳送提示以開始。",
    "tokens": "符元",
    "thinking": "思考中...",
    "errorOccurred": "產生回應時發生錯誤。"
  },
  "channels": {
    "title": "多頻道閘道",
    "description": "配置並監控外部訊息平台橋接。",
    "primaryChannel": "主要頻道",
    "telegram": "Telegram 閘道",
    "discord": "Discord 閘道",
    "slack": "Slack 閘道",
    "whatsapp": "WhatsApp 閘道",
    "web": "網頁控制台",
    "notConfigured": "未配置",
    "connected": "已連接",
    "disconnected": "已斷線"
  },
  "providers": {
    "title": "LLM 模型路由器",
    "description": "設定主要 AI 提供者、API 憑證，以及備援路由。",
    "primaryProvider": "主要提供者",
    "primaryModel": "主要模型",
    "fallbackModel": "備援模型",
    "apiKey": "API 金鑰",
    "saveRoute": "儲存路由",
    "savedSuccessfully": "AI 路由已成功儲存。",
    "saveFailed": "儲存 AI 路由設定失敗。",
    "interview": {
      "choices": {
        "title": "可用操作："
      },
      "unreachable": {
        "title": "提供者端點無法連線",
        "desc": "無法透過網路連線至指定的基礎 URL。請確認主機、連接埠或網路連線狀態。",
        "choice": {
          "fix_base_url": "更新基礎 URL 或 hostname/port",
          "retry_reachability": "重試連線",
          "delegate_agent_reachability": "請 Zavorth Agent 診斷並設定"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL 交握失敗",
        "desc": "SSL/TLS 憑證驗證失敗，或該端點在 HTTPS URL 上提供純 HTTP 服務。",
        "choice": {
          "switch_to_http": "將通訊協定切換為純 HTTP",
          "allow_self_signed": "接受此提供者的 self-signed TLS 憑證",
          "delegate_agent_tls": "請 Zavorth Agent 設定 TLS 參數"
        }
      },
      "authRejected": {
        "title": "驗證遭拒（HTTP 401）",
        "desc": "提供者拒絕了請求憑證。API 金鑰遺失、無效，或需要自訂的授權標頭格式。",
        "choice": {
          "update_api_key": "提供或更新 API 金鑰",
          "custom_auth_header": "變更授權標頭格式",
          "disable_auth": "使用未驗證模式（本機／不使用 API 金鑰）"
        }
      },
      "forbidden": {
        "title": "存取遭禁止（HTTP 403）",
        "desc": "伺服器已收到請求，但拒絕授權。這可能表示 API 額度不足、缺少組織標頭，或有 IP 限制。",
        "choice": {
          "set_org_header": "新增組織或專案標頭",
          "update_api_key_forbidden": "改用具有較高權限的其他 API 金鑰",
          "delegate_agent_forbidden": "請 Zavorth Agent 調查 API 權限"
        }
      },
      "nonJson": {
        "title": "收到非 JSON 回應",
        "desc": "端點回傳了 HTML 或純文字，而非 JSON。基礎 URL 可能指向了網頁儀表板，而非 API 根目錄。",
        "choice": {
          "adjust_base_path": "調整基礎 URL API 路徑",
          "switch_to_stdio": "切換至 command-line stdio 程序協定",
          "delegate_agent_nonjson": "請 Zavorth Agent 撰寫自訂轉接器"
        }
      },
      "noModelListing": {
        "title": "模型探索失敗（未列出任何模型）",
        "desc": "端點未提供標準的 /v1/models 端點，或回傳了空的模型清單。",
        "choice": {
          "custom_models_endpoint": "指定替代的模型探索端點路徑",
          "manual_model_ids": "手動輸入模型 ID",
          "test_direct_chat_model": "使用特定模型 ID 測試直接聊天",
          "delegate_agent_models": "請 Zavorth Agent 研究可用的模型"
        }
      },
      "unexpectedEnvelope": {
        "title": "非預期的請求／回應封套",
        "desc": "端點以 JSON 回應，但回應結構與標準的 OpenAI 相容傳輸格式不符。",
        "choice": {
          "declarative_wire_mapping": "設定宣告式欄位對應（Wire Schema Compiler）",
          "switch_known_protocol": "切換至已知的原生協定轉接器",
          "delegate_agent_envelope": "請 Zavorth Agent 撰寫自訂轉接器（Door 3）"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos 持久記憶體",
    "description": "情境事實、語意向量召回，以及 cross-session 知識儲存。",
    "searchFacts": "搜尋已記住的事實…",
    "recall": "召回知識",
    "forget": "遺忘事實",
    "totalFacts": "事實總數",
    "noFactsRecorded": "尚未記錄任何記憶事實。"
  },
  "kanban": {
    "title": "群集看板矩陣",
    "description": "即時任務 DAG 進度、工作者指派與修復狀態。",
    "backlog": "待辦事項",
    "inProgress": "進行中",
    "review": "審核中",
    "autoRepairLane": "自動修復",
    "done": "已完成",
    "createTask": "新增任務",
    "taskTitle": "任務標題",
    "priority": "優先級"
  },
  "autoRepair": {
    "title": "閉環自動修復",
    "description": "自主診斷、修補程式生成、測試驗證與回滾復原。",
    "resolvingFailure": "正在解決事件故障...",
    "patchApplied": "已套用精準修補程式。",
    "testsPassing": "驗證測試通過。",
    "rollbackRecovered": "精準回滾已安全還原。",
    "incidentHistory": "事件歷史紀錄"
  },
  "codeGraph": {
    "title": "AST 程式碼庫圖譜",
    "description": "符號定義、cross-file 呼叫者相依性，以及影響分析。",
    "symbolsIndexed": "已索引符號",
    "callGraph": "呼叫圖",
    "impactAnalysis": "影響分析",
    "callerDependencies": "呼叫者相依性"
  },
  "diffReview": {
    "title": "推測性差異審查",
    "description": "提交前風險評分、合約保護與安全性稽核。",
    "riskRating": "風險評級",
    "securityAudit": "安全性稽核",
    "secretCheck": "機密洩漏檢查",
    "breakingChanges": "破壞性合約檢查",
    "approved": "已核准",
    "rejected": "已拒絕"
  },
  "approvals": {
    "title": "執行安全閘門",
    "description": "審查並核准敏感的工具呼叫、檔案寫入及 Shell 執行。",
    "pendingApprovals": "待核准項目",
    "approve": "核准",
    "reject": "拒絕",
    "riskLevel": "風險等級",
    "commandPreview": "指令預覽",
    "noPendingApprovals": "目前沒有需要核准的項目。"
  },
  "settings": {
    "title": "系統設定",
    "language": "語言",
    "theme": "主題",
    "logLevel": "記錄層級",
    "resetDefaults": "重設為預設值"
  },
  "approval": {
    "prompt": {
      "hint": "使用互動控制項、回覆選項編號,或以您自己的話描述您的決定。",
      "clarificationNeeded": "我無法確定您的決定。請選擇一個選項編號或點按其中一個按鈕。",
      "entry": "{ordinal}[{risk}] {label} — 參照 {ref}"
    },
    "choices": {
      "header": "選擇如何處理此操作:",
      "once": "執行一次",
      "session": "此工作階段",
      "always": "一律允許",
      "defer": "延後/暫停",
      "deny": "拒絕",
      "other": "調整/自訂",
      "descriptions": {
        "once": "僅允許此次執行",
        "session": "在目前工作階段中記住",
        "always": "針對此 tool/pattern 永久記住",
        "defer": "暫停執行,但不封鎖或取消",
        "deny": "立即封鎖執行",
        "other": "提供引導指示或修改的參數"
      }
    },
    "receipt": {
      "approved": "已核准 {ref}({choice})。",
      "denied": "已拒絕核准 {ref}。",
      "notFound": "找不到 {ref} 的待處理核准。",
      "resolvedApprovedElsewhere": "已在其他地方解決:核准 {ref} 已在另一個介面上獲得核准。此處無需採取任何動作。",
      "resolvedDeniedElsewhere": "已在其他地方解決:核准 {ref} 已在另一個介面上被拒絕。此處無需採取任何動作。"
    },
    "bulk": {
      "approvedAll": "已核准全部 {count} 筆核准({choice})。",
      "deniedAll": "已拒絕 {count} 筆核准。",
      "approvedPartial": "已核准 {total} 筆核准中的 {resolved} 筆({choice})。",
      "deniedPartial": "已拒絕 {total} 筆核准中的 {resolved} 筆。",
      "notFound": "找不到全部的待處理核准。"
    },
    "other": {
      "armed": "請描述您對 {count} 筆待處理核准的答覆;您的下一則訊息將被擷取為決定內容。",
      "deniedWithReason": "已拒絕 {count} 筆核准。您的答覆已轉達給代理程式。",
      "referencedNotFound": "找不到所參考核准的待處理核准。"
    }
  },
  "connections": {
    "title": "通用連線子系統",
    "connectedSuccess": "已成功連線至 **{target}**！",
    "disconnectedSuccess": "已中斷與 **{target}** 的連線。本機密鑰已清除。",
    "alreadyConnected": "目標 **{target}** 已連線（狀態：`connected`）。",
    "notConnected": "未連線至「{target}」。",
    "unrecognizedTarget": "無法識別目標「{target}」。",
    "rateLimitExceeded": "已超過速率限制：您每分鐘最多可執行 10 次連線指令。請稍候。",
    "apiKeyPrompt": "若要連線 **{target}**，請提供您的 {label}：\n`/connect {id} <your_key>`",
    "localPathPrompt": "若要連線 **{target}**，請指定本機目錄路徑：\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "若要完成 **{target}** 的裝置授權：\n1. 開啟：{url}\n2. 輸入配對代碼：`{code}`",
    "catalogTitle": "可用連線目錄",
    "noActiveConnections": "找不到任何作用中的連線。\n\n• 連線整合服務：`/connect <target>`\n• 檢視可用目錄：`/connections catalog`",
    "usageConnect": "**連線指令用法：**\n`/connect <target> [credential]`\n\n**範例：**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\n使用 `/connections catalog` 檢視所有可用目標。",
    "usageDisconnect": "用法：`/disconnect <target>`\n範例：`/disconnect stripe`",
    "handshakeInProgress": "此目標的連線交握已在進行中。",
    "pathVerificationFailed": "❌ **{target}** 的路徑驗證失敗：{details}",
    "apiKeyVerificationFailed": "❌ **{target}** 的驗證偵測失敗：{details}",
    "oauthClickLink": "🔗 **連線 {target}：**\n點擊下方連結以授權 Zavorth：\n[授權 {target}]({url})",
    "oauthEnded": "⚠️ **{target}** 的 OAuth 授權已結束：{details}",
    "activeConnectionsHeader": "**您的作用中連線（{count}）：**",
    "catalogEmpty": "連線目錄中目前沒有可用的目標。",
    "statusHeader": "**連線健康狀態：**",
    "statusEmpty": "沒有可回報狀態的作用中連線。",
    "guidanceLabel": "💡 **指引：**",
    "reconnectHint": "• 若要重新連線或升級憑證：`/connect {target} <new_credentials>`",
    "disconnectHint": "• 若要中斷連線：`/disconnect {target}`",
    "localPathVerifiedSuffix": "本機目錄已驗證，位於：`{path}`",
    "credentialsVaultSuffix": "憑證已加密並安全地儲存於保存庫中。",
    "secretStoreFailed": "❌ 無法儲存 **{target}** 的加密憑證：{details}",
    "deviceCodeFlowInstructions": "🔑 **連線 {target}（裝置代碼流程）：**\n1. 開啟授權連結：{url}\n2. 在您的瀏覽器中確認授權。\n3. Zavorth 將自動完成交握。",
    "missingDeviceVerificationUrl": "缺少裝置驗證 URL",
    "oauthConnectedSuccess": "✅ 已成功透過 OAuth2 連線至 **{target}**！",
    "oauthExchangeFailed": "❌ OAuth 權杖交換失敗，對象為 **{target}**：{details}",
    "oauthListenerFailed": "⚠️ 無法啟動 OAuth 回呼監聽器：{details}",
    "oauthConfigActive": "**{target}** 的 OAuth 設定已啟用。",
    "catalogConnectHint": "若要連線任何目標，請輸入：`/connect <target>`",
    "statusLabel": "狀態",
    "healthLabel": "健康狀態",
    "authLabel": "驗證",
    "connectedAtLabel": "連線時間",
    "disconnectServiceHint": "• 中斷服務連線：`/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "{id} 的人格姿態已更新。",
    "memoryInspected": "{id} 的記憶圖譜：共 {count} 筆條目。",
    "memoryCleared": "{id} 的記憶已清除。",
    "pipelineStarted": "管線已啟動：{chain}。",
    "invalidSyntax": "語法無效。預期格式：/bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "在註冊表中找不到人格 {id}。"
  },
  "commands": {
    "redeem": {
      "title": "優惠券兌換",
      "missing_summary": "缺少優惠券代碼。",
      "missing_code": "請提供優惠券代碼：/redeem <CODE>",
      "failed_title": "兌換失敗",
      "success_title": "優惠券兌換成功！",
      "permissions_granted": "已授予權限",
      "view_menu": "查看新選單",
      "usage_title": "使用說明",
      "success": "優惠券「{label}」兌換成功。權限已更新。",
      "failed": "兌換失敗：{reason}"
    }
  },
  "services": {
    "cards": {
      "title": "需要核准：{subject}",
      "item": "項目 #{ordinal} · {subject}",
      "ref": "參照：{shortId}",
      "useButtons": "請使用下方按鈕，或回覆 {approve} · {reject}。",
      "noButtons": "此介面沒有可點擊的按鈕。請回覆：",
      "listPending": "/perm — 列出待核准項目",
      "actions": {
        "approve": {
          "once": "✓ 核准",
          "session": "✓ 本次工作階段核准",
          "workspace": "✓ 此工作區核准",
          "persistent": "✓ 永久核准"
        },
        "reject": "✗ 拒絕"
      },
      "queueTitle": "待核准 ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "無法將變更套用至 {path}。已寫入的檔案已還原為先前的內容。",
        "change_id_not_found": "找不到變更 ID。未執行任何還原。",
        "change_id_other_user": "此變更由另一位已授權使用者建立，無法在此處還原。",
        "changeset_applied": "變更集已套用至 {count} 個檔案。",
        "changeset_failed": "無法完成變更集的套用。",
        "file_changed": "檔案 {path} 在產生預覽後已有變動。請產生新的預覽，以免套用過時的修補。",
        "rollback_completed": "還原完成：已還原 {count} 個檔案。",
        "rollback_interrupted": "還原在 {path} 處中斷：{reason}。已處理的檔案仍維持還原狀態。",
        "validation_failed_again": "{path} 的驗證再次失敗。該變更未被套用。"
      },
      "preview": {
        "build_failed": "深度建置驗證失敗：{reason}",
        "change_blocked": "已封鎖 {path} 的變更：{reason}",
        "changeset_validation_failed": "{path} 驗證失敗；未產生預覽。",
        "deep_validation_blocked": "深度驗證封鎖了 {path} 的變更。",
        "inform_goal": "請描述您希望自我修改達成的目標。",
        "no_safe_files": "找不到可針對此目標安全修改的檔案。",
        "no_registry": "預覽已記錄。此執行環境沒有中央核准登錄檔，因此此處無需做出決定。"
      }
    }
  },
  "command": {
    "backup": {
      "description": "備份",
      "reset": "重設狀態"
    },
    "channels": {
      "description": "已連線的頻道",
      "doctor": "頻道診斷",
      "gateway": "頻道閘道",
      "message": "發送頻道訊息",
      "pair": "配對頻道",
      "status": "頻道狀態",
      "webhooks": "頻道 Webhook"
    },
    "chat": {
      "description": "與代理人聊天"
    },
    "config": {
      "description": "設定",
      "locale": "語言設定",
      "rules": "規則",
      "setup": "引導式設定",
      "skin": "外觀"
    },
    "daemon": {
      "deploy": "部署守護程序",
      "description": "守護程序生命週期",
      "start": "啟動守護程序",
      "status": "守護程序狀態",
      "stop": "停止守護程序"
    },
    "docs": {
      "description": "文件"
    },
    "doctor": {
      "description": "系統診斷",
      "dns": "DNS 檢查",
      "explain": "解釋檢查項",
      "proxy": "代理檢查"
    },
    "help": {
      "description": "命令說明"
    },
    "home": {
      "description": "簡要狀態和下一步"
    },
    "install": {
      "browse": "瀏覽附加元件",
      "description": "安裝附加元件",
      "packages": "管理套件",
      "plugins": "管理外掛",
      "skills": "管理技能"
    },
    "memory": {
      "description": "記憶體層",
      "search": "搜尋記憶體"
    },
    "network": {
      "description": "網路",
      "nodes": "網格節點",
      "satellite": "衛星"
    },
    "security": {
      "description": "安全性",
      "pairing": "配對",
      "qr": "QR 碼",
      "sandbox": "沙盒",
      "secrets": "機密"
    },
    "tasks": {
      "board": "任務板",
      "cron": "排程任務",
      "description": "任務與自動化",
      "goals": "目標",
      "swarm": "平行工作",
      "workflows": "工作流程"
    },
    "version": {
      "description": "產品版本"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "尋找動作",
          "preview": "預覽動作"
        },
        "approvals": {
          "open": "檢視核准"
        },
        "diff": {
          "open": "開啟差異"
        },
        "ide": {
          "open": "在編輯器中開啟"
        },
        "providers": {
          "pick": "選擇模型"
        },
        "sandbox": {
          "status": "沙盒狀態"
        },
        "satellite": {
          "foundation": "檢查裝置基礎"
        },
        "swarm": {
          "cloud-pool": "檢查群體雲端集區",
          "configure": "設定群體執行",
          "plan": "規劃平行工作"
        },
        "voice": {
          "toggle": "切換語音喚醒"
        }
      }
    },
    "help": {
      "group": {
        "channels": "頻道",
        "config": "設定",
        "core": "基本",
        "operations": "營運",
        "plugins": "外掛",
        "runtime": "執行階段",
        "security": "安全性",
        "system": "系統"
      }
    },
    "panel": {
      "backupHint": "執行 `zavorth backup create` 以建立快照。",
      "channelsHint": "執行 `zavorth channels <name> pair` 以配對頻道。",
      "channelsStatus": "頻道清單由原生路徑 `zavorth channels` 提供。",
      "chatHint": "執行 `zavorth chat` 以啟動終端機聊天。",
      "chatStatus": "互動式聊天工作階段由代理人執行階段啟動。",
      "configHint": "執行 `zavorth config setup` 以開啟引導精靈。",
      "daemonHint": "執行 `zavorth daemon start` 以啟動 24/7 執行階段。",
      "daemonStatus": "守護程序生命週期由原生路徑 `zavorth daemon` 提供。",
      "docsHint": "文件生成由 docs 服務處理。",
      "doctorHint": "執行 `zavorth doctor` 以檢查健康、網路和資料庫。",
      "doctorStatus": "完整的系統診斷由原生路徑 `zavorth doctor` 提供。",
      "helpHint": "執行 `zavorth <command>` 或在聊天中按 /。",
      "installHint": "執行 `zavorth install plugins` 或 `zavorth install skills` 以管理附加元件。",
      "memoryHint": "記憶體搜尋與檢查由 mnemos 服務處理。",
      "networkHint": "網格節點、衛星和 DNS 在這裡檢查。",
      "securityHint": "執行 `zavorth secrets` 或 `zavorth sandbox` 以檢視即時狀態。",
      "securityStatus": "保存庫和沙盒狀態由原生安全性路徑提供。",
      "tasksHint": "任務板、工作流程、目標和 cron 在這裡管理。",
      "versionHint": "執行 `zavorth doctor` 以取得完整的系統診斷。",
      "versionStatus": "產品版本由原生路徑 `zavorth --version` 回報。"
    },
    "shell": {
      "dailyHint": "Enter 傳送。Shift+Enter 換行。/ 開啟命令。v 切換語音。",
      "multilineHint": "Shift+Enter 換行",
      "opsHint": "Tab 切換區段。a 核准。r 拒絕。d 延後。Ctrl+C 安全中斷。",
      "placeholder": "詢問 Zavorth",
      "section": {
        "approvals": "核准",
        "channels": "頻道",
        "chat": "聊天",
        "diffs": "差異",
        "logs": "記錄",
        "memory": "記憶體",
        "providers": "提供者",
        "sandbox": "沙盒",
        "tasks": "工作",
        "voice": "語音"
      }
    }
  }
});
