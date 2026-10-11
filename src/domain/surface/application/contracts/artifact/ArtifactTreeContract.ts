/**
 * Artifact Tree Contract (PLANO-N Phase 2).
 * Canonical domain schema for Universal Artifacts (Docs, Decks, Design, Code).
 *
 * M9 Rule: Located strictly in domain surface application contracts.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import crypto from 'node:crypto';
import { z } from 'zod';

export const ArtifactKindSchema = z.enum([
  'artifact.doc',
  'artifact.deck',
  'artifact.design',
  'artifact.code',
]);
export type ArtifactKind = z.infer<typeof ArtifactKindSchema>;

export const ArtifactNodeTypeSchema = z.enum([
  'section',
  'heading',
  'paragraph',
  'list',
  'table',
  'chart',
  'image',
  'code',
  'slide',
  'note',
  'component',
  'embed',
  'unsupported',
]);
export type ArtifactNodeType = z.infer<typeof ArtifactNodeTypeSchema>;

export const ArtifactMarkSchema = z.enum([
  'bold',
  'italic',
  'strike',
  'code',
  'link',
  'highlight',
]);
export type ArtifactMark = z.infer<typeof ArtifactMarkSchema>;

export const ArtifactNodeEvidenceSchema = z.object({
  lastEditedBy: z.string().min(1),
  rev: z.number().int().nonnegative(),
  timestamp: z.number().nonnegative(),
});
export type ArtifactNodeEvidence = z.infer<typeof ArtifactNodeEvidenceSchema>;

export interface ArtifactNode {
  /**
   * Deterministic composite identifier:
   * n_{hierarchicalPath}_{relativeIndex}_{sha256(originSeed).slice(0, 6)}
   * Example: n_sec0_p1_8f9a2c
   */
  readonly nodeId: string;
  readonly type: ArtifactNodeType;
  readonly props: Record<string, string | number | boolean | null>;
  readonly children?: readonly ArtifactNode[];
  readonly marks?: readonly ArtifactMark[];
  readonly content?: string;
  readonly dependsOn?: readonly string[];
  readonly evidence: ArtifactNodeEvidence;
}

/**
 * Validates property keys to prevent prototype pollution (__proto__, constructor, prototype)
 * and dangerous executable event handler attributes (on*).
 */
export function isSafePropertyKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower === '__proto__' || lower === 'constructor' || lower === 'prototype') {
    return false;
  }
  if (/^on[a-z]/i.test(key)) {
    return false;
  }
  return true;
}

export function sanitizeNodeProps(
  props: Record<string, string | number | boolean | null | undefined>,
): Record<string, string | number | boolean | null> {
  const sanitized: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(props)) {
    if (isSafePropertyKey(key) && value !== undefined) {
      if (typeof value === 'string' && value.toLowerCase().startsWith('javascript:')) {
        continue; // Strip javascript executable URIs
      }
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export const ArtifactNodePropsSchema = z.record(
  z.string().refine((k) => isSafePropertyKey(k), {
    message: 'Prohibited property key: potential prototype pollution or script injection',
  }),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const ArtifactNodeSchema: z.ZodType<ArtifactNode> = z.lazy(() =>
  z.object({
    nodeId: z.string().min(1),
    type: ArtifactNodeTypeSchema,
    props: ArtifactNodePropsSchema.default({}),
    children: z.array(ArtifactNodeSchema).optional(),
    marks: z.array(ArtifactMarkSchema).optional(),
    content: z.string().optional(),
    dependsOn: z.array(z.string()).optional(),
    evidence: ArtifactNodeEvidenceSchema,
  }),
);

/**
 * Counts total nodes recursively in an ArtifactNode forest.
 */
export function countTotalNodes(nodes: readonly ArtifactNode[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1;
    if (node.children && node.children.length > 0) {
      total += countTotalNodes(node.children);
    }
  }
  return total;
}

export const ArtifactDesignTokenSetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.record(z.string(), z.string()).default({}),
  spacing: z.record(z.string(), z.string()).default({}),
  typography: z.record(z.string(), z.string()).default({}),
  radius: z.record(z.string(), z.string()).default({}),
  shadow: z.record(z.string(), z.string()).default({}),
});
export type ArtifactDesignTokenSet = z.infer<typeof ArtifactDesignTokenSetSchema>;

export const ArtifactAestheticSchema = z.object({
  theme: z.string().min(1).default('minimal'),
  mood: z.string().optional(),
  density: z.enum(['compact', 'comfortable', 'dense', 'spacious']).optional(),
  palette: z.object({
    tokens: ArtifactDesignTokenSetSchema,
  }),
  typography: z.object({
    scale: z.enum(['fluid', 'fixed']).default('fluid'),
    ratio: z.number().positive().default(1.25),
    fit: z.enum(['auto', 'contain', 'scroll']).default('auto'),
    scaleFloorPx: z.number().positive().default(11),
  }),
  layout: z.object({
    arrangement: z.string().default('flow'),
    aspectRatios: z.array(z.enum(['16:9', '1:1', '4:3', 'mobile'])).default(['16:9']),
  }),
});
export type ArtifactAesthetic = z.infer<typeof ArtifactAestheticSchema>;

export const ArtifactRevisionSchema = z.object({
  activeAttemptId: z.string().min(1),
  diffHash: z.string().optional(),
  previousAttemptId: z.string().optional(),
});
export type ArtifactRevision = z.infer<typeof ArtifactRevisionSchema>;

export const ArtifactTreeSchema = z.object({
  artifactId: z.string().min(1),
  kind: ArtifactKindSchema,
  schemaVersion: z.literal('artifact-tree/v1'),
  aesthetic: ArtifactAestheticSchema,
  nodes: z.array(ArtifactNodeSchema),
  revision: ArtifactRevisionSchema,
});
export type ArtifactTree = z.infer<typeof ArtifactTreeSchema>;

/**
 * Computes deterministic composite nodeId:
 * n_{hierarchicalPath}_{relativeIndex}_{sha256(originSeed).slice(0, 6)}
 */
export function computeCompositeNodeId(
  hierarchicalPath: string,
  relativeIndex: number,
  originSeed = 'default_seed',
): string {
  const sanitizedPath = (hierarchicalPath || 'root')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 32);

  const hash = crypto
    .createHash('sha256')
    .update(`${sanitizedPath}:${relativeIndex}:${originSeed}`)
    .digest('hex')
    .slice(0, 6);

  return `n_${sanitizedPath}_${relativeIndex}_${hash}`;
}

/**
 * Recursively searches for an ArtifactNode by nodeId in a node list.
 */
export function findNodeById(
  nodes: readonly ArtifactNode[],
  targetNodeId: string,
): ArtifactNode | undefined {
  for (const node of nodes) {
    if (node.nodeId === targetNodeId) {
      return node;
    }
    if (node.children && node.children.length > 0) {
      const found = findNodeById(node.children, targetNodeId);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

/**
 * Flattens all nodes of an ArtifactTree into a single list.
 */
export function flattenArtifactNodes(nodes: readonly ArtifactNode[]): ArtifactNode[] {
  const result: ArtifactNode[] = [];
  function traverse(list: readonly ArtifactNode[]): void {
    for (const item of list) {
      result.push(item);
      if (item.children && item.children.length > 0) {
        traverse(item.children);
      }
    }
  }
  traverse(nodes);
  return result;
}

/**
 * Validates depth and detects cyclic references in an ArtifactTree.
 * Guarantees depth <= maxDepth (default 6) without stack overflow.
 */
export function validateArtifactTreeDepthAndCycles(
  tree: ArtifactTree,
  maxDepth = 6,
): { valid: boolean; maxEncounteredDepth: number; error?: string } {
  const visited = new Set<string>();
  let highestDepth = 0;

  function traverse(
    node: ArtifactNode,
    currentDepth: number,
    pathStack: Set<string>,
  ): string | undefined {
    if (currentDepth > highestDepth) {
      highestDepth = currentDepth;
    }

    if (currentDepth > maxDepth) {
      return `Maximum AST depth exceeded (${currentDepth} > ${maxDepth}) at node ${node.nodeId}`;
    }

    if (pathStack.has(node.nodeId)) {
      return `Cyclic reference detected at node ${node.nodeId}`;
    }

    pathStack.add(node.nodeId);
    visited.add(node.nodeId);

    if (node.children) {
      for (const child of node.children) {
        const error = traverse(child, currentDepth + 1, pathStack);
        if (error) return error;
      }
    }

    pathStack.delete(node.nodeId);
    return undefined;
  }

  for (const rootNode of tree.nodes) {
    const error = traverse(rootNode, 1, new Set());
    if (error) {
      return { valid: false, maxEncounteredDepth: highestDepth, error };
    }
  }

  return { valid: true, maxEncounteredDepth: highestDepth };
}
