import type { ChatMessage } from '../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  buildExecutionProfileGuidance,
  buildTaskQualityGuidance,
  toGraphRecord,
} from './GraphRuntimeDirectives.js';
import type { GraphExecutionProfile } from './GraphRuntimeTypes.js';

export function buildWorkspaceStrategyMessage(
  taskGoal: string,
  metadata: Record<string, unknown> | undefined,
  executionProfile: GraphExecutionProfile,
): ChatMessage | null {
  const payload = metadata || {};
  const workspace = String(payload.workspace || '').trim();
  const workspaceProfile = toGraphRecord(payload.workspaceProfile);
  const workspaceOperationalMemory = toGraphRecord(payload.workspaceOperationalMemory);
  const taskKind = executionProfile.taskKind;
  const taskSubtype = executionProfile.taskSubtype;
  const lines: string[] = ['Workspace operational heuristics:'];

  if (workspace) {
    lines.push(`- Target workspace: ${workspace}`);
  }

  if (taskKind !== 'unknown') {
    lines.push(`- Estimated current task type: ${taskKind}.`);
  }
  if (taskSubtype !== 'unknown' && taskSubtype !== 'general') {
    lines.push(`- Estimated current task subtype: ${taskSubtype}.`);
  }
  lines.push(`- Operational route for this execution: ${executionProfile.intentDecision.executionRoute}.`);
  lines.push(
    `- Preferred provider for this task: ${executionProfile.providerName}${executionProfile.allowFallback && executionProfile.fallbackOrder.length > 0 ? ` | fallback: ${executionProfile.fallbackOrder.join(', ')}` : ''}.`,
  );
  if (executionProfile.modelName) {
    lines.push(`- Preferred model for this task: ${executionProfile.modelName}.`);
  }
  lines.push(
    `- Depth profile: ${executionProfile.depthProfile}; tool intensity: ${executionProfile.toolingProfile}.`,
  );
  lines.push(`- Tool curation: ${executionProfile.toolSelectionProfile}.`);
  lines.push(`- Expected delivery format: ${executionProfile.deliveryProfile}.`);
  lines.push(`- Final verification rigor: ${executionProfile.verificationProfile}.`);
  const capabilities = executionProfile.toolCapabilityDirectives;
  if (capabilities.requiredTags.length > 0) {
    lines.push(
      `- Prioritized tool capabilities for this task: ${capabilities.requiredTags.map((tag) => tag.replaceAll('-', ' ')).join(', ')}.`,
    );
  }
  if (capabilities.excludedTags.length > 0) {
    lines.push(
      `- Avoid or do not try to use tools that declare these capabilities in this task: ${capabilities.excludedTags.map((tag) => tag.replaceAll('-', ' ')).join(', ')}.`,
    );
  }
  if (executionProfile.skillDecision.primarySkill) {
    lines.push(
      `- Suggested skill to drive the task: @${executionProfile.skillDecision.primarySkill.name} -> ${executionProfile.skillDecision.primarySkill.description}.`,
    );
  }
  if (executionProfile.skillDecision.supportingSkills.length > 0) {
    lines.push(
      `- Supporting skills for this execution: ${executionProfile.skillDecision.supportingSkills.map((entry) => `@${entry.name}`).join(', ')}.`,
    );
  }
  if (executionProfile.skillDecision.rationale.length > 0) {
    lines.push(
      ...executionProfile.skillDecision.rationale
        .slice(0, 3)
        .map((entry) => `- Skill routing: ${entry}`),
    );
  }
  lines.push(...buildTaskQualityGuidance(taskKind, taskSubtype));
  lines.push(...buildExecutionProfileGuidance(executionProfile));

  const taskKindRecommendations = Array.isArray(workspaceOperationalMemory.task_kind_recommendations)
    ? workspaceOperationalMemory.task_kind_recommendations
    : [];
  const taskSubtypeRecommendations = Array.isArray(workspaceOperationalMemory.task_subtype_recommendations)
    ? workspaceOperationalMemory.task_subtype_recommendations
    : [];
  const subtypeRecommendation = toGraphRecord(
    taskSubtypeRecommendations.find((entry) => {
      const current = toGraphRecord(entry);
      return String(current.kind || '').trim().toLowerCase() === taskKind
        && String(current.subtype || '').trim().toLowerCase() === taskSubtype;
    }),
  );
  const subtypePreferredExecutor = String(subtypeRecommendation.preferred_executor || '').trim();
  if (subtypePreferredExecutor) {
    lines.push(
      `- For ${taskSubtype} subtype, prioritize ${subtypePreferredExecutor} as best starting point (${String(subtypeRecommendation.success_count || 0)} recent success(es)).`,
    );
  }
  if (subtypeRecommendation.repeated_failure_executor && subtypeRecommendation.repeated_failure_summary) {
    lines.push(
      `- For ${taskSubtype} subtype, avoid repeating ${String(subtypeRecommendation.repeated_failure_executor)} when the context resembles the failure: ${String(subtypeRecommendation.repeated_failure_summary)}.`,
    );
  }
  const kindRecommendation = toGraphRecord(
    taskKindRecommendations.find((entry) => {
      return String(toGraphRecord(entry).kind || '').trim().toLowerCase() === taskKind;
    }),
  );
  const kindPreferredExecutor = String(kindRecommendation.preferred_executor || '').trim();
  if (kindPreferredExecutor && !subtypePreferredExecutor) {
    lines.push(
      `- For ${taskKind} tasks, prioritize ${kindPreferredExecutor} as starting point (${String(kindRecommendation.success_count || 0)} recent success(es)).`,
    );
  }
  if (
    kindRecommendation.repeated_failure_executor &&
    kindRecommendation.repeated_failure_summary &&
    !subtypeRecommendation.repeated_failure_executor
  ) {
    lines.push(
      `- For this task type, avoid repeating ${String(kindRecommendation.repeated_failure_executor)} when the context resembles the failure: ${String(kindRecommendation.repeated_failure_summary)}.`,
    );
  }

  const successfulExecutors = Array.isArray(workspaceOperationalMemory.successful_executors)
    ? workspaceOperationalMemory.successful_executors
    : [];
  const topExecutor = toGraphRecord(successfulExecutors[0]);
  if (topExecutor.executor && !kindPreferredExecutor) {
    lines.push(
      `- If there is no specific signal for this task, prioritize the strategy associated with ${String(topExecutor.executor)} (${String(topExecutor.count || 0)} recent success(es)).`,
    );
  }

  const repeatedFailures = Array.isArray(workspaceOperationalMemory.repeated_failures)
    ? workspaceOperationalMemory.repeated_failures
    : [];
  const topFailure = toGraphRecord(repeatedFailures[0]);
  if (topFailure.executor && topFailure.summary && !kindRecommendation.repeated_failure_executor) {
    lines.push(
      `- If there is no specific history for this task, avoid repeating the recently failed approach: ${String(topFailure.executor)} -> ${String(topFailure.summary)}.`,
    );
  }

  const approvedPaths = Array.isArray(workspaceOperationalMemory.approved_paths)
    ? workspaceOperationalMemory.approved_paths
        .map((entry) => String(toGraphRecord(entry).path || '').trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];
  if (approvedPaths.length > 0) {
    lines.push(`- If file operations are needed, prefer these already-approved paths first: ${approvedPaths.join(', ')}.`);
  }

  const scripts = toGraphRecord(workspaceProfile.scripts);
  const scriptPairs = ['build', 'test', 'dev', 'start']
    .map((key) => {
      const value = String(scripts[key] || '').trim();
      return value ? `${key}=${value}` : '';
    })
    .filter(Boolean)
    .slice(0, 4);
  if (scriptPairs.length > 0) {
    lines.push(`- Likely project scripts: ${scriptPairs.join(' | ')}.`);
  }

  const importantPaths = Array.isArray(workspaceProfile.important_paths)
    ? workspaceProfile.important_paths
        .map((entry) => String(entry || '').trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];
  if (importantPaths.length > 0) {
    lines.push(`- Important project paths: ${importantPaths.join(', ')}.`);
  }

  const instructionFile = String(workspaceProfile.instruction_file || '').trim();
  const instructionSummary = String(workspaceProfile.instruction_summary || '').trim();
  const instructionNotes = Array.isArray(workspaceProfile.instruction_notes)
    ? workspaceProfile.instruction_notes
        .map((entry) => String(entry || '').trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];
  if (instructionFile) {
    lines.push(`- The workspace has an active ZAVORTH.md at ${instructionFile}.`);
  }
  if (instructionSummary) {
    lines.push(`- ZAVORTH.md summary: ${instructionSummary}.`);
  }
  if (instructionNotes.length > 0) {
    lines.push(`- ZAVORTH.md key rules: ${instructionNotes.join(' | ')}.`);
  }

  const workspaceHooks = Array.isArray(workspaceProfile.workspace_hooks)
    ? workspaceProfile.workspace_hooks
        .map((entry) => {
          const current = toGraphRecord(entry);
          const event = String(current.event || '').trim();
          const command = String(current.command || '').trim();
          return event && command ? `${event} -> ${command}` : '';
        })
        .filter(Boolean)
        .slice(0, 4)
    : [];
  if (workspaceHooks.length > 0) {
    lines.push(`- Workspace operational hooks declared: ${workspaceHooks.join(' | ')}.`);
    lines.push('- Before completing structural tasks, respect the before-complete and before-publish hooks when they exist.');
  }

  const workspaceCommands = Array.isArray(workspaceProfile.workspace_commands)
    ? workspaceProfile.workspace_commands
        .map((entry) => {
          const current = toGraphRecord(entry);
          const name = String(current.name || '').trim();
          const template = String(current.template || '').trim();
          return name && template ? `/${name} -> ${template}` : '';
        })
        .filter(Boolean)
        .slice(0, 4)
    : [];
  if (workspaceCommands.length > 0) {
    lines.push(`- Workspace reusable commands: ${workspaceCommands.join(' | ')}.`);
    lines.push('- If a reusable workspace command fits the objective well, prefer preserving the intent and format of that shortcut.');
  }

  if (lines.length === 1) {
    return null;
  }

  lines.push('- Use structured workspace signals to choose tools, scope, and verification before responding.');
  return {
    role: 'system',
    content: lines.join('\n'),
  };
}
