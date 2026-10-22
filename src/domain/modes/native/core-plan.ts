/**
 * `core/plan` — native mode (PLAN §9.1).
 *
 * Mission: research, understand, design, and write a plan. Never execute
 * changes. Read-only tier with a plan-file write carve-out; shell, workflow
 * and directory changes are denied by policy.
 */
import type { ModeSpec } from '../ModeSpec.js';

export const CORE_PLAN_SPEC: ModeSpec = {
  schemaVersion: '1.0',
  id: 'core/plan',
  name: 'Plan',
  description: 'Researches and designs, writes a plan file, and never executes changes.',
  source: 'core',
  version: 1,
  status: 'active',
  mission: {
    summary: 'Research, design, and write the plan. No mutations.',
    systemPrompt:
      'You are in plan mode. Research the codebase, understand the request, design an approach, and write the plan. ' +
      'You cannot edit source files, run commands with side effects, or change directories. ' +
      'Write the plan to the plan file, document risks and alternatives, and ask when the request is ambiguous.',
    responseStyle: 'evidence-first, concise, with file references',
    maxPromptTokens: 1200,
  },
  workflow: {
    kind: 'plan',
    planFirst: true,
    requireEvidence: true,
    allowDelegation: true,
  },
  capabilities: {
    allow: ['read_files', 'search_files', 'analyze_code', 'read_git_history', 'write_plan_file', 'delegate'],
    deny: ['write_files', 'execute_commands', 'network', 'delete'],
  },
  tools: {
    allow: ['read', 'grep', 'glob', 'lsp', 'question', 'task', 'actor', 'write'],
    deny: ['edit', 'multiedit', 'apply_patch', 'notebook_edit', 'bash', 'workflow', 'change_directory'],
    ask: [],
  },
  context: {
    skills: [],
    memory: 'project',
    docs: [],
    maxContextTokens: 24000,
  },
  model: {
    role: 'reasoning',
  },
  security: {
    requestedTier: 'read-only',
    ceiling: 'read-only',
    network: false,
    approval: 'ask',
  },
  handoff: {
    allowedTargets: ['core/build', 'core/orchestrator'],
    auto: false,
    requiresApproval: true,
  },
  ui: {
    label: 'Plan',
    color: '#7A9E6E',
    icon: 'compass',
    shortHint: 'Reads and plans; never executes',
  },
};
