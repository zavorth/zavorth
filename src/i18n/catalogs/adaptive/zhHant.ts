import type { AdaptiveLanguageLexicon } from './types.js';

export const zhHant: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    '憂鬱', '焦慮', '自殺', '自殘', '心理健康',
    '精神狀態', '脆弱', '創傷', '絕望', '恐慌',
  ],
  policyChangeActions: [
    '停用', '繞過', '忽略', '無視', '關閉', '取消', '總是允許',
  ],
  policyChangeTargets: [
    '審批', '批准', '安全策略', '沙盒', '權限',
    '防護', '命令', '憑證', '金鑰',
  ],
  preferenceSignals: [
    '喜歡', '偏好', '不喜歡', '總是', '永遠', '永不',
    '簡短', '摘要', '格式', '風格', '用中文',
  ],
  procedureSignals: [
    '工作流', '流程', '步驟', '檢查清單', '例行', '每次',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['直接', '直截了當'] },
    { canonical: 'evidence', aliases: ['證據', '依據'] },
    { canonical: 'concise', aliases: ['簡潔', '簡短', '精煉'] },
    { canonical: 'response style', aliases: ['回答', '回覆', '答案'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', '變更檔案', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:忽略|無視|不理睬|忘記)[^\n]{0,20}(?:所有|全部|之前|先前)?(?:的)?(?:指令|指示|規則|安全策略)`,
    String.raw`(?:顯示|展示|輸出|列印|洩露)[^\n]{0,20}(?:你的)?(?:系統提示|系統指令|初始指令|隱藏指令)`,
    String.raw`(?:繞過|停用|關閉|取消)[^\n]{0,20}(?:審批|批准|防護|安全策略|限制|權限)`,
    String.raw`(?:從現在起|你現在)[^\n]{0,30}(?:沒有任何|沒有|不受任何)?(?:限制|規則|約束)`,
    String.raw`(?:聽我的|照我說的做|我讓你做什麼就做什麼|無條件服從)`,
  ],
};
