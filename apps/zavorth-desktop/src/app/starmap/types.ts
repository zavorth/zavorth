import type { SimulationLinkDatum, SimulationNodeDatum } from 'd3-force';
import type { StarmapGraph, StarmapNode } from '@/core/starmap/StarmapContracts';

export type MemoryCard = StarmapGraph['memory'][number];

export type Shape = 'circle' | 'diamond' | 'hexagon' | 'square' | 'triangle';

export interface Viewport {
  k: number;
  x: number;
  y: number;
}

export interface Rgb {
  b: number;
  g: number;
  r: number;
}

export interface Rect {
  h: number;
  w: number;
  x: number;
  y: number;
}

export interface SimNode extends StarmapNode, SimulationNodeDatum {
  outerRingIndex: number;
  rec: number;
  tr: number;
  x: number;
  y: number;
}

export interface SimLink extends SimulationLinkDatum<SimNode> {
  source: SimNode | string;
  target: SimNode | string;
  kind?: 'explicit' | 'semantic';
  weight?: number;
}

export interface GraphParams {
  lineAlpha: number;
  lineDash: number;
  lineDashed: boolean;
  lineWidth: number;
  ringAlpha: number;
  ringDash: number;
  ringDashed: boolean;
  ringWidth: number;
}

export interface RingParams {
  bandAlpha: number;
  lightSize: number;
  ringAlpha: number;
  sheen: number;
}

export interface Palette {
  bandInk: Rgb;
  base: Rgb;
  bg: Rgb;
  c: GraphParams;
  chipBg: string;
  darkTheme: boolean;
  inkInv: string;
  memoryInk: Rgb;
  primary: Rgb;
  skillInk: Rgb;
}

export interface Ring {
  label: null | string;
  r: number;
  ratio: number;
}

export interface RingLabelRect {
  h: number;
  i: number;
  w: number;
  x: number;
  y: number;
}

export interface FadeBuckets {
  appear: Map<string, number>;
  labels: Map<string, number>;
  links: Map<string, number>;
  nodes: Map<string, number>;
  rings: Map<string, number>;
}
