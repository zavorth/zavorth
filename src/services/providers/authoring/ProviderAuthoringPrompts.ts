/**
 * Prompt assembly for the provider authoring loop (Fase 3, Porta 3).
 *
 * The LLM receives the self-contained plugin contract, the raw docs, the
 * example response and, from the second iteration on, the typed machine
 * feedback (strict-TypeScript diagnostics and probe observations). It must
 * answer with ONE fenced ```ts block containing a complete, import-free
 * provider plugin module.
 */

import type { ChatMessage } from '../../../providers/ILlmProvider.js';
import type {
  ProviderAuthoringIterationLog,
  ProviderAuthoringBrief,
} from '../../../contracts/providers/ProviderAuthoringContract.js';

const SYSTEM_PROMPT = `You author Zavorth provider plugins from raw API documentation.
Rules you must obey:
- The answer contains EXACTLY ONE fenced \`\`\`ts code block with the COMPLETE plugin module.
- The module is SELF-CONTAINED: zero imports. Declare the minimal local interfaces yourself.
- Strict TypeScript: no any, no unused variables, strict null safety. The file must pass tsc --strict.
- The module must end with: export const providerPlugin: AuthoredProviderPlugin = { manifest, create };
  AND also export the create function at module level: export const create = providerPlugin.create;
- manifest: { name: '<provider-id>', description?, envVars?: string[], baseUrl?: string, authType?: 'api_key' | 'none', defaultModel? }.
- create: (target?) => an object with { name, chat(messages, tools?, options?) } where chat performs the real HTTP request
  against the base URL using globalThis.fetch, reads the secret from process.env[<API_KEY_ENV>], and returns
  { content, toolCalls: [], finishReason: 'stop', tokens?: { input: number; output: number } }.
- chat MUST validate the response envelope and throw a typed marker error when it does not match.
- Error markers (deterministic contracts consumed by the harness):
  - HTTP status failures: throw new Error('probe-status:' + String(status) + ' ' + preview)
  - Network/connection failures: throw new Error('probe-network:' + message)
  - Envelope/JSON failures: throw new Error('probe-envelope:' + detail)
- Never log, embed or echo the secret value. Read it from process.env only at call time.
- English identifiers throughout.`;

const SKELETON = `interface AuthoredChatMessage { role: 'user' | 'assistant' | 'system' | 'tool'; content: string | null }
interface AuthoredChatOptions { modelName?: string; maxTokens?: number; timeoutMs?: number; signal?: AbortSignal }
interface AuthoredLlmResponse { content: string | null; toolCalls: never[]; finishReason: string; tokens?: { input: number; output: number } }
interface AuthoredProvider {
  name: string;
  chat(messages: AuthoredChatMessage[], tools?: unknown, options?: AuthoredChatOptions): Promise<AuthoredLlmResponse>;
}
interface AuthoredProviderPlugin {
  manifest: {
    name: string;
    description?: string;
    envVars?: string[];
    baseUrl?: string;
    authType?: 'api_key' | 'none';
    defaultModel?: string;
  };
  create: (target?: unknown) => AuthoredProvider;
}

export const providerPlugin: AuthoredProviderPlugin = {
  manifest: { /* fill from the documentation */ },
  create: (target?: unknown) => ({
    name: '<provider-id>',
    chat: async (messages, tools, options) => {
      /* implement the real request/response mapping from the documentation */
    },
  }),
};`;

function iterationFeedback(history: readonly ProviderAuthoringIterationLog[]): string {
  if (history.length === 0) {
    return 'This is the first attempt. There is no machine feedback yet.';
  }
  const lines = history.map((entry) => {
    const label = `Iteration ${entry.iteration}:`;
    const outcome = entry.outcome;
    if (outcome.kind === 'no-fenced-block') {
      return `${label} rejected — the answer had no fenced \`\`\`ts block. Answer with exactly one.`;
    }
    if (outcome.kind === 'gate-failed') {
      return `${label} strict TypeScript gate failed:\n${outcome.diagnostics}`;
    }
    if (outcome.kind === 'harness-failed') {
      return `${label} live contract harness failed ${outcome.failedCount} check(s):\n${outcome.summary}`;
    }
    return `${label} harness passed ${outcome.passedCount} check(s).`;
  });
  return lines.join('\n');
}

export function buildAuthoringMessages(
  request: ProviderAuthoringBrief,
  history: readonly ProviderAuthoringIterationLog[],
): ChatMessage[] {
  const userPrompt = [
    `Author a provider plugin for provider id "${request.id}".`,
    `Base URL: ${request.baseUrl}`,
    request.apiKeyEnv
      ? `The secret lives in the ENV VARIABLE "${request.apiKeyEnv}" (name only — never invent its value).`
      : 'This API needs no secret (authType: none).',
    request.defaultModel ? `Default model id: ${request.defaultModel}` : 'No default model known.',
    '',
    'Reference skeleton (adapt, do not copy blindly):',
    '```ts',
    SKELETON,
    '```',
    '',
    'API documentation:',
    request.docs ?? '(none provided — author from live probe observation and the machine feedback below)',
    request.exampleResponse ? `\nExample response body the plugin must parse:\n${request.exampleResponse}` : '',
    '',
    'Machine feedback from previous iterations:',
    iterationFeedback(history),
    '',
    'Produce the complete plugin module now, in exactly one fenced ```ts block.',
  ].join('\n');

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userPrompt },
  ];
}

/** Deterministic extraction of the last fenced ```ts block. */
export function extractAuthoredTypeScript(raw: string): string | null {
  const fence = '```ts';
  const start = raw.lastIndexOf(fence);
  if (start === -1) {
    return null;
  }
  const codeStart = start + fence.length;
  const end = raw.indexOf('```', codeStart);
  if (end === -1) {
    return null;
  }
  const source = raw.slice(codeStart, end).trim();
  return source.length > 0 ? source : null;
}
