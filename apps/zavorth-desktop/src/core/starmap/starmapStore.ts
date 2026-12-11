import { atom, computed } from 'nanostores';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient.js';
import { fetchGatewayHttpJson } from '../gateway/gatewayHttpClient.js';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import { rendererLogger } from '../logging/rendererLogger.js';

export type StarmapLifecycle = 'active' | 'stale' | 'archived';
export type StarmapFilter = 'all' | StarmapLifecycle;

export interface StarmapNode {
  readonly id: string;
  readonly label: string;
  readonly kind: 'memory' | 'skill';
  readonly category: string;
  readonly useCount: number;
  readonly lifecycle: StarmapLifecycle;
  readonly memorySource?: 'memory' | 'profile';
  readonly timestamp?: number | null;
  readonly createdBy?: string | null;
  readonly pinned?: boolean;
}

export interface StarmapEdge {
  readonly source: string;
  readonly target: string;
}

export interface StarmapGraph {
  readonly nodes: readonly StarmapNode[];
  readonly edges: readonly StarmapEdge[];
}

export interface PendingLearningProposal {
  readonly id: string;
  readonly title: string;
  readonly type: 'skill' | 'memory';
  readonly content: string;
  readonly sourceSessionId: string;
  readonly timestamp: number;
  readonly confidence?: number;
  readonly status: 'pending' | 'approved' | 'rejected';
}

export const $starmapGraph = atom<StarmapGraph>({ nodes: [], edges: [] });
export const $starmapFilter = atom<StarmapFilter>('all');
export const $pendingProposals = atom<readonly PendingLearningProposal[]>([]);
export const $starmapLoading = atom<boolean>(false);
export const $starmapError = atom<string | null>(null);

export const $filteredStarmapNodes = computed(
  [$starmapGraph, $starmapFilter],
  (graph, filter): readonly StarmapNode[] => {
    if (filter === 'all') return graph.nodes;
    return graph.nodes.filter((node) => node.lifecycle === filter);
  },
);

interface GatewayRpcClient {
  call<P, R>(method: string, params: P): Promise<R>;
}

function resolveRpcClient(): GatewayRpcClient | null {
  const client = getRendererGatewayClient();
  if (client && typeof (client as unknown as GatewayRpcClient).call === 'function') {
    return client as unknown as GatewayRpcClient;
  }
  return null;
}

export async function fetchStarmapGraph(): Promise<StarmapGraph> {
  $starmapLoading.set(true);
  $starmapError.set(null);

  try {
    const v2Res = await fetchGatewayHttpJson<Record<string, unknown>>('/api/v2/memory-graph');
    if (v2Res.ok && v2Res.data) {
      const unwrapped =
        v2Res.data.data && typeof v2Res.data.data === 'object' ? v2Res.data.data : v2Res.data;
      const sanitized = normalizeGraph(unwrapped);
      if (sanitized.nodes.length > 0) {
        $starmapGraph.set(sanitized);
        return sanitized;
      }
    }

    const learningRes = await fetchGatewayHttpJson<Record<string, unknown>>('/api/learning/graph');
    if (learningRes.ok && learningRes.data) {
      const sanitized = normalizeGraph(learningRes.data);
      $starmapGraph.set(sanitized);
      return sanitized;
    }

    const rpc = resolveRpcClient();
    if (rpc) {
      const graph = await rpc.call<Record<string, never>, StarmapGraph>('starmap.graph', {});
      const sanitized = normalizeGraph(graph);
      $starmapGraph.set(sanitized);
      return sanitized;
    }

    if (v2Res.ok) {
      const emptyGraph: StarmapGraph = { nodes: [], edges: [] };
      $starmapGraph.set(emptyGraph);
      return emptyGraph;
    }

    $starmapGraph.set({ nodes: [], edges: [] });
    $starmapError.set(
      v2Res.error || learningRes.error || `Memory graph endpoint returned HTTP ${v2Res.status}`,
    );
    return { nodes: [], edges: [] };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch starmap graph';
    $starmapError.set(message);
    $starmapGraph.set({ nodes: [], edges: [] });
    return { nodes: [], edges: [] };
  } finally {
    $starmapLoading.set(false);
  }
}

export async function fetchPendingProposals(): Promise<readonly PendingLearningProposal[]> {
  try {
    type ProposalsEnvelope = {
      readonly proposals?: readonly PendingLearningProposal[];
      readonly candidates?: readonly PendingLearningProposal[];
      readonly items?: readonly PendingLearningProposal[];
    };
    const res = await fetchGatewayHttpJson<ProposalsEnvelope | readonly PendingLearningProposal[]>(
      '/api/experience/learning',
    );
    if (res.ok && res.data) {
      const payload = res.data;
      const raw: readonly PendingLearningProposal[] = Array.isArray(payload)
        ? payload
        : (() => {
            const envelope = payload as ProposalsEnvelope;
            return Array.isArray(envelope.proposals)
              ? envelope.proposals
              : Array.isArray(envelope.candidates)
                ? envelope.candidates
                : Array.isArray(envelope.items)
                  ? envelope.items
                  : [];
          })();
      const sanitized = raw.map(normalizeProposal);
      $pendingProposals.set(sanitized);
      return sanitized;
    }

    const rpc = resolveRpcClient();
    if (rpc) {
      const items = await rpc.call<Record<string, never>, readonly PendingLearningProposal[]>(
        'learning.pending',
        {},
      );
      const sanitized = Array.isArray(items) ? items.map(normalizeProposal) : [];
      $pendingProposals.set(sanitized);
      return sanitized;
    }

    $pendingProposals.set([]);
    return [];
  } catch (error) {
    rendererLogger.warn('[StarmapStore] Failed to fetch learning proposals:', error);
    $pendingProposals.set([]);
    return [];
  }
}

export async function setNodeLifecycle(
  nodeId: string,
  lifecycle: StarmapLifecycle,
): Promise<boolean> {
  $starmapError.set(null);
  try {
    const rpc = resolveRpcClient();
    if (rpc) {
      await rpc.call('starmap.setLifecycle', { id: nodeId, lifecycle });
    } else if (desktopBridge.isElectron) {
      await desktopBridge.ipcInvoke('zavorth:starmap:setLifecycle', { id: nodeId, lifecycle });
    } else if (lifecycle === 'archived') {
      await fetchGatewayHttpJson('/api/learning/node', {
        method: 'DELETE',
        body: JSON.stringify({ id: nodeId }),
      });
    }

    // Non-destructive transition preserving full history
    const current = $starmapGraph.get();
    $starmapGraph.set({
      ...current,
      nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, lifecycle } : n)),
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : `Failed to update lifecycle for ${nodeId}`;
    $starmapError.set(message);
    return false;
  }
}

export async function approveProposal(proposalId: string): Promise<boolean> {
  $starmapError.set(null);
  try {
    const res = await fetchGatewayHttpJson(
      `/api/experience/learning/${encodeURIComponent(proposalId)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ decision: 'approve' }),
      },
    );
    if (!res.ok) {
      const rpc = resolveRpcClient();
      if (rpc) {
        await rpc.call('learning.approve', { id: proposalId });
      } else if (desktopBridge.isElectron) {
        await desktopBridge.ipcInvoke('zavorth:learning:approve', { id: proposalId });
      }
    }

    const current = $pendingProposals.get();
    $pendingProposals.set(current.filter((p) => p.id !== proposalId));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : `Failed to approve proposal ${proposalId}`;
    $starmapError.set(message);
    return false;
  }
}

export async function rejectProposal(proposalId: string): Promise<boolean> {
  $starmapError.set(null);
  try {
    const res = await fetchGatewayHttpJson(
      `/api/experience/learning/${encodeURIComponent(proposalId)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ decision: 'reject' }),
      },
    );
    if (!res.ok) {
      const rpc = resolveRpcClient();
      if (rpc) {
        await rpc.call('learning.reject', { id: proposalId });
      } else if (desktopBridge.isElectron) {
        await desktopBridge.ipcInvoke('zavorth:learning:reject', { id: proposalId });
      }
    }

    const current = $pendingProposals.get();
    $pendingProposals.set(current.filter((p) => p.id !== proposalId));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : `Failed to reject proposal ${proposalId}`;
    $starmapError.set(message);
    return false;
  }
}

export function setStarmapFilter(filter: StarmapFilter): void {
  $starmapFilter.set(filter);
}

function normalizeGraph(raw: unknown): StarmapGraph {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawNodes = Array.isArray(r.nodes) ? r.nodes : [];
  const rawEdges = Array.isArray(r.edges) ? r.edges : [];

  const nodes: StarmapNode[] = rawNodes.map((n: unknown) => {
    const node = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
    const id = typeof node.id === 'string' ? node.id : 'unknown-node';
    const label = typeof node.label === 'string' ? node.label : id;
    const kind = node.kind === 'skill' || node.type === 'skill' ? 'skill' : 'memory';
    const category =
      typeof node.category === 'string'
        ? node.category
        : typeof node.type === 'string'
          ? node.type
          : 'general';
    const useCount =
      typeof node.useCount === 'number'
        ? node.useCount
        : typeof node.access_count === 'number'
          ? node.access_count
          : 0;
    const lifecycle: StarmapLifecycle =
      node.lifecycle === 'stale' || node.state === 'stale'
        ? 'stale'
        : node.lifecycle === 'archived' || node.state === 'archived'
          ? 'archived'
          : 'active';
    const memorySource =
      node.memorySource === 'profile' ? 'profile' : node.memorySource === 'memory' ? 'memory' : undefined;
    const timestamp = typeof node.timestamp === 'number' ? node.timestamp : null;
    const createdBy = typeof node.createdBy === 'string' ? node.createdBy : null;
    const pinned = typeof node.pinned === 'boolean' ? node.pinned : false;

    return {
      id,
      label,
      kind,
      category,
      useCount,
      lifecycle,
      memorySource,
      timestamp,
      createdBy,
      pinned,
    };
  });

  const edges: StarmapEdge[] = rawEdges.map((e: unknown) => {
    const edge = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
    return {
      source:
        typeof edge.source === 'string'
          ? edge.source
          : typeof edge.source_id === 'string'
            ? edge.source_id
            : '',
      target:
        typeof edge.target === 'string'
          ? edge.target
          : typeof edge.target_id === 'string'
            ? edge.target_id
            : '',
    };
  });

  return { nodes, edges };
}

function normalizeProposal(raw: unknown): PendingLearningProposal {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: typeof r.id === 'string' ? r.id : 'proposal-unknown',
    title: typeof r.title === 'string' ? r.title : 'Untitled Proposal',
    type: r.type === 'skill' ? 'skill' : 'memory',
    content: typeof r.content === 'string' ? r.content : '',
    sourceSessionId: typeof r.sourceSessionId === 'string' ? r.sourceSessionId : 'unknown-session',
    timestamp: typeof r.timestamp === 'number' ? r.timestamp : Date.now(),
    confidence: typeof r.confidence === 'number' ? r.confidence : undefined,
    status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
  };
}

export function resetStarmapForTests(): void {
  $starmapGraph.set({ nodes: [], edges: [] });
  $starmapFilter.set('all');
  $pendingProposals.set([]);
  $starmapLoading.set(false);
  $starmapError.set(null);
}

export function setStarmapGraphForTests(graph: StarmapGraph): void {
  $starmapGraph.set(graph);
}

export function setPendingProposalsForTests(proposals: readonly PendingLearningProposal[]): void {
  $pendingProposals.set(proposals);
}
