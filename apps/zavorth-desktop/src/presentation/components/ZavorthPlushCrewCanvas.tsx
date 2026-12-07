import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

type PlushShapeKind = 'pentagon' | 'cube' | 'triangle' | 'hero-triangle' | 'pillow' | 'sphere' | 'mini-triangle';

interface PlushCreatureSpec {
  readonly id: string;
  readonly shape: PlushShapeKind;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly colorHex: number;
  readonly rimHex: number;
  readonly eyeTilt: number;
  readonly phase: number;
}

const CREW_SPECS: readonly PlushCreatureSpec[] = [
  { id: 'crew-1', shape: 'pentagon', x: -3.55, y: -0.42, scale: 0.52, colorHex: 0x2b8cf0, rimHex: 0x7cc4ff, eyeTilt: 0.08, phase: 0.0 },
  { id: 'crew-2', shape: 'cube', x: -2.55, y: -0.10, scale: 0.50, colorHex: 0xeb4c3b, rimHex: 0xff9385, eyeTilt: -0.06, phase: 1.1 },
  { id: 'crew-3', shape: 'triangle', x: -1.35, y: 0.02, scale: 0.78, colorHex: 0x7c4dff, rimHex: 0xb99aff, eyeTilt: 0.05, phase: 2.0 },
  { id: 'crew-4', shape: 'hero-triangle', x: 0.0, y: 0.16, scale: 1.08, colorHex: 0x10d484, rimHex: 0x7dffcb, eyeTilt: -0.14, phase: 0.6 },
  { id: 'crew-5', shape: 'pillow', x: 1.45, y: 0.02, scale: 0.76, colorHex: 0xe649a6, rimHex: 0xff9ad6, eyeTilt: 0.10, phase: 1.7 },
  { id: 'crew-6', shape: 'sphere', x: 2.55, y: -0.08, scale: 0.44, colorHex: 0x8cd61e, rimHex: 0xcdf77c, eyeTilt: -0.05, phase: 2.8 },
  { id: 'crew-7', shape: 'mini-triangle', x: 3.45, y: -0.38, scale: 0.52, colorHex: 0x16b89e, rimHex: 0x72f0dc, eyeTilt: 0.07, phase: 1.3 },
];

/** Generates a procedural fuzzy velvet/plush micro-fiber bump texture for Three.js materials. */
function createPlushBumpTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const noise = 110 + (seed % 145);
      data[i] = noise;
      data[i + 1] = noise;
      data[i + 2] = noise;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function buildRoundedPolygonShape(sides: number, radius: number, cornerRadius: number, rotationOffset = 0): THREE.Shape {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = rotationOffset + (i / sides) * Math.PI * 2;
    pts.push(new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
  }
  const shape = new THREE.Shape();
  for (let i = 0; i < sides; i += 1) {
    const prev = pts[(i - 1 + sides) % sides]!;
    const curr = pts[i]!;
    const next = pts[(i + 1) % sides]!;
    const v1 = prev.clone().sub(curr).normalize().multiplyScalar(cornerRadius);
    const v2 = next.clone().sub(curr).normalize().multiplyScalar(cornerRadius);
    const pStart = curr.clone().add(v1);
    const pEnd = curr.clone().add(v2);
    if (i === 0) shape.moveTo(pStart.x, pStart.y);
    else shape.lineTo(pStart.x, pStart.y);
    shape.quadraticCurveTo(curr.x, curr.y, pEnd.x, pEnd.y);
  }
  shape.closePath();
  return shape;
}

function createCreatureGeometry(shape: PlushShapeKind): THREE.BufferGeometry {
  if (shape === 'sphere') {
    return new THREE.SphereGeometry(0.62, 32, 24);
  }
  if (shape === 'cube' || shape === 'pillow') {
    const s = shape === 'pillow' ? 0.56 : 0.48;
    const roundedSquare = buildRoundedPolygonShape(4, s * 1.28, 0.22, Math.PI / 4);
    const geom = new THREE.ExtrudeGeometry(roundedSquare, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 0.16,
      bevelSegments: 8,
      curveSegments: 16,
    });
    geom.center();
    return geom;
  }
  if (shape === 'pentagon') {
    const pent = buildRoundedPolygonShape(5, 0.62, 0.18, Math.PI / 2);
    const geom = new THREE.ExtrudeGeometry(pent, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.20,
      bevelSize: 0.14,
      bevelSegments: 8,
      curveSegments: 16,
    });
    geom.center();
    return geom;
  }
  const triRadius = shape === 'hero-triangle' ? 0.72 : 0.66;
  const triCorner = shape === 'hero-triangle' ? 0.26 : 0.22;
  const tri = buildRoundedPolygonShape(3, triRadius, triCorner, Math.PI / 2);
  const geom = new THREE.ExtrudeGeometry(tri, {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.24,
    bevelSize: 0.18,
    bevelSegments: 10,
    curveSegments: 20,
  });
  geom.center();
  return geom;
}

interface LiveCreatureNode {
  readonly spec: PlushCreatureSpec;
  readonly root: THREE.Group;
  readonly bodyMesh: THREE.Mesh;
  readonly eyeGroup: THREE.Group;
  readonly leftEye: THREE.Mesh;
  readonly rightEye: THREE.Mesh;
  hoverAmount: number;
  spinVelocity: number;
  nextBlinkAt: number;
  blinkProgress: number;
}

export interface ZavorthPlushCrewCanvasProps {
  readonly compact?: boolean | undefined;
}

/**
 * Interactive 3D plush crew stage rendered via Three.js WebGL.
 * Features 7 tactile velvet creatures with global cursor eye-tracking,
 * natural blinking, spring hover bounce, and click spin reactions.
 */
export const ZavorthPlushCrewCanvas: React.FC<ZavorthPlushCrewCanvasProps> = ({
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = compact ? 540 : 660;
    const height = compact ? 136 : 168;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 40);
    camera.position.set(0, 0.18, 7.55);

    const ambient = new THREE.AmbientLight(0xffffff, 1.35);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(2.5, 5.5, 7.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd8f3ff, 1.15);
    rimLight.position.set(-4.5, 2.5, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfff1e6, 0.65);
    fillLight.position.set(0, -3.5, 5.0);
    scene.add(fillLight);

    const bumpTex = createPlushBumpTexture();
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xf9f6ef,
      roughness: 0.35,
      metalness: 0.02,
      emissive: 0x26221c,
      emissiveIntensity: 0.25,
    });
    const eyeGeom = new THREE.CapsuleGeometry(0.058, 0.13, 6, 12);

    const creatures: LiveCreatureNode[] = [];
    const pickables: THREE.Mesh[] = [];
    const geometriesToDispose: THREE.BufferGeometry[] = [eyeGeom];
    const materialsToDispose: THREE.Material[] = [eyeMat];

    for (const spec of CREW_SPECS) {
      const root = new THREE.Group();
      root.position.set(spec.x, spec.y - 0.12, 0);
      root.scale.setScalar(spec.scale * 0.72);

      const geom = createCreatureGeometry(spec.shape);
      geometriesToDispose.push(geom);

      const mat = new THREE.MeshPhysicalMaterial({
        color: spec.colorHex,
        roughness: 0.88,
        metalness: 0.0,
        sheen: 1.0,
        sheenRoughness: 0.72,
        sheenColor: new THREE.Color(spec.rimHex),
        bumpMap: bumpTex,
        bumpScale: 0.045,
      });
      materialsToDispose.push(mat);

      const bodyMesh = new THREE.Mesh(geom, mat);
      bodyMesh.userData.creatureId = spec.id;
      root.add(bodyMesh);
      pickables.push(bodyMesh);

      const eyeGroup = new THREE.Group();
      const zFront = spec.shape === 'sphere' ? 0.59 : 0.44;
      const yEye = spec.shape === 'hero-triangle' || spec.shape === 'triangle' || spec.shape === 'mini-triangle' ? -0.02 : 0.06;
      eyeGroup.position.set(0, yEye, zFront);

      const leftEye = new THREE.Mesh(eyeGeom, eyeMat);
      leftEye.position.set(-0.15, 0, 0);
      leftEye.rotation.z = spec.eyeTilt;

      const rightEye = new THREE.Mesh(eyeGeom, eyeMat);
      rightEye.position.set(0.15, 0, 0);
      rightEye.rotation.z = -spec.eyeTilt * 0.6;

      eyeGroup.add(leftEye, rightEye);
      root.add(eyeGroup);
      scene.add(root);

      creatures.push({
        spec,
        root,
        bodyMesh,
        eyeGroup,
        leftEye,
        rightEye,
        hoverAmount: 0,
        spinVelocity: 0,
        nextBlinkAt: 1.8 + Math.random() * 3.5,
        blinkProgress: 0,
      });
    }

    const pointerNdc = new THREE.Vector2(0, 0);
    const localRayNdc = new THREE.Vector2(99, 99);
    const raycaster = new THREE.Raycaster();
    let hoveredId: string | null = null;

    const onGlobalPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      pointerNdc.x = Math.max(-1, Math.min(1, (e.clientX - cx) / (window.innerWidth * 0.45)));
      pointerNdc.y = Math.max(-1, Math.min(1, -(e.clientY - cy) / (window.innerHeight * 0.45)));

      const inX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const inY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      if (inX >= -1 && inX <= 1 && inY >= -1 && inY <= 1) {
        localRayNdc.set(inX, inY);
        raycaster.setFromCamera(localRayNdc, camera);
        const hits = raycaster.intersectObjects(pickables, false);
        hoveredId = (hits[0]?.object.userData.creatureId as string | undefined) ?? null;
        renderer.domElement.style.cursor = hoveredId ? 'pointer' : 'default';
      } else {
        hoveredId = null;
        renderer.domElement.style.cursor = 'default';
      }
    };

    const onClick = () => {
      if (!hoveredId) return;
      const hit = creatures.find((c) => c.spec.id === hoveredId);
      if (hit) hit.spinVelocity = 0.26;
    };

    window.addEventListener('pointermove', onGlobalPointerMove, { passive: true });
    renderer.domElement.addEventListener('click', onClick);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const startMs = performance.now();
    let lastMs = startMs;

    const animate = (nowMs: number) => {
      const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
      lastMs = nowMs;
      const elapsed = (nowMs - startMs) / 1000;

      for (let idx = 0; idx < creatures.length; idx += 1) {
        const node = creatures[idx]!;
        const { spec } = node;
        const enterDelay = Math.abs(idx - 3) * 0.025;
        const enterT = reducedMotion ? 1 : Math.max(0, Math.min(1, (elapsed - enterDelay) / 0.24));
        const easeOutBack = 0.72 + 0.28 * (1 + 1.8 * Math.pow(enterT - 1, 3) + 0.8 * Math.pow(enterT - 1, 2));

        const isHovered = hoveredId === spec.id;
        node.hoverAmount += ((isHovered ? 1 : 0) - node.hoverAmount) * Math.min(1, dt * 11);

        const breatheY = reducedMotion ? 0 : Math.sin(elapsed * 2.1 + spec.phase) * 0.04;
        const hoverLift = node.hoverAmount * 0.22;
        const scalePop = spec.scale * 1.12 * Math.max(0.001, easeOutBack) * (1 + node.hoverAmount * 0.09);

        node.root.position.y = spec.y - 0.18 + breatheY + hoverLift - (1 - enterT) * 0.14;
        node.root.scale.set(
          scalePop * (1 - node.hoverAmount * 0.03),
          scalePop * (1 + node.hoverAmount * 0.05),
          scalePop,
        );

        const targetYaw = pointerNdc.x * 0.36;
        const targetPitch = -pointerNdc.y * 0.24;
        node.root.rotation.y += (targetYaw - node.root.rotation.y) * Math.min(1, dt * 8);
        node.root.rotation.x += (targetPitch - node.root.rotation.x) * Math.min(1, dt * 8);
        node.root.rotation.z =
          (reducedMotion ? 0 : Math.sin(elapsed * 1.4 + spec.phase) * 0.04) +
          node.hoverAmount * 0.08 * Math.sin(elapsed * 9);

        if (node.spinVelocity > 0.002) {
          node.root.rotation.y += node.spinVelocity;
          node.spinVelocity *= 0.91;
        }

        // Natural eye blink
        if (!reducedMotion && elapsed >= node.nextBlinkAt) {
          node.blinkProgress = 1;
          node.nextBlinkAt = elapsed + 2.4 + Math.random() * 3.6;
        }
        if (node.blinkProgress > 0) {
          node.blinkProgress = Math.max(0, node.blinkProgress - dt * 6.5);
          const squash = 1 - Math.sin(node.blinkProgress * Math.PI) * 0.88;
          node.leftEye.scale.y = Math.max(0.12, squash);
          node.rightEye.scale.y = Math.max(0.12, squash);
        } else {
          node.leftEye.scale.y = 1;
          node.rightEye.scale.y = 1;
        }

        node.eyeGroup.position.x = pointerNdc.x * 0.075;
        node.eyeGroup.position.y =
          (spec.shape.includes('triangle') ? -0.02 : 0.06) + pointerNdc.y * 0.05;
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onGlobalPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      bumpTex.dispose();
      renderer.dispose();
    };
  }, [compact]);

  return (
    <div
      ref={containerRef}
      data-testid="zavorth-plush-crew-stage"
      className={compact ? 'w-[500px] max-w-full h-[126px] select-none' : 'w-[640px] max-w-full h-[162px] select-none'}
      aria-hidden="true"
    />
  );
};
