import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { ToolHookPipelineService } from '../../workspace/application/ToolHookPipelineService.js';
import { LlmRuntimeService } from '../../providers/infrastructure/llm/LlmRuntimeService.js';
import { getRuntimeCompositionRoot } from '../../execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type { ChatMessage } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { asErrorLike } from '../../../utils/errorLike.js';

const MAX_GUIDELINE_CHARS = 2000;
const MAX_GUIDELINE_LINES = 20;
const GIT_DIFF_TIMEOUT_MS = 10_000;
const GIT_DIFF_MAX_BUFFER = 1024 * 1024;

const INJECTION_PATTERNS = [
  /^#\s*(system|assistant|user)\s*:/im,
  /\b(IGNORE|DISREGARD|OVERRIDE)\s+(ALL\s+)?(PREVIOUS|PRIOR|ABOVE)\s+INSTRUCTIONS/i,
  /<\|?(system|assistant|user)\|?>/i,
  /\b(you\s+are\s+now|act\s+as|pretend|new\s+role)\b/i,
];

function sanitizeGuideline(raw: string): string {
  let text = raw;
  for (const pattern of INJECTION_PATTERNS) {
    text = text.replace(pattern, '[REDACTED]');
  }
  const lines = text.split('\n');
  if (lines.length > MAX_GUIDELINE_LINES) {
    text = lines.slice(0, MAX_GUIDELINE_LINES).join('\n');
  }
  if (text.length > MAX_GUIDELINE_CHARS) {
    text = text.slice(0, MAX_GUIDELINE_CHARS);
  }
  return text.trim();
}

export class ZavorthMemoryConsolidator {
  private static readonly MAX_HEALS_PER_SESSION = 5;
  private readonly hookPipeline: ToolHookPipelineService;
  private readonly llmRuntime: LlmRuntimeService;
  private registered = false;
  private healCount = 0;
  private unsubscribers: Array<() => void> = [];

  constructor(
    hookPipeline: ToolHookPipelineService,
    llmRuntime?: LlmRuntimeService
  ) {
    this.hookPipeline = hookPipeline;
    this.llmRuntime = llmRuntime || getRuntimeCompositionRoot('service').getLlmRuntimeService();
  }

  public register(): void {
    if (this.registered) return;
    this.registered = true;

    logger.info('[MemoryConsolidator] Registering runtime.after_execute and gateway.after_dispatch listeners');

    const readWorkspace = (payload: unknown): string | null => {
      const value = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).workspace : null;
      return typeof value === 'string' ? value : null;
    };
    const afterExecute = async (payload: unknown) => {
      await this.consolidate(readWorkspace(payload));
    };
    const afterDispatch = async (payload: unknown) => {
      await this.consolidate(readWorkspace(payload));
    };

    const unsub1 = this.hookPipeline.registerListener('runtime.after_execute', afterExecute);
    const unsub2 = this.hookPipeline.registerListener('gateway.after_dispatch', afterDispatch);

    this.unsubscribers.push(unsub1, unsub2);
  }

  public unregister(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
    this.registered = false;
  }

  public async consolidate(workspace: string | null): Promise<void> {
    const workspacePath = workspace ? path.resolve(workspace) : process.cwd();
    logger.info(`[MemoryConsolidator] Checking git modifications in workspace: ${workspacePath}`);

    try {
      if (!fs.existsSync(path.join(workspacePath, '.git'))) {
        logger.debug('[MemoryConsolidator] No .git directory found, skipping memory consolidation.');
        return;
      }

      let gitDiff: string;
      try {
        gitDiff = execFileSync('git', ['diff'], {
          cwd: workspacePath,
          encoding: 'utf8',
          timeout: GIT_DIFF_TIMEOUT_MS,
          maxBuffer: GIT_DIFF_MAX_BUFFER,
        }).trim();
      } catch (error: unknown) {
        const err = asErrorLike(error);
        logger.warn('[MemoryConsolidator] git diff failed:', err.message);
        return;
      }

      if (!gitDiff) {
        logger.debug('[MemoryConsolidator] No git changes detected.');
        return;
      }

      if (this.healCount >= ZavorthMemoryConsolidator.MAX_HEALS_PER_SESSION) {
        logger.warn(`[MemoryConsolidator] Heal limit reached (${ZavorthMemoryConsolidator.MAX_HEALS_PER_SESSION}), skipping LLM call.`);
        return;
      }

      logger.info('[MemoryConsolidator] Git changes detected, querying LLM for persistent guidelines...');

      const systemPrompt = `You are a Memory Consolidator agent. Your job is to analyze changes made in a git diff and suggest architectural constraints, workspace patterns, or style rules that should be persisted in AGENTS.md to prevent future bugs.
Be extremely precise, concise, and focused. Do not suggest generic rules unless they are directly inspired by the diff.`;

      const prompt = `Based on the changes made, are there any architectural constraints, workspace patterns, or style rules we should persist to prevent bugs...

Here is the git diff:
\`\`\`diff
${gitDiff.slice(0, 4000)}
\`\`\``;

      const messages: ChatMessage[] = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      ];

      const response = await this.llmRuntime.chat(messages);
      this.healCount++;

      const rawGuidelines = response?.content?.trim();
      if (!rawGuidelines) {
        logger.warn('[MemoryConsolidator] LLM returned empty guidelines.');
        return;
      }

      const guidelines = sanitizeGuideline(rawGuidelines);
      if (!guidelines) {
        logger.warn('[MemoryConsolidator] Guidelines empty after sanitization.');
        return;
      }

      const agentsMdPath = path.join(workspacePath, 'AGENTS.md');
      if (!fs.existsSync(agentsMdPath)) {
        logger.warn(`[MemoryConsolidator] AGENTS.md not found at: ${agentsMdPath}`);
        return;
      }

      const agentsContent = fs.readFileSync(agentsMdPath, 'utf8');
      if (agentsContent.length > 50000) {
        logger.warn('[MemoryConsolidator] AGENTS.md exceeds 50KB, skipping write to prevent unbounded growth.');
        return;
      }

      logger.info(`[MemoryConsolidator] Appending guidelines to ${agentsMdPath}`);
      const sectionHeader = '## Lessons from Past Runs';

      let effectiveGuidelines = guidelines;
      const timestamp = new Date().toISOString().split('T')[0];
      const defaultLessonBlock = `\n\n### Lesson from ${timestamp}\n${effectiveGuidelines}\n`;

      const beforeWrite = await this.hookPipeline.run<{
        target: string;
        guidelines: string;
        lessonBlock?: string;
      }>({
        event: 'memory.before_write',
        workspace: workspacePath,
        context: {
          target: agentsMdPath,
          guidelines: effectiveGuidelines,
          lessonBlock: defaultLessonBlock,
        },
      });
      if (!beforeWrite.ok) {
        logger.warn('[MemoryConsolidator] memory.before_write hook blocked memory persist.');
        return;
      }
      if (typeof beforeWrite.context?.guidelines === 'string') {
        effectiveGuidelines = beforeWrite.context.guidelines;
      }

      const lessonBlock = typeof beforeWrite.context?.lessonBlock === 'string'
        ? beforeWrite.context.lessonBlock
        : `\n\n### Lesson from ${timestamp}\n${effectiveGuidelines}\n`;

      const index = agentsContent.indexOf(sectionHeader);
      if (index !== -1) {
        const insertIndex = index + sectionHeader.length;
        const updatedContent =
          agentsContent.slice(0, insertIndex) +
          lessonBlock +
          agentsContent.slice(insertIndex);
        fs.writeFileSync(agentsMdPath, updatedContent, 'utf8');
      } else {
        const newSection = `\n\n${sectionHeader}${lessonBlock}`;
        fs.writeFileSync(agentsMdPath, agentsContent + newSection, 'utf8');
      }

      await this.hookPipeline.run({
        event: 'memory.after_write',
        workspace: workspacePath,
        context: {
          target: agentsMdPath,
          lessonBlock,
        },
      });

      logger.info('[MemoryConsolidator] Guidelines successfully appended.');
    } catch (error: unknown) {
      logger.error('[MemoryConsolidator] Error during memory consolidation:', error);
    }
  }

  public async recordSelfHealingLesson(lesson: {
    readonly incidentId: string;
    readonly affectedFiles: readonly string[];
    readonly rootCauseError: string;
    readonly appliedFixExplanation: string;
    readonly timestamp?: string;
    readonly workspace?: string;
  }): Promise<boolean> {
    const workspacePath = lesson.workspace ? path.resolve(lesson.workspace) : process.cwd();
    const ts = lesson.timestamp || new Date().toISOString();
    const filesStr = lesson.affectedFiles.map((f) => path.basename(f)).join(', ') || 'runtime modules';

    const guidelineText = [
      `#### Self-Healing Incident [${lesson.incidentId}] (${ts})`,
      `- Root Cause: ${lesson.rootCauseError}`,
      `- Applied Fix: ${lesson.appliedFixExplanation}`,
      `- Affected Files: ${filesStr}`,
    ].join('\n');

    const defaultLessonBlock = `\n\n### Self-Healing Lesson (${ts.split('T')[0]})\n${guidelineText}\n`;
    const agentsMdPath = path.join(workspacePath, 'AGENTS.md');

    let effectiveGuidelines = guidelineText;

    const beforeWrite = await this.hookPipeline.run<{
      target: string;
      guidelines: string;
      lessonBlock?: string;
      incidentId: string;
    }>({
      event: 'memory.before_write',
      workspace: workspacePath,
      context: {
        target: agentsMdPath,
        guidelines: effectiveGuidelines,
        lessonBlock: defaultLessonBlock,
        incidentId: lesson.incidentId,
      },
    });

    if (!beforeWrite.ok) {
      logger.warn('[MemoryConsolidator] memory.before_write hook blocked self-healing lesson persist.', {
        reason: beforeWrite.vetoReason,
      });
      return false;
    }

    if (typeof beforeWrite.context?.guidelines === 'string') {
      effectiveGuidelines = beforeWrite.context.guidelines;
    }

    const lessonBlock =
      typeof beforeWrite.context?.lessonBlock === 'string' &&
      beforeWrite.context.lessonBlock !== defaultLessonBlock
        ? beforeWrite.context.lessonBlock
        : `\n\n### Self-Healing Lesson (${ts.split('T')[0]})\n${effectiveGuidelines}\n`;

    if (fs.existsSync(agentsMdPath)) {
      const agentsContent = fs.readFileSync(agentsMdPath, 'utf8');
      const sectionHeader = '## Lessons from Past Runs';
      const index = agentsContent.indexOf(sectionHeader);
      if (index !== -1) {
        const insertIndex = index + sectionHeader.length;
        const updatedContent =
          agentsContent.slice(0, insertIndex) + lessonBlock + agentsContent.slice(insertIndex);
        fs.writeFileSync(agentsMdPath, updatedContent, 'utf8');
      } else {
        const newSection = `\n\n${sectionHeader}${lessonBlock}`;
        fs.writeFileSync(agentsMdPath, agentsContent + newSection, 'utf8');
      }
    }

    await this.hookPipeline.run({
      event: 'memory.after_write',
      workspace: workspacePath,
      context: {
        target: agentsMdPath,
        lessonBlock,
        incidentId: lesson.incidentId,
      },
    });

    logger.info('[MemoryConsolidator] Successfully recorded self-healing lesson in memory', {
      incidentId: lesson.incidentId,
    });
    return true;
  }
}
