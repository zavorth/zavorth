/**
 * Tiptap Artifact Transformer (PLANO-N Phase 2).
 * Pure bidirectional transformation between ProseMirror/Tiptap JSON and ArtifactTree AST.
 *
 * M9 Rule: Located strictly in domain surface application contracts.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import {
  type ArtifactTree,
  type ArtifactNode,
  type ArtifactNodeType,
  type ArtifactMark,
  findNodeById,
} from './ArtifactTreeContract.js';
import { computeCompositeNodeId } from './ArtifactTreeNodeId.js';

export interface ProseMirrorMark {
  readonly type: string;
  readonly attrs?: Record<string, unknown>;
}

export interface ProseMirrorJsonNode {
  readonly type: string;
  readonly attrs?: Record<string, unknown>;
  readonly content?: readonly ProseMirrorJsonNode[];
  readonly marks?: readonly ProseMirrorMark[];
  readonly text?: string;
}

/**
 * Extracts plain text content from a ProseMirror node and its descendants.
 */
export function extractProseMirrorText(node: ProseMirrorJsonNode): string {
  if (node.text) {
    return node.text;
  }
  if (!node.content || node.content.length === 0) {
    return '';
  }
  return node.content.map(extractProseMirrorText).join('');
}

/**
 * Maps ProseMirror node type to canonical ArtifactNodeType.
 */
export function mapProseMirrorTypeToArtifactNodeType(pmType: string): ArtifactNodeType {
  switch (pmType) {
    case 'heading':
      return 'heading';
    case 'paragraph':
      return 'paragraph';
    case 'bulletList':
    case 'orderedList':
    case 'listItem':
      return 'list';
    case 'table':
    case 'tableRow':
    case 'tableCell':
    case 'tableHeader':
      return 'table';
    case 'codeBlock':
      return 'code';
    case 'blockquote':
      return 'note';
    case 'image':
      return 'image';
    default:
      return 'unsupported';
  }
}

/**
 * Maps ArtifactNodeType to standard ProseMirror node type.
 */
export function mapArtifactNodeTypeToProseMirrorType(nodeType: ArtifactNodeType): string {
  switch (nodeType) {
    case 'heading':
      return 'heading';
    case 'paragraph':
      return 'paragraph';
    case 'list':
      return 'bulletList';
    case 'table':
      return 'table';
    case 'code':
      return 'codeBlock';
    case 'note':
      return 'blockquote';
    case 'image':
      return 'image';
    default:
      return 'paragraph';
  }
}

/**
 * Maps ProseMirror marks to ArtifactMarks.
 */
export function mapProseMirrorMarks(pmMarks?: readonly ProseMirrorMark[]): ArtifactMark[] {
  if (!pmMarks || pmMarks.length === 0) return [];
  const marks: ArtifactMark[] = [];
  for (const m of pmMarks) {
    switch (m.type) {
      case 'bold':
        marks.push('bold');
        break;
      case 'italic':
        marks.push('italic');
        break;
      case 'strike':
        marks.push('strike');
        break;
      case 'code':
        marks.push('code');
        break;
      case 'link':
        marks.push('link');
        break;
      case 'highlight':
        marks.push('highlight');
        break;
    }
  }
  return marks;
}

/**
 * Extracts and aggregates marks from a ProseMirror node and its immediate text children.
 */
export function extractAndMapMarks(pmNode: ProseMirrorJsonNode): ArtifactMark[] {
  const marksSet = new Set<ArtifactMark>();
  for (const m of mapProseMirrorMarks(pmNode.marks)) {
    marksSet.add(m);
  }
  if (pmNode.content) {
    for (const child of pmNode.content) {
      if (child.type === 'text' && child.marks) {
        for (const m of mapProseMirrorMarks(child.marks)) {
          marksSet.add(m);
        }
      }
    }
  }
  return Array.from(marksSet);
}

/**
 * Pure transformation: converts a ProseMirror JSON node into an ArtifactNode.
 * Reconciles metadata from referenceTree if the targetNodeId already existed.
 */
export function tiptapToArtifactNode(
  pmNode: ProseMirrorJsonNode,
  targetNodeId: string,
  referenceTree: ArtifactTree,
  actorContext: { userId: string; rev?: number },
): ArtifactNode {
  const existingNode = findNodeById(referenceTree.nodes, targetNodeId);
  const mappedType = mapProseMirrorTypeToArtifactNodeType(pmNode.type);
  const mappedMarks = extractAndMapMarks(pmNode);
  const textContent = extractProseMirrorText(pmNode);

  const updatedRev = actorContext.rev ?? (existingNode?.evidence.rev ?? 0) + 1;
  const evidence = {
    lastEditedBy: `human:${actorContext.userId}`,
    rev: updatedRev,
    timestamp: Date.now(),
  };

  // Convert props safely
  const props: Record<string, string | number | boolean | null> = {
    ...existingNode?.props,
  };
  if (pmNode.attrs) {
    for (const [k, v] of Object.entries(pmNode.attrs)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) {
        props[k] = v;
      }
    }
  }

  let children: ArtifactNode[] | undefined;
  if (pmNode.content && pmNode.content.length > 0) {
    children = pmNode.content.map((child, index) => {
      const childId = computeCompositeNodeId(targetNodeId, index, child.type);
      return tiptapToArtifactNode(child, childId, referenceTree, actorContext);
    });
  }

  return {
    nodeId: targetNodeId,
    type: mappedType,
    props,
    content: textContent,
    marks: mappedMarks,
    children,
    dependsOn: existingNode?.dependsOn ?? [],
    evidence,
  };
}

/**
 * Pure transformation: converts an ArtifactNode into a ProseMirror JSON node.
 */
export function artifactNodeToTiptap(node: ArtifactNode): ProseMirrorJsonNode {
  const pmType = mapArtifactNodeTypeToProseMirrorType(node.type);

  const marks: ProseMirrorMark[] = (node.marks || []).map((m) => ({
    type: m,
  }));

  const attrs: Record<string, unknown> = {
    ...node.props,
    nodeId: node.nodeId,
  };

  // If node has children, map them as content
  if (node.children && node.children.length > 0) {
    const content = node.children.map(artifactNodeToTiptap);
    return {
      type: pmType,
      attrs,
      content,
      marks: marks.length > 0 ? marks : undefined,
    };
  }

  // If leaf node with text content
  if (node.content) {
    return {
      type: pmType,
      attrs,
      content: [
        {
          type: 'text',
          text: node.content,
          marks: marks.length > 0 ? marks : undefined,
        },
      ],
    };
  }

  return {
    type: pmType,
    attrs,
    marks: marks.length > 0 ? marks : undefined,
  };
}

/**
 * Reconciles an entire ProseMirror document tree back into an ArtifactTree,
 * preserving document identity, aesthetic, and existing node lineages.
 */
export function reconcileTreeFromTiptap(
  rootPmDoc: ProseMirrorJsonNode,
  referenceTree: ArtifactTree,
  actorContext: { userId: string },
): ArtifactTree {
  const pmChildren = rootPmDoc.content || [];
  const updatedNodes: ArtifactNode[] = [];

  for (let index = 0; index < pmChildren.length; index++) {
    const child = pmChildren[index]!;
    // Use existing nodeId from attrs or compute deterministic id based on index
    const candidateId = typeof child.attrs?.nodeId === 'string' && child.attrs.nodeId.trim()
      ? child.attrs.nodeId.trim()
      : referenceTree.nodes[index]?.nodeId ?? computeCompositeNodeId('doc', index, child.type);

    const reconciledNode = tiptapToArtifactNode(child, candidateId, referenceTree, actorContext);
    updatedNodes.push(reconciledNode);
  }

  return {
    ...referenceTree,
    nodes: updatedNodes,
    revision: {
      activeAttemptId: `att_${Date.now()}_human`,
      previousAttemptId: referenceTree.revision.activeAttemptId,
    },
  };
}
