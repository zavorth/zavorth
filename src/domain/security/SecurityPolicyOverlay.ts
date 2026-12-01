import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../shared/config/index.js';
import { asRecordLike } from '../../utils/metadataAccess.js';

/**
 * Project policy overlay.
 *
 * The operational presets are product defaults. A workspace may need a small,
 * explicit set of additional trust decisions (an MCP tool, a curated skill
 * source) that should survive applying a preset. The overlay is that layer.
 *
 * Contract:
 * - additive only: it can grant tools and skill sources, never remove or
 *   override a preset rule;
 * - explicit: no wildcards, every entry is a concrete id;
 * - fail-closed: a malformed overlay is reported by the doctor and rejected by
 *   apply instead of being silently ignored.
 */

export type SecurityPolicyOverlaySkillMode = 'all' | 'explicit' | 'review';

export type SecurityPolicyOverlaySkillRule = {
  sourceId: string;
  mode: SecurityPolicyOverlaySkillMode;
  skillNames: string[];
  reason: string | null;
};

export type SecurityPolicyOverlay = {
  version: 1;
  description: string | null;
  mcp: {
    allowlist: string[];
  };
  skills: {
    allowedSourceIds: string[];
    rules: SecurityPolicyOverlaySkillRule[];
  };
};

export type SecurityPolicyOverlayInspection = {
  path: string;
  present: boolean;
  overlay: SecurityPolicyOverlay;
  errors: string[];
};

export type SecurityPolicyOverlayRuntime = {
  projectRoot?: string | null;
  readFileSync?: typeof fs.readFileSync;
  existsSync?: typeof fs.existsSync;
};

const OVERLAY_KEYS = new Set(['version', 'description', 'mcp', 'skills']);
const MCP_KEYS = new Set(['allowlist']);
const SKILL_KEYS = new Set(['allowedSourceIds', 'rules']);
const RULE_KEYS = new Set(['sourceId', 'mode', 'skillNames', 'reason']);
const RULE_MODES = new Set<SecurityPolicyOverlaySkillMode>(['all', 'explicit', 'review']);

export function createEmptySecurityPolicyOverlay(): SecurityPolicyOverlay {
  return {
    version: 1,
    description: null,
    mcp: { allowlist: [] },
    skills: { allowedSourceIds: [], rules: [] },
  };
}

export function resolveSecurityPolicyOverlayPath(projectRoot = config.projectRoot): string {
  return path.join(projectRoot, 'config', 'security-policy-overlay.json');
}

export function readSecurityPolicyOverlay(
  runtime: SecurityPolicyOverlayRuntime = {},
): SecurityPolicyOverlayInspection {
  const projectRoot = path.resolve(runtime.projectRoot || config.projectRoot);
  const overlayPath = resolveSecurityPolicyOverlayPath(projectRoot);
  const existsSyncImpl = runtime.existsSync || fs.existsSync.bind(fs);
  const readFileSyncImpl = runtime.readFileSync || fs.readFileSync.bind(fs);

  if (!existsSyncImpl(overlayPath)) {
    return {
      path: overlayPath,
      present: false,
      overlay: createEmptySecurityPolicyOverlay(),
      errors: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSyncImpl(overlayPath, 'utf8') as string);
  } catch (error: unknown) {
    return {
      path: overlayPath,
      present: true,
      overlay: createEmptySecurityPolicyOverlay(),
      errors: [`overlay.parse=${error instanceof Error ? error.message : 'invalid JSON'}`],
    };
  }

  const normalized = normalizeSecurityPolicyOverlay(parsed);
  return {
    path: overlayPath,
    present: true,
    overlay: normalized.errors.length === 0 ? normalized.overlay : createEmptySecurityPolicyOverlay(),
    errors: normalized.errors,
  };
}

export function formatSecurityPolicyOverlayEvidence(
  inspection: SecurityPolicyOverlayInspection,
): string[] {
  if (!inspection.present) {
    return ['overlay=none'];
  }
  const evidence = [`overlay=${inspection.path}`];
  if (inspection.errors.length > 0) {
    evidence.push(...inspection.errors.map((error) => `overlay.error=${error}`));
    return evidence;
  }
  const entries: string[] = [];
  if (inspection.overlay.mcp.allowlist.length > 0) {
    entries.push(`mcp=${inspection.overlay.mcp.allowlist.join(',')}`);
  }
  if (inspection.overlay.skills.allowedSourceIds.length > 0) {
    entries.push(`skills=${inspection.overlay.skills.allowedSourceIds.join(',')}`);
  }
  if (inspection.overlay.skills.rules.length > 0) {
    entries.push(`rules=${inspection.overlay.skills.rules.map((rule) => `${rule.sourceId}:${rule.mode}`).join(',')}`);
  }
  evidence.push(`overlay.entries=${entries.length > 0 ? entries.join(';') : 'none'}`);
  return evidence;
}

function normalizeSecurityPolicyOverlay(value: unknown): {
  overlay: SecurityPolicyOverlay;
  errors: string[];
} {
  const errors: string[] = [];
  const overlay = createEmptySecurityPolicyOverlay();
  const root = asRecordLike(value);
  if (!root) {
    return { overlay, errors: ['overlay must be a JSON object'] };
  }

  for (const key of Object.keys(root)) {
    if (!OVERLAY_KEYS.has(key)) {
      errors.push(`overlay.unknownKey=${key}`);
    }
  }

  if (root.version !== 1) {
    errors.push('overlay.version must be 1');
  }

  if (root.description !== undefined) {
    if (typeof root.description === 'string') {
      overlay.description = root.description.trim() || null;
    } else {
      errors.push('overlay.description must be a string');
    }
  }

  if (root.mcp !== undefined) {
    const mcp = asRecordLike(root.mcp);
    if (!mcp) {
      errors.push('overlay.mcp must be an object');
    } else {
      for (const key of Object.keys(mcp)) {
        if (!MCP_KEYS.has(key)) {
          errors.push(`overlay.mcp.unknownKey=${key}`);
        }
      }
      overlay.mcp.allowlist = readStringList(mcp.allowlist, 'overlay.mcp.allowlist', errors);
    }
  }

  if (root.skills !== undefined) {
    const skills = asRecordLike(root.skills);
    if (!skills) {
      errors.push('overlay.skills must be an object');
    } else {
      for (const key of Object.keys(skills)) {
        if (!SKILL_KEYS.has(key)) {
          errors.push(`overlay.skills.unknownKey=${key}`);
        }
      }
      overlay.skills.allowedSourceIds = readStringList(
        skills.allowedSourceIds,
        'overlay.skills.allowedSourceIds',
        errors,
      );
      overlay.skills.rules = readSkillRules(skills.rules, errors);
    }
  }

  return { overlay, errors };
}

function readStringList(value: unknown, label: string, errors: string[]): string[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push(`${label} must be an array of strings`);
    return [];
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string' || entry.trim() === '') {
      errors.push(`${label} contains an empty or non-string entry`);
      continue;
    }
    const normalized = entry.trim();
    if (seen.has(normalized)) {
      errors.push(`${label} contains duplicate entry ${normalized}`);
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

function readSkillRules(value: unknown, errors: string[]): SecurityPolicyOverlaySkillRule[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push('overlay.skills.rules must be an array');
    return [];
  }
  const rules: SecurityPolicyOverlaySkillRule[] = [];
  const seen = new Set<string>();
  value.forEach((entry, index) => {
    const label = `overlay.skills.rules[${index}]`;
    const rule = asRecordLike(entry);
    if (!rule) {
      errors.push(`${label} must be an object`);
      return;
    }
    for (const key of Object.keys(rule)) {
      if (!RULE_KEYS.has(key)) {
        errors.push(`${label}.unknownKey=${key}`);
      }
    }
    const sourceId = typeof rule.sourceId === 'string' ? rule.sourceId.trim() : '';
    if (!sourceId) {
      errors.push(`${label}.sourceId is required`);
    } else if (seen.has(sourceId)) {
      errors.push(`${label}.sourceId is duplicated (${sourceId})`);
    } else {
      seen.add(sourceId);
    }
    const mode = typeof rule.mode === 'string' ? rule.mode.trim() : '';
    if (!RULE_MODES.has(mode as SecurityPolicyOverlaySkillMode)) {
      errors.push(`${label}.mode must be one of all, explicit, review`);
    }
    const skillNames = readStringList(rule.skillNames, `${label}.skillNames`, errors);
    if (skillNames.length > 0 && mode !== 'explicit') {
      errors.push(`${label}.skillNames is only valid with mode explicit`);
    }
    let reason: string | null = null;
    if (rule.reason !== undefined) {
      if (typeof rule.reason === 'string') {
        reason = rule.reason.trim() || null;
      } else {
        errors.push(`${label}.reason must be a string`);
      }
    }
    if (sourceId && RULE_MODES.has(mode as SecurityPolicyOverlaySkillMode)) {
      rules.push({
        sourceId,
        mode: mode as SecurityPolicyOverlaySkillMode,
        skillNames,
        reason,
      });
    }
  });
  return rules;
}
