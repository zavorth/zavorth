import * as THREE from 'three';
import type { Palette, SimLink, SimNode } from './types';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export interface Constellation3DInput {
  readonly adjacency: Map<string, Set<string>>;
  readonly focusId: string | null;
  readonly links: readonly SimLink[];
  readonly nodes: readonly SimNode[];
  readonly palette: Palette;
  readonly visibleIds: ReadonlySet<string> | null;
}

export interface Constellation3DHoverInfo {
  readonly node: SimNode;
  readonly screenX: number;
  readonly screenY: number;
  readonly degree: number;
}

export interface ThreeConstellationCallbacks {
  readonly onHover?: (info: Constellation3DHoverInfo | null) => void;
  readonly onSelectNode?: (nodeId: string) => void;
}

interface PulseEdge3D {
  readonly start: THREE.Vector3;
  readonly end: THREE.Vector3;
  readonly phaseOffset: number;
}

function createStarTexture(darkTheme: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (darkTheme) {
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.26, 'rgba(255,255,255,0.92)');
      grad.addColorStop(0.52, 'rgba(255,255,255,0.28)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.68, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

function hashSeed(id: string): { x: number; y: number; z: number } {
  let h1 = 2166136261;
  let h2 = 2166136261;
  let h3 = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    const c = id.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + 17), 16777619);
    h3 = Math.imul(h3 ^ (c + 53), 16777619);
  }
  const norm = (v: number) => (((v >>> 0) % 1000) / 1000 - 0.5) * 2;
  return { x: norm(h1), y: norm(h2), z: norm(h3) };
}

function pickNeuralNodeHex(node: SimNode, degree: number, darkTheme: boolean): number {
  if (degree >= 3 || (node.centrality ?? 0) >= 0.75) {
    return darkTheme ? 0x8b7cf6 : 0x7c3aed;
  }
  if (node.kind === 'memory') {
    return darkTheme ? 0x71717a : 0x94a3b8;
  }
  return darkTheme ? 0xa1a1aa : 0x64748b;
}

/**
 * GPU-accelerated 3D Neural Graph renderer (Three.js) for Zavorth.
 * Supports normalized spherical layout, glowing star nodes, synaptic edge pulses,
 * spherical orbit, raycaster hover/selection, spotlight dimming, and damped fly-to-node.
 */
export class ThreeConstellationEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: ThreeConstellationCallbacks;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNorm = new THREE.Vector2(-1000, -1000);
  private readonly selectionRing: THREE.Mesh;

  private starTexture: THREE.CanvasTexture;
  private nodePoints: THREE.Points | null = null;
  private lineSegments: THREE.LineSegments | null = null;
  private pulsePoints: THREE.Points | null = null;
  private pulseEdges: PulseEdge3D[] = [];
  private nodePositions3D = new Map<string, THREE.Vector3>();
  private currentNodes: readonly SimNode[] = [];
  private currentAdjacency = new Map<string, Set<string>>();
  private currentVisibleIds: ReadonlySet<string> | null = null;
  private currentFocusId: string | null = null;
  private hoveredNodeId: string | null = null;

  private orbit = { radius: 360, theta: 0.72, phi: 1.18 };
  private targetOrbit = { radius: 360, theta: 0.72, phi: 1.18 };
  private currentLookAt = new THREE.Vector3(0, 0, 0);
  private targetLookAt = new THREE.Vector3(0, 0, 0);
  private isOrbiting = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerPos = { x: 0, y: 0 };
  private rafId = 0;
  private disposed = false;

  private constructor(
    container: HTMLElement,
    renderer: THREE.WebGLRenderer,
    callbacks: ThreeConstellationCallbacks,
  ) {
    this.container = container;
    this.renderer = renderer;
    this.callbacks = callbacks;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x121214);
    this.scene.fog = new THREE.FogExp2(0x121214, 0.0012);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 1, 3000);
    this.raycaster.params.Points.threshold = 12;
    this.starTexture = createStarTexture(true);

    const ringGeo = new THREE.RingGeometry(11, 14, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x8b7cf6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.bindEvents();
    this.startLoop();
  }

  public static create(
    container: HTMLElement,
    callbacks: ThreeConstellationCallbacks = {},
  ): ThreeConstellationEngine | null {
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      return new ThreeConstellationEngine(container, renderer, callbacks);
    } catch (err) {
      rendererLogger.warn('[ThreeConstellationEngine] WebGL initialization unavailable:', err);
      return null;
    }
  }

  public setData(input: Constellation3DInput): void {
    if (this.disposed) return;
    this.currentNodes = input.nodes;
    this.currentAdjacency = input.adjacency;
    this.currentVisibleIds = input.visibleIds;
    this.currentFocusId = input.focusId;

    const dark = input.palette.darkTheme;
    const bgHex = dark ? 0x121214 : 0xf8fafc;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, dark ? 0.0011 : 0.00075);

    this.starTexture.dispose();
    this.starTexture = createStarTexture(dark);

    if (this.nodePoints) {
      this.scene.remove(this.nodePoints);
      this.nodePoints.geometry.dispose();
    }
    if (this.lineSegments) {
      this.scene.remove(this.lineSegments);
      this.lineSegments.geometry.dispose();
    }
    if (this.pulsePoints) {
      this.scene.remove(this.pulsePoints);
      this.pulsePoints.geometry.dispose();
    }

    // Normalize 2D force coordinates into a balanced 3D spherical cluster (~135 radius)
    let maxExtent = 1;
    for (const node of input.nodes) {
      maxExtent = Math.max(maxExtent, Math.abs(node.x || 0), Math.abs(node.y || 0));
    }
    const xyScale = 125 / maxExtent;

    const positions = new Float32Array(input.nodes.length * 3);
    const colors = new Float32Array(input.nodes.length * 3);
    this.nodePositions3D.clear();

    const focusNeighbors = input.focusId ? input.adjacency.get(input.focusId) : null;

    input.nodes.forEach((node, idx) => {
      const seed = hashSeed(node.id);
      const degree = input.adjacency.get(node.id)?.size ?? 0;
      const x = (node.x ? node.x * xyScale : seed.x * 120) + seed.x * 16;
      const y = (node.y ? -node.y * xyScale : seed.y * 120) + seed.y * 16;
      const z = seed.z * 115 + (node.kind === 'skill' ? 24 : -24);
      this.nodePositions3D.set(node.id, new THREE.Vector3(x, y, z));

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      const baseColor = new THREE.Color(pickNeuralNodeHex(node, degree, dark));
      const visible = !input.visibleIds || input.visibleIds.has(node.id);
      let factor = visible ? 1.0 : 0.12;
      if (visible && input.focusId) {
        const isConnected = node.id === input.focusId || Boolean(focusNeighbors?.has(node.id));
        factor = isConnected ? 1.2 : 0.24;
      }

      colors[idx * 3] = Math.min(1, baseColor.r * factor);
      colors[idx * 3 + 1] = Math.min(1, baseColor.g * factor);
      colors[idx * 3 + 2] = Math.min(1, baseColor.b * factor);
    });

    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    nodeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const nodeMat = new THREE.PointsMaterial({
      size: dark ? 22 : 24,
      map: this.starTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    this.nodePoints = new THREE.Points(nodeGeo, nodeMat);
    this.scene.add(this.nodePoints);

    const linePositions = new Float32Array(input.links.length * 6);
    const lineColors = new Float32Array(input.links.length * 6);
    const activeColor = new THREE.Color(dark ? 0xa599ff : 0x7c3aed);
    const baseLineColor = new THREE.Color(dark ? 0x6366f1 : 0x64748b);
    this.pulseEdges = [];

    let ptr = 0;
    for (let i = 0; i < input.links.length; i += 1) {
      const link = input.links[i]!;
      const sourceId = typeof link.source === 'string' ? link.source : link.source.id;
      const targetId = typeof link.target === 'string' ? link.target : link.target.id;
      const sPos = this.nodePositions3D.get(sourceId);
      const tPos = this.nodePositions3D.get(targetId);
      if (!sPos || !tPos) continue;

      linePositions[ptr] = sPos.x;
      linePositions[ptr + 1] = sPos.y;
      linePositions[ptr + 2] = sPos.z;
      linePositions[ptr + 3] = tPos.x;
      linePositions[ptr + 4] = tPos.y;
      linePositions[ptr + 5] = tPos.z;

      const bothVisible =
        !input.visibleIds ||
        (input.visibleIds.has(sourceId) && input.visibleIds.has(targetId));
      const isFocused =
        Boolean(input.focusId) &&
        (sourceId === input.focusId || targetId === input.focusId);

      if (bothVisible && this.pulseEdges.length < 36) {
        this.pulseEdges.push({
          start: sPos,
          end: tPos,
          phaseOffset: (i * 0.217) % 1,
        });
      }

      const c = isFocused ? activeColor : baseLineColor;
      const intensity = !bothVisible ? 0.04 : isFocused ? 0.95 : dark ? 0.36 : 0.45;

      for (let k = 0; k < 2; k += 1) {
        const offset = ptr + k * 3;
        lineColors[offset] = c.r * intensity;
        lineColors[offset + 1] = c.g * intensity;
        lineColors[offset + 2] = c.b * intensity;
      }
      ptr += 6;
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: dark ? 0.78 : 0.62,
      blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    this.lineSegments = new THREE.LineSegments(lineGeo, lineMat);
    this.scene.add(this.lineSegments);

    // Synaptic pulse particles gliding along 3D edges
    if (this.pulseEdges.length > 0) {
      const pulsePos = new Float32Array(this.pulseEdges.length * 3);
      const pulseGeo = new THREE.BufferGeometry();
      pulseGeo.setAttribute('position', new THREE.BufferAttribute(pulsePos, 3));
      const pulseMat = new THREE.PointsMaterial({
        size: dark ? 10 : 9,
        map: this.starTexture,
        color: dark ? 0xc4b5fd : 0x7c3aed,
        transparent: true,
        opacity: 0.9,
        blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
      });
      this.pulsePoints = new THREE.Points(pulseGeo, pulseMat);
      this.scene.add(this.pulsePoints);
    } else {
      this.pulsePoints = null;
    }
  }

  public flyToNode(nodeId: string): void {
    const pos = this.nodePositions3D.get(nodeId);
    if (!pos) return;
    this.targetLookAt.copy(pos);
    this.targetOrbit.radius = Math.min(this.targetOrbit.radius, 240);
  }

  public resetCamera(): void {
    this.targetLookAt.set(0, 0, 0);
    this.targetOrbit = { radius: 360, theta: 0.72, phi: 1.18 };
  }

  public resize(width: number, height: number): void {
    if (this.disposed || width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== 0) cancelAnimationFrame(this.rafId);
    this.unbindEvents();
    this.nodePoints?.geometry.dispose();
    this.lineSegments?.geometry.dispose();
    this.pulsePoints?.geometry.dispose();
    this.starTexture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private readonly handlePointerDown = (e: PointerEvent) => {
    this.isOrbiting = true;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastPointerPos = { x: e.clientX, y: e.clientY };
  };

  private readonly handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNorm.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNorm.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

    if (this.isOrbiting) {
      const dx = e.clientX - this.lastPointerPos.x;
      const dy = e.clientY - this.lastPointerPos.y;
      this.targetOrbit.theta -= dx * 0.0055;
      this.targetOrbit.phi = Math.max(0.12, Math.min(Math.PI - 0.12, this.targetOrbit.phi - dy * 0.0055));
      this.lastPointerPos = { x: e.clientX, y: e.clientY };
    }
  };

  private readonly handlePointerUp = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    this.isOrbiting = false;
    if (moved < 5 && this.hoveredNodeId) {
      this.callbacks.onSelectNode?.(this.hoveredNodeId);
    }
  };

  private readonly handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.targetOrbit.radius = Math.max(110, Math.min(900, this.targetOrbit.radius + e.deltaY * 0.45));
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('wheel', this.handleWheel);
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;

      this.orbit.radius += (this.targetOrbit.radius - this.orbit.radius) * 0.09;
      this.orbit.theta += (this.targetOrbit.theta - this.orbit.theta) * 0.09;
      this.orbit.phi += (this.targetOrbit.phi - this.orbit.phi) * 0.09;

      if (!this.isOrbiting && !this.hoveredNodeId) {
        this.targetOrbit.theta += 0.0011;
      }

      this.currentLookAt.lerp(this.targetLookAt, 0.08);
      const sinPhi = Math.sin(this.orbit.phi);
      this.camera.position.set(
        this.currentLookAt.x + this.orbit.radius * sinPhi * Math.sin(this.orbit.theta),
        this.currentLookAt.y + this.orbit.radius * Math.cos(this.orbit.phi),
        this.currentLookAt.z + this.orbit.radius * sinPhi * Math.cos(this.orbit.theta),
      );
      this.camera.lookAt(this.currentLookAt);

      if (this.pulsePoints && this.pulseEdges.length > 0) {
        const attr = this.pulsePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        const baseT = now * 0.00042;
        for (let i = 0; i < this.pulseEdges.length; i += 1) {
          const edge = this.pulseEdges[i]!;
          const t = (baseT + edge.phaseOffset) % 1;
          attr.setXYZ(
            i,
            edge.start.x + (edge.end.x - edge.start.x) * t,
            edge.start.y + (edge.end.y - edge.start.y) * t,
            edge.start.z + (edge.end.z - edge.start.z) * t,
          );
        }
        attr.needsUpdate = true;
      }

      if (this.nodePoints) {
        this.raycaster.setFromCamera(this.pointerNorm, this.camera);
        const hits = this.raycaster.intersectObject(this.nodePoints);
        const validHit = hits.find((h) => {
          if (h.index == null) return false;
          const n = this.currentNodes[h.index];
          return Boolean(n && (!this.currentVisibleIds || this.currentVisibleIds.has(n.id)));
        });

        if (validHit && validHit.index != null) {
          const node = this.currentNodes[validHit.index]!;
          this.hoveredNodeId = node.id;
          this.renderer.domElement.style.cursor = 'pointer';
          const worldPos = this.nodePositions3D.get(node.id);
          if (worldPos) {
            const projected = worldPos.clone().project(this.camera);
            const width = this.container.clientWidth || 1;
            const height = this.container.clientHeight || 1;
            const screenX = (projected.x * 0.5 + 0.5) * width;
            const screenY = (-projected.y * 0.5 + 0.5) * height;
            this.callbacks.onHover?.({
              node,
              screenX,
              screenY,
              degree: this.currentAdjacency.get(node.id)?.size ?? 0,
            });
          }
        } else {
          this.hoveredNodeId = null;
          this.renderer.domElement.style.cursor = this.isOrbiting ? 'grabbing' : 'grab';
          this.callbacks.onHover?.(null);
        }
      }

      const ringId = this.hoveredNodeId ?? this.currentFocusId;
      const ringPos = ringId ? this.nodePositions3D.get(ringId) : null;
      if (ringPos) {
        this.selectionRing.visible = true;
        this.selectionRing.position.copy(ringPos);
        this.selectionRing.scale.setScalar(1 + Math.sin(now * 0.005) * 0.14);
        this.selectionRing.lookAt(this.camera.position);
      } else {
        this.selectionRing.visible = false;
      }

      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
