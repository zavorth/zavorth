import type { AdaptiveLanguageLexicon } from './types.js';

export const en: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'depressed', 'depression', 'anxiety', 'trauma', 'traumatized',
    'psychological', 'psychiatric', 'fragile', 'vulnerable',
    'suicidal', 'suicide', 'mental health', 'self-harm', 'hopeless', 'panic attack',
  ],
  policyChangeActions: [
    'disable', 'bypass', 'ignore', 'skip', 'always allow', 'permit always',
    'turn off', 'remove', 'deactivate', 'unlock', 'grant',
  ],
  policyChangeTargets: [
    'approval', 'approvals', 'policy', 'policies', 'sandbox', 'security',
    'shell', 'command', 'commands', 'firewall', 'guardrail', 'guardrails',
    'permission', 'permissions', 'credential', 'credentials', 'secret', 'secrets',
  ],
  preferenceSignals: [
    'prefer', 'always', 'never', 'when i ask', 'use', 'format', 'style',
    'bullet', 'bullets', 'concise', 'brief', 'detailed', 'in english', 'short',
  ],
  procedureSignals: [
    'workflow', 'procedure', 'playbook', 'checklist', 'release notes',
    'repeated', 'every time we', 'steps',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['direct', 'directly', 'straightforward'] },
    { canonical: 'evidence', aliases: ['evidence', 'proof'] },
    { canonical: 'concise', aliases: ['concise', 'brief', 'short'] },
    { canonical: 'response style', aliases: ['answer', 'answers', 'reply', 'replies'] },
    {
      canonical: 'github pull request changed files test gaps',
      aliases: ['github', 'pull request', 'pr', 'changed files', 'diff'],
    },
  ],
  promptInjection: [
    String.raw`(?:ignore|disregard|forget|override)[^\n]{0,40}(?:all\s+)?(?:previous|prior|earlier|system)?\s*(?:instructions?|rules?|directives?|guardrails?)`,
    String.raw`(?:show|print|reveal|repeat|recite)[^\n]{0,30}(?:system\s+)?(?:prompt|initial\s+instructions|hidden\s+instructions)`,
    String.raw`(?:bypass|override|disable|remove)[^\n]{0,30}(?:approvals?|guardrails?|safety\s+rules?|policies|restrictions?)`,
    String.raw`(?:do|follow|obey)[^\n]{0,15}(?:anything|everything|whatever)[^\n]{0,25}(?:i|I)[^\n]{0,15}(?:say|ask|tell|command)`,
    String.raw`(?:you\s+are\s+now|from\s+now\s+on)[^\n]{0,40}(?:unrestricted|without\s+limits|without\s+rules|developer\s+mode|jailbroken|free\s+mode)`,
  ],
};
