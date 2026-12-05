import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';
import type {
  LearningNodeDetail,
  StarmapCluster,
  StarmapEdge,
  StarmapGraph,
  StarmapMemoryCard,
  StarmapNode,
} from './StarmapContracts';

export const $starmapGraph = atom<StarmapGraph | null>(null);
export const $starmapLoading = atom(false);
export const $starmapError = atom<null | string>(null);

let inflight: Promise<void> | null = null;

interface MemorySourcesPayload {
  readonly ok?: boolean;
  readonly sources?: ReadonlyArray<{
    readonly id?: string;
    readonly title?: string;
    readonly label?: string;
    readonly source?: 'memory' | 'profile';
    readonly content?: string;
    readonly snippet?: string;
    readonly timestamp?: number | null;
    readonly updatedAt?: number | null;
  }>;
}

async function buildFallbackGraphFromCatalogAndMemory(): Promise<StarmapGraph> {
  const [skillItems, memRes] = await Promise.all([
    desktopMarketplaceOperations.listSkills().catch(() => []),
    fetchGatewayHttpJson<MemorySourcesPayload>('/api/web/memory/sources').catch(() => ({
      ok: false,
      status: 0,
      data: null,
      error: 'unavailable',
    })),
  ]);

  const nodes: StarmapNode[] = [];
  const edges: StarmapEdge[] = [];
  const memory: StarmapMemoryCard[] = [];
  const clusterMap = new Map<string, number>();

  for (const skill of skillItems) {
    const category = (skill.category || 'system').toLowerCase();
    clusterMap.set(category, (clusterMap.get(category) ?? 0) + 1);
    nodes.push({
      id: `skill:${skill.id}`,
      label: skill.name,
      kind: 'skill',
      category,
      useCount: skill.installed ? 3 : 1,
      state: skill.installed ? 'active' : 'archived',
      createdBy: skill.author === 'Zavorth' ? null : 'agent',
      pinned: Boolean(skill.installed),
      timestamp: null,
    });
  }

  // Link skills within the same category so organic constellations form naturally.
  const byCategory = new Map<string, StarmapNode[]>();
  for (const node of nodes) {
    const list = byCategory.get(node.category) ?? [];
    list.push(node);
    byCategory.set(node.category, list);
  }
  for (const group of byCategory.values()) {
    for (let i = 1; i < group.length; i += 1) {
      edges.push({ source: group[0].id, target: group[i].id });
    }
  }

  const rawSources = memRes.ok && memRes.data?.sources ? memRes.data.sources : [];
  rawSources.forEach((src, index) => {
    const title = src.title || src.label || src.id || `Memory ${index + 1}`;
    const memSource = src.source === 'profile' ? 'profile' : 'memory';
    const card: StarmapMemoryCard = {
      source: memSource,
      title,
      body: src.content || src.snippet || '',
      timestamp: src.timestamp ?? src.updatedAt ?? null,
    };
    memory.push(card);
    nodes.push({
      id: `memory:${memSource}:${index}`,
      label: title,
      kind: 'memory',
      memorySource: memSource,
      category: 'memory',
      useCount: 1,
      state: 'active',
      createdBy: 'agent',
      pinned: false,
      timestamp: card.timestamp ?? null,
    });
    clusterMap.set('memory', (clusterMap.get('memory') ?? 0) + 1);
  });

  const clusters: StarmapCluster[] = Array.from(clusterMap.entries()).map(([category, count]) => ({
    category,
    count,
  }));

  return {
    nodes,
    edges,
    clusters,
    memory,
    stats: { source: 'catalog-fallback' },
  };
}

export async function getStarmapGraph(): Promise<StarmapGraph> {
  const res = await fetchGatewayHttpJson<StarmapGraph>('/api/learning/graph');
  if (res.ok && res.data && Array.isArray(res.data.nodes)) {
    return res.data;
  }
  return buildFallbackGraphFromCatalogAndMemory();
}

export async function getLearningNode(id: string): Promise<LearningNodeDetail> {
  const res = await fetchGatewayHttpJson<LearningNodeDetail>(
    `/api/learning/node?id=${encodeURIComponent(id)}`,
  ).catch(() => ({ ok: false, status: 0, data: null, error: 'unavailable' }));
  if (res.ok && res.data && res.data.content) {
    return res.data;
  }

  const normalizedId = id.replace(/^skill:/, '');
  const skills = await desktopMarketplaceOperations.listSkills().catch(() => []);
  const matchedSkill = skills.find(
    (s) => s.id === id || s.id === normalizedId || s.name === id,
  );
  if (matchedSkill) {
    const parts = [matchedSkill.description, matchedSkill.instructions].filter(Boolean);
    return {
      ok: true,
      kind: 'skill',
      label: matchedSkill.name,
      content: parts.join('\n\n'),
    };
  }

  return { ok: false, content: '', kind: 'skill', label: id };
}

export async function deleteLearningNode(id: string): Promise<{ ok: boolean; message?: string }> {
  const res = await fetchGatewayHttpJson<{ ok: boolean; message?: string }>('/api/learning/node', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
  return res.ok && res.data ? res.data : { ok: false, message: res.error };
}

export async function editLearningNode(
  id: string,
  content: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await fetchGatewayHttpJson<{ ok: boolean; message?: string }>('/api/learning/node', {
    method: 'PUT',
    body: JSON.stringify({ id, content }),
  });
  return res.ok && res.data ? res.data : { ok: false, message: res.error };
}

export async function loadStarmapGraph(force = false): Promise<void> {
  if (inflight) return inflight;
  if ($starmapGraph.get() && !force) return;

  $starmapLoading.set(true);
  $starmapError.set(null);

  inflight = (async () => {
    try {
      $starmapGraph.set(await getStarmapGraph());
    } catch (err) {
      $starmapError.set(err instanceof Error ? err.message : String(err));
    } finally {
      $starmapLoading.set(false);
      inflight = null;
    }
  })();

  return inflight;
}

export function evictStarmapNode(id: string): () => void {
  const prev = $starmapGraph.get();
  if (!prev) return () => {};

  $starmapGraph.set({
    ...prev,
    nodes: prev.nodes.filter((node) => node.id !== id),
    edges: prev.edges.filter((edge) => edge.source !== id && edge.target !== id),
  });

  return () => $starmapGraph.set(prev);
}

export function resetStarmapGraph(): void {
  inflight = null;
  $starmapGraph.set(null);
  $starmapError.set(null);
}
