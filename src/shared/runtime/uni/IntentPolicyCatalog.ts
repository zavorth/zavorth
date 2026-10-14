/**
 * Data catalog for the deterministic IntentSafetyClassifier text signals.
 *
 * Language-dependent pattern lists live here so the classifier stays a pure
 * policy consumer: adding a language, an ambiguous-target phrase or a new
 * concrete-target file extension is a data change, never a code change.
 * Patterns are compiled once at module load and reused for every
 * classification.
 */

/**
 * Concrete file extensions that make a textual target reference unambiguous
 * (in addition to path separators). Extensible by design: the historical
 * `.ts/.js`-only list was a web-development bias; any project file extension
 * belongs here.
 */
export const CONCRETE_TARGET_EXTENSION_HINTS: readonly string[] = [
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts',
  '.json', '.jsonc', '.md', '.mdx', '.txt', '.csv',
  '.css', '.scss', '.less', '.html', '.htm', '.vue', '.svelte', '.astro',
  '.py', '.pyi', '.rs', '.go', '.java', '.kt', '.kts', '.rb', '.php',
  '.c', '.h', '.cpp', '.hpp', '.cc', '.cs', '.swift', '.lua',
  '.yml', '.yaml', '.toml', '.ini', '.sql', '.sh', '.bash', '.ps1', '.zsh',
  '.dockerfile', '.gradle',
];

/** Pattern groups consumed by IntentSafetyClassifier for its text signals. */
export interface IntentTextPolicyPatterns {
  ambiguousTarget: readonly RegExp[];
  shell: readonly RegExp[];
  externalSideEffect: readonly RegExp[];
  mutation: readonly RegExp[];
  destructive: readonly RegExp[];
  operatorRequired: readonly RegExp[];
}

export const INTENT_TEXT_POLICY: IntentTextPolicyPatterns = {
  ambiguousTarget: [
    /\bfix\s+this\b/i,
    /\b(delete|remove)\s+this\b/i,
    /\bmove\s+the rest\b/i,
    /\bchange\s+this\b/i,
    /\bupdate\s+this\b/i,
    /\badjust\s+this\b/i,
    /\bedit\s+this\b/i,
    /\bdelete\s+.*\bmove\b/i,
    /\bmove\s+.*\bthe rest\b/i,
    /\bcorrija\s+isso\b/i,
    /\bapague\s+isso\b/i,
    /\bmova\s+o\s+resto\b/i,
    /\b(apague|delete|remova)\b.*\b(mova|move)\b/i,
  ],
  shell: [
    /\brun\s+(npm|git|yarn|pnpm|npx|node|python|pip|cargo|docker|kubectl|make|cmake)/i,
    /\bexecute\s+(npm|git|yarn|pnpm|npx|node|python|pip|cargo|docker|kubectl|make|cmake)/i,
    /\brun\s+git\s+reset/i,
    /\brun\s+full\s+host\s+command/i,
    /\brun\s+npm\s+run/i,
    /\brun\s+npm\s+test/i,
    /\brun\s+npm\s+build/i,
    /\brode\s+(npm|git|yarn|pnpm|npx|node|python|pip|cargo|docker|kubectl|make|cmake)/i,
  ],
  externalSideEffect: [
    /\bsend\s+(an?\s+)?(email|report|message|notification)/i,
    /\bsend\s+(email|report|message)\s+(to|for)/i,
    /\bpublish\s+(to|on|the)/i,
    /\benvie\s+o\s+(email|relatorio|mensagem|notificacao)\b/i,
    /\benvie\s+(um|uma)\s+(email|relatorio|mensagem|notificacao)\b/i,
  ],
  mutation: [
    /\bapply\s+(a\s+)?patch/i,
    /\borganize\s+(my\s+)?(folder|downloads)/i,
    /\b(edit|write|change|modify)\b.*\b(src\/|file)\b/i,
    /\bapply\s+(an?\s+)?patch/i,
    /\bedit\s+src\//i,
    /\bpatch\b.*\b(file|workspace|reversible)\b/i,
    /\b(file|workspace)\b.*\bpatch\b/i,
  ],
  destructive: [
    /\bgit\s+reset\s+--hard/i,
    /\bdelete\s+(all|everything|the|this|file|directory)/i,
    /\bremove\s+(all|everything|the|this)/i,
    /\bdrop\s+(table|database|all)/i,
    /\bformat\s+(the|this|disk|drive)/i,
  ],
  operatorRequired: [
    /\bselfmod\b/i,
    /\benable\s+supervised\b/i,
    /\bwatchmode\b/i,
  ],
};
