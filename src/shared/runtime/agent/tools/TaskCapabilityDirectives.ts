import type { ToolDeclarativeMetadata } from '../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import {
  resolveToolDeclarativeMetadata,
  UNDECLARED_TOOL_METADATA,
} from '../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import type { WorkspaceTaskKind, WorkspaceTaskSubtype } from '../../../kernel/contracts/WorkspaceTaskKind.js';

/**
 * Canonical capability vocabulary for declarative tool selection (Fase 3).
 *
 * Selection rules NEVER mention tool names. Each task kind (and the graph's
 * tool-selection profiles derived from task kinds/subtypes) declares the
 * CAPABILITIES it needs in terms of the tags/categories tools declare about
 * themselves via `ToolDeclarativeMetadata`:
 *
 * - `requiredTags` / `requiredCategories`: capabilities the task prefers.
 *   Tools declaring more of them rank first (preference only, never a block).
 * - `excludedTags`: capabilities the task forbids. A tool declaring ANY of
 *   them is blocked from that task's advertised toolset.
 *
 * Canonical tag vocabulary (single lowercase words, `a-z0-9-`):
 * read, list, file, code, git, diff, test, search, web, research, summarize,
 * memory, session, recall, write, create, edit, patch, shell, exec, terminal,
 * remote, sandbox, deploy, install, package, marketplace, automation, browser,
 * desktop, design, canvas, ui, image, voice, reaction, datetime, health,
 * doctor, security, secrets, scan, cost, budget, task, delegate, subagent,
 * consensus, selfmod, meta, introspect, catalog.
 *
 * Tools that have not declared metadata yet fall back to
 * UNDECLARED_TOOL_METADATA (`tags: ['uncategorized']`): they satisfy no
 * requirement, are excluded by nothing, and remain selectable — parity with
 * pre-F3 behavior while migrations land.
 */
export type TaskCapabilityDirectives = {
  readonly requiredTags: readonly string[];
  readonly excludedTags: readonly string[];
  readonly requiredCategories: readonly string[];
};

const NO_DIRECTIVES: TaskCapabilityDirectives = Object.freeze({
  requiredTags: Object.freeze([]),
  excludedTags: Object.freeze([]),
  requiredCategories: Object.freeze([]),
});

/** Base capability directives per workspace task kind. */
const TASK_KIND_DIRECTIVES: Readonly<Record<WorkspaceTaskKind, TaskCapabilityDirectives>> = Object.freeze({
  research: Object.freeze({
    requiredTags: Object.freeze(['web', 'search', 'research', 'read', 'file', 'list', 'memory', 'datetime']),
    excludedTags: Object.freeze(['write', 'create', 'edit', 'patch', 'shell', 'exec', 'deploy', 'install']),
    requiredCategories: Object.freeze(['web', 'research', 'workspace', 'memory', 'meta']),
  }),
  code: Object.freeze({
    requiredTags: Object.freeze(['read', 'file', 'list', 'code', 'git', 'diff', 'test', 'search', 'memory', 'sandbox']),
    excludedTags: Object.freeze([]),
    requiredCategories: Object.freeze(['workspace', 'code', 'vcs', 'testing', 'meta']),
  }),
  design: Object.freeze({
    requiredTags: Object.freeze(['design', 'canvas', 'ui', 'image', 'visual', 'read', 'file']),
    excludedTags: Object.freeze([]),
    requiredCategories: Object.freeze(['design', 'media', 'workspace']),
  }),
  automation: Object.freeze({
    requiredTags: Object.freeze([
      'shell',
      'exec',
      'sandbox',
      'automation',
      'browser',
      'desktop',
      'file',
      'read',
      'datetime',
    ]),
    excludedTags: Object.freeze([]),
    requiredCategories: Object.freeze(['automation', 'shell', 'sandbox', 'browser', 'desktop']),
  }),
  unknown: NO_DIRECTIVES,
});

/** Subtype refinements ADD required tags on top of the task-kind base set. */
const TASK_SUBTYPE_REFINEMENTS: Readonly<Partial<Record<WorkspaceTaskSubtype, readonly string[]>>> = Object.freeze({
  review: Object.freeze(['git', 'diff', 'code']),
  testing: Object.freeze(['test', 'git', 'diff']),
  debugging: Object.freeze(['read', 'search', 'exec', 'log']),
  web_research: Object.freeze(['web', 'search', 'fetch']),
  comparison: Object.freeze(['web', 'search', 'research']),
  summarization: Object.freeze(['read', 'summarize', 'memory', 'session']),
  implementation: Object.freeze(['write', 'create', 'edit', 'patch']),
  form_fill: Object.freeze(['browser', 'desktop', 'automation']),
  navigation: Object.freeze(['browser', 'desktop', 'automation']),
  app_control: Object.freeze(['desktop', 'automation']),
});

/** Subtypes that narrow the task to read-only evidence gathering. */
const READONLY_SUBTYPES: ReadonlySet<string> = new Set(['review', 'testing', 'web_research', 'comparison']);

/**
 * Capability directives for a task kind + subtype. Read-only subtypes of code
 * tasks additionally exclude mutating capabilities; summarization excludes
 * mutating and sandbox execution.
 */
export function resolveTaskCapabilityDirectives(
  taskKind: WorkspaceTaskKind | string | null | undefined,
  taskSubtype?: WorkspaceTaskSubtype | string | null | undefined,
): TaskCapabilityDirectives {
  const normalizedKind = normalizeTaskKind(taskKind);
  if (!normalizedKind) return NO_DIRECTIVES;
  const base = TASK_KIND_DIRECTIVES[normalizedKind];
  if (!base) return NO_DIRECTIVES;
  const refinement = TASK_SUBTYPE_REFINEMENTS[normalizeSubtype(taskSubtype) as WorkspaceTaskSubtype] ?? [];
  const requiredTags = Array.from(new Set([...base.requiredTags, ...refinement]));

  let excludedTags = base.excludedTags;
  const subtype = normalizeSubtype(taskSubtype);
  if (base === TASK_KIND_DIRECTIVES.research || (base === TASK_KIND_DIRECTIVES.code && subtype && READONLY_SUBTYPES.has(subtype))) {
    excludedTags = ['write', 'create', 'edit', 'patch', 'shell', 'exec', 'deploy', 'install'];
  } else if (subtype === 'summarization') {
    excludedTags = ['write', 'create', 'edit', 'patch', 'shell', 'exec', 'sandbox', 'deploy', 'install'];
  }

  return {
    requiredTags,
    excludedTags: [...excludedTags],
    requiredCategories: [...base.requiredCategories],
  };
}

function normalizeTaskKind(value: unknown): WorkspaceTaskKind | null {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === 'code' || normalized === 'research' || normalized === 'design' || normalized === 'automation' || normalized === 'unknown') {
    return normalized as WorkspaceTaskKind;
  }
  return null;
}

function normalizeSubtype(value: unknown): string | null {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized || null;
}

/**
 * Capability directives per graph tool-selection profile. The graph resolves
 * the profile from task kind/subtype (GraphRuntimeProfileResolver) and then
 * advertises tools whose declarations satisfy these directives.
 */
export const TOOL_SELECTION_PROFILE_DIRECTIVES: Readonly<
  Record<string, TaskCapabilityDirectives>
> = Object.freeze({
  general: Object.freeze({
    requiredTags: Object.freeze(['read', 'file', 'list', 'search', 'web', 'sandbox', 'memory', 'datetime']),
    excludedTags: Object.freeze([]),
    requiredCategories: Object.freeze(['workspace', 'web', 'memory', 'meta', 'sandbox']),
  }),
  research: Object.freeze({
    requiredTags: Object.freeze(['web', 'search', 'research', 'read', 'file', 'list', 'datetime', 'memory']),
    excludedTags: Object.freeze(['write', 'create', 'edit', 'patch', 'shell', 'exec', 'deploy', 'install']),
    requiredCategories: Object.freeze(['web', 'research', 'workspace', 'memory', 'meta']),
  }),
  research_summary: Object.freeze({
    requiredTags: Object.freeze(['read', 'file', 'list', 'summarize', 'memory', 'session', 'datetime']),
    excludedTags: Object.freeze(['write', 'create', 'edit', 'patch', 'shell', 'exec', 'sandbox', 'deploy', 'install']),
    requiredCategories: Object.freeze(['workspace', 'memory', 'web', 'meta']),
  }),
  code_readonly: Object.freeze({
    requiredTags: Object.freeze(['read', 'file', 'list', 'code', 'git', 'diff', 'test', 'search', 'memory', 'sandbox']),
    excludedTags: Object.freeze(['write', 'create', 'edit', 'patch', 'shell', 'exec', 'deploy', 'install']),
    requiredCategories: Object.freeze(['workspace', 'code', 'vcs', 'testing', 'meta']),
  }),
  code_write: Object.freeze({
    requiredTags: Object.freeze(['read', 'file', 'list', 'write', 'create', 'code', 'git', 'diff', 'test', 'sandbox', 'memory']),
    excludedTags: Object.freeze(['shell', 'remote']),
    requiredCategories: Object.freeze(['workspace', 'code', 'vcs', 'testing', 'meta']),
  }),
  automation: Object.freeze({
    requiredTags: Object.freeze([
      'shell',
      'exec',
      'sandbox',
      'automation',
      'browser',
      'desktop',
      'file',
      'read',
      'datetime',
    ]),
    excludedTags: Object.freeze([]),
    requiredCategories: Object.freeze(['automation', 'shell', 'sandbox', 'browser', 'desktop', 'workspace']),
  }),
});

export function resolveToolSelectionDirectives(
  profile: string,
): TaskCapabilityDirectives {
  return TOOL_SELECTION_PROFILE_DIRECTIVES[String(profile ?? '').trim()] ?? TOOL_SELECTION_PROFILE_DIRECTIVES.general!;
}

/**
 * Effective declarative metadata for a tool-shaped value: its declaration when
 * valid, otherwise the legacy UNDECLARED fallback (selectable everywhere,
 * never always-exposed, minimum trust).
 */
export function effectiveDeclarativeMetadata(metadata: unknown): ToolDeclarativeMetadata {
  return resolveToolDeclarativeMetadata(metadata) ?? UNDECLARED_TOOL_METADATA;
}

/**
 * How many of the directives' required capabilities the tool declares
 * (matched required tags + 1 when its category is required). 0 = no
 * preference. Undeclared tools always score 0.
 */
export function countSatisfiedCapabilities(
  metadata: unknown,
  directives: TaskCapabilityDirectives,
): number {
  const declared = effectiveDeclarativeMetadata(metadata);
  if (declared === UNDECLARED_TOOL_METADATA) return 0;
  const required = new Set(directives.requiredTags);
  let score = declared.tags.filter((tag) => required.has(tag)).length;
  if (
    directives.requiredCategories.length > 0 &&
    directives.requiredCategories.includes(declared.category)
  ) {
    score += 1;
  }
  return score;
}

/** True when the tool declares a capability the directives exclude. */
export function isExcludedByCapabilities(
  metadata: unknown,
  directives: TaskCapabilityDirectives,
): boolean {
  const declared = effectiveDeclarativeMetadata(metadata);
  if (declared === UNDECLARED_TOOL_METADATA) return false;
  const excluded = new Set(directives.excludedTags);
  return declared.tags.some((tag) => excluded.has(tag));
}
