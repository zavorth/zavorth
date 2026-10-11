/**
 * Canvas CRDT Contract (PLANO-N Phase 3 & 4 / Frente 2).
 * Canonical domain schema for CRDT state, awareness, undo isolation, and document descriptors.
 *
 * M9 Rule: Located strictly in domain surface application contracts.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import { z } from 'zod';
import { ArtifactTreeSchema } from '../artifact/ArtifactTreeContract.js';

/**
 * Discriminator prefix for agent transactions.
 * All mutations applied by autonomous or collaborative agents MUST carry this origin prefix.
 */
export const AGENT_ORIGIN_PREFIX = 'agent:';

/**
 * Verifies whether a transaction origin belongs to an agent.
 * Used for infinite loop / agent echo prevention (Safeguard 2).
 */
export function isAgentOrigin(origin: unknown): boolean {
  return typeof origin === 'string' && origin.startsWith(AGENT_ORIGIN_PREFIX);
}

/**
 * Verifies whether a transaction origin belongs to a human client.
 */
export function isHumanOrigin(origin: unknown): boolean {
  if (origin === null || origin === undefined) return false;
  return !isAgentOrigin(origin);
}

/**
 * Undo Scope Options for Y.UndoManager isolation (Safeguard 1: Ctrl+Z Disaster Protection).
 * Ensures human operators only undo their own keystrokes, completely ignoring agent mutations.
 */
export const CrdtUndoScopeOptionsSchema = z.object({
  trackedOrigins: z.array(z.string()).min(1),
  ignoredOrigins: z.array(z.string()).default(['agent:*']),
});
export type CrdtUndoScopeOptions = z.infer<typeof CrdtUndoScopeOptionsSchema>;

export function createHumanUndoScope(userClientId: string | number): CrdtUndoScopeOptions {
  return {
    trackedOrigins: [String(userClientId)],
    ignoredOrigins: ['agent:*'],
  };
}

/**
 * State Compaction & Tombstone GC Policy (Safeguard 3).
 * Collapses long update histories into a single compact state snapshot.
 */
export const CrdtCompactionPolicySchema = z.object({
  compactIntervalMs: z.number().int().min(100).default(60_000),
  maxUpdateCountBeforeCompaction: z.number().int().min(1).default(500),
  enabled: z.boolean().default(true),
});
export type CrdtCompactionPolicy = z.infer<typeof CrdtCompactionPolicySchema>;

/**
 * Room Eviction & Memory Leak Prevention Policy (Safeguard 5).
 * Destroys idle in-memory Y.Docs after all clients disconnect.
 */
export const CrdtRoomEvictionPolicySchema = z.object({
  idleEvictionTimeoutMs: z.number().int().min(10).default(120_000), // 2 minutes default
  persistBeforeDestroy: z.boolean().default(true),
});
export type CrdtRoomEvictionPolicy = z.infer<typeof CrdtRoomEvictionPolicySchema>;

export const ActorAwarenessSelectionSchema = z.object({
  nodeId: z.string().min(1),
  anchorOffset: z.number().int().nonnegative().optional(),
  focusOffset: z.number().int().nonnegative().optional(),
});
export type ActorAwarenessSelection = z.infer<typeof ActorAwarenessSelectionSchema>;

export const ActorAwarenessRoleSchema = z.enum(['owner', 'operator', 'guest', 'agent']);
export type ActorAwarenessRole = z.infer<typeof ActorAwarenessRoleSchema>;

export const ActorAwarenessAgentActionSchema = z.enum([
  'idle',
  'pointing',
  'clicking',
  'inspecting',
  'resolving-node',
  'calculating-mutation',
  'synchronizing-tree',
  'generating',
]);
export type ActorAwarenessAgentAction = z.infer<typeof ActorAwarenessAgentActionSchema>;

export const ActorAwarenessCursorSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type ActorAwarenessCursor = z.infer<typeof ActorAwarenessCursorSchema>;

export const ActorAwarenessBoundsSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type ActorAwarenessBounds = z.infer<typeof ActorAwarenessBoundsSchema>;

export const ActorAwarenessAgentKindSchema = z.enum(['ui', 'doc']);
export type ActorAwarenessAgentKind = z.infer<typeof ActorAwarenessAgentKindSchema>;

export const ActorAwarenessStateSchema = z.object({
  actorId: z.string().min(1),
  displayName: z.string().min(1),
  role: ActorAwarenessRoleSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  activeView: z.string().optional(),
  selection: ActorAwarenessSelectionSchema.nullable(),
  isTyping: z.boolean(),
  clientTimestamp: z.number().int().positive(),
  cursor: ActorAwarenessCursorSchema.optional(),
  bounds: ActorAwarenessBoundsSchema.optional(),
  agentAction: ActorAwarenessAgentActionSchema.optional(),
  statusText: z.string().optional(),
  diffHash: z.string().optional(),
  agentKind: ActorAwarenessAgentKindSchema.optional(),
  isStreaming: z.boolean().optional(),
  streamingToken: z.string().optional(),
  vectorPath: z.string().optional(),
});
export type ActorAwarenessState = z.infer<typeof ActorAwarenessStateSchema>;

/**
 * Maps semantic agent status strings to canonical GhostCursorAction stages.
 */
export function mapAgentStatusToGhostAction(statusText?: string): ActorAwarenessAgentAction {
  if (!statusText) return 'idle';
  const lower = statusText.toLowerCase();
  if (lower.includes('lendo') || lower.includes('resolvendo') || lower.includes('reading') || lower.includes('inspect')) {
    return 'resolving-node';
  }
  if (lower.includes('aplicando') || lower.includes('calculando') || lower.includes('refinamento') || lower.includes('mutat')) {
    return 'calculating-mutation';
  }
  if (lower.includes('sincronizando') || lower.includes('sync')) {
    return 'synchronizing-tree';
  }
  if (lower.includes('gerando') || lower.includes('generating') || lower.includes('sintetiz')) {
    return 'generating';
  }
  if (lower.includes('concluído') || lower.includes('concluido') || lower.includes('done') || lower.includes('ready')) {
    return 'idle';
  }
  return 'pointing';
}

export const CRDT_DOCUMENT_NAME_REGEX = /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/;

export const CrdtDocumentDescriptorSchema = z.object({
  tenantId: z.string().min(1),
  documentId: z.string().min(1),
  documentName: z.string().regex(CRDT_DOCUMENT_NAME_REGEX),
  versionVector: z.string().optional(),
});
export type CrdtDocumentDescriptor = z.infer<typeof CrdtDocumentDescriptorSchema>;

export function formatCrdtDocumentName(tenantId: string, documentId: string): string {
  const sanitizedTenant = tenantId.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'local';
  const sanitizedDoc = documentId.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'default';
  return `${sanitizedTenant}/${sanitizedDoc}`;
}

export function parseCrdtDocumentName(
  documentName: string,
): { tenantId: string; documentId: string } | null {
  const match = documentName.trim().match(/^([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)$/);
  if (!match) return null;
  return {
    tenantId: match[1] || 'local',
    documentId: match[2] || 'default',
  };
}

export const CrdtSnapshotExportSchema = z.object({
  descriptor: CrdtDocumentDescriptorSchema,
  tree: ArtifactTreeSchema,
  activeOperators: z.array(ActorAwarenessStateSchema),
  binaryUpdateBase64: z.string().min(1),
  exportedAt: z.string().datetime(),
});
export type CrdtSnapshotExport = z.infer<typeof CrdtSnapshotExportSchema>;

/**
 * Structural CRDT Types (Passo 1 pure interfaces without external npm dependencies).
 * Fully compatible with Yjs Y.Doc, Y.Map, Y.Array, and Y.XmlFragment.
 */
export interface ICrdtMap<T = unknown> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  has(key: string): boolean;
  delete(key: string): void;
  toJSON(): Record<string, T>;
  keys(): IterableIterator<string>;
  entries(): IterableIterator<[string, T]>;
}

export interface ICrdtArray<T = unknown> {
  toArray(): T[];
  get(index: number): T | undefined;
  push(content: T[]): void;
  insert(index: number, content: T[]): void;
  delete(index: number, length: number): void;
  readonly length: number;
  toJSON(): T[];
}

export interface ICrdtXmlFragment {
  toString(): string;
  insert(index: number, content: string): void;
  delete(index: number, length: number): void;
  readonly length: number;
}

export interface ICrdtDoc {
  getMap<T = unknown>(name: string): ICrdtMap<T>;
  getArray<T = unknown>(name: string): ICrdtArray<T>;
  getXmlFragment(name: string): ICrdtXmlFragment;
  transact<R>(fn: () => R, origin?: unknown): R;
  destroy(): void;
}
