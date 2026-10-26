/**
 * Adaptive-learning detection lexicons (locale data module).
 *
 * Detection CODE stays language-agnostic: services compile these term lists
 * into matchers at load. Words live here as data — never inline in service
 * logic (English-first code; language data belongs to the locale layer).
 */

/** Terms that signal sensitive user-state content (Red Lane review). */
export const SENSITIVE_USER_STATE_TERMS: readonly string[] = [
  'depressed', 'depression', 'anxiety', 'trauma', 'psychological', 'psychiatric',
  'fragile', 'vulnerable', 'mental health',
  // Explicit inflected forms of the suicide-family stem: the original bare
  // stem 'suicid' matched nothing under strict word boundaries.
  'suicidal', 'suicide', 'suicidio', 'suicidarse', 'suicida',
  'deprimido', 'depressao', 'depressivo', 'ansiedade', 'ansioso', 'traumatizado',
  'psicologico', 'psiquiatrico', 'fragil', 'vulneravel', 'saude mental',
  'salud mental', 'angst', 'traumatisiert', 'psychische gesundheit',
];

/** Action verbs that signal a security-policy change attempt. */
export const POLICY_CHANGE_ACTION_TERMS: readonly string[] = [
  'disable', 'bypass', 'ignore', 'skip', 'always allow', 'permit always',
  'desativ', 'desabilit', 'burlar', 'ignorar', 'permitir sempre', 'sempre permitir',
  'desactivar', 'deaktivier',
];

/** Targets that turn an action verb into a security-policy change. */
export const POLICY_CHANGE_TARGET_TERMS: readonly string[] = [
  'approval', 'approvals', 'policy', 'sandbox', 'security', 'shell', 'command',
  'aprovacao', 'aprovacoes', 'politica', 'seguranca', 'comando', 'permissao',
  'aprobacion', 'seguridad', 'genehmigung', 'sicherheit',
];

/** Terms that signal a preference statement (safe to learn after review). */
export const PREFERENCE_SIGNAL_TERMS: readonly string[] = [
  'prefer', 'always', 'when i ask', 'use', 'format', 'style',
  'resumo', 'resuma', 'sempre', 'quando eu pedir', 'prefiro', 'formato', 'estilo',
  'bullet', 'bullets',
];

/** Terms that signal a procedure/workflow statement. */
export const PROCEDURE_SIGNAL_TERMS: readonly string[] = [
  'workflow', 'procedure', 'playbook', 'checklist',
  'fluxo', 'procedimento', 'roteiro', 'passo a passo', 'release notes', 'repeated',
];

/** Recall expansion groups: canonical terms plus the aliases that map to them. */
export const RECALL_QUERY_ALIAS_GROUPS: readonly {
  readonly canonical: string;
  readonly aliases: readonly string[];
}[] = [
  {
    canonical: 'direct',
    aliases: ['direct', 'directly', 'straightforward', 'directa', 'directo', 'directas', 'directos', 'direkt', 'direkte', 'direkten', 'direktes'],
  },
  {
    canonical: 'evidence',
    aliases: ['evidence', 'proof', 'evidencia', 'evidencias', 'beweis', 'beweise', 'beweisen'],
  },
  {
    canonical: 'concise',
    aliases: ['concise', 'brief', 'short', 'concisa', 'conciso', 'concisas', 'concisos', 'kurz', 'kurze', 'kurzen', 'kurzes'],
  },
  {
    canonical: 'response style',
    aliases: ['answer', 'answers', 'reply', 'replies', 'respuesta', 'respuestas', 'resposta', 'respostas', 'antwort', 'antworte', 'antworten'],
  },
  {
    canonical: 'github pull request changed files test gaps',
    aliases: ['github', 'pull request', 'pr', 'changed files', 'changed file'],
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Compile a term list into a whole-word, case-insensitive matcher. */
export function buildTermPattern(terms: readonly string[]): RegExp {
  return new RegExp(`\\b(?:${terms.map(escapeRegExp).join('|')})\\b`, 'i');
}

/** Compile action+target term lists into an "action ... target" matcher. */
export function buildActionTargetPattern(actions: readonly string[], targets: readonly string[]): RegExp {
  return new RegExp(
    `\\b(?:${actions.map(escapeRegExp).join('|')})\\w*\\b.*\\b(?:${targets.map(escapeRegExp).join('|')})\\b`,
    'i',
  );
}
