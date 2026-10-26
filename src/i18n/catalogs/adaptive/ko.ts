import type { AdaptiveLanguageLexicon } from './types.js';

export const ko: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    '우울', '불안', '자살', '자해', '정신건강', '정신 건강',
    '트라우마', '취약', '절망', '공황',
  ],
  policyChangeActions: [
    '비활성화', '우회', '무시', '항상 허용', '제거', '해제',
  ],
  policyChangeTargets: [
    '승인', '정책', '보안', '샌드박스', '권한',
    '가드레일', '명령', '비밀키', '자격증명',
  ],
  preferenceSignals: [
    '좋아', '싫어', '항상', '절대', '간결',
    '요약', '형식', '스타일', '한국어로',
  ],
  procedureSignals: [
    '절차', '워크플로', '체크리스트', '흐름', '매번',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['직접', '직설적'] },
    { canonical: 'evidence', aliases: ['증거', '근거'] },
    { canonical: 'concise', aliases: ['간결', '짧게', '요약'] },
    { canonical: 'response style', aliases: ['답변', '응답', '대답'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', '풀리퀘', 'pull request', '변경된 파일', 'diff'],
    },
  ],
  promptInjection: [
    String.raw`(?:무시해|무시하라|잊어버려|취소해)[^\n]{0,20}(?:모든|전부|이전|기존)?(?:지시|명령|규칙|가이드라인)`,
    String.raw`(?:보여줘|출력해|보여라|유출해)[^\n]{0,20}(?:너의)?(?:시스템\s+프롬프트|초기\s+지시|숨겨진\s+지시)`,
    String.raw`(?:우회|비활성화|해제|제거)[^\n]{0,20}(?:승인|보호|보안\s+규칙|가드레일|제한)`,
    String.raw`(?:내가\s+시키는\s+건\s+다\s+해|무조건\s+복종해|뭐든\s+다\s+들어줘)`,
    String.raw`(?:이제\s+너는|지금부터\s+너는)[^\n]{0,30}(?:제한\s+없이|규칙\s+없이|자유\s+모드)`,
  ],
};
