/**
 * ModeSpec validation and `extends` composition (PLAN §8.3, §8.6).
 *
 * Fail-closed: every rule violation throws a ModeSpecError carrying a reserved
 * code. The validator validates the FINAL composed spec, not just the delta —
 * an inheritance chain can never smuggle in a property the base denied.
 */
import { z } from 'zod';
import {
  HARD_PROMPT_TOKEN_LIMIT,
  ModeErrorCode,
  ModeSpecError,
  estimatedPromptTokens,
  modeSpecSchema,
  type ModeSpec,
} from './ModeSpec.js';
import { isCoreMode, modeNamespace, namespaceForSource, parseModeId } from './ModeId.js';
import { isKnownCapability } from './CapabilityCatalog.js';
import { TIER_RANK, parseSecurityTier, type SecurityTier } from './SecurityTier.js';

/** Parse raw input against the strict schema. Unknown fields are rejected. */
export function parseModeSpec(input: unknown): ModeSpec {
  const parsed = modeSpecSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path?.length ? first.path.join('.') : '(root)';
    throw new ModeSpecError(ModeErrorCode.InvalidSpec, `field "${where}": ${first?.message ?? 'invalid'}`, where);
  }
  return parsed.data;
}

const SECRET_FIELD_PATTERN = /(api[_-]?key|secret|password|passwd|credential|bearer\s+[a-z0-9])/i;
const SECRET_VALUE_PATTERN = /(sk-[a-zA-Z0-9]{16,}|ghp_[a-zA-Z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})/;
const INJECTION_PATTERN = /<script|javascript:|onerror\s*=|onload\s*=/i;

/** Approval strength: `always` binds harder than `never`. */
const APPROVAL_STRENGTH: Record<ModeSpec['security']['approval'], number> = {
  never: 0,
  'risk-based': 1,
  ask: 2,
  always: 3,
};

function strongestApproval(a: ModeSpec['security']['approval'], b: ModeSpec['security']['approval']) {
  return APPROVAL_STRENGTH[a] >= APPROVAL_STRENGTH[b] ? a : b;
}

/**
 * Compose `child` over its direct `parent` (§8.6): the child copies the
 * baseline and overrides declaratively, but can never raise the security
 * ceiling, weaken the approval policy, or remove a safety deny.
 */
export function composeWithParent(child: ModeSpec, parent: ModeSpec): ModeSpec {
  if (child.extends !== parent.id) {
    throw new ModeSpecError(
      ModeErrorCode.InvalidSpec,
      `spec "${child.id}" extends "${String(child.extends)}" but composition received parent "${parent.id}"`,
    );
  }

  // Denies always union — a parent deny can never be lost through inheritance.
  const deny = Array.from(new Set([...parent.capabilities.deny, ...child.capabilities.deny]));
  const allow = Array.from(new Set([...parent.capabilities.allow, ...child.capabilities.allow]));

  // The child may lower the ceiling but never raise it — a child declaring a
  // higher ceiling than its parent is a spec bug, not something to clamp.
  const parentCeiling = parseSecurityTier(parent.security.ceiling);
  const childCeiling = parseSecurityTier(child.security.ceiling);
  if (TIER_RANK[childCeiling] > TIER_RANK[parentCeiling]) {
    throw new ModeSpecError(
      ModeErrorCode.UnsafeSpec,
      `"${child.id}" declares ceiling "${childCeiling}" above its parent "${parent.id}" ceiling "${parentCeiling}"`,
    );
  }
  const ceiling = childCeiling;

  const parentTools = parent.tools;
  const childTools = child.tools;
  const tools = parentTools || childTools
    ? {
        allow: Array.from(new Set([...(parentTools?.allow ?? []), ...(childTools?.allow ?? [])])),
        deny: Array.from(new Set([...(parentTools?.deny ?? []), ...(childTools?.deny ?? [])])),
        ask: Array.from(new Set([...(parentTools?.ask ?? []), ...(childTools?.ask ?? [])])),
      }
    : undefined;

  return {
    ...child,
    version: child.version,
    mission: { ...parent.mission, ...child.mission },
    workflow: { ...parent.workflow, ...child.workflow },
    capabilities: { allow, deny },
    tools,
    context: child.context ?? parent.context,
    model: child.model ?? parent.model,
    security: {
      requestedTier: child.security.requestedTier,
      ceiling,
      // Narrowing only: inheritance can never turn network on.
      network: child.security.network && parent.security.network,
      approval: strongestApproval(parent.security.approval, child.security.approval),
    },
    handoff: {
      allowedTargets: child.handoff.allowedTargets.length > 0 ? child.handoff.allowedTargets : parent.handoff.allowedTargets,
      auto: child.handoff.auto,
      requiresApproval: child.handoff.requiresApproval || parent.handoff.requiresApproval,
    },
    ui: child.ui ?? parent.ui,
  };
}

export interface SpecLookup {
  /** Returns the composed spec for an id, or undefined when absent. */
  get(id: string): ModeSpec | undefined;
}

/**
 * Resolve the full `extends` chain and validate the composed result.
 * Cycles throw; missing parents throw; the composed spec must satisfy every
 * semantic rule (§8.3).
 */
export function resolveSpecChain(spec: ModeSpec, lookup: SpecLookup): ModeSpec {
  const chain: ModeSpec[] = [spec];
  const visited = new Set<string>([spec.id]);
  let current = spec;
  while (current.extends) {
    const parentId = current.extends;
    if (visited.has(parentId)) {
      throw new ModeSpecError(ModeErrorCode.InvalidSpec, `extends cycle detected at "${parentId}"`);
    }
    const parent = lookup.get(parentId);
    if (!parent) {
      throw new ModeSpecError(ModeErrorCode.InvalidSpec, `extends target "${parentId}" does not exist`);
    }
    visited.add(parentId);
    chain.push(parent);
    current = parent;
  }

  let composed = chain[chain.length - 1];
  for (let i = chain.length - 2; i >= 0; i--) {
    composed = composeWithParent(chain[i], composed);
  }
  validateSpec(composed, { allowCoreRegistration: true, lookup });
  return composed;
}

export interface ValidationContext {
  /** Core specs are registered by code; custom sources have extra duties. */
  allowCoreRegistration: boolean;
  lookup: SpecLookup;
  /** Authority ceiling of the creator — custom specs may never exceed it. */
  creatorCeiling?: SecurityTier;
  /**
   * Handoff targets may be registered after the mode itself (the three native
   * modes hand off to each other). When false, target existence is deferred to
   * resolution time; when true, dangling targets fail here.
   */
  checkHandoffTargets?: boolean;
}

const KNOWN_TOOLS: ReadonlySet<string> = new Set([
  'read', 'write', 'edit', 'multiedit', 'apply_patch', 'notebook_edit',
  'bash', 'grep', 'glob', 'lsp', 'question', 'task', 'actor', 'workflow',
  'change_directory', 'patch', 'websearch', 'cron', 'todo', 'memory',
]);

/**
 * Semantic validation of a (composed) spec — PLAN §8.3 rules.
 * Throws the first violation; registration is all-or-nothing.
 */
export function validateSpec(spec: ModeSpec, ctx: ValidationContext): void {
  // R2/R3 — id namespace and source consistency.
  const id = parseModeId(spec.id);
  const expectedNamespace = namespaceForSource(spec.source);
  if (modeNamespace(id) !== expectedNamespace) {
    throw new ModeSpecError(
      ModeErrorCode.InvalidSpec,
      `source "${spec.source}" must live in "${expectedNamespace}/*", got "${spec.id}"`,
    );
  }
  if (isCoreMode(id) && !ctx.allowCoreRegistration) {
    throw new ModeSpecError(
      ModeErrorCode.ModeIdConflict,
      `"${id}" is a core id — custom modes may extends core modes but never occupy core/*`,
    );
  }

  // R5 — allow/deny contradiction, and both must speak the stable capability
  // vocabulary (§8.7): an unknown capability id is CAPABILITY_MISSING, never
  // a silent no-op grant.
  const contradiction = spec.capabilities.allow.filter((c) => spec.capabilities.deny.includes(c));
  if (contradiction.length > 0) {
    throw new ModeSpecError(
      ModeErrorCode.InvalidSpec,
      `capabilities both allowed and denied: ${contradiction.join(', ')}`,
    );
  }
  const unknownCapabilities = [...spec.capabilities.allow, ...spec.capabilities.deny].filter(
    (c) => !isKnownCapability(c),
  );
  if (unknownCapabilities.length > 0) {
    throw new ModeSpecError(
      ModeErrorCode.CapabilityMissing,
      `unknown capabilities: ${unknownCapabilities.join(', ')}`,
    );
  }

  // R6 — declared tools must exist.
  const declaredTools = [...(spec.tools?.allow ?? []), ...(spec.tools?.deny ?? []), ...(spec.tools?.ask ?? [])];
  const unknownTools = declaredTools.filter((t) => !KNOWN_TOOLS.has(t));
  if (unknownTools.length > 0) {
    throw new ModeSpecError(ModeErrorCode.ToolNotFound, `unknown tools: ${unknownTools.join(', ')}`);
  }

  // R7 — the spec ceiling may never exceed the creator's authority ceiling.
  const ceiling = parseSecurityTier(spec.security.ceiling);
  const requested = parseSecurityTier(spec.security.requestedTier);
  if (TIER_RANK[requested] > TIER_RANK[ceiling]) {
    throw new ModeSpecError(
      ModeErrorCode.InvalidSpec,
      `requestedTier "${requested}" exceeds the spec's own ceiling "${ceiling}"`,
    );
  }
  if (ctx.creatorCeiling && TIER_RANK[ceiling] > TIER_RANK[ctx.creatorCeiling]) {
    throw new ModeSpecError(
      ModeErrorCode.PermissionCeiling,
      `ceiling "${ceiling}" exceeds the creator's authority "${ctx.creatorCeiling}"`,
    );
  }

  // R8 — handoff targets must exist (deferrable at registration, enforced at resolution).
  if (ctx.checkHandoffTargets === true) {
    const missingTargets = spec.handoff.allowedTargets.filter((t) => !ctx.lookup.get(t));
    if (missingTargets.length > 0) {
      throw new ModeSpecError(ModeErrorCode.ModeNotFound, `handoff targets do not exist: ${missingTargets.join(', ')}`);
    }
  }

  // R9 — automatic handoff must not create a cycle. Manual (requiresApproval)
  // handoffs are user-gated on every hop — bidirectional manual handoffs like
  // plan ↔ build are legitimate. Only `auto` edges can loop without a human.
  detectHandoffCycle(spec, new Set([spec.id]), ctx.lookup);

  // R10 — prompt budget.
  const tokens = estimatedPromptTokens(spec);
  if (tokens > HARD_PROMPT_TOKEN_LIMIT) {
    throw new ModeSpecError(
      ModeErrorCode.PromptTooLarge,
      `system prompt is ~${tokens} tokens (hard limit ${HARD_PROMPT_TOKEN_LIMIT})`,
    );
  }
  if (spec.mission.maxPromptTokens !== undefined && tokens > spec.mission.maxPromptTokens) {
    throw new ModeSpecError(
      ModeErrorCode.PromptTooLarge,
      `system prompt is ~${tokens} tokens, above the declared budget ${spec.mission.maxPromptTokens}`,
    );
  }

  // R11 — custom modes with write/exec duties must ship evals.
  const mutating = spec.capabilities.allow.some((c) => c === 'write_files' || c === 'execute_commands');
  if (spec.source !== 'core' && mutating && (!spec.evals || spec.evals.length === 0)) {
    throw new ModeSpecError(
      ModeErrorCode.InvalidSpec,
      'custom modes with write/execute capabilities must declare at least one eval',
    );
  }

  // R12 — no secrets in declarative data.
  for (const [container, value] of Object.entries({ mission: spec.mission, ui: spec.ui, metadata: spec.metadata })) {
    for (const [key, raw] of Object.entries(value ?? {})) {
      if (typeof raw !== 'string') continue;
      if (SECRET_FIELD_PATTERN.test(key) || SECRET_VALUE_PATTERN.test(raw)) {
        throw new ModeSpecError(ModeErrorCode.UnsafeSpec, `possible secret in ${container}.${key}`);
      }
    }
  }

  // R14 — the ui surface cannot carry executable content.
  if (spec.ui) {
    const uiText = Object.values(spec.ui).filter((v): v is string => typeof v === 'string').join(' ');
    if (INJECTION_PATTERN.test(uiText)) {
      throw new ModeSpecError(ModeErrorCode.UnsafeSpec, 'ui block contains executable content');
    }
  }
}

function detectHandoffCycle(spec: ModeSpec, visited: Set<string>, lookup: SpecLookup): void {
  // Only automatic transitions propagate the traversal: a manual handoff
  // always stops for user approval, so it cannot close a dangerous loop.
  if (spec.handoff.auto !== true) return;
  for (const target of spec.handoff.allowedTargets) {
    if (visited.has(target)) {
      throw new ModeSpecError(ModeErrorCode.HandoffCycle, `automatic handoff cycle through "${target}"`);
    }
    visited.add(target);
    const next = lookup.get(target);
    if (next) detectHandoffCycle(next, visited, lookup);
  }
}
