/**
 * LlmChatModeAuthoringPort — binds the harness's real model runtime
 * (`LlmChatPort`, backed by LlmRuntimeService) to the mode authoring
 * contract. The model is instructed to answer with STRICT JSON containing
 * the ModeSpec draft and a plain-language preview in the requester's own
 * language; the adapter extracts and returns it fail-closed: a malformed
 * answer throws with the reason — the domain never guesses a spec.
 */
import type { ModeAuthoringDraftResult, ModeAuthoringPort, ModeAuthoringRequest } from '../../../../packages/code/shared/src/modes/ModeAuthoringService.js';
import type { ModeView } from '../../../../packages/code/shared/src/modes/ModeState.js';
import type { SecurityTier } from '../../../../packages/code/shared/src/modes/SecurityTier.js';
import { ModeSpecError } from '../../../../packages/code/shared/src/modes/ModeSpec.js';

/** The harness chat port (see src/domain/execution/agents/LlmChatPort.ts). */
interface HarnessLlmChatPort {
  chat(
    messages: ReadonlyArray<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options?: { temperature?: number; maxTokens?: number; signal?: AbortSignal },
  ): Promise<string>;
}

const SYSTEM_INSTRUCTION = [
  'You design execution modes (specialist agent profiles) for the Zavorth agent harness.',
  'Answer with ONE JSON object and NOTHING else — no markdown fences, no prose around it:',
  '{"spec": { ...ModeSpec object... }, "preview": "<plain-language summary in the SAME language the user wrote in>"}',
  '',
  'ModeSpec rules you must follow:',
  '- schemaVersion: "1.0"; id: "<user|workspace>/<kebab-case-slug>"; source: "user" or "workspace"',
  '- version: 1; status: "draft"; extends: omit, or "core/plan" / "core/build" / "core/orchestrator"',
  '- capabilities.allow/deny use ONLY this stable vocabulary:',
  '  read_files, search_files, analyze_code, read_git_history, write_files, write_plan_file,',
  '  execute_commands, run_tests, delegate, manage_tasks, read_state, network, delete',
  '- tools.allow/deny/ask use only real tool ids (read, write, edit, multiedit, apply_patch,',
  '  notebook_edit, bash, grep, glob, lsp, question, task, actor, workflow, change_directory,',
  '  patch, websearch, cron, todo, memory)',
  '- security: requestedTier and ceiling are read-only | workspace | execute | privileged;',
  '  requestedTier must never exceed ceiling; network: boolean',
  '- mission.systemPrompt: concrete operating instructions; mission.maxPromptTokens covers it',
  '- handoff.allowedTargets: mode ids that exist (see the catalog provided); handoff.auto: false',
  '- If the mode can write or execute, include at least one eval: {"name","prompt","expect"}',
  '- Never invent ids, capabilities, tools or tiers. Never include secrets.',
].join('\n');

function extractJsonObject(raw: string): Record<string, unknown> {
  const text = raw.trim();
  // Models sometimes wrap JSON in fences despite instructions — accept fenced
  // or bare objects, then verify strictly. This is parsing, not guessing.
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1].trim() : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new ModeSpecError(
      'UNSAFE_SPEC',
      'model answer contained no JSON object',
    );
  }
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch (error) {
    throw new ModeSpecError(
      'UNSAFE_SPEC',
      `model answer was not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export class LlmChatModeAuthoringPort implements ModeAuthoringPort {
  constructor(
    private readonly chat: HarnessLlmChatPort,
    private readonly options: { readonly model?: string; readonly maxTokens?: number } = {},
  ) {}

  async draftFromRequest(
    request: ModeAuthoringRequest,
    catalog: readonly ModeView[],
    authorityCeiling: SecurityTier,
  ): Promise<ModeAuthoringDraftResult> {
    const catalogText =
      catalog.length > 0
        ? catalog.map((view) => `- ${view.id} (${view.name}, ${view.status}): ${view.description}`).join('\n')
        : '(no modes registered yet)';
    const answer = await this.chat.chat(
      [
        { role: 'system', content: SYSTEM_INSTRUCTION },
        {
          role: 'user',
          content: [
            `Request: ${request.naturalLanguage}`,
            '',
            `Existing modes:`,
            catalogText,
            '',
            `The requesting user's authority ceiling is "${authorityCeiling}" — the draft's`,
            `security.ceiling must never exceed it.`,
          ].join('\n'),
        },
      ],
      { temperature: 0.2, maxTokens: this.options.maxTokens ?? 2000 },
    );
    const parsed = extractJsonObject(answer);
    const spec = parsed.spec;
    const preview = parsed.preview;
    if (!spec || typeof spec !== 'object') {
      throw new ModeSpecError('UNSAFE_SPEC', 'model answer had no "spec" object');
    }
    if (typeof preview !== 'string' || preview.trim().length === 0) {
      throw new ModeSpecError('UNSAFE_SPEC', 'model answer had no "preview" text');
    }
    return { spec, preview: preview.trim() };
  }
}
