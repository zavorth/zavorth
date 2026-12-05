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

  const nodes: SimNode[] = graph.nodes.map((n) => {
    const anchor = getClusterAnchor(n.category, n.kind);
    const jitterX = ((hash(`${n.id}:x`) % 100) - 50) * 0.9;
    const jitterY = ((hash(`${n.id}:y`) % 100) - 50) * 0.9;

    return {
      ...n,
      outerRingIndex: 0,
      rec: 1,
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
    .map((e) => ({ source: e.source, target: e.target }));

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
        .strength(0.32),
    )
    .force(
      'x',
      forceX<SimNode>((n) => getClusterAnchor(n.category, n.kind).x).strength(0.08),
    )
    .force(
      'y',
      forceY<SimNode>((n) => getClusterAnchor(n.category, n.kind).y).strength(0.08),
    )
    .force('center', forceCenter(0, 0).strength(0.03))
    .force(
      'collide',
      forceCollide<SimNode>((n) => nodeRadius(n) + 26).strength(0.92).iterations(2),
    )
    .on('tick', onTick);

  return { byId, links, nodes, rings, sim };
}
