/**
 * `core/orchestrator` — native mode (PLAN §9.3).
 *
 * Mission: decompose, delegate, coordinate, consolidate. Works through
 * subagents and the task board; direct edits are limited. Subagents can never
 * exceed this mode's own ceiling.
 */
import type { ModeSpec } from '../ModeSpec.js';

export const CORE_ORCHESTRATOR_SPEC: ModeSpec = {
  schemaVersion: '1.0',
  id: 'core/orchestrator',
  name: 'Orchestrator',
  description: 'Decomposes work, delegates to subagents, and consolidates results.',
  source: 'core',
  version: 1,
  status: 'active',
  mission: {
    summary: 'Decompose, delegate with context, coordinate, and consolidate.',
    systemPrompt:
      'You are in orchestrator mode. Decompose the work into units with explicit dependencies, delegate each unit ' +
      'to a subagent with the context it needs, coordinate progress, and consolidate results. ' +
      'Do not do everything yourself; your leverage is delegation. Subagents never exceed your own permissions.',
    responseStyle: 'structured, delegation-focused, status-first',
    maxPromptTokens: 1200,
  },
  workflow: {
    kind: 'orchestrate',
    planFirst: false,
    requireEvidence: true,
    allowDelegation: true,
  },
  capabilities: {
    // write_plan_file authorizes the 'write' tool already listed in
    // tools.allow: the orchestrator writes plan/workflow artifacts only —
    // never source files (write_files stays absent on purpose).
    allow: ['read_files', 'search_files', 'analyze_code', 'delegate', 'manage_tasks', 'read_state', 'write_plan_file'],
    deny: ['network', 'delete', 'write_files', 'execute_commands'],
  },
  tools: {
    allow: ['read', 'grep', 'glob', 'lsp', 'question', 'task', 'actor', 'write'],
    deny: ['notebook_edit'],
    ask: ['bash', 'edit', 'multiedit', 'apply_patch'],
  },
  context: {
    skills: [],
    memory: 'project',
    docs: [],
    maxContextTokens: 32000,
  },
  model: {
    role: 'reasoning',
  },
  security: {
    requestedTier: 'workspace',
    ceiling: 'execute',
    network: false,
    approval: 'risk-based',
  },
  handoff: {
    // §9.3/§10.3: orchestrator's own handoffs carry no blanket approval — the
    // escalation to core/build is gated by the tier rule instead.
    allowedTargets: ['core/plan', 'core/build'],
    auto: false,
    requiresApproval: false,
  },
  ui: {
    label: 'Orchestrator',
    color: '#8B5CF6',
    icon: 'network',
    shortHint: 'Decomposes and delegates',
  },
};
