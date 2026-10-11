/**
 * Artifact Mutation Contract (PLANO-N Phase 2).
 * Canonical domain schema for surgical atomic mutations on ArtifactTrees.
 *
 * M9 Rule: Located strictly in domain surface application contracts.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import crypto from 'node:crypto';
import { z } from 'zod';
import type {
  ArtifactTree,
  ArtifactNode,
  ArtifactAesthetic,
} from './ArtifactTreeContract.js';
import {
  isSafePropertyKey,
  sanitizeNodeProps,
  countTotalNodes,
} from './ArtifactTreeContract.js';

export const ArtifactMutationOpSchema = z.enum([
  'replace-node',
  'update-props',
  'insert-before',
  'insert-after',
  'remove',
  'move-node',
  'update-marks',
  'apply-aesthetic',
  'test-node',
]);
export type ArtifactMutationOp = z.infer<typeof ArtifactMutationOpSchema>;

export const ArtifactMutationAssertionSchema = z.object({
  nodeId: z.string().min(1),
  expectedContentHash: z.string().min(1),
});
export type ArtifactMutationAssertion = z.infer<typeof ArtifactMutationAssertionSchema>;

export const ArtifactMutationCorrelationSchema = z.object({
  runId: z.string().min(1),
  stepId: z.string().min(1),
  pinId: z.string().optional(),
  diffHash: z.string().optional(),
  approvalId: z.string().optional(),
});
export type ArtifactMutationCorrelation = z.infer<typeof ArtifactMutationCorrelationSchema>;

export const ArtifactMutationInputSchema = z.object({
  op: ArtifactMutationOpSchema,
  target: z.object({
    nodeId: z.string().min(1),
    rfc6902Path: z.string().optional(),
  }),
  payload: z.unknown().optional(),
  assertion: ArtifactMutationAssertionSchema.optional(),
  correlation: ArtifactMutationCorrelationSchema,
});
export type ArtifactMutationInput = z.infer<typeof ArtifactMutationInputSchema>;

export interface ArtifactMutationResult {
  readonly success: boolean;
  readonly updatedTree: ArtifactTree;
  readonly diffHash: string;
  readonly previousAttemptId?: string;
  readonly modifiedNodeId?: string;
  readonly error?: string;
}

/**
 * Computes sha256 content hash for anti-stale assertion.
 */
export function computeNodeContentHash(node: ArtifactNode): string {
  const serialized = `${node.type}:${node.content || ''}:${JSON.stringify(node.props)}:${(node.marks || []).join(',')}`;
  return crypto.createHash('sha256').update(serialized).digest('hex').slice(0, 16);
}

/**
 * Recursively maps and updates a target node in a node tree.
 */
function updateNodeRecursively(
  nodes: readonly ArtifactNode[],
  targetNodeId: string,
  updater: (node: ArtifactNode) => ArtifactNode,
): { nodes: ArtifactNode[]; modified: boolean } {
  let modified = false;
  const newNodes: ArtifactNode[] = [];

  for (const current of nodes) {
    if (current.nodeId === targetNodeId) {
      newNodes.push(updater(current));
      modified = true;
    } else if (current.children && current.children.length > 0) {
      const childResult = updateNodeRecursively(current.children, targetNodeId, updater);
      if (childResult.modified) {
        newNodes.push({
          ...current,
          children: childResult.nodes,
        });
        modified = true;
      } else {
        newNodes.push(current);
      }
    } else {
      newNodes.push(current);
    }
  }

  return { nodes: newNodes, modified };
}

/**
 * Recursively removes a target node from a node tree.
 */
function removeNodeRecursively(
  nodes: readonly ArtifactNode[],
  targetNodeId: string,
): { nodes: ArtifactNode[]; removed: boolean } {
  let removed = false;
  const newNodes: ArtifactNode[] = [];

  for (const current of nodes) {
    if (current.nodeId === targetNodeId) {
      removed = true;
      continue;
    }
    if (current.children && current.children.length > 0) {
      const childResult = removeNodeRecursively(current.children, targetNodeId);
      if (childResult.removed) {
        newNodes.push({
          ...current,
          children: childResult.nodes,
        });
        removed = true;
      } else {
        newNodes.push(current);
      }
    } else {
      newNodes.push(current);
    }
  }

  return { nodes: newNodes, removed };
}

/**
 * Recursively inserts a sibling node before or after targetNodeId.
 */
function insertSiblingRecursively(
  nodes: readonly ArtifactNode[],
  targetNodeId: string,
  newNode: ArtifactNode,
  position: 'before' | 'after',
): { nodes: ArtifactNode[]; inserted: boolean } {
  let inserted = false;
  const newNodes: ArtifactNode[] = [];

  for (const current of nodes) {
    if (current.nodeId === targetNodeId) {
      if (position === 'before') {
        newNodes.push(newNode);
        newNodes.push(current);
      } else {
        newNodes.push(current);
        newNodes.push(newNode);
      }
      inserted = true;
    } else if (current.children && current.children.length > 0) {
      const childResult = insertSiblingRecursively(current.children, targetNodeId, newNode, position);
      if (childResult.inserted) {
        newNodes.push({
          ...current,
          children: childResult.nodes,
        });
        inserted = true;
      } else {
        newNodes.push(current);
      }
    } else {
      newNodes.push(current);
    }
  }

  return { nodes: newNodes, inserted };
}

/**
 * Applies an atomic ArtifactMutationInput to an ArtifactTree.
 * Enforces anti-stale assertions, produces a 7-character diffHash,
 * and maintains previousAttemptId for rollback.
 */
export function applyArtifactMutation(
  tree: ArtifactTree,
  mutation: ArtifactMutationInput,
): ArtifactMutationResult {
  const previousAttemptId = tree.revision.activeAttemptId;
  const newAttemptId = `att_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const diffHash = crypto
    .createHash('sha256')
    .update(`${mutation.op}:${mutation.target.nodeId}:${JSON.stringify(mutation.payload)}:${previousAttemptId}`)
    .digest('hex')
    .slice(0, 7);

  // 1. Anti-stale Assertion Validation
  if (mutation.assertion) {
    let targetFound: ArtifactNode | undefined;
    function findNode(list: readonly ArtifactNode[]): void {
      for (const item of list) {
        if (item.nodeId === mutation.assertion?.nodeId) {
          targetFound = item;
          return;
        }
        if (item.children) findNode(item.children);
      }
    }
    findNode(tree.nodes);

    if (!targetFound) {
      return {
        success: false,
        updatedTree: tree,
        diffHash,
        error: `Anti-stale failure: Target node ${mutation.assertion.nodeId} not found in tree`,
      };
    }

    const currentHash = computeNodeContentHash(targetFound);
    if (currentHash !== mutation.assertion.expectedContentHash) {
      return {
        success: false,
        updatedTree: tree,
        diffHash,
        error: `Anti-stale failure: Target node ${mutation.assertion.nodeId} was concurrently modified (expected ${mutation.assertion.expectedContentHash}, got ${currentHash})`,
      };
    }
  }

  // 2. Execute mutation operation
  let updatedNodes: ArtifactNode[] = [...tree.nodes];
  let updatedAesthetic: ArtifactAesthetic = tree.aesthetic;
  const targetId = mutation.target.nodeId;

  switch (mutation.op) {
    case 'replace-node': {
      const payloadNode = mutation.payload as Partial<ArtifactNode>;
      if (payloadNode?.props) {
        for (const key of Object.keys(payloadNode.props)) {
          if (!isSafePropertyKey(key)) {
            return {
              success: false,
              updatedTree: tree,
              diffHash,
              error: `SecurityViolation: prohibited prop key "${key}" (prototype pollution or script injection)`,
            };
          }
        }
      }
      if (payloadNode?.children && countTotalNodes(payloadNode.children) > 500) {
        return {
          success: false,
          updatedTree: tree,
          diffHash,
          error: 'QuotaExceeded: atomic mutation payload exceeds maximum limit of 500 nodes',
        };
      }

      const updateRes = updateNodeRecursively(tree.nodes, targetId, (existing) => ({
        ...existing,
        ...payloadNode,
        props: payloadNode?.props ? sanitizeNodeProps(payloadNode.props) : existing.props,
        nodeId: existing.nodeId, // Invariant: nodeId remains fixed
        evidence: {
          lastEditedBy: `agent:${mutation.correlation.runId}`,
          rev: existing.evidence.rev + 1,
          timestamp: Date.now(),
        },
      }));

      if (!updateRes.modified) {
        return {
          success: false,
          updatedTree: tree,
          diffHash,
          error: `Node ${targetId} not found for replace-node`,
        };
      }
      updatedNodes = updateRes.nodes;
      break;
    }

    case 'update-props': {
      const newProps = (mutation.payload as Record<string, string | number | boolean | null>) || {};
      for (const key of Object.keys(newProps)) {
        if (!isSafePropertyKey(key)) {
          return {
            success: false,
            updatedTree: tree,
            diffHash,
            error: `SecurityViolation: prohibited prop key "${key}" (prototype pollution or script injection)`,
          };
        }
      }

      const sanitizedProps = sanitizeNodeProps(newProps);
      const updateRes = updateNodeRecursively(tree.nodes, targetId, (existing) => ({
        ...existing,
        props: { ...existing.props, ...sanitizedProps },
        evidence: {
          lastEditedBy: `agent:${mutation.correlation.runId}`,
          rev: existing.evidence.rev + 1,
          timestamp: Date.now(),
        },
      }));

      if (!updateRes.modified) {
        return {
          success: false,
          updatedTree: tree,
          diffHash,
          error: `Node ${targetId} not found for update-props`,
        };
      }
      updatedNodes = updateRes.nodes;
      break;
    }

    case 'remove': {
      const removeRes = removeNodeRecursively(tree.nodes, targetId);
      if (!removeRes.removed) {
        return {
          success: false,
          updatedTree: tree,
          diffHash,
          error: `Node ${targetId} not found for remove`,
        };
      }
      updatedNodes = removeRes.nodes;
      break;
    }

    case 'insert-before':
    case 'insert-after': {
      const newNode = mutation.payload as ArtifactNode;
      if (!newNode || !newNode.nodeId) {
        return {
          success: false,
          updatedTree: tree,
          diffHash,
          error: `Invalid newNode payload for ${mutation.op}`,
        };
      }
      if (countTotalNodes([newNode]) > 500) {
        return {
          success: false,
          updatedTree: tree,
          diffHash,
          error: 'QuotaExceeded: atomic mutation payload exceeds maximum limit of 500 nodes',
        };
      }
      if (newNode.props) {
        for (const key of Object.keys(newNode.props)) {
          if (!isSafePropertyKey(key)) {
            return {
              success: false,
              updatedTree: tree,
              diffHash,
              error: `SecurityViolation: prohibited prop key "${key}" (prototype pollution or script injection)`,
            };
          }
        }
      }

      const insertPos = mutation.op === 'insert-before' ? 'before' : 'after';
      const insertRes = insertSiblingRecursively(tree.nodes, targetId, newNode, insertPos);
      if (!insertRes.inserted) {
        return {
          success: false,
          updatedTree: tree,
          diffHash,
          error: `Node ${targetId} not found for ${mutation.op}`,
        };
      }
      updatedNodes = insertRes.nodes;
      break;
    }

    case 'apply-aesthetic': {
      const aestheticDelta = mutation.payload as Partial<ArtifactAesthetic>;
      updatedAesthetic = {
        ...tree.aesthetic,
        ...aestheticDelta,
      };
      break;
    }

    case 'test-node': {
      return {
        success: true,
        updatedTree: tree,
        diffHash,
        previousAttemptId,
        modifiedNodeId: targetId,
      };
    }

    default:
      return {
        success: false,
        updatedTree: tree,
        diffHash,
        error: `Unsupported mutation op: ${String(mutation.op)}`,
      };
  }

  const updatedTree: ArtifactTree = {
    ...tree,
    aesthetic: updatedAesthetic,
    nodes: updatedNodes,
    revision: {
      activeAttemptId: newAttemptId,
      diffHash,
      previousAttemptId,
    },
  };

  return {
    success: true,
    updatedTree,
    diffHash,
    previousAttemptId,
    modifiedNodeId: targetId,
  };
}
