/**
 * Canvas CRDT Transformer (PLANO-N Phase 3 & 4 / Frente 2).
 * Pure deterministic bidirectional mapping: ArtifactTree <-> ICrdtDoc.
 *
 * M9 Rule: Located strictly in domain surface application contracts.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 *
 * Implements Safeguard 4: Graceful degradation for corrupted CRDT nodes
 * using safeParse -> UnsupportedNodeTypeBlock without crashing the tree.
 */

import type {
  ArtifactTree,
  ArtifactNode,
  ArtifactAesthetic,
  ArtifactRevision,
  ArtifactKind,
} from '../artifact/ArtifactTreeContract.js';
import {
  ArtifactNodeSchema,
  ArtifactTreeSchema,
  ArtifactAestheticSchema,
  ArtifactRevisionSchema,
} from '../artifact/ArtifactTreeContract.js';
import type {
  ICrdtDoc,
  ICrdtMap,
  ICrdtArray,
  ICrdtXmlFragment,
} from './CanvasCrdtContract.js';
import * as Y from 'yjs';

/**
 * Pure in-memory Map implementation conforming to ICrdtMap.
 */
class InMemoryCrdtMap<T = unknown> implements ICrdtMap<T> {
  private readonly storage = new Map<string, T>();

  public get(key: string): T | undefined {
    return this.storage.get(key);
  }

  public set(key: string, value: T): void {
    this.storage.set(key, value);
  }

  public has(key: string): boolean {
    return this.storage.has(key);
  }

  public delete(key: string): void {
    this.storage.delete(key);
  }

  public toJSON(): Record<string, T> {
    const obj: Record<string, T> = {};
    for (const [k, v] of this.storage.entries()) {
      obj[k] = v;
    }
    return obj;
  }

  public keys(): IterableIterator<string> {
    return this.storage.keys();
  }

  public entries(): IterableIterator<[string, T]> {
    return this.storage.entries();
  }
}

/**
 * Pure in-memory Array implementation conforming to ICrdtArray.
 */
class InMemoryCrdtArray<T = unknown> implements ICrdtArray<T> {
  private readonly storage: T[] = [];

  public toArray(): T[] {
    return [...this.storage];
  }

  public get(index: number): T | undefined {
    return this.storage[index];
  }

  public push(content: T[]): void {
    this.storage.push(...content);
  }

  public insert(index: number, content: T[]): void {
    this.storage.splice(index, 0, ...content);
  }

  public delete(index: number, length: number): void {
    this.storage.splice(index, length);
  }

  public get length(): number {
    return this.storage.length;
  }

  public toJSON(): T[] {
    return [...this.storage];
  }
}

/**
 * Pure in-memory XML Fragment implementation conforming to ICrdtXmlFragment.
 */
class InMemoryCrdtXmlFragment implements ICrdtXmlFragment {
  private text = '';

  constructor(initialText = '') {
    this.text = initialText;
  }

  public toString(): string {
    return this.text;
  }

  public insert(index: number, content: string | unknown[]): void {
    const textToInsert = Array.isArray(content) ? content.map(String).join('') : String(content);
    const clampedIndex = Math.max(0, Math.min(index, this.text.length));
    this.text = this.text.slice(0, clampedIndex) + textToInsert + this.text.slice(clampedIndex);
  }

  public delete(index: number, length: number): void {
    const clampedIndex = Math.max(0, Math.min(index, this.text.length));
    this.text = this.text.slice(0, clampedIndex) + this.text.slice(clampedIndex + length);
  }

  public get length(): number {
    return this.text.length;
  }
}

/**
 * Pure in-memory Document implementation conforming to ICrdtDoc.
 */
export class InMemoryCrdtDoc implements ICrdtDoc {
  private readonly maps = new Map<string, ICrdtMap<unknown>>();
  private readonly arrays = new Map<string, ICrdtArray<unknown>>();
  private readonly fragments = new Map<string, ICrdtXmlFragment>();
  private isDestroyed = false;

  public getMap<T = unknown>(name: string): ICrdtMap<T> {
    this.assertNotDestroyed();
    let map = this.maps.get(name) as ICrdtMap<T> | undefined;
    if (!map) {
      map = new InMemoryCrdtMap<T>();
      this.maps.set(name, map as ICrdtMap<unknown>);
    }
    return map;
  }

  public getArray<T = unknown>(name: string): ICrdtArray<T> {
    this.assertNotDestroyed();
    let array = this.arrays.get(name) as ICrdtArray<T> | undefined;
    if (!array) {
      array = new InMemoryCrdtArray<T>();
      this.arrays.set(name, array as ICrdtArray<unknown>);
    }
    return array;
  }

  public getXmlFragment(name: string): ICrdtXmlFragment {
    this.assertNotDestroyed();
    let fragment = this.fragments.get(name);
    if (!fragment) {
      fragment = new InMemoryCrdtXmlFragment();
      this.fragments.set(name, fragment);
    }
    return fragment;
  }

  public transact<R>(fn: () => R, _origin?: unknown): R {
    this.assertNotDestroyed();
    return fn();
  }

  public destroy(): void {
    this.isDestroyed = true;
    this.maps.clear();
    this.arrays.clear();
    this.fragments.clear();
  }

  private assertNotDestroyed(): void {
    if (this.isDestroyed) {
      throw new Error('Cannot access destroyed ICrdtDoc instance');
    }
  }
}

/**
 * Factory for creating clean structural CRDT documents in Passo 1.
 */
export function createMockCrdtDoc(): ICrdtDoc {
  return new InMemoryCrdtDoc();
}

/**
 * Maps a single ArtifactNode recursively into a plain JSON-serializable representation.
 */
function serializeNodeForCrdt(node: ArtifactNode): Record<string, unknown> {
  return {
    nodeId: node.nodeId,
    type: node.type,
    props: { ...node.props },
    marks: node.marks ? [...node.marks] : undefined,
    content: node.content,
    dependsOn: node.dependsOn ? [...node.dependsOn] : undefined,
    evidence: { ...node.evidence },
    children: node.children ? node.children.map(serializeNodeForCrdt) : undefined,
  };
}

/**
 * Transforms an ArtifactTree into a structural CRDT Document.
 */
export function artifactTreeToCrdtDoc(
  tree: ArtifactTree,
  targetDoc?: ICrdtDoc,
): ICrdtDoc {
  const doc = targetDoc ?? createMockCrdtDoc();

  doc.transact(() => {
    const metaMap = doc.getMap<string>('meta');
    metaMap.set('artifactId', tree.artifactId);
    metaMap.set('kind', tree.kind);
    metaMap.set('schemaVersion', tree.schemaVersion);
    metaMap.set('aestheticJson', JSON.stringify(tree.aesthetic));
    metaMap.set('revisionJson', JSON.stringify(tree.revision));

    const nodesArray = doc.getArray<Record<string, unknown>>('nodes');
    // Clear array
    if (nodesArray.length > 0) {
      nodesArray.delete(0, nodesArray.length);
    }

    const serializedNodes = tree.nodes.map((node) => {
      // If node contains rich-text content, populate corresponding XML fragment
      if (typeof node.content === 'string') {
        const fragment = doc.getXmlFragment(node.nodeId);
        if (fragment.length > 0) {
          fragment.delete(0, fragment.length);
        }
        if (fragment instanceof InMemoryCrdtXmlFragment) {
          fragment.insert(0, node.content);
        } else {
          try {
            const xmlText = new Y.XmlText();
            (fragment as unknown as import('yjs').XmlFragment).insert(0, [xmlText]);
            xmlText.insert(0, node.content);
          } catch {
            fragment.insert(0, node.content);
          }
        }
      }
      return serializeNodeForCrdt(node);
    });

    nodesArray.push(serializedNodes);
  });

  return doc;
}

export interface CrdtTransformationResult {
  readonly success: boolean;
  readonly tree: ArtifactTree;
  readonly corruptedNodesCount: number;
  readonly errors: readonly string[];
}

/**
 * Safely parses a raw CRDT node candidate into a validated ArtifactNode.
 * Implements Safeguard 4: Degrades corrupted nodes gracefully into UnsupportedNodeTypeBlock.
 */
function parseNodeWithGracefulFallback(
  rawNode: unknown,
  index: number,
  doc: ICrdtDoc,
  errors: string[],
): ArtifactNode {
  if (typeof rawNode !== 'object' || rawNode === null) {
    errors.push(`Node at index ${index} is not an object`);
    return {
      nodeId: `n_unsupported_${index}_corrupted`,
      type: 'unsupported',
      props: { reason: 'CRDT node is non-object', raw: String(rawNode) },
      content: '[Corrupted Node Content]',
      evidence: {
        lastEditedBy: 'system:crdt_resilience_fallback',
        rev: 0,
        timestamp: Date.now(),
      },
    };
  }

  const candidate = { ...(rawNode as Record<string, unknown>) };

  // Check if XML fragment has latest synchronized content
  if (typeof candidate.nodeId === 'string' && candidate.nodeId.length > 0) {
    const fragment = doc.getXmlFragment(candidate.nodeId);
    if (fragment.length > 0) {
      candidate.content = fragment.toString();
    }
  }

  // Parse children recursively with fallback if present
  if (Array.isArray(candidate.children)) {
    candidate.children = candidate.children.map((child, childIdx) =>
      parseNodeWithGracefulFallback(child, childIdx, doc, errors),
    );
  }

  const parsed = ArtifactNodeSchema.safeParse(candidate);
  if (parsed.success) {
    return parsed.data;
  }

  // Schema validation failed: Safeguard 4 graceful degradation
  const validationError = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
  errors.push(`Node ${String(candidate.nodeId || index)} validation failed: ${validationError}`);

  return {
    nodeId: typeof candidate.nodeId === 'string' && candidate.nodeId.length > 0
      ? candidate.nodeId
      : `n_unsupported_${index}_schema_failed`,
    type: 'unsupported',
    props: {
      reason: 'schema_validation_failed',
      details: validationError,
      originalType: String(candidate.type || 'unknown'),
    },
    content: typeof candidate.content === 'string' ? candidate.content : '[Corrupted Content]',
    evidence: {
      lastEditedBy: 'system:crdt_resilience_fallback',
      rev: 0,
      timestamp: Date.now(),
    },
  };
}

/**
 * Transforms a structural CRDT Document back into a validated ArtifactTree.
 * Guarantees zero crashes and complete resilience against network/corrupted merges.
 */
export function crdtDocToArtifactTree(doc: ICrdtDoc): CrdtTransformationResult {
  const errors: string[] = [];
  const metaMap = doc.getMap<string>('meta');

  const artifactId = metaMap.get('artifactId') || `art_recovered_${Date.now()}`;
  const kind = (metaMap.get('kind') as ArtifactKind) || 'artifact.doc';
  const schemaVersion = 'artifact-tree/v1' as const;

  let aesthetic: ArtifactAesthetic;
  try {
    const rawAesthetic = metaMap.get('aestheticJson');
    const parsedAesthetic = rawAesthetic ? JSON.parse(rawAesthetic) : {};
    const aestheticCheck = ArtifactAestheticSchema.safeParse(parsedAesthetic);
    aesthetic = aestheticCheck.success
      ? aestheticCheck.data
      : {
          theme: 'minimal',
          palette: { tokens: { id: 'default', name: 'Default', color: {}, spacing: {}, typography: {}, radius: {}, shadow: {} } },
          typography: { scale: 'fluid', ratio: 1.25, fit: 'auto', scaleFloorPx: 11 },
          layout: { arrangement: 'flow', aspectRatios: ['16:9'] },
        };
  } catch {
    errors.push('Failed to parse aesthetic JSON from CRDT meta map');
    aesthetic = {
      theme: 'minimal',
      palette: { tokens: { id: 'default', name: 'Default', color: {}, spacing: {}, typography: {}, radius: {}, shadow: {} } },
      typography: { scale: 'fluid', ratio: 1.25, fit: 'auto', scaleFloorPx: 11 },
      layout: { arrangement: 'flow', aspectRatios: ['16:9'] },
    };
  }

  let revision: ArtifactRevision;
  try {
    const rawRevision = metaMap.get('revisionJson');
    const parsedRevision = rawRevision ? JSON.parse(rawRevision) : {};
    const revisionCheck = ArtifactRevisionSchema.safeParse(parsedRevision);
    revision = revisionCheck.success
      ? revisionCheck.data
      : { activeAttemptId: 'att_recovered' };
  } catch {
    errors.push('Failed to parse revision JSON from CRDT meta map');
    revision = { activeAttemptId: 'att_recovered' };
  }

  const nodesArray = doc.getArray<unknown>('nodes');
  const rawNodes = nodesArray.toArray();
  let corruptedCount = 0;

  const nodes: ArtifactNode[] = rawNodes.map((rawNode, idx) => {
    const initialErrorCount = errors.length;
    const node = parseNodeWithGracefulFallback(rawNode, idx, doc, errors);
    if (errors.length > initialErrorCount) {
      corruptedCount++;
    }
    return node;
  });

  const fullTreeCandidate = {
    artifactId,
    kind,
    schemaVersion,
    aesthetic,
    nodes,
    revision,
  };

  const finalCheck = ArtifactTreeSchema.safeParse(fullTreeCandidate);
  if (!finalCheck.success) {
    errors.push(`Final ArtifactTreeSchema validation failed: ${finalCheck.error.message}`);
  }

  return {
    success: finalCheck.success && corruptedCount === 0,
    tree: finalCheck.success ? finalCheck.data : (fullTreeCandidate as ArtifactTree),
    corruptedNodesCount: corruptedCount,
    errors,
  };
}

/**
 * Roundtrip test function verifying lossless conversion:
 * ArtifactTree -> ICrdtDoc -> ArtifactTree.
 */
export function roundtripArtifactTreeThroughCrdt(
  originalTree: ArtifactTree,
): { original: ArtifactTree; restored: ArtifactTree; isIdentical: boolean } {
  const doc = artifactTreeToCrdtDoc(originalTree);
  const result = crdtDocToArtifactTree(doc);

  const isIdentical =
    JSON.stringify(originalTree) === JSON.stringify(result.tree);

  return {
    original: originalTree,
    restored: result.tree,
    isIdentical,
  };
}
