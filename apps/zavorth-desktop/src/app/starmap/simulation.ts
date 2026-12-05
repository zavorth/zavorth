import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
} from 'd3-force';
import type { StarmapGraph, StarmapNode } from '@/core/starmap/StarmapContracts';
import { hash, nodeRadius } from './geometry';
import type { Ring, SimLink, SimNode } from './types';

export interface BuiltSim {
  byId: Map<string, SimNode>;
  links: SimLink[];
  nodes: SimNode[];
  rings: Ring[];
  sim: Simulation<SimNode, SimLink>;
}

interface Point {
  x: number;
  y: number;
}

const CLUSTER_CENTROIDS: Record<string, Point> = {
  architecture: { x: -300, y: -160 },
  companion: { x: 300, y: 150 },
  devops: { x: -320, y: 60 },
  frontend: { x: 320, y: -60 },
  memory: { x: 0, y: 280 },
  runtime: { x: -260, y: 220 },
  security: { x: 260, y: -200 },
  system: { x: 0, y: -280 },
};

function getClusterAnchor(category: string | undefined, kind: 'memory' | 'skill'): Point {
  if (kind === 'memory') {
    return CLUSTER_CENTROIDS.memory!;
  }
  const key = (category || 'system').toLowerCase().trim();
  if (CLUSTER_CENTROIDS[key]) {
    return CLUSTER_CENTROIDS[key]!;
  }
  const angle = ((hash(key) % 360) * Math.PI) / 180;
  const radius = 160;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

export function buildSimulation(graph: StarmapGraph, onTick: () => void): BuiltSim {
  const rings: Ring[] = [
    { label: null, r: 180, ratio: 0.5 },
    { label: null, r: 360, ratio: 1.0 },
  ];

  const timestamps = graph.nodes
    .map((n) => (typeof n.timestamp === 'number' && Number.isFinite(n.timestamp) ? (n.timestamp > 1e11 ? n.timestamp / 1000 : n.timestamp) : null));
  const validTs = timestamps.filter((t): t is number => t !== null);
  const minTs = validTs.length > 0 ? Math.min(...validTs) : 0;
  const maxTs = validTs.length > 0 ? Math.max(...validTs) : 0;
  const spanTs = Math.max(1, maxTs - minTs);
  const totalCount = Math.max(1, graph.nodes.length - 1);

  const nodes: SimNode[] = graph.nodes.map((n, index) => {
    const anchor = getClusterAnchor(n.category, n.kind);
    const jitterX = ((hash(`${n.id}:x`) % 100) - 50) * 0.9;
    const jitterY = ((hash(`${n.id}:y`) % 100) - 50) * 0.9;
    const ts = timestamps[index];
    const rec = ts !== null && validTs.length > 1
      ? Math.max(0, Math.min(1, (ts - minTs) / spanTs))
      : index / totalCount;

    return {
      ...n,
      outerRingIndex: 0,
      rec,
      tr: Math.hypot(anchor.x, anchor.y) || 120,
      vx: 0,
      vy: 0,
      x: anchor.x + jitterX,
      y: anchor.y + jitterY,
    };
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));

  const links: SimLink[] = graph.edges
    .filter((e) => byId.has(e.source) && byId.has(e.target))
    .map((e) => ({
      source: e.source,
      target: e.target,
      ...(e.kind ? { kind: e.kind } : {}),
      ...(typeof e.weight === 'number' ? { weight: e.weight } : {}),
    }));

  const sim = forceSimulation(nodes)
    .alphaDecay(0.02)
    .velocityDecay(0.45)
    .force(
      'charge',
      forceManyBody<SimNode>().strength(
        (n) => -460 - Math.min(200, ((n as StarmapNode).useCount || 0) * 2),
      ),
    )
    .force(
      'link',
      forceLink<SimNode, SimLink>(links)
        .id((n) => n.id)
        .distance(150)
        .strength(0.14),
    )
    .force(
      'collide',
      forceCollide<SimNode>()
        .radius((n) => nodeRadius(n) + 52)
        .iterations(4),
    )
    .force('center', forceCenter<SimNode>(0, 0))
    .force(
      'clusterX',
      forceX<SimNode>((n) => getClusterAnchor((n as StarmapNode).category, (n as StarmapNode).kind).x).strength(0.05),
    )
    .force(
      'clusterY',
      forceY<SimNode>((n) => getClusterAnchor((n as StarmapNode).category, (n as StarmapNode).kind).y).strength(0.05),
    )
    .on('tick', onTick);

  for (let i = 0; i < 90; i += 1) {
    sim.tick();
  }

  return { byId, links, nodes, rings, sim };
}
