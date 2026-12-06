import * as THREE from 'three';
import { getCategoryStyle } from './color';
import type { Palette, SimLink, SimNode } from './types';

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

function createStarTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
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

/**
 * GPU-accelerated 3D Constellation WebGL renderer (Three.js) for Zavorth Starmap.
 * Supports spherical orbit, idle rotation, raycaster hover/selection, spotlight dimming, and fly-to-node.
 */
export class ThreeConstellationEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: ThreeConstellationCallbacks;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNorm = new THREE.Vector2(-1000, -1000);
  private readonly starTexture: THREE.CanvasTexture;
  private readonly selectionRing: THREE.Mesh;

  private nodePoints: THREE.Points | null = null;
  private lineSegments: THREE.LineSegments | null = null;
  private nodePositions3D = new Map<string, THREE.Vector3>();
  private currentNodes: readonly SimNode[] = [];
  private currentAdjacency = new Map<string, Set<string>>();
  private currentVisibleIds: ReadonlySet<string> | null = null;
  private currentFocusId: string | null = null;
  private hoveredNodeId: string | null = null;

  private orbit = { radius: 460, theta: 0.8, phi: 1.15 };
  private targetOrbit = { radius: 460, theta: 0.8, phi: 1.15 };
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
    this.scene.fog = new THREE.FogExp2(0x121214, 0.0011);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 1, 3000);
    this.raycaster.params.Points.threshold = 9;
    this.starTexture = createStarTexture();

    const ringGeo = new THREE.RingGeometry(11, 13.5, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa78bfa,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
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
      console.warn('[ThreeConstellationEngine] WebGL initialization unavailable:', err);
      return null;
    }
  }

  public setData(input: Constellation3DInput): void {
    if (this.disposed) return;
    this.currentNodes = input.nodes;
    this.currentAdjacency = input.adjacency;
    this.currentVisibleIds = input.visibleIds;
    this.currentFocusId = input.focusId;

    const bgHex = input.palette.darkTheme ? 0x121214 : 0xf8fafc;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, 0.0011);

    if (this.nodePoints) {
      this.scene.remove(this.nodePoints);
      this.nodePoints.geometry.dispose();
    }
    if (this.lineSegments) {
      this.scene.remove(this.lineSegments);
      this.lineSegments.geometry.dispose();
    }

    const positions = new Float32Array(input.nodes.length * 3);
    const colors = new Float32Array(input.nodes.length * 3);
    this.nodePositions3D.clear();

    const focusNeighbors = input.focusId ? input.adjacency.get(input.focusId) : null;

    input.nodes.forEach((node, idx) => {
      const seed = hashSeed(node.id);
      const x = (node.x || seed.x * 160) * 1.15;
      const y = (node.y || seed.y * 140) * 1.15;
      const z = seed.z * 180 + (node.kind === 'skill' ? 35 : -35);
      this.nodePositions3D.set(node.id, new THREE.Vector3(x, y, z));

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      const style = getCategoryStyle(node.category, node.kind);
      const baseColor = new THREE.Color(
        `rgb(${style.color.r}, ${style.color.g}, ${style.color.b})`,
      );
      const visible = !input.visibleIds || input.visibleIds.has(node.id);
      let factor = visible ? 1.0 : 0.08;
      if (visible && input.focusId) {
        const isConnected = node.id === input.focusId || Boolean(focusNeighbors?.has(node.id));
        factor = isConnected ? 1.25 : 0.18;
      }

      colors[idx * 3] = baseColor.r * factor;
      colors[idx * 3 + 1] = baseColor.g * factor;
      colors[idx * 3 + 2] = baseColor.b * factor;
    });

    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    nodeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const nodeMat = new THREE.PointsMaterial({
      size: input.palette.darkTheme ? 14 : 18,
      map: this.starTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: input.palette.darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    this.nodePoints = new THREE.Points(nodeGeo, nodeMat);
    this.scene.add(this.nodePoints);

    const linePositions = new Float32Array(input.links.length * 6);
    const lineColors = new Float32Array(input.links.length * 6);
    const activeColor = new THREE.Color(0x8b7cf6);
    const baseLineColor = new THREE.Color(input.palette.darkTheme ? 0x52525b : 0x94a3b8);

    let ptr = 0;
    for (const link of input.links) {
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

      const c = isFocused ? activeColor : baseLineColor;
      const intensity = !bothVisible ? 0.02 : isFocused ? 0.9 : 0.25;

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
      opacity: 0.72,
      blending: input.palette.darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    this.lineSegments = new THREE.LineSegments(lineGeo, lineMat);
    this.scene.add(this.lineSegments);
  }

  public flyToNode(nodeId: string): void {
    const pos = this.nodePositions3D.get(nodeId);
    if (!pos) return;
    this.targetLookAt.copy(pos);
    this.targetOrbit.radius = Math.min(this.targetOrbit.radius, 280);
  }

  public resetCamera(): void {
    this.targetLookAt.set(0, 0, 0);
    this.targetOrbit = { radius: 460, theta: 0.8, phi: 1.15 };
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
    this.targetOrbit.radius = Math.max(110, Math.min(950, this.targetOrbit.radius + e.deltaY * 0.45));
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
    const tick = () => {
      if (this.disposed) return;

      this.orbit.radius += (this.targetOrbit.radius - this.orbit.radius) * 0.09;
      this.orbit.theta += (this.targetOrbit.theta - this.orbit.theta) * 0.09;
      this.orbit.phi += (this.targetOrbit.phi - this.orbit.phi) * 0.09;

      if (!this.isOrbiting && !this.hoveredNodeId) {
        this.targetOrbit.theta += 0.0007;
      }

      this.currentLookAt.lerp(this.targetLookAt, 0.08);
      const sinPhi = Math.sin(this.orbit.phi);
      this.camera.position.set(
        this.currentLookAt.x + this.orbit.radius * sinPhi * Math.sin(this.orbit.theta),
        this.currentLookAt.y + this.orbit.radius * Math.cos(this.orbit.phi),
        this.currentLookAt.z + this.orbit.radius * sinPhi * Math.cos(this.orbit.theta),
      );
      this.camera.lookAt(this.currentLookAt);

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
