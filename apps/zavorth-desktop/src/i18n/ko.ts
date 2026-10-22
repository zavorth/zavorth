import { defineLocale } from './define-locale'

export const ko = defineLocale({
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
})
