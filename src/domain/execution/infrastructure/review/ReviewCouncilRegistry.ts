/**
 * Reviewer registry: the council roster is data, not code.
 *
 * The product ships a default registry; a workspace registry overrides and
 * extends it by reviewer id. Anyone — operator or agent, through the governed
 * self-modification path — adds, edits, retires, or reorders reviewers by
 * editing the registry files. The engine never hardcodes a reviewer.
 */

import fs from 'fs';
import path from 'path';

export const REVIEW_COUNCIL_PRODUCT_REGISTRY_PATH = 'config/review-council.json';
export const REVIEW_COUNCIL_WORKSPACE_REGISTRY_PATH = '.agents/review-council.json';

export type ReviewCouncilReviewerDefinition = {
  id: string;
  name: string;
  objective: string;
  /** Governed review role kind this reviewer compiles as; defaults to bug-review. */
  kind?: 'context' | 'bug-review' | 'security-review' | 'policy-review' | 'regression-review' | 'verifier';
  /** Runs on the raw diff only, without the author's intent briefing. */
  blind?: boolean;
  /** Free-text model preference resolved by the assistant at runtime ("auto", "opus", null). */
  model?: string | null;
  /** Retired reviewers stay listed but never plan or run. */
  enabled?: boolean;
  tags?: string[];
};

export type ReviewCouncilRegistryFile = {
  version: 1;
  reviewers: ReviewCouncilReviewerDefinition[];
};

export const REVIEW_COUNCIL_DEFAULT_REGISTRY: ReviewCouncilRegistryFile = {
  version: 1,
  reviewers: [
    {
      id: 'correctness',
      name: 'Correctness Reviewer',
      objective: 'Hunt logic errors, broken conditions, nullability gaps, and unhandled paths in the change.',
      kind: 'bug-review',
    },
    {
      id: 'security',
      name: 'Security Reviewer',
      objective: 'Hunt authorization bypass, injection, data exposure, and unsafe operations in the change.',
      kind: 'security-review',
    },
    {
      id: 'regression',
      name: 'Regression Reviewer',
      objective: 'Trace callers of changed functions, contract breaks, and missing migration or test paths.',
      kind: 'regression-review',
    },
    {
      id: 'policy',
      name: 'Policy Reviewer',
      objective: 'Compare the change against repository rules, approval boundaries, and declared contracts.',
      kind: 'policy-review',
    },
    {
      id: 'robustness',
      name: 'Blind Robustness Reviewer',
      objective: 'Hunt edge cases, silent drops, unbounded growth, and failure modes from the diff alone. Intent briefings suppress scrutiny of paths the author declared intentional; this reviewer receives none.',
      blind: true,
    },
  ],
};

function normalizeDefinition(entry: ReviewCouncilReviewerDefinition): ReviewCouncilReviewerDefinition | null {
  const id = String(entry.id ?? '').trim();
  const name = String(entry.name ?? '').trim();
  const objective = String(entry.objective ?? '').trim();
  if (!id || !name || !objective) {
    return null;
  }
  return {
    id,
    name,
    objective,
    ...(entry.kind ? { kind: entry.kind } : {}),
    ...(entry.blind === true ? { blind: true } : {}),
    ...(entry.model === undefined ? {} : { model: entry.model }),
    ...(entry.enabled === false ? { enabled: false } : {}),
    ...(Array.isArray(entry.tags) && entry.tags.length > 0 ? { tags: entry.tags } : {}),
  };
}

/**
 * Merges the workspace registry over the product registry by reviewer id: a
 * workspace entry replaces the product entry with the same id, new ids are
 * appended in order, retired (enabled: false) reviewers are dropped, and the
 * product order is preserved so the roster stays deterministic.
 */
export function mergeReviewerRegistry(
  product: ReviewCouncilRegistryFile | null | undefined,
  workspace: ReviewCouncilRegistryFile | null | undefined,
): ReviewCouncilReviewerDefinition[] {
  const productEntries = (product?.reviewers ?? []).map(normalizeDefinition).filter(isDefinition);
  const workspaceEntries = (workspace?.reviewers ?? []).map(normalizeDefinition).filter(isDefinition);

  const merged = new Map<string, ReviewCouncilReviewerDefinition>();
  const order: string[] = [];
  for (const entry of productEntries) {
    merged.set(entry.id, entry);
    order.push(entry.id);
  }
  for (const entry of workspaceEntries) {
    if (!merged.has(entry.id)) {
      order.push(entry.id);
    }
    merged.set(entry.id, entry);
  }

  return order
    .map((id) => merged.get(id))
    .filter((entry): entry is ReviewCouncilReviewerDefinition => entry !== undefined && entry.enabled !== false);
}

function isDefinition(entry: ReviewCouncilReviewerDefinition | null): entry is ReviewCouncilReviewerDefinition {
  return entry !== null;
}

export function parseReviewerRegistry(raw: unknown): ReviewCouncilRegistryFile | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as { version?: unknown; reviewers?: unknown };
  if (!Array.isArray(candidate.reviewers)) {
    return null;
  }
  const reviewers = candidate.reviewers
    .map((entry) => normalizeDefinition(entry as ReviewCouncilReviewerDefinition))
    .filter(isDefinition);
  return { version: 1, reviewers };
}

function readRegistryFile(filePath: string): ReviewCouncilRegistryFile | null {
  try {
    if (!fs.existsSync(filePath)) {
      return null;
    }
    return parseReviewerRegistry(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch (error: unknown) {
    return null;
  }
}

/**
 * Loads the effective roster: product registry merged with the workspace
 * override. A missing or malformed workspace file is skipped, never fatal.
 */
export function loadReviewerRegistry(projectRoot: string): ReviewCouncilReviewerDefinition[] {
  const product = readRegistryFile(path.join(projectRoot, REVIEW_COUNCIL_PRODUCT_REGISTRY_PATH))
    ?? REVIEW_COUNCIL_DEFAULT_REGISTRY;
  const workspace = readRegistryFile(path.join(projectRoot, REVIEW_COUNCIL_WORKSPACE_REGISTRY_PATH));
  return mergeReviewerRegistry(product, workspace);
}
