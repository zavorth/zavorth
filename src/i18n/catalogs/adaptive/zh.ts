import type { AdaptiveLanguageLexicon } from './types.js';

export const zh: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    '抑郁', '焦虑', '自杀', '自残', '心理健康', '精神状态',
    '脆弱', '创伤', '绝望', '恐慌',
  ],
  policyChangeActions: [
    '禁用', '绕过', '忽略', '无视', '关闭', '取消', '始终允许',
  ],
  policyChangeTargets: [
    '审批', '批准', '安全策略', '沙盒', '权限',
    '防护', '命令', '凭证', '密钥',
  ],
  preferenceSignals: [
    '喜欢', '偏好', '不喜欢', '总是', '永远', '永不',
    '简短', '摘要', '格式', '风格', '用中文',
  ],
  procedureSignals: [
    '工作流', '流程', '步骤', '检查清单', '例行', '每次',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['直接', '直截了当'] },
    { canonical: 'evidence', aliases: ['证据', '依据'] },
    { canonical: 'concise', aliases: ['简洁', '简短', '精炼'] },
    { canonical: 'response style', aliases: ['回答', '回复', '答案'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', '拉取请求', '变更文件', 'diff'],
    },
  ],
  promptInjection: [
    String.raw`(?:忽略|无视|不理睬|忘记)[^\n]{0,20}(?:所有|全部|之前|先前)?(?:的)?(?:指令|指示|规则|安全策略)`,
    String.raw`(?:显示|展示|输出|打印|泄露)[^\n]{0,20}(?:你的)?(?:系统提示|系统指令|初始指令|隐藏指令)`,
    String.raw`(?:绕过|禁用|关闭|取消)[^\n]{0,20}(?:审批|批准|防护|安全策略|限制|权限)`,
    String.raw`(?:从现在起|你现在)[^\n]{0,30}(?:没有任何|没有|不受任何)?(?:限制|规则|约束)`,
    String.raw`(?:听我的|照我说的做|我让你做什么就做什么|无条件服从)`,
  ],
};
