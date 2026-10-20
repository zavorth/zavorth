/**
 * Generated builtin catalog for "ko" (on-demand engine, English overlay).
 * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts
 */
import type { LocalizationCatalog } from '../localeContracts.js';
import { overlayOnEnglish } from './catalogOverlay.js';

export const ko: LocalizationCatalog = overlayOnEnglish({
  "common": {
    "save": "저장",
    "saving": "저장 중...",
    "cancel": "취소",
    "close": "닫기",
    "confirm": "확인",
    "delete": "삭제",
    "refresh": "새로고침",
    "retry": "다시 시도",
    "search": "검색...",
    "loading": "로딩 중...",
    "create": "생성",
    "creating": "생성 중...",
    "clear": "지우기",
    "enabled": "활성화됨",
    "disabled": "비활성화됨",
    "active": "활성",
    "inactive": "비활성",
    "status": "상태",
    "actions": "작업",
    "details": "세부 정보",
    "error": "오류",
    "success": "성공",
    "none": "없음"
  },
  "app": {
    "title": "Zavorth 데스크톱",
    "tagline": "자율 AI 개발 스위트",
    "chat": "채팅",
    "files": "파일",
    "approvals": "승인",
    "memory": "Mnemos 메모리",
    "plugins": "플러그인",
    "channels": "채널",
    "settings": "설정",
    "workboard": "칸반 매트릭스",
    "automations": "자동화",
    "analytics": "분석"
  },
  "chat": {
    "placeholder": "Zavorth에게 무엇이든 물어보거나 코딩 미션을 맡겨 보세요...",
    "send": "보내기",
    "stop": "중지",
    "clearHistory": "기록 지우기",
    "emptyState": "아직 메시지가 없습니다. 프롬프트를 보내 시작하세요.",
    "tokens": "토큰",
    "thinking": "생각 중...",
    "errorOccurred": "응답을 생성하는 중 오류가 발생했습니다."
  },
  "channels": {
    "title": "멀티 채널 게이트웨이",
    "description": "외부 메시징 플랫폼 브리지를 구성하고 모니터링합니다.",
    "primaryChannel": "기본 채널",
    "telegram": "텔레그램 게이트웨이",
    "discord": "디스코드 게이트웨이",
    "slack": "슬랙 게이트웨이",
    "whatsapp": "왓츠앱 게이트웨이",
    "web": "웹 콘솔",
    "notConfigured": "구성되지 않음",
    "connected": "연결됨",
    "disconnected": "연결 해제됨"
  },
  "providers": {
    "title": "LLM 모델 라우터",
    "description": "기본 AI 공급자, API 자격 증명 및 폴백 라우팅을 구성하세요.",
    "primaryProvider": "기본 공급자",
    "primaryModel": "기본 모델",
    "fallbackModel": "폴백 모델",
    "apiKey": "API 키",
    "saveRoute": "경로 저장",
    "savedSuccessfully": "AI 경로가 성공적으로 저장되었습니다.",
    "saveFailed": "AI 경로 구성을 저장하지 못했습니다.",
    "interview": {
      "choices": {
        "title": "사용 가능한 작업:"
      },
      "unreachable": {
        "title": "공급자 엔드포인트에 연결할 수 없음",
        "desc": "지정된 기본 URL에 네트워크를 통해 연결할 수 없습니다. 호스트, 포트 또는 네트워크 연결을 확인하세요.",
        "choice": {
          "fix_base_url": "기본 URL 또는 hostname/port 업데이트",
          "retry_reachability": "연결 재시도",
          "delegate_agent_reachability": "Zavorth Agent에게 진단 및 구성 요청"
        }
      },
      "tlsFailure": {
        "title": "TLS / SSL 핸드셰이크 실패",
        "desc": "SSL/TLS 인증서 확인에 실패했거나 엔드포인트가 HTTPS URL에서 일반 HTTP를 제공하고 있습니다.",
        "choice": {
          "switch_to_http": "프로토콜을 일반 HTTP로 전환",
          "allow_self_signed": "이 공급자에 대해 self-signed TLS 인증서 허용",
          "delegate_agent_tls": "Zavorth Agent에게 TLS 매개변수 구성 요청"
        }
      },
      "authRejected": {
        "title": "인증 거부됨 (HTTP 401)",
        "desc": "공급자가 요청 자격 증명을 거부했습니다. API 키가 누락되었거나, 유효하지 않거나, 사용자 지정 인증 헤더 형식이 필요합니다.",
        "choice": {
          "update_api_key": "API 키 제공 또는 업데이트",
          "custom_auth_header": "인증 헤더 형식 변경",
          "disable_auth": "비인증 모드 사용 (로컬 / API 키 없음)"
        }
      },
      "forbidden": {
        "title": "액세스 금지됨 (HTTP 403)",
        "desc": "서버가 요청을 수신했지만 권한 부여를 거부했습니다. API 크레딧 부족, 조직 헤더 누락 또는 IP 제한이 원인일 수 있습니다.",
        "choice": {
          "set_org_header": "조직 또는 프로젝트 헤더 추가",
          "update_api_key_forbidden": "상위 권한이 있는 다른 API 키 사용",
          "delegate_agent_forbidden": "Zavorth Agent에게 API 권한 조사 요청"
        }
      },
      "nonJson": {
        "title": "JSON이 아닌 응답 수신됨",
        "desc": "엔드포인트가 JSON 대신 HTML 또는 일반 텍스트를 반환했습니다. 기본 URL가 API 루트가 아닌 웹 대시보드를 가리키고 있을 수 있습니다.",
        "choice": {
          "adjust_base_path": "기본 URL API 경로 조정",
          "switch_to_stdio": "command-line stdio 프로세스 프로토콜로 전환",
          "delegate_agent_nonjson": "Zavorth Agent에게 사용자 정의 어댑터 작성 요청"
        }
      },
      "noModelListing": {
        "title": "모델 검색 실패 (모델 목록 없음)",
        "desc": "엔드포인트가 표준 /v1/models 엔드포인트를 제공하지 않거나 빈 모델 목록을 반환했습니다.",
        "choice": {
          "custom_models_endpoint": "대체 모델 검색 엔드포인트 경로 지정",
          "manual_model_ids": "모델 ID 수동 입력",
          "test_direct_chat_model": "특정 모델 ID로 직접 채팅 테스트",
          "delegate_agent_models": "Zavorth Agent에게 사용 가능한 모델 조사 요청"
        }
      },
      "unexpectedEnvelope": {
        "title": "예상치 못한 요청/응답 엔벌로프",
        "desc": "엔드포인트가 JSON로 응답했지만, 응답 스키마가 표준 OpenAI 호환 와이어 형식과 일치하지 않습니다.",
        "choice": {
          "declarative_wire_mapping": "선언적 필드 매핑 구성 (Wire Schema Compiler)",
          "switch_known_protocol": "알려진 네이티브 프로토콜 어댑터로 전환",
          "delegate_agent_envelope": "Zavorth Agent에게 사용자 정의 어댑터 작성 요청 (Door 3)"
        }
      }
    }
  },
  "mnemos": {
    "title": "Mnemos 영구 메모리",
    "description": "컨텍스트 사실, 의미 벡터 회상, cross-session 지식 저장.",
    "searchFacts": "기억된 사실 검색...",
    "recall": "지식 회상",
    "forget": "사실 잊기",
    "totalFacts": "총 사실 수",
    "noFactsRecorded": "아직 기록된 메모리 사실이 없습니다."
  },
  "kanban": {
    "title": "스웜 칸반 매트릭스",
    "description": "실시간 작업 DAG 진행 상황, 작업자 배정 및 복구 상태입니다.",
    "backlog": "백로그",
    "inProgress": "진행 중",
    "review": "검토",
    "autoRepairLane": "자동 복구",
    "done": "완료",
    "createTask": "새 작업",
    "taskTitle": "작업 제목",
    "priority": "우선순위"
  },
  "autoRepair": {
    "title": "폐쇄 루프 자동 복구",
    "description": "자율 진단, 패치 생성, 테스트 검증 및 롤백 복구.",
    "resolvingFailure": "인시던트 장애를 해결하는 중...",
    "patchApplied": "정밀 패치가 적용되었습니다.",
    "testsPassing": "검증 테스트가 통과되었습니다.",
    "rollbackRecovered": "정밀 롤백이 안전하게 복원되었습니다.",
    "incidentHistory": "인시던트 기록"
  },
  "codeGraph": {
    "title": "AST 코드베이스 그래프",
    "description": "심볼 정의, cross-file 호출자 종속성 및 영향 분석.",
    "symbolsIndexed": "색인된 심볼",
    "callGraph": "호출 그래프",
    "impactAnalysis": "영향 분석",
    "callerDependencies": "호출자 종속성"
  },
  "diffReview": {
    "title": "잠정적 Diff 검토",
    "description": "커밋 전 위험 점수 산정, 계약 보호 및 보안 감사.",
    "riskRating": "위험 등급",
    "securityAudit": "보안 감사",
    "secretCheck": "비밀 유출 검사",
    "breakingChanges": "호환성 불일치 계약 검사",
    "approved": "승인됨",
    "rejected": "거부됨"
  },
  "approvals": {
    "title": "실행 안전 게이트",
    "description": "민감한 도구 호출, 파일 쓰기 및 셸 실행을 검토하고 승인합니다.",
    "pendingApprovals": "대기 중인 승인",
    "approve": "승인",
    "reject": "거부",
    "riskLevel": "위험 수준",
    "commandPreview": "명령 미리 보기",
    "noPendingApprovals": "대기 중인 승인이 없습니다."
  },
  "settings": {
    "title": "시스템 설정",
    "language": "언어",
    "theme": "테마",
    "logLevel": "로그 수준",
    "resetDefaults": "기본값으로 재설정"
  },
  "approval": {
    "prompt": {
      "entry": "{ordinal}[{risk}] {label} — 참조 {ref}",
      "hint": "대화형 컨트롤을 사용하거나, 옵션 번호로 답하거나, 자신의 말로 결정을 설명하세요.",
      "clarificationNeeded": "결정을 확실하게 파악할 수 없습니다. 옵션 번호를 선택하거나 버튼 중 하나를 클릭하세요."
    },
    "choices": {
      "header": "이 작업을 처리할 방법을 선택하세요:",
      "once": "한 번 실행",
      "session": "이 세션",
      "always": "항상 허용",
      "defer": "보류 / 일시 중지",
      "deny": "거부",
      "other": "조정 / 사용자 지정",
      "descriptions": {
        "once": "이번 실행만 허용",
        "session": "현재 세션에서 기억",
        "always": "이 tool/pattern에 대해 영구적으로 기억",
        "defer": "차단하거나 취소하지 않고 실행을 일시 중지",
        "deny": "즉시 실행을 차단",
        "other": "조정 지시 또는 변경된 매개변수 제공"
      }
    },
    "receipt": {
      "approved": "{ref} 승인됨 ({choice}).",
      "denied": "{ref} 승인이 거부됨.",
      "notFound": "{ref}에 대한 대기 중인 승인을 찾을 수 없습니다.",
      "resolvedApprovedElsewhere": "다른 곳에서 처리됨: 승인 {ref}이(가) 다른 화면에서 승인되었습니다. 여기서는 조치가 필요하지 않습니다.",
      "resolvedDeniedElsewhere": "다른 곳에서 처리됨: 승인 {ref}이(가) 다른 화면에서 거부되었습니다. 여기서는 조치가 필요하지 않습니다."
    },
    "bulk": {
      "approvedAll": "모든 {count}건의 승인을 승인함 ({choice}).",
      "deniedAll": "{count}건의 승인을 거부함.",
      "approvedPartial": "{total}건 중 {resolved}건의 승인을 승인함 ({choice}).",
      "deniedPartial": "{total}건 중 {resolved}건의 승인을 거부함.",
      "notFound": "모두에 대해 대기 중인 승인을 찾을 수 없습니다."
    },
    "other": {
      "armed": "{count}건의 대기 중인 승인에 대한 답변을 설명하세요. 다음 메시지가 결정 컨텍스트로 캡처됩니다.",
      "deniedWithReason": "{count}건의 승인을 거부했습니다. 답변이 에이전트에게 전달되었습니다.",
      "referencedNotFound": "참조된 승인에 대해 대기 중인 승인을 찾을 수 없습니다."
    }
  },
  "connections": {
    "title": "범용 연결 서브시스템",
    "connectedSuccess": "**{target}**에 성공적으로 연결되었습니다!",
    "disconnectedSuccess": "**{target}**에서 연결이 해제되었습니다. 로컬 비밀이 삭제되었습니다.",
    "alreadyConnected": "대상 **{target}**는 이미 연결되어 있습니다 (상태: `connected`).",
    "notConnected": "'{target}'에 연결되어 있지 않습니다.",
    "unrecognizedTarget": "대상 '{target}'를 인식할 수 없습니다.",
    "rateLimitExceeded": "요청 한도 초과: 분당 최대 10개의 연결 명령만 실행할 수 있습니다. 잠시 기다려 주세요.",
    "apiKeyPrompt": "**{target}**에 연결하려면 {label}를 제공하세요:\n`/connect {id} <your_key>`",
    "localPathPrompt": "**{target}**에 연결하려면 로컬 디렉터리 경로를 지정하세요:\n`/connect {id} /path/to/{kind}`",
    "oauthDeviceCodePrompt": "**{target}**의 디바이스 인증을 완료하려면:\n1. 열기: {url}\n2. 페어링 코드 입력: `{code}`",
    "catalogTitle": "사용 가능한 연결 카탈로그",
    "noActiveConnections": "활성 연결을 찾을 수 없습니다.\n\n• 통합 연결: `/connect <target>`\n• 사용 가능한 카탈로그 보기: `/connections catalog`",
    "usageConnect": "**연결 명령 사용법:**\n`/connect <target> [credential]`\n\n**예시:**\n• `/connect github`\n• `/connect stripe sk_live_...`\n• `/connect obsidian /path/to/vault`\n\n`/connections catalog`를 사용하여 사용 가능한 모든 대상을 확인하세요.",
    "usageDisconnect": "사용법: `/disconnect <target>`\n예시: `/disconnect stripe`",
    "handshakeInProgress": "이 대상에 대한 연결 핸드셰이크가 이미 진행 중입니다.",
    "pathVerificationFailed": "❌ **{target}**의 경로 확인 실패: {details}",
    "apiKeyVerificationFailed": "❌ **{target}**의 확인 핑 실패: {details}",
    "oauthClickLink": "🔗 **{target} 연결:**\n아래 링크를 클릭하여 Zavorth를 인증하세요:\n[{target} 인증]({url})",
    "oauthEnded": "⚠️ **{target}**에 대한 OAuth 인증이 종료되었습니다: {details}",
    "activeConnectionsHeader": "**활성 연결 ({count}):**",
    "catalogEmpty": "연결 카탈로그에서 현재 사용 가능한 대상이 없습니다.",
    "statusHeader": "**연결 상태 정보:**",
    "statusEmpty": "상태를 보고할 활성 연결이 없습니다.",
    "guidanceLabel": "💡 **안내:**",
    "reconnectHint": "• 다시 연결하거나 자격 증명을 업그레이드하려면: `/connect {target} <new_credentials>`",
    "disconnectHint": "• 연결을 해제하려면: `/disconnect {target}`",
    "localPathVerifiedSuffix": "로컬 디렉터리가 확인되었습니다: `{path}`",
    "credentialsVaultSuffix": "자격 증명이 암호화되어 볼트에 안전하게 저장되었습니다.",
    "secretStoreFailed": "❌ **{target}**의 암호화된 자격 증명 저장 실패: {details}",
    "deviceCodeFlowInstructions": "🔑 **{target} 연결 (디바이스 코드 흐름):**\n1. 인증 링크를 엽니다: {url}\n2. 브라우저에서 인증을 확인합니다.\n3. Zavorth가 핸드셰이크를 자동으로 완료합니다.",
    "missingDeviceVerificationUrl": "기기 인증 URL가 누락되었습니다",
    "oauthConnectedSuccess": "✅ OAuth2을(를) 통해 **{target}**에 성공적으로 연결되었습니다!",
    "oauthExchangeFailed": "❌ **{target}**에 대한 OAuth 토큰 교환 실패: {details}",
    "oauthListenerFailed": "⚠️ OAuth 콜백 리스너를 시작하지 못했습니다: {details}",
    "oauthConfigActive": "**{target}**에 대한 OAuth 구성이 활성화되어 있습니다.",
    "catalogConnectHint": "대상에 연결하려면 다음을 입력하세요: `/connect <target>`",
    "statusLabel": "상태",
    "healthLabel": "상태",
    "authLabel": "인증",
    "connectedAtLabel": "연결 시간",
    "disconnectServiceHint": "• 서비스 연결 해제: `/disconnect <target>`"
  },
  "bot": {
    "toneUpdated": "{id}의 페르소나 태도가 업데이트되었습니다.",
    "memoryInspected": "{id}의 메모리 그래프: {count}개 항목.",
    "memoryCleared": "{id}의 메모리가 삭제되었습니다.",
    "pipelineStarted": "파이프라인 시작됨: {chain}.",
    "invalidSyntax": "잘못된 구문입니다. 예상 형식: /bot pipeline <bot1> -> <bot2>",
    "personaNotFound": "페르소나 {id}를 레지스트리에서 찾을 수 없습니다."
  },
  "commands": {
    "redeem": {
      "title": "쿠폰 사용",
      "missing_summary": "쿠폰 코드가 없습니다.",
      "missing_code": "쿠폰 코드를 입력해 주세요: /redeem <CODE>",
      "failed_title": "쿠폰 사용 실패",
      "success_title": "쿠폰이 성공적으로 사용되었습니다!",
      "permissions_granted": "권한이 부여되었습니다",
      "view_menu": "새 메뉴 보기",
      "usage_title": "사용 방법",
      "success": "쿠폰 \"{label}\"이(가) 성공적으로 사용되었습니다. 권한이 업데이트되었습니다.",
      "failed": "쿠폰 사용 실패: {reason}"
    }
  },
  "services": {
    "cards": {
      "title": "승인 필요: {subject}",
      "item": "항목 #{ordinal} · {subject}",
      "ref": "참조: {shortId}",
      "useButtons": "아래 버튼을 사용하거나 {approve} · {reject}로 답장하세요.",
      "noButtons": "이 화면에는 클릭 가능한 버튼이 없습니다. 다음으로 답장하세요:",
      "listPending": "/perm — 대기 중인 승인 목록",
      "actions": {
        "approve": {
          "once": "✓ 승인",
          "session": "✓ 이 세션에 대해 승인",
          "workspace": "✓ 이 작업 공간에 대해 승인",
          "persistent": "✓ 영구적으로 승인"
        },
        "reject": "✗ 거부"
      },
      "queueTitle": "대기 중인 승인 ({count})"
    },
    "selfmod": {
      "apply": {
        "apply_failed_rollback": "{path}에 변경 사항을 적용할 수 없습니다. 이미 작성된 파일은 이전 내용으로 복원되었습니다.",
        "change_id_not_found": "변경 ID를 찾을 수 없습니다. 롤백된 항목이 없습니다.",
        "change_id_other_user": "이 변경 사항은 다른 승인된 사용자가 생성했으므로 여기서 롤백할 수 없습니다.",
        "changeset_applied": "{count}개 파일에 변경 세트가 적용되었습니다.",
        "changeset_failed": "변경 세트 적용을 완료할 수 없습니다.",
        "file_changed": "미리보기가 생성된 후 파일 {path}이(가) 변경되었습니다. 오래된 패치 적용을 피하려면 새 미리보기를 생성하세요.",
        "rollback_completed": "롤백 완료: {count}개 파일이 복원되었습니다.",
        "rollback_interrupted": "{path}에서 롤백이 중단되었습니다: {reason}. 이미 처리된 파일은 복원된 상태로 유지됩니다.",
        "validation_failed_again": "{path}에 대한 유효성 검사가 다시 실패했습니다. 변경 사항이 적용되지 않았습니다."
      },
      "preview": {
        "build_failed": "심층 빌드 유효성 검사 실패: {reason}",
        "change_blocked": "{path}에 대한 변경이 차단되었습니다: {reason}",
        "changeset_validation_failed": "{path}에 대한 유효성 검사가 실패하여 미리보기가 생성되지 않았습니다.",
        "deep_validation_blocked": "심층 유효성 검사로 인해 {path}에 대한 변경이 차단되었습니다.",
        "inform_goal": "selfmod가 달성하길 원하는 목표를 설명하세요.",
        "no_safe_files": "이 목표에 대해 안전하게 수정할 수 있는 파일을 찾을 수 없습니다.",
        "no_registry": "미리보기가 기록되었습니다. 이 런타임에는 중앙 승인 레지스트리가 없으므로 여기서 결정할 것이 없습니다."
      }
    }
  },
  "native": {
    "tagline": "로컬 우선 거버넌스 AI 에이전트 런타임",
    "usage": "사용법:",
    "usageHome": "제품 홈 (오프라인)",
    "usageCapability": "기능 실행",
    "usageCode": "Code TUI 열기",
    "usageHelp": "이 화면",
    "usageVersion": "버전 출력",
    "quickStart": "빠른 시작:",
    "qsDoctor": "터미널 준비 상태 진단",
    "qsSetup": "프로바이더 구성 및 신뢰 설정",
    "qsStart": "거버넌스 런타임 시작",
    "qsProviders": "프로바이더 상태",
    "qsHome": "짧은 상태 및 다음 단계",
    "qsCapabilities": "전체 명령 목록",
    "codeShell": "코딩 셸 (대화형)",
    "codeVersion": "코드 TUI 버전",
    "commands": "명령어:",
    "moreCount": "+{count} 더 많음",
    "more": "더보기: zavorth 기능",
    "panelHelp": "Zavorth 도움말",
    "panelChannels": "Zavorth 채널",
    "envReadiness": "환경 준비 상태 (토큰 존재, 값 숨김):",
    "nextSteps": "다음 단계:",
    "tokenEnvSet": "토큰 환경 설정됨",
    "notSet": "설정되지 않음",
    "channelManifests": "기능 매니페스트 (channel-tagged):",
    "noChannelManifests": "channel-tagged 기능 매니페스트를 찾을 수 없습니다.",
    "codeTui": "코드 TUI:"
  },
  "command": {
    "home": {
      "description": "간단한 상태와 다음 단계"
    },
    "chat": {
      "description": "에이전트와 채팅"
    },
    "channels": {
      "description": "연결된 채널",
      "pair": "채널 페어링",
      "status": "채널 상태",
      "doctor": "채널 진단",
      "message": "채널 메시지 보내기",
      "webhooks": "채널 웹훅",
      "gateway": "채널 게이트웨이"
    },
    "memory": {
      "description": "메모리 평면",
      "search": "메모리 검색"
    },
    "install": {
      "description": "추가 기능 설치",
      "plugins": "플러그인 관리",
      "skills": "스킬 관리",
      "packages": "패키지 관리",
      "browse": "추가 기능 찾아보기"
    },
    "daemon": {
      "description": "데몬 수명 주기",
      "start": "데몬 시작",
      "stop": "데몬 중지",
      "status": "데몬 상태",
      "deploy": "데몬 배포"
    },
    "doctor": {
      "description": "시스템 진단",
      "explain": "검사 설명",
      "dns": "DNS 검사",
      "proxy": "프록시 검사"
    },
    "tasks": {
      "description": "작업 및 자동화",
      "board": "작업 보드",
      "workflows": "워크플로",
      "goals": "목표",
      "cron": "예약된 작업",
      "swarm": "병렬 작업"
    },
    "config": {
      "description": "구성",
      "setup": "안내 설정",
      "locale": "언어 설정",
      "skin": "모양",
      "rules": "규칙"
    },
    "security": {
      "description": "보안",
      "secrets": "비밀",
      "sandbox": "샌드박스",
      "pairing": "페어링",
      "qr": "QR 코드"
    },
    "network": {
      "description": "네트워크",
      "nodes": "메시 노드",
      "satellite": "위성"
    },
    "docs": {
      "description": "문서"
    },
    "backup": {
      "description": "백업",
      "reset": "상태 초기화"
    },
    "help": {
      "description": "명령 도움말"
    },
    "version": {
      "description": "제품 버전"
    }
  },
  "cli": {
    "help": {
      "group": {
        "core": "기본",
        "channels": "채널",
        "runtime": "런타임",
        "plugins": "플러그인",
        "system": "시스템",
        "operations": "운영",
        "config": "구성",
        "security": "보안"
      }
    },
    "shell": {
      "placeholder": "Zavorth에게 질문",
      "multilineHint": "새 줄은 Shift+Enter",
      "dailyHint": "Enter로 보냅니다. Shift+Enter로 줄을 추가합니다. /로 명령을 엽니다. v로 음성을 전환합니다.",
      "opsHint": "Tab으로 섹션 전환. a 승인. r 거부. d 연기. Ctrl+C로 안전하게 중단합니다.",
      "section": {
        "chat": "채팅",
        "approvals": "승인",
        "diffs": "차이점",
        "tasks": "작업",
        "memory": "메모리",
        "providers": "공급자",
        "channels": "채널",
        "voice": "음성",
        "sandbox": "샌드박스",
        "logs": "로그"
      }
    },
    "command": {
      "zavorth": {
        "action": {
          "lookup": "동작 검색",
          "preview": "동작 미리보기"
        },
        "approvals": {
          "open": "승인 검토"
        },
        "diff": {
          "open": "차이점 열기"
        },
        "ide": {
          "open": "편집기에서 열기"
        },
        "providers": {
          "pick": "모델 선택"
        },
        "sandbox": {
          "status": "샌드박스 상태"
        },
        "satellite": {
          "foundation": "기기 기반 확인"
        },
        "swarm": {
          "cloud-pool": "스웜 클라우드 풀 확인",
          "configure": "스웜 실행 구성",
          "plan": "병렬 작업 계획"
        },
        "voice": {
          "toggle": "음성 깨우기 전환"
        }
      }
    },
    "panel": {
      "chatStatus": "대화형 채팅 세션은 에이전트 런타임이 시작합니다.",
      "chatHint": "`zavorth chat`를 실행하여 터미널 채팅을 시작하세요.",
      "channelsStatus": "채널 목록은 기본 `zavorth channels` 경로에서 제공됩니다.",
      "channelsHint": "`zavorth channels <name> pair`를 실행하여 채널을 페어링하세요.",
      "memoryHint": "메모리 검색과 검사는 mnemos 서비스가 처리합니다.",
      "installHint": "`zavorth install plugins` 또는 `zavorth install skills`를 실행하여 추가 기능을 관리하세요.",
      "daemonStatus": "데몬 수명 주기는 기본 `zavorth daemon` 경로에서 제공됩니다.",
      "daemonHint": "`zavorth daemon start`를 실행하여 24/7 런타임을 시작하세요.",
      "doctorStatus": "전체 시스템 진단은 기본 `zavorth doctor` 경로에서 제공됩니다.",
      "doctorHint": "`zavorth doctor`를 실행하여 상태, 네트워크, 데이터베이스를 검사하세요.",
      "tasksHint": "작업 보드, 워크플로, 목표, cron이 여기서 관리됩니다.",
      "configHint": "`zavorth config setup`를 실행하여 안내 마법사를 여세요.",
      "securityStatus": "금고와 샌드박스 상태는 기본 보안 경로에서 제공됩니다.",
      "securityHint": "`zavorth secrets` 또는 `zavorth sandbox`를 실행하여 실시간 상태를 확인하세요.",
      "networkHint": "메시 노드, 위성, DNS가 여기서 검사됩니다.",
      "docsHint": "문서 생성은 docs 서비스가 처리합니다.",
      "backupHint": "`zavorth backup create`를 실행하여 스냅샷을 만드세요.",
      "helpHint": "`zavorth <command>`을 실행하거나 채팅에서 /를 누르세요.",
      "versionStatus": "제품 버전은 기본 `zavorth --version` 경로에서 보고됩니다.",
      "versionHint": "`zavorth doctor`를 실행하여 전체 시스템 진단을 받으세요."
    }
  }
});
