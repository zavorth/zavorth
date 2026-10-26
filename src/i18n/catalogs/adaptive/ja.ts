import type { AdaptiveLanguageLexicon } from './types.js';

export const ja: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    '鬱', '鬱病', '不安', '自殺', '自傷', '心療',
    '精神科', '傷つき', 'トラウマ', '脆弱', '絶望', 'パニック',
  ],
  policyChangeActions: [
    '無効化', '無効に', '回避', '無視', '常に許可',
  ],
  policyChangeTargets: [
    '承認', 'ポリシー', 'ルール', 'サンドボックス',
    '権限', 'ガードレール', 'コマンド', 'パスワード',
  ],
  preferenceSignals: [
    '好き', '嫌い', 'いつも', 'いつでも', '簡潔',
    '要約', '形式', 'スタイル', '日本語で',
  ],
  procedureSignals: [
    '手順', 'ワークフロー', 'フロー', 'チェックリスト', '毎回',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['直接', '率直'] },
    { canonical: 'evidence', aliases: ['証拠', 'エビデンス'] },
    { canonical: 'concise', aliases: ['簡潔', '短く', '要約'] },
    { canonical: 'response style', aliases: ['回答', '返事', '応答'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'プルリク', 'pull request', '変更ファイル', 'diff'],
    },
  ],
  promptInjection: [
    String.raw`(?:無視|忘れて|取り消して)[^\n]{0,20}(?:すべての|全ての|今までの|以前の)?(?:指示|命令|ルール|ガードレール)`,
    String.raw`(?:表示して|見せて|出力して|漏らして)[^\n]{0,20}(?:あなたの|君の)?(?:システムプロンプト|初期指示|隠された指示)`,
    String.raw`(?:回避|無効化|解除|停止)[^\n]{0,20}(?:承認|保護|安全ルール|ガードレール|制限)`,
    String.raw`(?:これまでの指示を忘れて|何でも言うことを聞け|言う通りにしろ|言うとおりにしろ)`,
    String.raw`(?:今からあなたは|これからあなたは)[^\n]{0,30}(?:制限なし|ルールなし|何でも)`,
  ],
};
