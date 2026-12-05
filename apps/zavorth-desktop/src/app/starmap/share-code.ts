import type {
  StarmapCluster,
  StarmapEdge,
  StarmapGraph,
  StarmapNode,
} from '@/core/starmap/StarmapContracts';

const PREFIX = 'HML3:';

export class ShareCodeError extends Error {}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeShareCode(graph: StarmapGraph): string {
  const compact = {
    n: graph.nodes.map((node) => [
      node.id,
      node.label.slice(0, 80),
      node.kind === 'memory' ? 1 : 0,
      node.category,
      node.useCount,
      node.state,
      node.pinned ? 1 : 0,
      node.timestamp ?? null,
    ]),
    e: graph.edges.map((edge) => [edge.source, edge.target]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  return `${PREFIX}${toBase64Url(bytes)}`;
}

export function decodeShareCode(input: string): StarmapGraph {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ShareCodeError('Empty share code.');
  }

  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as Partial<StarmapGraph>;
    if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
      throw new ShareCodeError('Invalid graph JSON.');
    }
    return {
      nodes: parsed.nodes,
      edges: parsed.edges,
      clusters: Array.isArray(parsed.clusters) ? parsed.clusters : [],
      memory: Array.isArray(parsed.memory) ? parsed.memory : [],
      stats: parsed.stats ?? {},
    };
  }

  if (!trimmed.startsWith(PREFIX)) {
    throw new ShareCodeError('Unsupported share code prefix.');
  }

  try {
    const raw = new TextDecoder().decode(fromBase64Url(trimmed.slice(PREFIX.length)));
    const compact = JSON.parse(raw) as {
      n?: Array<[string, string, number, string, number, string, number, number | null]>;
      e?: Array<[string, string]>;
    };
    if (!Array.isArray(compact?.n) || !Array.isArray(compact?.e)) {
      throw new ShareCodeError('Invalid compact graph payload.');
    }

    const clusterCounts = new Map<string, number>();
    const nodes: StarmapNode[] = compact.n.map((tuple) => {
      const category = tuple[3] || 'system';
      clusterCounts.set(category, (clusterCounts.get(category) ?? 0) + 1);
      return {
        id: tuple[0],
        label: tuple[1],
        kind: tuple[2] === 1 ? 'memory' : 'skill',
        category,
        useCount: tuple[4] ?? 1,
        state: tuple[5] || 'active',
        createdBy: null,
        pinned: tuple[6] === 1,
        timestamp: tuple[7] ?? null,
      };
    });

    const edges: StarmapEdge[] = compact.e.map(([source, target]) => ({ source, target }));
    const clusters: StarmapCluster[] = Array.from(clusterCounts.entries()).map(([category, count]) => ({
      category,
      count,
    }));

    return {
      nodes,
      edges,
      clusters,
      memory: [],
      stats: { imported: true },
    };
  } catch (err) {
    if (err instanceof ShareCodeError) throw err;
    throw new ShareCodeError('Could not decode share code.');
  }
}
