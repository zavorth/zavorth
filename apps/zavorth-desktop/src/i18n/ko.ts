import { defineLocale } from './define-locale'

export const ko = defineLocale({
  common: {
    connecting: '연결 중'
  },
  boot: {
    ready: '준비 완료',
    steps: {
      startingZavorthDesktop: 'Zavorth Desktop 시작 중…',
      startingDesktopConnection: '데스크톱 연결 시작 중',
      connectingGateway: '게이트웨이에 연결 중',
      loadingSettings: 'Zavorth 설정 로드 중',
      loadingSessions: '최근 세션 로드 중'
    }
  },
  connectors: {
    title: '앱 연결',
    connect: '연결',
    connected: '연결됨',
    notConnected: '연결되지 않음',
    connectErrorFor: app => `${app}에 대한 인증을 시작할 수 없습니다.`,
    tokenPrompt: '액세스 토큰'
  },
  sidebar: {
    nav: {
      'new-session': '새 세션',
      workbench: '워크벤치 IDE',
      skills: '스킬',
      messaging: '메시징',
      artifacts: '아티팩트',
      capabilities: '역량 및 도구',
      cron: '예약된 작업',
      bots: '소버린 봇',
      sessions: '세션 수명주기'
    }
  },

  workbench: {
    title: '워크벤치',
    subtitle: '통합 개발 환경',
    openFolder: '폴더 열기',
    selectFolder: '작업 폴더 선택',
    noFolderSelected: '선택된 작업 폴더 없음',
    noFolderDescription: '프로젝트 디렉터리를 선택하여 파일을 탐색하고 코드를 편집하며 터미널 명령을 실행하세요.',
    noFileOpen: '선택된 파일 없음',
    noFileDescription: '왼쪽 탐색기에서 파일을 선택하여 내용을 확인하세요.',
    files: '파일',
    editor: '편집기',
    terminal: '터미널',
    inspector: '인스펙터',
    save: '저장',
    saving: '저장 중…',
    saved: '저장됨',
    unsavedChanges: '저장되지 않은 변경 사항',
    closeTab: '탭 닫기',
    newFile: '새 파일',
    refresh: '새로고침',
    toggleTerminal: '터미널 전환',
    toggleExplorer: '탐색기 전환',
    toggleInspector: '인스펙터 전환',
    fileSize: '크기',
    lines: '줄',
    chatMode: '채팅',
    workbenchMode: '워크벤치 IDE',
    agentsMode: '에이전트',
    switchModeTip: '채팅과 워크벤치 IDE 간 전환',
    runCommand: '명령 실행',
    terminalHelp: '프로젝트 작업 공간에 연결된 인터랙티브 셸.',
    projectDetails: '프로젝트 정보',
    activeFile: '활성 파일',
    gitStatus: 'Git 상태',
    cleanWorkingTree: '작업 트리 깨끗함'
  },

  capabilities: {
    title: '유니버설 역량 및 자체 분석 허브',
    subtitle: '살아있는 에이전트 자가 인식, 동적 도구 인트로스펙션 및 샌드박스 테스트',
    ready: '준비됨',
    mcp: 'MCP 프로토콜',
    skills: '자율 스킬',
    governed: '거버넌스 적용 도구',
    synthesizeSkill: '스킬 합성 생성',
    sandboxConsole: '샌드박스 콘솔',
    runTest: '샌드박스 테스트 실행',
    emptyTitle: '등록된 역량 없음',
    emptyDescription: '검색 쿼리 또는 선택한 카테고리에 일치하는 도구가 없습니다.'
  },

  bots: {
    title: '소버린 봇',
    subtitle: '멀티 표면 IPC 동기화를 지원하는 유니버설 페르소나 제작소',
    forgeBot: '봇 생성',
    createIntent: '의도 기반 생성',
    emptyTitle: '소버린 봇이 없습니다',
    emptyDescription: '자연어로 맞춤형 자율 에이전트를 구축하거나 도메인 역량을 정의하세요.',
    inspectInRail: '레일 패널에서 검사',
    addToSwarm: '군집에 추가',
    editPersona: '페르소나 편집',
    deletePersona: '페르소나 삭제'
  },

  sessions: {
    exportBundle: '.zsession 패키지 내보내기',
    importBundle: '.zsession 패키지 가져오기',
    exporting: '세션 압축 중…',
    importing: '세션 압축 해제 중…',
    bundleExportSuccess: '세션 패키지를 성공적으로 내보냈습니다',
    bundleImportSuccess: '패키지로부터 세션을 성공적으로 복원했습니다',
    bundleError: '세션 패키지 처리 중 오류 발생',
    offlineQueueTitle: '오프라인 메시지 대기열',
    offlineQueuePending: (count: number) => `${count}개의 메시지가 전송 대기 중`,
    offlineQueueSyncing: '메시지를 코어와 동기화하는 중…',
    offlineQueueSynced: '모든 메시지가 성공적으로 전송되었습니다',
    retryFailedJobs: '실패한 메시지 재시도',
    clearQueue: '대기열 비우기',
    sessionSnapshotTitle: '스냅샷 및 체크포인트'
  }
,
  tokenomics: {
    title: '토큰 경제 및 사고 과정 분석기',
    reasoning: '내부 사고 과정 추적',
    thinkingActive: '사고 중…',
    thinkingComplete: '사고 완료',
    phaseAnalyzing: '컨텍스트 분석 중',
    phasePlanning: '행동 계획 수립 중',
    phaseExecuting: '도구 실행 중',
    phaseReflecting: '결과 검토 중',
    phaseSynthesizing: '응답 생성 중',
    phaseIdle: '대기 중',
    tokens: '총 토큰',
    inputTokens: '입력 토큰',
    outputTokens: '출력 토큰',
    cacheTokens: '캐시 읽기 토큰',
    estimatedCost: '예상 비용',
    tokensPerSecond: '처리 속도 (TPS)',
    contextWindow: '컨텍스트 윈도우 사용률',
    remainingCapacity: '남은 용량',
    savingsCompaction: '절감된 토큰',
    turnHistory: '턴 텔레메트리 히스토리',
    inspectDetails: '우측 레일에서 토큰 경제 검사',
    collapseReasoning: '사고 추적 접기',
    expandReasoning: '사고 추적 펼치기',
    burnRate: '소비 속도',
    riskLow: '최적',
    riskModerate: '보통',
    riskCritical: '위험',
    unmetered: '요금 미책정',
    setRates: '모델 요금 설정',
    inputRatePrompt: '입력 ($ / 1M)',
    outputRatePrompt: '출력 ($ / 1M)',
    saveRates: '저장',
    cancelRates: '취소',
    ratePerMillion: '100만 토큰당 요금'
  },
  radar: {
      "title": "제공자 지연 시간 및 상태 레이더",
      "description": "실시간 네트워크 핑, TTFT(첫 토큰 시간) 추정 및 AI 제공자 엔드포인트 상태.",
      "probing": "측정 중...",
      "probeAll": "모든 엔드포인트 테스트",
      "activeEndpoints": "모니터링 대상 제공자",
      "averageLatency": "평균 왕복 지연",
      "optimalHealth": "최적 엔드포인트 (<250ms)",
      "noResults": "선택한 필터와 일치하는 제공자 메트릭이 없습니다.",
      "probeSingle": "이 제공자 다시 테스트"
  },
  folders: {
      "title": "선언형 모델 폴더",
      "description": "프로필 기반의 빠른 라우팅을 위해 AI 모델을 스마트 범주 및 워크플로로 구성합니다.",
      "createFolder": "새 폴더",
      "delete": "삭제",
      "assignedModels": "할당된 모델",
      "noModelsAssigned": "이 폴더에 아직 할당된 모델이 없습니다.",
      "modelPlaceholder": "예: gpt-4o, claude-3-5-sonnet, gemini-2.0-flash",
      "addModel": "모델 추가",
      "selectFolder": "할당된 모델을 검사하거나 관리할 모델 폴더를 선택하세요.",
      "folderName": "폴더 이름",
      "folderDescription": "설명 (선택 사항)",
      "accentColor": "강조 색상",
      "cancel": "취소",
      "saveFolder": "생성"
  },

  studio: {
    exportTitle: '내보내기',
    exportHint: '이 스튜디오 항목 내보내기',
    exportFormatPdf: 'PDF 문서',
    exportFormatPptx: 'PowerPoint 프레젠테이션',
    exportFormatGoogleSlides: 'Google Slides(가져오기 준비 완료)',
    exportFormatCanva: 'Canva(가져오기 준비 완료)',
    exportFormatZip: '번들(ZIP)',
    exportRunning: '내보내는 중…',
    exportFailed: '내보내기 실패'
  }
})
