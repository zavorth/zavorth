import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation
} from 'd3-force'

import type { StarmapGraph, StarmapNode } from '@/types/zavorth'

import { hash, nodeRadius } from './geometry'
import type { Ring, SimLink, SimNode } from './types'

export interface BuiltSim {
  byId: Map<string, SimNode>
  links: SimLink[]
  nodes: SimNode[]
  rings: Ring[]
  sim: Simulation<SimNode, SimLink>
}

interface Point {
  x: number
  y: number
}

// Category cluster centroids for organic galaxy layout (Obsidian-style knowledge clusters).
const CLUSTER_CENTROIDS: Record<string, Point> = {
  architecture: { x: -210, y: -130 },
  companion: { x: 210, y: 130 },
  devops: { x: -230, y: 30 },
  frontend: { x: 230, y: -20 },
  memory: { x: -20, y: 210 },
  runtime: { x: -180, y: 160 },
  security: { x: 190, y: -140 },
  system: { x: 0, y: -210 }
}

function getClusterAnchor(category: string | undefined, kind: 'memory' | 'skill'): Point {
  if (kind === 'memory') {
    return CLUSTER_CENTROIDS.memory!
  }

  const key = (category || 'system').toLowerCase().trim()
  if (CLUSTER_CENTROIDS[key]) {
    return CLUSTER_CENTROIDS[key]!
  }

  // Deterministic circular positioning for novel categories
  const angle = ((hash(key) % 360) * Math.PI) / 180
  const radius = 160

  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

export function buildSimulation(graph: StarmapGraph, onTick: () => void): BuiltSim {
  // Ethereal subtle boundaries rather than rigid calendar tracks
  const rings: Ring[] = [
    { label: null, r: 180, ratio: 0.5 },
    { label: null, r: 360, ratio: 1.0 }
  ]

  const nodes: SimNode[] = graph.nodes.map(n => {
    const anchor = getClusterAnchor(n.category, n.kind)
    const jitterX = ((hash(`${n.id}:x`) % 100) - 50) * 0.9
    const jitterY = ((hash(`${n.id}:y`) % 100) - 50) * 0.9

    return {
      ...n,
      outerRingIndex: 0,
      rec: 1,
      tr: Math.hypot(anchor.x, anchor.y) || 120,
      vx: 0,
      vy: 0,
      x: anchor.x + jitterX,
      y: anchor.y + jitterY
    }
  })

  const byId = new Map(nodes.map(n => [n.id, n]))

  const links: SimLink[] = graph.edges
    .filter(e => byId.has(e.source) && byId.has(e.target))
    .map(e => ({ source: e.source, target: e.target }))

  const sim = forceSimulation(nodes)
    .alphaDecay(0.025)
    .velocityDecay(0.5)
    .force(
      'charge',
      forceManyBody<SimNode>().strength(n => -240 - Math.min(120, ((n as StarmapNode).useCount || 0) * 1.5))
    )
    .force(
      'link',
      forceLink<SimNode, SimLink>(links)
        .id(n => n.id)
        .distance(75)
        .strength(0.3)
    )
    .force(
      'collide',
      forceCollide<SimNode>()
        .radius(n => nodeRadius(n) + 22)
        .iterations(4)
    )
    .force('center', forceCenter<SimNode>(0, 0))
    .force(
      'clusterX',
      forceX<SimNode>(n => getClusterAnchor((n as StarmapNode).category, (n as StarmapNode).kind).x).strength(0.05)
    )
    .force(
      'clusterY',
      forceY<SimNode>(n => getClusterAnchor((n as StarmapNode).category, (n as StarmapNode).kind).y).strength(0.05)
    )
    .on('tick', onTick)

  // Run a few warm-up ticks so initial render starts in an already pleasant constellation
  for (let i = 0; i < 50; i += 1) {
    sim.tick()
  }

  return { byId, links, nodes, rings, sim }
}
