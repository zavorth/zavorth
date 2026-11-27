import { parseColorLiteral, rgbToHex } from './skin-generator';

/**
 * Context color telemetry — the domain policy behind the Aegis Orb's
 * "Take the Wheel" signal: while Zavorth drives a capability, the orb adopts
 * that capability's color so the operator can read what is happening at a
 * glance.
 *
 * Resolution cascade (highest priority first):
 *   1. Operator driver override   — exact `targetId` binding (e.g. 'docker').
 *   2. Operator category override  — `isCategory` binding for the category.
 *   3. Factory defaults            — zero-configuration deck below.
 *   4. Rest fallback              — the operator's base/rest color.
 */

/** Semantic bucket a running capability belongs to. */
export type ToolContextCategory = 'internal' | 'browser' | 'terminal' | 'filesystem' | 'gui';

/** Operator-configurable color binding, persisted in localStorage. */
export interface ContextColorBinding {
  /** Driver id ('docker', 'brave') or category id ('terminal', 'browser', …). */
  targetId: string;
  /** Hex literal or canonical CSS named color. */
  baseColor: string;
  /** Operator-facing label surfaced while the context is active. */
  label: string;
  /** True when targetId addresses a category instead of a concrete driver. */
  isCategory?: boolean;
}

export interface ContextCategoryDescriptor {
  category: ToolContextCategory;
  label: string;
  defaultColor: string;
}

/**
 * Factory telemetry deck (zero configuration). `internal` deliberately has no
 * row: reasoning/own-work resolves to the operator's rest color, which the
 * settings surface exposes as "Rest Color / Base".
 */
export const CONTEXT_TOOL_CATEGORIES: readonly ContextCategoryDescriptor[] = [
  { category: 'browser', label: 'Browser / Web', defaultColor: '#FF5A00' },
  { category: 'terminal', label: 'Terminal / Exec', defaultColor: '#22C55E' },
  { category: 'filesystem', label: 'Filesystem / Code', defaultColor: '#0284C7' },
  { category: 'gui', label: 'GUI Takeover / Desktop', defaultColor: '#A855F7' },
];

/** The five category ids are reserved: a driver binding can never shadow them. */
export function isContextCategoryId(id: string): boolean {
  return id === 'internal' || CONTEXT_TOOL_CATEGORIES.some((c) => c.category === id);
}

export function contextCategoryLabel(category: ToolContextCategory): string {
  if (category === 'internal') return 'Internal / Reasoning';
  return CONTEXT_TOOL_CATEGORIES.find((c) => c.category === category)?.label ?? category;
}

/**
 * toolId → category mapping table. Authored, ordered rules; each pattern
 * matches whole word-tokens with underscore-aware boundaries (`_` counts as a
 * separator, unlike regex `\b`), so 'vscode' never matches the 'code' rule,
 * 'digit' never matches 'git', yet 'gui_takeover' and 'read_file' resolve.
 * First match wins, with the order chosen so the most unambiguous signal
 * families resolve first: browser/web, then GUI takeover (click/mouse/screen
 * are terminal-adjacent but strictly GUI), then terminal/exec, then
 * filesystem/code. Everything else — including the agent's own reasoning —
 * is `internal`.
 */
function tokenPattern(tokens: readonly string[]): RegExp {
  return new RegExp(`(?:^|[^a-z0-9])(${tokens.join('|')})(?![a-z0-9])`);
}

const TOOL_CATEGORY_RULES: readonly { category: ToolContextCategory; pattern: RegExp }[] = [
  {
    category: 'browser',
    pattern: tokenPattern([
      'brave', 'chrome', 'chromium', 'firefox', 'safari', 'edge', 'opera',
      'browser', 'browsers', 'web', 'http', 'https', 'url', 'urls',
      'navigate', 'navigation', 'page', 'dom',
    ]),
  },
  {
    category: 'gui',
    pattern: tokenPattern([
      'gui', 'desktop', 'takeover', 'window', 'windows', 'click', 'mouse',
      'keyboard', 'keystroke', 'screen', 'cursor', 'screenshot', 'notification',
    ]),
  },
  {
    category: 'terminal',
    pattern: tokenPattern([
      'terminal', 'shell', 'bash', 'zsh', 'fish', 'powershell', 'pwsh', 'cmd',
      'command', 'exec', 'execute', 'docker', 'ssh', 'git', 'npm', 'pnpm',
      'yarn', 'pip', 'make', 'cmake', 'cargo', 'node', 'python',
    ]),
  },
  {
    category: 'filesystem',
    pattern: tokenPattern([
      'file', 'files', 'fs', 'filesystem', 'path', 'paths', 'read', 'write',
      'dir', 'directory', 'folder', 'folders', 'edit', 'editor', 'code',
      'grep', 'glob',
    ]),
  },
  {
    category: 'internal',
    pattern: tokenPattern([
      'think', 'thinking', 'reason', 'reasoning', 'plan', 'planning',
      'memory', 'reflect', 'reflection',
    ]),
  },
];

/** Normalizes any target/driver id for matching: trimmed, lowercase. */
export function normalizeContextTarget(target: string): string {
  return target.trim().toLowerCase();
}

export function categorizeToolId(toolId: string): ToolContextCategory {
  const normalized = normalizeContextTarget(toolId);
  if (!normalized) return 'internal';
  for (const rule of TOOL_CATEGORY_RULES) {
    if (rule.pattern.test(normalized)) return rule.category;
  }
  return 'internal';
}

/** 'docker_compose' → 'Docker Compose' — safe, punctuation-free display label. */
export function humanizeContextLabel(targetId: string): string {
  return targetId
    .trim()
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export type ContextColorSource = 'driver' | 'category' | 'factory' | 'base';

export interface ContextColorResolution {
  /** Canonical `#RRGGBB` literal. */
  color: string;
  /** Display label for the active capability. */
  label: string;
  /** Which cascade rung produced the answer. */
  source: ContextColorSource;
}

/** Neutral system rest color, used when even the base color is unusable. */
const NEUTRAL_REST_COLOR = '#10B981';

/**
 * Pure cascade resolver. Bindings with an unparseable color are treated as
 * absent (fail-closed: a corrupted entry can never break resolution).
 */
export function resolveContextColor(
  bindings: readonly ContextColorBinding[],
  toolId: string,
  category: ToolContextCategory | undefined,
  baseColor: string,
): ContextColorResolution {
  const target = normalizeContextTarget(toolId);

  // 1. Operator driver override — exact targetId match.
  const driverBinding = bindings.find(
    (binding) => !binding.isCategory && normalizeContextTarget(binding.targetId) === target,
  );
  if (driverBinding) {
    const rgb = parseColorLiteral(driverBinding.baseColor);
    if (rgb) return { color: rgbToHex(rgb), label: driverBinding.label, source: 'driver' };
  }

  // 2. Operator category customization.
  const resolvedCategory = category ?? categorizeToolId(target);
  const categoryBinding = bindings.find(
    (binding) => binding.isCategory && normalizeContextTarget(binding.targetId) === resolvedCategory,
  );
  if (categoryBinding) {
    const rgb = parseColorLiteral(categoryBinding.baseColor);
    if (rgb) return { color: rgbToHex(rgb), label: categoryBinding.label, source: 'category' };
  }

  // 3. Factory defaults.
  const factory = CONTEXT_TOOL_CATEGORIES.find((descriptor) => descriptor.category === resolvedCategory);
  if (factory) {
    return { color: factory.defaultColor, label: factory.label, source: 'factory' };
  }

  // 4. Rest fallback — the operator's base color (internal/unknown tools).
  const baseRgb = parseColorLiteral(baseColor);
  return {
    color: baseRgb ? rgbToHex(baseRgb) : NEUTRAL_REST_COLOR,
    label: humanizeContextLabel(target) || 'Zavorth',
    source: 'base',
  };
}
