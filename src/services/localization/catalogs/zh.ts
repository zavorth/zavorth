/**
 * Generated builtin catalog for "zh" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const zh: LocalizationCatalog = overlayOnEnglish({
  "common": {
    "save": "保存",
    "saving": "正在保存...",
    "cancel": "取消",
    "close": "关闭",
    "confirm": "确认",
    "delete": "删除",
    "refresh": "刷新",
    "retry": "重试",
    "search": "搜索...",
    "loading": "加载中...",
    "create": "创建",
    "creating": "正在创建...",
    "clear": "清除",
    "enabled": "已启用",
    "disabled": "已禁用",
    "active": "活跃",
    "inactive": "不活跃",
    "status": "状态",
    "actions": "操作",
    "details": "详情",
    "error": "错误",
    "success": "成功",
    "none": "无"
  },
  "app": {
    "title": "Zavorth 桌面",
    "tagline": "自主 AI 开发套件",
    "chat": "聊天",
    "files": "文件",
    "approvals": "审批",
    "memory": "Mnemos 记忆",
    "plugins": "插件",
    "channels": "频道",
    "settings": "设置",
    "workboard": "看板矩阵",
    "automations": "自动化",
    "analytics": "分析"
  },
  "chat": {
    "placeholder": "向 Zavorth 提问或分配编程任务……",
    "send": "发送",
    "stop": "停止",
    "clearHistory": "清除历史记录",
    "emptyState": "暂无消息。发送提示词以开始。",
    "tokens": "词元",
    "thinking": "思考中……",
    "errorOccurred": "生成响应时发生错误。"
  },
  "channels": {
    "title": "多渠道网关",
    "description": "配置和监控外部消息平台桥接。",
    "primaryChannel": "主要渠道",
    "telegram": "Telegram 网关",
    "discord": "Discord 网关",
    "slack": "Slack 网关",
    "whatsapp": "WhatsApp 网关",
    "web": "网页控制台",
    "notConfigured": "未配置",
    "connected": "已连接",
    "disconnected": "已断开"
  },
  "providers": {
    "title": "LLM 模型路由器",
    "description": "配置主要 AI 提供商、API 凭据和回退路由。",
    "primaryProvider": "主要提供商",
    "primaryModel": "主要模型",
    "fallbackModel": "回退模型",
    "apiKey": "API 密钥",
    "saveRoute": "保存路由",
    "savedSuccessfully": "AI 路由保存成功。",
    "saveFailed": "保存 AI 路由配置失败。",
    "interview": {
      "choices": {
        "title": "可用操作："
      },
      "unreachable": {
        "title": "提供商端点无法访问",
        "desc": "无法通过网络访问指定的基础 URL。请验证主机、端口或网络连接。",
        "choice": {
          "fix_base_url": "更新基础 URL 或 hostname/port",
          "retry_reachability": "重试连接",
          "delegate_agent_reachability": "请求 Zavorth Agent 进行诊断和配置"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL 握手失败",
        "desc": "SSL/TLS 证书验证失败，或该端点在 HTTPS URL 上提供纯 HTTP 服务。",
        "choice": {
          "switch_to_http": "将协议切换为纯 HTTP",
          "allow_self_signed": "接受此提供商的 self-signed TLS 证书",
          "delegate_agent_tls": "请求 Zavorth Agent 配置 TLS 参数"
        }
      },
      "authRejected": {
        "title": "身份验证被拒绝（HTTP 401）",
        "desc": "提供商拒绝了请求凭据。API 密钥缺失、无效，或需要自定义授权标头格式。",
        "choice": {
          "update_api_key": "提供或更新 API 密钥",
          "custom_auth_header": "更改授权标头格式",
          "disable_auth": "使用无身份验证模式（本地 / 无 API 密钥）"
        }
      },
      "forbidden": {
        "title": "访问被禁止（HTTP 403）",
        "desc": "服务器已收到请求但拒绝授权。这可能表示 API 额度不足、缺少组织标头或存在 IP 限制。",
        "choice": {
          "set_org_header": "添加组织或项目标头",
          "update_api_key_forbidden": "使用具有更高权限的其他 API 密钥",
          "delegate_agent_forbidden": "请求 Zavorth Agent 调查 API 权限"
        }
      },
      "nonJson": {
        "title": "收到非 JSON 响应",
        "desc": "端点返回了 HTML 或纯文本，而非 JSON。基础 URL 可能指向的是 Web 仪表板，而不是 API 的根路径。",
        "choice": {
          "adjust_base_path": "调整基础 URL API 路径",
          "switch_to_stdio": "切换到 command-line stdio 进程协议",
          "delegate_agent_nonjson": "请 Zavorth Agent 编写自定义适配器"
        }
      },
      "noModelListing": {
        "title": "模型发现失败（未列出任何模型）",
        "desc": "该端点未提供标准的 /v1/models 端点，或返回了空的模型列表。",
        "choice": {
          "custom_models_endpoint": "指定替代的模型发现端点路径",
          "manual_model_ids": "手动输入模型 ID",
          "test_direct_chat_model": "使用指定的模型 ID 测试直接对话",
          "delegate_agent_models": "请 Zavorth Agent 调研可用的模型"
        }
      },
      "unexpectedEnvelope": {
        "title": "意外的请求/响应封装格式",
        "desc": "端点以 JSON 响应，但响应架构与标准的 OpenAI 兼容线路格式不匹配。",
        "choice": {
          "declarative_wire_mapping": "配置声明式字段映射（线路架构编译器）",
          "switch_known_protocol": "切换到已知的原生协议适配器",
          "delegate_agent_envelope": "请 Zavorth Agent 编写自定义适配器（门 3）"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos 持久记忆",
    "description": "上下文事实、语义向量回忆以及 cross-session 知识存储。",
    "searchFacts": "搜索已记住的事实...",
    "recall": "回忆知识",
    "forget": "遗忘事实",
    "totalFacts": "事实总数",
    "noFactsRecorded": "尚未记录任何记忆事实。"
  },
  "kanban": {
    "title": "群组看板矩阵",
    "description": "实时任务 DAG 进度、工作者分配和修复状态。",
    "backlog": "待办事项",
    "inProgress": "进行中",
    "review": "审核",
    "autoRepairLane": "自动修复",
    "done": "已完成",
    "createTask": "新建任务",
    "taskTitle": "任务标题",
    "priority": "优先级"
  },
  "autoRepair": {
    "title": "闭环自动修复",
    "description": "自主诊断、补丁生成、测试验证和回滚恢复。",
    "resolvingFailure": "正在解决事件故障...",
    "patchApplied": "精准补丁已应用。",
    "testsPassing": "验证测试通过。",
    "rollbackRecovered": "精准回滚已安全恢复。",
    "incidentHistory": "事件历史"
  },
  "codeGraph": {
    "title": "AST 代码库图谱",
    "description": "符号定义、cross-file 调用方依赖关系以及影响分析。",
    "symbolsIndexed": "已索引符号",
    "callGraph": "调用图",
    "impactAnalysis": "影响分析",
    "callerDependencies": "调用方依赖关系"
  },
  "diffReview": {
    "title": "推测性差异审查",
    "description": "提交前风险评分、契约保护与安全审计。",
    "riskRating": "风险评级",
    "securityAudit": "安全审计",
    "secretCheck": "密钥泄漏检查",
    "breakingChanges": "破坏性契约检查",
    "approved": "已批准",
    "rejected": "已拒绝"
  },
  "approvals": {
    "title": "执行安全门",
    "description": "审查并批准敏感的工具调用、文件写入和 Shell 执行。",
    "pendingApprovals": "待审批",
    "approve": "批准",
    "reject": "拒绝",
    "riskLevel": "风险等级",
    "commandPreview": "命令预览",
    "noPendingApprovals": "没有待处理的审批。"
  },
  "settings": {
    "title": "系统设置",
    "language": "语言",
    "theme": "主题",
    "logLevel": "日志级别",
    "resetDefaults": "恢复默认设置"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — 参考 {ref}",
      "hint": "使用交互控件、回复选项编号，或用您自己的话描述您的决定。",
      "clarificationNeeded": "我无法确定您的决定。请选择一个选项编号或点击其中一个按钮。"
    },
    "choices": {
      "header": "选择如何处理此操作：",
      "once": "仅运行一次",
      "session": "本次会话",
      "always": "始终允许",
      "defer": "推迟 / 暂停",
      "deny": "拒绝",
      "other": "调整 / 自定义",
      "descriptions": {
        "once": "仅允许本次执行",
        "session": "在当前会话中记住",
        "always": "针对此 tool/pattern 永久记住",
        "defer": "暂停执行，既不阻止也不取消",
        "deny": "立即阻止执行",
        "other": "提供引导指令或修改后的参数"
      }
    },
    "receipt": {
      "approved": "已批准 {ref} ({choice})。",
      "denied": "已拒绝批准 {ref}。",
      "notFound": "未找到 {ref} 的待处理批准。",
      "resolvedApprovedElsewhere": "已在别处解决：批准 {ref} 已在另一界面获得批准。此处无需任何操作。",
      "resolvedDeniedElsewhere": "已在别处解决：批准 {ref} 已在另一界面被拒绝。此处无需任何操作。"
    },
    "bulk": {
      "approvedAll": "已批准全部 {count} 项批准 ({choice})。",
      "deniedAll": "已拒绝 {count} 项批准。",
      "approvedPartial": "已批准 {total} 项批准中的 {resolved} 项 ({choice})。",
      "deniedPartial": "已拒绝 {total} 项批准中的 {resolved} 项。",
      "notFound": "未找到任何待处理的批准。"
    },
    "other": {
      "armed": "请描述您对 {count} 项待处理批准的答复；您的下一条消息将被捕获为决定上下文。",
      "deniedWithReason": "已拒绝 {count} 项批准。您的答复已转达给代理。",
      "referencedNotFound": "未找到所引用批准的待处理批准。"
    }
  },
  "connections": {
    "title": "通用连接子系统",
    "connectedSuccess": "已成功连接到 **{target}**！",
    "disconnectedSuccess": "已断开与 **{target}** 的连接。本地密钥已清除。",
    "alreadyConnected": "目标 **{target}** 已连接（状态：`connected`）。",
    "notConnected": "未连接到'{target}'。",
    "unrecognizedTarget": "无法识别目标'{target}'。",
    "rateLimitExceeded": "超出速率限制：您每分钟最多可执行10条连接命令。请稍候。",
    "apiKeyPrompt": "要连接 **{target}**，请提供您的 {label}：\n`/connect {id} <your_key>`",
    "localPathPrompt": "要连接 **{target}**，请指定本地目录路径：\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "要完成 **{target}** 的设备授权：\n1. 打开：{url}\n2. 输入配对码：`{code}`",
    "catalogTitle": "可用连接目录",
    "noActiveConnections": "未找到活动连接。\n\n• 连接集成：`/connect <target>`\n• 查看可用目录：`/connections catalog`",
    "usageConnect": "**连接命令用法：**\n`/connect <target> [credential]`\n\n**示例：**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\n使用 `/connections catalog` 查看所有可用目标。",
    "usageDisconnect": "用法：`/disconnect <target>`\n示例：`/disconnect stripe`",
    "handshakeInProgress": "此目标的连接握手已在进行中。",
    "pathVerificationFailed": "❌ **{target}** 的路径验证失败：{details}",
    "apiKeyVerificationFailed": "❌ **{target}** 的验证探测失败：{details}",
    "oauthClickLink": "🔗 **连接 {target}：**\n点击下方链接以授权 Zavorth：\n[授权 {target}]({url})",
    "oauthEnded": "⚠️ **{target}** 的 OAuth 授权已结束：{details}",
    "activeConnectionsHeader": "**您的活动连接（{count}）：**",
    "catalogEmpty": "连接目录中当前没有可用目标。",
    "statusHeader": "**连接健康状态：**",
    "statusEmpty": "没有可报告状态的活动连接。",
    "guidanceLabel": "💡 **指导：**",
    "reconnectHint": "• 要重新连接或升级凭据：`/connect {target} <new_credentials>`",
    "disconnectHint": "• 要断开连接：`/disconnect {target}`",
    "localPathVerifiedSuffix": "本地目录已验证：`{path}`",
    "credentialsVaultSuffix": "凭据已加密并安全存储在保险库中。",
    "secretStoreFailed": "❌ 为 **{target}** 存储加密凭据失败：{details}",
    "deviceCodeFlowInstructions": "🔑 **连接 {target}（设备码流程）：**\n1. 打开授权链接：{url}\n2. 在浏览器中确认授权。\n3. Zavorth 将自动完成握手。",
    "missingDeviceVerificationUrl": "缺少设备验证 URL",
    "oauthConnectedSuccess": "✅ 已通过 OAuth2 成功连接到 **{target}**！",
    "oauthExchangeFailed": "❌ OAuth 为 **{target}** 交换令牌失败：{details}",
    "oauthListenerFailed": "⚠️ 无法启动 OAuth 回调监听器：{details}",
    "oauthConfigActive": "**{target}** 的 OAuth 配置已激活。",
    "catalogConnectHint": "要连接任何目标，请输入：`/connect <target>`",
    "statusLabel": "状态",
    "healthLabel": "健康",
    "authLabel": "认证",
    "connectedAtLabel": "连接时间",
    "disconnectServiceHint": "• 断开服务连接：`/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "已为 {id} 更新人格姿态。",
    "memoryInspected": "{id} 的记忆图：共 {count} 条记录。",
    "memoryCleared": "已为 {id} 清除记忆。",
    "pipelineStarted": "流水线已启动：{chain}。",
    "invalidSyntax": "语法无效。预期格式：/bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "在注册表中未找到人格 {id}。"
  },
  "commands": {
    "redeem": {
      "title": "优惠券兑换",
      "missing_summary": "缺少优惠券代码。",
      "missing_code": "请提供优惠券代码：/redeem <CODE>",
      "failed_title": "兑换失败",
      "success_title": "优惠券兑换成功！",
      "permissions_granted": "已授予的权限",
      "view_menu": "查看新菜单",
      "usage_title": "使用说明",
      "success": "优惠券 \"{label}\" 兑换成功。权限已更新。",
      "failed": "兑换失败：{reason}"
    }
  },
  "services": {
    "cards": {
      "title": "需要批准：{subject}",
      "item": "项目 #{ordinal} · {subject}",
      "ref": "参考：{shortId}",
      "useButtons": "请使用下方按钮，或回复 {approve} · {reject}。",
      "noButtons": "此界面没有可点击的按钮。请回复：",
      "listPending": "/perm — 列出待批准的请求",
      "actions": {
        "approve": {
          "once": "✓ 批准",
          "session": "✓ 在本次会话中批准",
          "workspace": "✓ 在此工作区中批准",
          "persistent": "✓ 永久批准"
        },
        "reject": "✗ 拒绝"
      },
      "queueTitle": "待审批 ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "无法将更改应用到 {path}。已写入的文件已恢复为之前的内容。",
        "change_id_not_found": "未找到更改 ID。未执行任何回滚。",
        "change_id_other_user": "此更改由另一位授权用户创建，无法在此处回滚。",
        "changeset_applied": "变更集已应用于 {count} 个文件。",
        "changeset_failed": "无法完成变更集的应用。",
        "file_changed": "文件 {path} 在生成预览后已发生更改。请生成新的预览，以避免应用过时的补丁。",
        "rollback_completed": "回滚完成：已恢复 {count} 个文件。",
        "rollback_interrupted": "回滚在 {path} 处中断：{reason}。已处理的文件保持已恢复状态。",
        "validation_failed_again": "{path} 的验证再次失败。该更改未被应用。"
      },
      "preview": {
        "build_failed": "深度构建验证失败：{reason}",
        "change_blocked": "{path} 的更改已被阻止：{reason}",
        "changeset_validation_failed": "{path} 的验证失败；预览未生成。",
        "deep_validation_blocked": "深度验证阻止了 {path} 的更改。",
        "inform_goal": "请描述您希望 selfmod 实现的目标。",
        "no_safe_files": "未找到可针对此目标安全修改的文件。",
        "no_registry": "已记录预览。此运行时没有中央审批注册表，因此这里无需做出任何决定。"
      }
    }
  },
  "native": {
    "tagline": "本地优先治理的 AI 智能体运行时",
    "usage": "用法：",
    "usageHome": "产品主页（离线）",
    "usageCapability": "运行一项能力",
    "usageCode": "打开 Code TUI",
    "usageHelp": "此屏幕",
    "usageVersion": "打印版本",
    "quickStart": "快速开始：",
    "qsDoctor": "诊断终端就绪状态",
    "qsSetup": "配置提供者和信任",
    "qsStart": "启动受管运行时",
    "qsProviders": "提供者状态",
    "qsHome": "简短状态和下一步",
    "qsCapabilities": "完整命令列表",
    "codeShell": "编码 shell（交互式）",
    "codeVersion": "Code TUI 版本",
    "commands": "命令：",
    "moreCount": "+{count} 更多",
    "more": "更多：zavorth 功能",
    "panelHelp": "Zavorth 帮助",
    "panelChannels": "Zavorth 频道",
    "envReadiness": "环境就绪（已提供令牌，值已隐藏）：",
    "nextSteps": "下一步：",
    "tokenEnvSet": "令牌环境已设置",
    "notSet": "未设置",
    "channelManifests": "功能清单（channel-tagged）：",
    "noChannelManifests": "未找到 channel-tagged 功能清单。",
    "codeTui": "Code TUI："
  },
  "command": {
    "home": {
      "description": "简要状态和下一步"
    },
    "chat": {
      "description": "与代理聊天"
    },
    "channels": {
      "description": "已连接的渠道",
      "pair": "配对渠道",
      "status": "渠道状态",
      "doctor": "渠道诊断",
      "message": "发送渠道消息",
      "webhooks": "渠道 Webhook",
      "gateway": "渠道网关"
    },
    "memory": {
      "description": "内存层",
      "search": "搜索内存"
    },
    "install": {
      "description": "安装加载项",
      "plugins": "管理插件",
      "skills": "管理技能",
      "packages": "管理包",
      "browse": "浏览加载项"
    },
    "daemon": {
      "description": "守护进程生命周期",
      "start": "启动守护进程",
      "stop": "停止守护进程",
      "status": "守护进程状态",
      "deploy": "部署守护进程"
    },
    "doctor": {
      "description": "系统诊断",
      "explain": "解释检查项",
      "dns": "DNS 检查",
      "proxy": "代理检查"
    },
    "tasks": {
      "description": "任务与自动化",
      "board": "任务板",
      "workflows": "工作流",
      "goals": "目标",
      "cron": "计划任务",
      "swarm": "并行工作"
    },
    "config": {
      "description": "配置",
      "setup": "引导式设置",
      "locale": "语言设置",
      "skin": "外观",
      "rules": "规则"
    },
    "security": {
      "description": "安全",
      "secrets": "机密",
      "sandbox": "沙盒",
      "pairing": "配对",
      "qr": "二维码"
    },
    "network": {
      "description": "网络",
      "nodes": "网格节点",
      "satellite": "卫星"
    },
    "docs": {
      "description": "文档"
    },
    "backup": {
      "description": "备份",
      "reset": "重置状态"
    },
    "help": {
      "description": "命令帮助"
    },
    "version": {
      "description": "产品版本"
    }
  },
  "cli": {
    "help": {
      "group": {
        "core": "基本",
        "channels": "渠道",
        "runtime": "运行时",
        "plugins": "插件",
        "system": "系统",
        "operations": "运营",
        "config": "配置",
        "security": "安全"
      }
    },
    "shell": {
      "placeholder": "询问 Zavorth",
      "multilineHint": "Shift+Enter 换行",
      "dailyHint": "Enter 发送。Shift+Enter 换行。/ 打开命令。v 切换语音。",
      "opsHint": "Tab 切换区域。a 批准。r 拒绝。d 推迟。Ctrl+C 安全中断。",
      "section": {
        "chat": "聊天",
        "approvals": "审批",
        "diffs": "差异",
        "tasks": "任务",
        "memory": "内存",
        "providers": "提供程序",
        "channels": "渠道",
        "voice": "语音",
        "sandbox": "沙盒",
        "logs": "日志"
      }
    },
    "command": {
      "zavorth": {
        "action": {
          "lookup": "查找操作",
          "preview": "预览操作"
        },
        "approvals": {
          "open": "查看审批"
        },
        "diff": {
          "open": "打开差异"
        },
        "ide": {
          "open": "在编辑器中打开"
        },
        "providers": {
          "pick": "选择模型"
        },
        "sandbox": {
          "status": "沙盒状态"
        },
        "satellite": {
          "foundation": "检查设备基础"
        },
        "swarm": {
          "cloud-pool": "检查群体云池",
          "configure": "配置群体运行",
          "plan": "规划并行工作"
        },
        "voice": {
          "toggle": "切换语音唤醒"
        }
      }
    },
    "panel": {
      "chatStatus": "交互式聊天会话由代理运行时启动。",
      "chatHint": "运行 `zavorth chat` 启动终端聊天。",
      "channelsStatus": "渠道清单由原生路径 `zavorth channels` 提供。",
      "channelsHint": "运行 `zavorth channels <name> pair` 配对渠道。",
      "memoryHint": "内存搜索和检查由 mnemos 服务处理。",
      "installHint": "运行 `zavorth install plugins` 或 `zavorth install skills` 管理加载项。",
      "daemonStatus": "守护进程生命周期由原生路径 `zavorth daemon` 提供。",
      "daemonHint": "运行 `zavorth daemon start` 启动全天候运行时。",
      "doctorStatus": "完整的系统诊断由原生路径 `zavorth doctor` 提供。",
      "doctorHint": "运行 `zavorth doctor` 检查健康、网络和数据库。",
      "tasksHint": "任务板、工作流、目标和定时任务在此管理。",
      "configHint": "运行 `zavorth config setup` 打开引导向导。",
      "securityStatus": "保险库和沙盒状态由原生安全路径提供。",
      "securityHint": "运行 `zavorth secrets` 或 `zavorth sandbox` 查看实时状态。",
      "networkHint": "网格节点、卫星和 DNS 在此检查。",
      "docsHint": "文档生成由 docs 服务处理。",
      "backupHint": "运行 `zavorth backup create` 创建快照。",
      "helpHint": "运行 `zavorth <command>` 或在聊天中按 /。",
      "versionStatus": "产品版本由原生路径 `zavorth --version` 报告。",
      "versionHint": "运行 `zavorth doctor` 获取完整的系统诊断。"
    }
  }
});
