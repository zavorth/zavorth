/**
 * Generated builtin catalog for "vi" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localization/localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const vi: LocalizationCatalog = overlayOnEnglish({
  "native": {
    "panelChannels": "Kênh Zavorth",
    "envReadiness": "Sẵn sàng môi trường (tokens hiện diện, giá trị ẩn):",
    "nextSteps": "Bước tiếp theo:",
    "tokenEnvSet": "token môi trường đã đặt",
    "notSet": "chưa đặt",
    "channelManifests": "Manifest năng lực (gắn thẻ kênh):",
    "noChannelManifests": "Không tìm thấy manifest năng lực nào gắn thẻ kênh.",
    "tagline": "Runtime tác nhân AI được quản lý, ưu tiên cục bộ",
    "usage": "Cách dùng:",
    "usageHome": "trang chủ sản phẩm (ngoại tuyến)",
    "usageCapability": "chạy một năng lực",
    "usageCode": "mở Code TUI",
    "usageHelp": "màn hình này",
    "usageVersion": "in phiên bản",
    "quickStart": "Khởi động nhanh:",
    "qsDoctor": "chẩn đoán mức sẵn sàng của terminal",
    "qsSetup": "cấu hình nhà cung cấp và mức tin cậy",
    "qsStart": "khởi động runtime được quản lý",
    "qsProviders": "trạng thái nhà cung cấp",
    "qsHome": "trạng thái ngắn và bước tiếp theo",
    "qsCapabilities": "danh sách lệnh đầy đủ",
    "codeTui": "TUI mã:",
    "codeShell": "shell lập trình (tương tác)",
    "codeVersion": "phiên bản Code TUI",
    "commands": "Lệnh:",
    "moreCount": "+{count} nữa",
    "more": "Thêm: zavorth capabilities",
    "panelHelp": "Trợ giúp Zavorth"
  },
  "common": {
    "save": "Lưu",
    "saving": "Đang lưu...",
    "cancel": "Hủy",
    "close": "Đóng",
    "confirm": "Xác nhận",
    "delete": "Xóa",
    "refresh": "Làm mới",
    "retry": "Thử lại",
    "search": "Tìm kiếm...",
    "loading": "Đang tải...",
    "create": "Tạo",
    "creating": "Đang tạo...",
    "clear": "Xóa hết",
    "enabled": "Đã bật",
    "disabled": "Đã tắt",
    "active": "Đang hoạt động",
    "inactive": "Không hoạt động",
    "status": "Trạng thái",
    "actions": "Hành động",
    "details": "Chi tiết",
    "error": "Lỗi",
    "success": "Thành công",
    "none": "Không có"
  },
  "app": {
    "tagline": "Bộ công cụ phát triển AI tự chủ",
    "chat": "Trò chuyện",
    "files": "Tệp",
    "approvals": "Phê duyệt",
    "memory": "Bộ nhớ Mnemos",
    "plugins": "Plugin",
    "channels": "Kênh",
    "settings": "Cài đặt",
    "workboard": "Ma trận Kanban",
    "automations": "Tự động hóa",
    "analytics": "Phân tích",
    "title": "Zavorth cho Máy tính"
  },
  "chat": {
    "placeholder": "Hỏi Zavorth bất cứ điều gì hoặc giao một nhiệm vụ lập trình...",
    "send": "Gửi",
    "stop": "Dừng",
    "clearHistory": "Xóa lịch sử",
    "emptyState": "Chưa có tin nhắn nào. Gửi một yêu cầu để bắt đầu.",
    "tokens": "token",
    "thinking": "Đang suy nghĩ...",
    "errorOccurred": "Đã xảy ra lỗi khi tạo phản hồi."
  },
  "channels": {
    "title": "Cổng Đa Kênh",
    "description": "Cấu hình và giám sát các cầu nối nền tảng nhắn tin bên ngoài.",
    "primaryChannel": "Kênh Chính",
    "telegram": "Cổng Telegram",
    "discord": "Cổng Discord",
    "slack": "Cổng Slack",
    "whatsapp": "Cổng WhatsApp",
    "web": "Bảng Điều Khiển Web",
    "notConfigured": "Chưa Cấu Hình",
    "connected": "Đã Kết Nối",
    "disconnected": "Đã Ngắt Kết Nối"
  },
  "providers": {
    "title": "Bộ định tuyến mô hình LLM",
    "description": "Cấu hình các nhà cung cấp AI chính, thông tin xác thực API và định tuyến dự phòng.",
    "primaryProvider": "Nhà cung cấp chính",
    "primaryModel": "Mô hình chính",
    "fallbackModel": "Mô hình dự phòng",
    "apiKey": "Khóa API",
    "saveRoute": "Lưu tuyến",
    "savedSuccessfully": "Đã lưu tuyến AI thành công.",
    "saveFailed": "Không thể lưu cấu hình tuyến AI.",
    "interview": {
      "choices": {
        "title": "Các hành động khả dụng:"
      },
      "unreachable": {
        "title": "Không thể truy cập điểm cuối của nhà cung cấp",
        "desc": "Không thể truy cập URL cơ sở đã chỉ định qua mạng. Vui lòng kiểm tra máy chủ, cổng hoặc kết nối mạng.",
        "choice": {
          "fix_base_url": "Cập nhật URL cơ sở hoặc hostname/port",
          "retry_reachability": "Thử kết nối lại",
          "delegate_agent_reachability": "Yêu cầu Agent Zavorth chẩn đoán và cấu hình"
        }
      },
      "tlsFailure": {
        "title": "Lỗi bắt tay TLS / SSL",
        "desc": "Xác minh chứng chỉ SSL/TLS thất bại hoặc điểm cuối đang phục vụ HTTP thuần trên HTTPS URL.",
        "choice": {
          "switch_to_http": "Chuyển giao thức sang HTTP thuần",
          "allow_self_signed": "Chấp nhận chứng chỉ self-signed TLS tự ký cho nhà cung cấp này",
          "delegate_agent_tls": "Yêu cầu Agent Zavorth cấu hình tham số TLS"
        }
      },
      "authRejected": {
        "title": "Xác thực bị từ chối (HTTP 401)",
        "desc": "Nhà cung cấp đã từ chối thông tin xác thực của yêu cầu. Khóa API bị thiếu, không hợp lệ hoặc yêu cầu định dạng tiêu đề ủy quyền tùy chỉnh.",
        "choice": {
          "update_api_key": "Cung cấp hoặc cập nhật khóa API",
          "custom_auth_header": "Thay đổi định dạng tiêu đề ủy quyền",
          "disable_auth": "Sử dụng chế độ không xác thực (Cục bộ / Không có khóa API)"
        }
      },
      "forbidden": {
        "title": "Truy cập bị cấm (HTTP 403)",
        "desc": "Máy chủ đã nhận yêu cầu nhưng từ chối ủy quyền. Điều này có thể do tín dụng API không đủ, thiếu tiêu đề tổ chức hoặc giới hạn IP.",
        "choice": {
          "set_org_header": "Thêm tiêu đề tổ chức hoặc dự án",
          "update_api_key_forbidden": "Sử dụng khóa API khác với quyền cao hơn",
          "delegate_agent_forbidden": "Yêu cầu Agent Zavorth điều tra quyền API"
        }
      },
      "nonJson": {
        "title": "Đã nhận phản hồi không phải JSON",
        "desc": "Endpoint trả về HTML hoặc văn bản thuần thay vì JSON. URL cơ sở có thể đang trỏ đến bảng điều khiển web thay vì gốc API.",
        "choice": {
          "adjust_base_path": "Điều chỉnh đường dẫn URL API cơ sở",
          "switch_to_stdio": "Chuyển sang giao thức tiến trình stdio command-line",
          "delegate_agent_nonjson": "Yêu cầu Zavorth Agent viết bộ điều hợp tùy chỉnh"
        }
      },
      "noModelListing": {
        "title": "Khám phá mô hình thất bại (Không có mô hình nào được liệt kê)",
        "desc": "Endpoint không cung cấp endpoint /v1/models chuẩn hoặc trả về danh sách mô hình trống.",
        "choice": {
          "custom_models_endpoint": "Chỉ định đường dẫn endpoint khám phá mô hình thay thế",
          "manual_model_ids": "Nhập ID mô hình thủ công",
          "test_direct_chat_model": "Kiểm tra trò chuyện trực tiếp với một ID mô hình cụ thể",
          "delegate_agent_models": "Yêu cầu Zavorth Agent nghiên cứu các mô hình khả dụng"
        }
      },
      "unexpectedEnvelope": {
        "title": "Phong bì Yêu cầu/Phản hồi không như mong đợi",
        "desc": "Endpoint đã phản hồi bằng JSON, nhưng lược đồ phản hồi không khớp với định dạng dây tương thích OpenAI chuẩn.",
        "choice": {
          "declarative_wire_mapping": "Cấu hình ánh xạ trường khai báo (Wire Schema Compiler)",
          "switch_known_protocol": "Chuyển sang bộ điều hợp giao thức gốc đã biết",
          "delegate_agent_envelope": "Yêu cầu Zavorth Agent viết bộ điều hợp tùy chỉnh (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Bộ nhớ bền vững Mnemos",
    "description": "Sự kiện ngữ cảnh, truy hồi vector ngữ nghĩa và lưu trữ tri thức cross-session.",
    "searchFacts": "Tìm kiếm các sự kiện đã ghi nhớ...",
    "recall": "Truy hồi Tri thức",
    "forget": "Quên Sự kiện",
    "totalFacts": "Tổng số Sự kiện",
    "noFactsRecorded": "Chưa ghi nhận sự kiện bộ nhớ nào."
  },
  "kanban": {
    "title": "Ma Trận Kanban Swarm",
    "description": "Tiến trình DAG của tác vụ theo thời gian thực, phân công worker và trạng thái sửa chữa.",
    "backlog": "Tồn đọng",
    "inProgress": "Đang thực hiện",
    "review": "Xem xét",
    "autoRepairLane": "Tự động sửa chữa",
    "done": "Hoàn thành",
    "createTask": "Tác vụ mới",
    "taskTitle": "Tiêu đề tác vụ",
    "priority": "Mức ưu tiên"
  },
  "autoRepair": {
    "title": "Tự động sửa chữa vòng kín",
    "description": "Chẩn đoán tự động, tạo bản vá, xác thực kiểm thử và khôi phục bằng rollback.",
    "resolvingFailure": "Đang xử lý sự cố...",
    "patchApplied": "Đã áp dụng bản vá chính xác.",
    "testsPassing": "Các bài kiểm thử xác minh đang đạt.",
    "rollbackRecovered": "Đã khôi phục an toàn bằng rollback chính xác.",
    "incidentHistory": "Lịch sử sự cố"
  },
  "codeGraph": {
    "title": "Đồ thị mã nguồn AST",
    "description": "Định nghĩa ký hiệu, phụ thuộc caller của cross-file và phân tích tác động.",
    "symbolsIndexed": "Ký hiệu đã được lập chỉ mục",
    "callGraph": "Đồ thị gọi hàm",
    "impactAnalysis": "Phân tích tác động",
    "callerDependencies": "Phụ thuộc Caller"
  },
  "diffReview": {
    "title": "Đánh giá Diff suy đoán",
    "description": "Chấm điểm rủi ro trước khi commit, bảo vệ hợp đồng và kiểm toán bảo mật.",
    "riskRating": "Xếp hạng rủi ro",
    "securityAudit": "Kiểm toán bảo mật",
    "secretCheck": "Kiểm tra rò rỉ bí mật",
    "breakingChanges": "Kiểm tra hợp đồng bị phá vỡ",
    "approved": "Đã phê duyệt",
    "rejected": "Đã từ chối"
  },
  "approvals": {
    "title": "Cổng An toàn Thực thi",
    "description": "Xem xét và phê duyệt các lệnh gọi công cụ nhạy cảm, ghi tệp và thực thi shell.",
    "pendingApprovals": "Phê duyệt đang chờ",
    "approve": "Phê duyệt",
    "reject": "Từ chối",
    "riskLevel": "Mức độ rủi ro",
    "commandPreview": "Xem trước Lệnh",
    "noPendingApprovals": "Không có phê duyệt nào đang chờ."
  },
  "settings": {
    "title": "Cài đặt hệ thống",
    "language": "Ngôn ngữ",
    "theme": "Giao diện",
    "logLevel": "Mức ghi log",
    "resetDefaults": "Khôi phục mặc định"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — tham chiếu {ref}",
      "hint": "Sử dụng các điều khiển tương tác, trả lời bằng số của tùy chọn, hoặc mô tả quyết định của bạn bằng lời của riêng bạn.",
      "clarificationNeeded": "Tôi không thể xác định quyết định của bạn một cách chắc chắn. Vui lòng chọn một số tùy chọn hoặc nhấp vào một trong các nút."
    },
    "choices": {
      "header": "Chọn cách xử lý hành động này:",
      "once": "Chạy một lần",
      "session": "Phiên này",
      "always": "Luôn cho phép",
      "defer": "Hoãn / Tạm dừng",
      "deny": "Từ chối",
      "other": "Điều chỉnh / Tùy chỉnh",
      "descriptions": {
        "once": "Chỉ cho phép lần thực thi này",
        "session": "Ghi nhớ cho phiên hiện tại",
        "always": "Ghi nhớ vĩnh viễn cho tool/pattern này",
        "defer": "Tạm dừng thực thi mà không chặn hoặc hủy bỏ",
        "deny": "Chặn thực thi ngay lập tức",
        "other": "Cung cấp chỉ dẫn định hướng hoặc tham số đã thay đổi"
      }
    },
    "receipt": {
      "approved": "Đã phê duyệt {ref} ({choice}).",
      "denied": "Đã từ chối phê duyệt {ref}.",
      "notFound": "Không tìm thấy phê duyệt nào đang chờ cho {ref}.",
      "resolvedApprovedElsewhere": "Đã được giải quyết ở nơi khác: phê duyệt {ref} đã được phê duyệt trên một bề mặt khác. Không cần hành động nào ở đây.",
      "resolvedDeniedElsewhere": "Đã được giải quyết ở nơi khác: phê duyệt {ref} đã bị từ chối trên một bề mặt khác. Không cần hành động nào ở đây."
    },
    "bulk": {
      "approvedAll": "Đã phê duyệt tất cả {count} phê duyệt ({choice}).",
      "deniedAll": "Đã từ chối {count} phê duyệt.",
      "approvedPartial": "Đã phê duyệt {resolved} trong tổng số {total} phê duyệt ({choice}).",
      "deniedPartial": "Đã từ chối {resolved} trong tổng số {total} phê duyệt.",
      "notFound": "Không tìm thấy phê duyệt nào đang chờ cho tất cả."
    },
    "other": {
      "armed": "Mô tả câu trả lời của bạn cho {count} phê duyệt đang chờ; tin nhắn tiếp theo của bạn sẽ được ghi lại làm ngữ cảnh quyết định.",
      "deniedWithReason": "Đã từ chối {count} phê duyệt. Câu trả lời của bạn đã được chuyển tiếp đến agent.",
      "referencedNotFound": "Không tìm thấy phê duyệt nào đang chờ cho các phê duyệt được tham chiếu."
    }
  },
  "connections": {
    "title": "Hệ thống con kết nối phổ quát",
    "connectedSuccess": "Đã kết nối với **{target}** thành công!",
    "disconnectedSuccess": "Đã ngắt kết nối khỏi **{target}**. Các bí mật cục bộ đã được xóa sạch.",
    "alreadyConnected": "Đích **{target}** đã được kết nối (trạng thái: `connected`).",
    "notConnected": "Chưa kết nối với '{target}'.",
    "unrecognizedTarget": "Đích '{target}' không được nhận diện.",
    "rateLimitExceeded": "Vượt giới hạn tần suất: Bạn chỉ có thể thực thi tối đa 10 lệnh kết nối mỗi phút. Vui lòng chờ.",
    "apiKeyPrompt": "Để kết nối **{target}**, hãy cung cấp {label} của bạn:\n`/connect {id} <your_key>`",
    "localPathPrompt": "Để kết nối **{target}**, hãy chỉ định đường dẫn thư mục cục bộ:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "Để hoàn tất ủy quyền thiết bị cho **{target}**:\n1. Mở: {url}\n2. Nhập mã ghép nối: `{code}`",
    "catalogTitle": "Danh mục kết nối khả dụng",
    "noActiveConnections": "Không tìm thấy kết nối nào đang hoạt động.\n\n• Kết nối một tích hợp: `/connect <target>`\n• Xem danh mục khả dụng: `/connections catalog`",
    "usageConnect": "**Cách dùng lệnh kết nối:**\n`/connect <target> [credential]`\n\n**Ví dụ:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\nDùng `/connections catalog` để xem tất cả các đích khả dụng.",
    "usageDisconnect": "Cách dùng: `/disconnect <target>`\nVí dụ: `/disconnect stripe`",
    "handshakeInProgress": "Một bắt tay kết nối đang được thực hiện cho đích này.",
    "pathVerificationFailed": "❌ Xác minh đường dẫn thất bại cho **{target}**: {details}",
    "apiKeyVerificationFailed": "❌ Ping xác minh thất bại cho **{target}**: {details}",
    "oauthClickLink": "🔗 **Kết nối {target}:**\nNhấp vào liên kết bên dưới để ủy quyền Zavorth:\n[Ủy quyền {target}]({url})",
    "oauthEnded": "⚠️ Quá trình ủy quyền OAuth đã kết thúc cho **{target}**: {details}",
    "activeConnectionsHeader": "**Các kết nối đang hoạt động của bạn ({count}):**",
    "catalogEmpty": "Hiện không có đích nào khả dụng trong danh mục kết nối.",
    "statusHeader": "**Trạng thái sức khỏe kết nối:**",
    "statusEmpty": "Không có kết nối đang hoạt động nào để báo cáo trạng thái.",
    "guidanceLabel": "💡 **Hướng dẫn:**",
    "reconnectHint": "• Để kết nối lại hoặc nâng cấp thông tin xác thực: `/connect {target} <new_credentials>`",
    "disconnectHint": "• Để ngắt kết nối: `/disconnect {target}`",
    "localPathVerifiedSuffix": "Đã xác minh thư mục cục bộ tại: `{path}`",
    "credentialsVaultSuffix": "Thông tin xác thực đã được mã hóa và lưu trữ an toàn trong vault.",
    "secretStoreFailed": "❌ Lưu trữ thông tin xác thực đã mã hóa cho **{target}** thất bại: {details}",
    "deviceCodeFlowInstructions": "🔑 **Kết nối {target} (Luồng mã thiết bị):**\n1. Mở liên kết ủy quyền: {url}\n2. Xác nhận ủy quyền trong trình duyệt của bạn.\n3. Zavorth sẽ tự động hoàn tất bắt tay.",
    "missingDeviceVerificationUrl": "Thiếu URL xác minh thiết bị URL",
    "oauthConnectedSuccess": "✅ Đã kết nối thành công với **{target}** qua OAuth2!",
    "oauthExchangeFailed": "❌ Trao đổi token OAuth thất bại cho **{target}**: {details}",
    "oauthListenerFailed": "⚠️ Không thể khởi động trình lắng nghe callback OAuth: {details}",
    "oauthConfigActive": "Cấu hình OAuth cho **{target}** đang hoạt động.",
    "catalogConnectHint": "Để kết nối bất kỳ mục tiêu nào, hãy nhập: `/connect <target>`",
    "statusLabel": "Trạng thái",
    "healthLabel": "Sức khỏe",
    "authLabel": "Xác thực",
    "connectedAtLabel": "Thời điểm kết nối",
    "disconnectServiceHint": "• Ngắt kết nối một dịch vụ: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "Đã cập nhật tư thế nhân cách cho {id}.",
    "memoryInspected": "Đồ thị bộ nhớ của {id}: {count} mục.",
    "memoryCleared": "Đã xóa sạch bộ nhớ của {id}.",
    "pipelineStarted": "Đã khởi động pipeline: {chain}.",
    "invalidSyntax": "Cú pháp không hợp lệ. Định dạng mong đợi: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "Không tìm thấy nhân cách {id} trong registry."
  },
  "commands": {
    "redeem": {
      "title": "Đổi phiếu giảm giá",
      "missing_summary": "Thiếu mã phiếu giảm giá.",
      "missing_code": "Vui lòng cung cấp mã phiếu giảm giá: /đổi <CODE>",
      "failed_title": "Đổi thưởng không thành công",
      "success_title": "Phiếu giảm giá đã được đổi thành công!",
      "permissions_granted": "Quyền được cấp",
      "view_menu": "Xem thực đơn mới",
      "usage_title": "Hướng dẫn sử dụng",
      "success": "Phiếu giảm giá \"{label}\" đã được đổi thành công. Đã cập nhật quyền.",
      "failed": "Quy đổi không thành công: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "Cần phê duyệt: {subject}",
      "item": "Mục #{ordinal} · {subject}",
      "ref": "Tham chiếu: {shortId}",
      "useButtons": "Sử dụng các nút bên dưới hoặc trả lời bằng {approve} · {reject}.",
      "noButtons": "Giao diện này không có nút bấm nào có thể nhấp. Hãy trả lời bằng:",
      "listPending": "/perm — liệt kê các phê duyệt đang chờ xử lý",
      "actions": {
        "approve": {
          "once": "✓ Phê duyệt",
          "session": "✓ Phê duyệt cho phiên này",
          "workspace": "✓ Phê duyệt cho không gian làm việc này",
          "persistent": "✓ Phê duyệt vĩnh viễn"
        },
        "reject": "✗ Từ chối"
      },
      "queueTitle": "Phê duyệt đang chờ ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "Không thể áp dụng thay đổi cho {path}. Các tệp đã ghi được khôi phục về nội dung trước đó.",
        "change_id_not_found": "Không tìm thấy id thay đổi. Không có gì được hoàn tác.",
        "change_id_other_user": "Thay đổi này được tạo bởi một người dùng được ủy quyền khác và không thể hoàn tác tại đây.",
        "changeset_applied": "Bộ thay đổi đã được áp dụng trên {count} tệp.",
        "changeset_failed": "Không thể hoàn tất việc áp dụng bộ thay đổi.",
        "file_changed": "Tệp {path} đã thay đổi kể từ khi bản xem trước được tạo. Hãy tạo bản xem trước mới để tránh áp dụng bản vá đã lỗi thời.",
        "rollback_completed": "Đã hoàn tất hoàn tác: {count} tệp đã được khôi phục.",
        "rollback_interrupted": "Hoàn tác bị gián đoạn tại {path}: {reason}. Các tệp đã được xử lý vẫn giữ nguyên trạng thái đã khôi phục.",
        "validation_failed_again": "Xác thực thất bại lần nữa đối với {path}. Thay đổi đã không được áp dụng."
      },
      "preview": {
        "build_failed": "Xác thực bản dựng sâu thất bại: {reason}",
        "change_blocked": "Thay đổi bị chặn đối với {path}: {reason}",
        "changeset_validation_failed": "Xác thực thất bại đối với {path}; bản xem trước đã không được tạo.",
        "deep_validation_blocked": "Xác thực sâu đã chặn thay đổi đối với {path}.",
        "inform_goal": "Hãy mô tả mục tiêu bạn muốn selfmod đạt được.",
        "no_safe_files": "Không tìm thấy tệp an toàn nào để sửa đổi cho mục tiêu này.",
        "no_registry": "Đã ghi lại bản xem trước. Runtime này không có sổ phê duyệt tập trung, nên không có gì để quyết định ở đây."
      }
    }
  },
  "command": {
    "backup": {
      "description": "Bản sao lưu",
      "reset": "Đặt lại trạng thái"
    },
    "channels": {
      "description": "Kênh đã kết nối",
      "doctor": "Chẩn đoán kênh",
      "gateway": "Cổng kênh",
      "message": "Gửi tin nhắn kênh",
      "pair": "Ghép kênh",
      "status": "Trạng thái kênh",
      "webhooks": "Webhook kênh"
    },
    "chat": {
      "description": "Trò chuyện với tác nhân"
    },
    "config": {
      "description": "Cấu hình",
      "locale": "Cài đặt ngôn ngữ",
      "rules": "Quy tắc",
      "setup": "Thiết lập có hướng dẫn",
      "skin": "Hiển thị"
    },
    "daemon": {
      "deploy": "Triển khai daemon",
      "description": "Vòng đời daemon",
      "start": "Bắt đầu daemon",
      "status": "Trạng thái daemon",
      "stop": "Dừng daemon"
    },
    "docs": {
      "description": "Tài liệu"
    },
    "doctor": {
      "description": "Chẩn đoán hệ thống",
      "dns": "Kiểm tra DNS",
      "explain": "Giải thích kiểm tra",
      "proxy": "Kiểm tra proxy"
    },
    "help": {
      "description": "Trợ giúp lệnh"
    },
    "home": {
      "description": "Trạng thái ngắn và bước tiếp theo"
    },
    "install": {
      "browse": "Duyệt tiện ích",
      "description": "Cài đặt tiện ích",
      "packages": "Quản lý gói",
      "plugins": "Quản lý plugin",
      "skills": "Quản lý kỹ năng"
    },
    "memory": {
      "description": "Lớp bộ nhớ",
      "search": "Tìm trong bộ nhớ"
    },
    "network": {
      "description": "Mạng",
      "nodes": "Nút lưới",
      "satellite": "Vệ tinh"
    },
    "security": {
      "description": "Bảo mật",
      "pairing": "Ghép đôi",
      "qr": "Mã QR",
      "sandbox": "Hộp cát",
      "secrets": "Bí mật"
    },
    "tasks": {
      "board": "Bảng nhiệm vụ",
      "cron": "Nhiệm vụ định thời",
      "description": "Nhiệm vụ và tự động hóa",
      "goals": "Mục tiêu",
      "swarm": "Làm việc song song",
      "workflows": "Luồng công việc"
    },
    "version": {
      "description": "Phiên bản sản phẩm"
    }
  },
  "cli": {
    "command": {
      "zavorth": {
        "action": {
          "lookup": "Tìm hành động",
          "preview": "Xem trước hành động"
        },
        "approvals": {
          "open": "Xem xét phê duyệt"
        },
        "diff": {
          "open": "Mở khác biệt"
        },
        "ide": {
          "open": "Mở trong trình soạn thảo"
        },
        "providers": {
          "pick": "Chọn mô hình"
        },
        "sandbox": {
          "status": "Trạng thái hộp cát"
        },
        "satellite": {
          "foundation": "Kiểm tra nền tảng thiết bị"
        },
        "swarm": {
          "cloud-pool": "Kiểm tra cloud pool của swarm",
          "configure": "Cấu hình chạy swarm",
          "plan": "Lập kế hoạch song song"
        },
        "voice": {
          "toggle": "Chuyển đánh thức bằng giọng nói"
        }
      }
    },
    "help": {
      "group": {
        "channels": "Kênh",
        "config": "Cấu hình",
        "core": "Cơ bản",
        "operations": "Vận hành",
        "plugins": "Plugin",
        "runtime": "Thực thi",
        "security": "Bảo mật",
        "system": "Hệ thống"
      }
    },
    "panel": {
      "backupHint": "Chạy `zavorth backup create` để tạo bản sao lưu.",
      "channelsHint": "Chạy `zavorth channels <name> pair` để ghép một kênh.",
      "channelsStatus": "Danh mục kênh được cung cấp bởi đường dẫn gốc `zavorth channels`.",
      "chatHint": "Chạy `zavorth chat` để khởi động giao diện chat terminal.",
      "chatStatus": "Phiên chat tương tác được khởi động bởi runtime tác nhân.",
      "configHint": "Chạy `zavorth config setup` để mở trình hướng dẫn.",
      "daemonHint": "Chạy `zavorth daemon start` để khởi động runtime 24/7.",
      "daemonStatus": "Vòng đời daemon được cung cấp bởi đường dẫn gốc `zavorth daemon`.",
      "docsHint": "Việc tạo tài liệu do dịch vụ docs đảm nhiệm.",
      "doctorHint": "Chạy `zavorth doctor` để kiểm tra sức khỏe, mạng và cơ sở dữ liệu.",
      "doctorStatus": "Chẩn đoán hệ thống đầy đủ được cung cấp bởi đường dẫn gốc `zavorth doctor`.",
      "helpHint": "Chạy `zavorth <command>` hoặc nhấn / trong chat.",
      "installHint": "Chạy `zavorth install plugins` hoặc `zavorth install skills` để quản lý tiện ích.",
      "memoryHint": "Tìm kiếm và kiểm tra bộ nhớ do dịch vụ mnemos đảm nhiệm.",
      "networkHint": "Các nút lưới, vệ tinh và DNS được kiểm tra tại đây.",
      "securityHint": "Chạy `zavorth secrets` hoặc `zavorth sandbox` để xem trạng thái trực tiếp.",
      "securityStatus": "Trạng thái két và hộp cát được cung cấp bởi các đường dẫn bảo mật gốc.",
      "tasksHint": "Bảng nhiệm vụ, luồng công việc, mục tiêu và cron được quản lý tại đây.",
      "versionHint": "Chạy `zavorth doctor` để chẩn đoán hệ thống đầy đủ.",
      "versionStatus": "Phiên bản sản phẩm được báo cáo bởi đường dẫn gốc `zavorth --version`."
    },
    "shell": {
      "dailyHint": "Enter gửi. Shift+Enter thêm dòng. / mở lệnh. v chuyển giọng nói.",
      "multilineHint": "Shift+Enter để thêm dòng mới",
      "opsHint": "Tab chuyển khu vực. a phê duyệt. r từ chối. d hoãn. Ctrl+C dừng an toàn.",
      "placeholder": "Hỏi Zavorth",
      "section": {
        "approvals": "Phê duyệt",
        "channels": "Kênh",
        "chat": "Trò chuyện",
        "diffs": "Khác biệt",
        "logs": "Nhật ký",
        "memory": "Bộ nhớ",
        "providers": "Nhà cung cấp",
        "sandbox": "Hộp cát",
        "tasks": "Nhiệm vụ",
        "voice": "Giọng nói"
      }
    }
  }
});
