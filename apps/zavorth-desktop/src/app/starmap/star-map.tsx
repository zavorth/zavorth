import { forceLink, forceManyBody, type Simulation } from 'd3-force';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZAVORTH_MODE_ATTRIBUTE, useTranslator } from '@zavorth/ui';
import {
  IconAdjustmentsHorizontal,
  IconFocus2,
  IconHistory,
  IconMinus,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRotateClockwise,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import type { StarmapGraph, StarmapNode } from '@/core/starmap/StarmapContracts';
import { computePalette } from './color';
import { RING_OUTER, TILT, ZOOM_MAX, ZOOM_MIN } from './constants';
import { clamp, distToSegmentSq, fitScale, fitViewport, nodeRadius } from './geometry';
import { NodeContextMenu, type NodeMenuTarget } from './node-context-menu';
import { NodeInspector } from './node-inspector';
import { shouldIgnorePlaybackHotkey } from './playback-hotkey';
import { drawScene } from './render';
import { ShareControls } from './share-controls';
import { buildSimulation } from './simulation';
import { createDoubleTapDetector, isSmartZoomWheel } from './trackpad-gestures';
import { WebGlStarMapRenderer } from './webgl-renderer';
import {
  ThreeConstellationEngine,
  type Constellation3DHoverInfo,
} from './three-constellation';
import type { FadeBuckets, MemoryCard, Palette, Ring, SimLink, SimNode, Viewport } from './types';

export function StarMap({
  graph,
  imported = false,
  onImport,
  onResetMap,
}: {
  readonly graph: StarmapGraph;
  readonly imported?: boolean;
  readonly onImport?: (next: StarmapGraph) => void;
  readonly onResetMap?: () => void;
}) {
  const t = useTranslator();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglRendererRef = useRef<WebGlStarMapRenderer | null>(null);
  const threeContainerRef = useRef<HTMLDivElement | null>(null);
  const threeEngineRef = useRef<ThreeConstellationEngine | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const simRef = useRef<null | Simulation<SimNode, SimLink>>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);
  const byIdRef = useRef(new Map<string, SimNode>());
  const adjacencyRef = useRef(new Map<string, Set<string>>());
  const memByIdRef = useRef(new Map<string, MemoryCard>());
  const ringsRef = useRef<Ring[]>([]);

  const fadeRef = useRef<FadeBuckets>({
    appear: new Map(),
    labels: new Map(),
    links: new Map(),
    nodes: new Map(),
    rings: new Map(),
  });

  const doubleTapRef = useRef(createDoubleTapDetector());
  const paletteRef = useRef<null | Palette>(null);
  const themeDirtyRef = useRef(true);
  const invalidateRef = useRef<() => void>(() => {});
  const viewportRef = useRef<Viewport>({ k: 1, x: 0, y: 0 });
  const hoverRef = useRef<null | string>(null);
  const hoveredLinkRef = useRef<null | string>(null);
  const selectedIdRef = useRef<null | string>(null);
  const sizeRef = useRef({ h: 0, w: 0 });
  const dprRef = useRef(1);
  const dirtyRef = useRef(true);

  const dragRef = useRef<{
    id: null | string;
    mode: 'none' | 'node' | 'pan';
    moved: boolean;
    node: null | SimNode;
    sx: number;
    sy: number;
    vp: Viewport;
  }>({ id: null, mode: 'none', moved: false, node: null, sx: 0, sy: 0, vp: { k: 1, x: 0, y: 0 } });

  const [selectedId, setSelectedId] = useState<null | string>(null);
  const [menuTarget, setMenuTarget] = useState<NodeMenuTarget | null>(null);
  const [size, setSize] = useState({ h: 0, w: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'memory' | 'skill'>('all');
  const [hideOrphans, setHideOrphans] = useState(false);
  const [depthFilter, setDepthFilter] = useState<'all' | 1 | 2>('all');
  const [showTimeline, setShowTimeline] = useState(false);
  const [reveal, setReveal] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showForces, setShowForces] = useState(false);
  const [repulsion, setRepulsion] = useState(460);
  const [linkDistance, setLinkDistance] = useState(150);
  const [alwaysShowLabels, setAlwaysShowLabels] = useState(false);
  const [webglEnabled, setWebglEnabled] = useState(() => graph.nodes.length >= 400);
  const [is3DConstellation, setIs3DConstellation] = useState(false);
  const [hover3DInfo, setHover3DInfo] = useState<Constellation3DHoverInfo | null>(null);

  const visibleIdsRef = useRef<ReadonlySet<string> | null>(null);
  const revealRef = useRef(1);
  const alwaysShowLabelsRef = useRef(false);
  const webglEnabledRef = useRef(graph.nodes.length >= 400);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    invalidateRef.current();
  }, [selectedId]);

  const invalidate = useCallback(() => invalidateRef.current(), []);

  const memById = useMemo(() => {
    const m = new Map<string, MemoryCard>();
    graph.memory.forEach((card, i) => {
      m.set(`memory:${card.source}:${i}`, card);
      if (card.fingerprint) {
        m.set(`memory:${card.source}:${i}:${card.fingerprint}`, card);
      }
    });
    return m;
  }, [graph.memory]);

  useEffect(() => {
    memByIdRef.current = memById;
  }, [memById]);

  const adjacency = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const n of graph.nodes) {
      m.set(n.id, new Set());
    }
    for (const e of graph.edges) {
      m.get(e.source)?.add(e.target);
      m.get(e.target)?.add(e.source);
    }
    return m;
  }, [graph.edges, graph.nodes]);

  useEffect(() => {
    adjacencyRef.current = adjacency;
  }, [adjacency]);

  const visibleIds = useMemo<ReadonlySet<string> | null>(() => {
    const useDepth = depthFilter !== 'all' && selectedId !== null;
    if (kindFilter === 'all' && !hideOrphans && !useDepth) {
      return null;
    }

    let hopSet: Set<string> | null = null;
    if (useDepth && selectedId) {
      hopSet = new Set<string>([selectedId]);
      let frontier = [selectedId];
      for (let hop = 0; hop < depthFilter; hop += 1) {
        const nextFrontier: string[] = [];
        for (const curr of frontier) {
          const neighbors = adjacency.get(curr);
          if (!neighbors) continue;
          for (const nbr of neighbors) {
            if (!hopSet.has(nbr)) {
              hopSet.add(nbr);
              nextFrontier.push(nbr);
            }
          }
        }
        frontier = nextFrontier;
      }
    }

    const allowed = new Set<string>();
    for (const n of graph.nodes) {
      if (n.id === selectedId) {
        allowed.add(n.id);
        continue;
      }
      if (hopSet && !hopSet.has(n.id)) continue;
      if (kindFilter !== 'all' && n.kind !== kindFilter) continue;
      if (hideOrphans && (adjacency.get(n.id)?.size ?? 0) === 0) continue;
      allowed.add(n.id);
    }
    return allowed;
  }, [adjacency, depthFilter, graph.nodes, hideOrphans, kindFilter, selectedId]);

  useEffect(() => {
    visibleIdsRef.current = visibleIds;
    invalidateRef.current();
  }, [visibleIds]);

  useEffect(() => {
    revealRef.current = reveal;
    invalidateRef.current();
  }, [reveal]);

  useEffect(() => {
    alwaysShowLabelsRef.current = alwaysShowLabels;
    invalidateRef.current();
  }, [alwaysShowLabels]);

  useEffect(() => {
    webglEnabledRef.current = webglEnabled;
    if (!webglEnabled && webglRendererRef.current) {
      webglRendererRef.current.dispose();
      webglRendererRef.current = null;
    }
    invalidateRef.current();
  }, [webglEnabled]);

  useEffect(() => {
    if (graph.nodes.length >= 400) {
      setWebglEnabled(true);
    }
  }, [graph.nodes.length]);

  useEffect(() => {
    if (!is3DConstellation || !threeContainerRef.current) {
      if (threeEngineRef.current) {
        threeEngineRef.current.dispose();
        threeEngineRef.current = null;
      }
      setHover3DInfo(null);
      return;
    }

    const engine = ThreeConstellationEngine.create(threeContainerRef.current, {
      onHover: (info) => setHover3DInfo(info),
      onSelectNode: (nodeId) => setSelectedId(nodeId),
    });
    if (!engine) return;

    threeEngineRef.current = engine;
    const pal = paletteRef.current ?? (canvasRef.current ? computePalette(canvasRef.current) : null);
    if (!pal) return;
    engine.setData({
      adjacency: adjacencyRef.current,
      focusId: selectedIdRef.current,
      links: linksRef.current,
      nodes: nodesRef.current,
      palette: pal,
      visibleIds: visibleIdsRef.current,
    });

    return () => {
      engine.dispose();
      threeEngineRef.current = null;
    };
  }, [is3DConstellation]);

  useEffect(() => {
    if (!is3DConstellation || !threeEngineRef.current) return;
    const pal = paletteRef.current ?? (canvasRef.current ? computePalette(canvasRef.current) : null);
    if (!pal) return;
    threeEngineRef.current.setData({
      adjacency: adjacencyRef.current,
      focusId: selectedId,
      links: linksRef.current,
      nodes: nodesRef.current,
      palette: pal,
      visibleIds: visibleIdsRef.current,
    });
  }, [is3DConstellation, selectedId, graph, searchQuery, kindFilter, hideOrphans, depthFilter]);

  useEffect(() => {
    if (is3DConstellation && threeEngineRef.current && size.w > 0 && size.h > 0) {
      threeEngineRef.current.resize(size.w, size.h);
    }
  }, [is3DConstellation, size.w, size.h]);

  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.force(
      'charge',
      forceManyBody<SimNode>().strength(
        (n) => -repulsion - Math.min(200, ((n as StarmapNode).useCount || 0) * 2),
      ),
    );
    sim.force(
      'link',
      forceLink<SimNode, SimLink>(linksRef.current)
        .id((n) => n.id)
        .distance(linkDistance)
        .strength(0.14),
    );
    sim.alpha(0.35).restart();
    invalidateRef.current();
  }, [linkDistance, repulsion]);

  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setReveal((prev) => {
        const next = Math.min(1, prev + dt * 0.18);
        if (next >= 1) {
          setIsPlaying(false);
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const next = { w: Math.round(rect.width), h: Math.round(rect.height) };
      setSize((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const obs = new MutationObserver(() => {
      themeDirtyRef.current = true;
      invalidate();
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [ZAVORTH_MODE_ATTRIBUTE, 'class'],
    });
    return () => obs.disconnect();
  }, [invalidate]);

  useEffect(() => {
    const built = buildSimulation(graph, () => invalidateRef.current());
    simRef.current = built.sim;
    nodesRef.current = built.nodes;
    linksRef.current = built.links;
    byIdRef.current = built.byId;
    ringsRef.current = built.rings;

    for (const bucket of Object.values(fadeRef.current)) {
      bucket.clear();
    }

    if (sizeRef.current.w > 0 && sizeRef.current.h > 0) {
      viewportRef.current = fitViewport(
        sizeRef.current.w,
        sizeRef.current.h,
        built.rings.at(-1)?.r ?? RING_OUTER,
      );
    }

    invalidateRef.current();

    return () => {
      built.sim.stop();
      simRef.current = null;
    };
  }, [graph]);

  useEffect(() => {
    if (size.w > 0 && size.h > 0 && viewportRef.current.x === 0 && viewportRef.current.y === 0) {
      viewportRef.current = fitViewport(size.w, size.h, ringsRef.current.at(-1)?.r ?? RING_OUTER);
    }
  }, [size]);

  useEffect(() => {
    let raf = 0;
    const ANIM_MS = 1000 / 30;
    let lastAnimTs = 0;
    let force = true;

    const schedule = () => {
      if (!raf && document.visibilityState !== 'hidden') {
        raf = requestAnimationFrame(frame);
      }
    };

    const paint = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      if (themeDirtyRef.current || !paletteRef.current) {
        paletteRef.current = computePalette(canvas);
        themeDirtyRef.current = false;
        dirtyRef.current = true;
      }

      const palette = paletteRef.current;
      if (!palette) return;

      if (dirtyRef.current) {
        let usingWebgl = false;
        if (webglEnabledRef.current && webglCanvasRef.current) {
          if (!webglRendererRef.current) {
            webglRendererRef.current = WebGlStarMapRenderer.create(webglCanvasRef.current);
          }
          if (webglRendererRef.current) {
            webglRendererRef.current.draw({
              adjacency: adjacencyRef.current,
              byId: byIdRef.current,
              dpr: dprRef.current,
              focusId: selectedIdRef.current ?? hoverRef.current,
              hoverLink: hoveredLinkRef.current,
              links: linksRef.current,
              nodes: nodesRef.current,
              palette,
              reveal: revealRef.current,
              size: sizeRef.current,
              visibleIds: visibleIdsRef.current,
              vp: viewportRef.current,
            });
            usingWebgl = true;
          }
        }

        const { animating } = drawScene({
          adjacency: adjacencyRef.current,
          alwaysShowLabels: alwaysShowLabelsRef.current,
          byId: byIdRef.current,
          ctx,
          dpr: dprRef.current,
          fades: fadeRef.current,
          focusId: selectedIdRef.current ?? hoverRef.current,
          hoverId: hoverRef.current,
          hoverLink: hoveredLinkRef.current,
          hoverRing: null,
          links: linksRef.current,
          memById: memByIdRef.current,
          nodes: nodesRef.current,
          palette,
          reveal: revealRef.current,
          rings: ringsRef.current,
          selectedRing: null,
          size: sizeRef.current,
          skipGeometry: usingWebgl,
          snapMotion: false,
          visibleIds: visibleIdsRef.current,
          vp: viewportRef.current,
        });
        dirtyRef.current = animating;
      }
    };

    const frame = (ts: number) => {
      raf = 0;
      if (!force && ts - lastAnimTs < ANIM_MS) {
        schedule();
        return;
      }
      force = false;
      lastAnimTs = ts;
      paint();
      if (dirtyRef.current) {
        schedule();
      }
    };

    invalidateRef.current = () => {
      dirtyRef.current = true;
      force = true;
      schedule();
    };

    schedule();

    return () => {
      cancelAnimationFrame(raf);
      invalidateRef.current = () => {};
    };
  }, []);

  useEffect(() => {
    sizeRef.current = size;
    dprRef.current = Math.min(2, window.devicePixelRatio || 1);
    const canvas = canvasRef.current;
    if (canvas && size.w > 0 && size.h > 0) {
      canvas.width = Math.round(size.w * dprRef.current);
      canvas.height = Math.round(size.h * dprRef.current);
      canvas.style.width = `${size.w}px`;
      canvas.style.height = `${size.h}px`;
    }
    const glCanvas = webglCanvasRef.current;
    if (glCanvas && size.w > 0 && size.h > 0) {
      glCanvas.width = Math.round(size.w * dprRef.current);
      glCanvas.height = Math.round(size.h * dprRef.current);
      glCanvas.style.width = `${size.w}px`;
      glCanvas.style.height = `${size.h}px`;
    }
    invalidate();
  }, [invalidate, size]);

  const pickNode = (cssX: number, cssY: number): null | SimNode => {
    const vp = viewportRef.current;
    const nodeK = fitScale(sizeRef.current.w, sizeRef.current.h, ringsRef.current);
    let best: null | SimNode = null;
    let bestD = Infinity;

    for (const n of nodesRef.current) {
      if (visibleIdsRef.current && !visibleIdsRef.current.has(n.id)) continue;
      if (revealRef.current < 0.999 && n.rec > revealRef.current) continue;
      const r = nodeRadius(n) * nodeK + 6;
      const sx = n.x * vp.k + vp.x;
      const sy = n.y * vp.k * TILT + vp.y;
      const d = (sx - cssX) ** 2 + (sy - cssY) ** 2;
      if (d < r * r && d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  };

  const pickLink = (cssX: number, cssY: number): null | string => {
    const vp = viewportRef.current;
    let best: null | string = null;
    let bestD = 25;

    for (const link of linksRef.current) {
      const s = typeof link.source === 'object' ? link.source : byIdRef.current.get(String(link.source));
      const target = typeof link.target === 'object' ? link.target : byIdRef.current.get(String(link.target));
      if (!s || !target) continue;

      const d = distToSegmentSq(
        cssX,
        cssY,
        s.x * vp.k + vp.x,
        s.y * vp.k * TILT + vp.y,
        target.x * vp.k + vp.x,
        target.y * vp.k * TILT + vp.y,
      );
      if (d < bestD) {
        bestD = d;
        best = s.id < target.id ? `${s.id}\0${target.id}` : `${target.id}\0${s.id}`;
      }
    }
    return best;
  };

  const localXY = (e: React.MouseEvent): { x: number; y: number } => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  };

  const resetView = () => {
    if (is3DConstellation && threeEngineRef.current) {
      threeEngineRef.current.resetCamera();
      setSelectedId(null);
      return;
    }
    viewportRef.current = fitViewport(
      sizeRef.current.w,
      sizeRef.current.h,
      ringsRef.current.at(-1)?.r ?? RING_OUTER,
    );
    invalidate();
    setSelectedId(null);
  };

  const centerOnNode = useCallback(
    (node: StarmapNode) => {
      if (is3DConstellation && threeEngineRef.current) {
        threeEngineRef.current.flyToNode(node.id);
        return;
      }
      const simNode = byIdRef.current.get(node.id);
      if (!simNode) return;

      const w = sizeRef.current.w;
      const h = sizeRef.current.h;
      const targetCenterX = w > 840 ? (w - 384) / 2 : w / 2;
      const targetCenterY = h / 2;

      const vp = viewportRef.current;
      const targetX = targetCenterX - simNode.x * vp.k;
      const targetY = targetCenterY - simNode.y * vp.k;

      const startX = vp.x;
      const startY = vp.y;
      const startTime = performance.now();
      const duration = 320;

      const animate = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const ease = 1 - Math.pow(1 - progress, 3);
        viewportRef.current = {
          ...viewportRef.current,
          x: startX + (targetX - startX) * ease,
          y: startY + (targetY - startY) * ease,
        };
        invalidate();
        if (progress < 1) {
          requestAnimationFrame(animate);
        }
      };
      requestAnimationFrame(animate);
    },
    [invalidate],
  );

  const onMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const { x, y } = localXY(e);
    const hitNode = pickNode(x, y);
    dragRef.current = {
      id: hitNode?.id ?? null,
      mode: hitNode ? 'node' : 'pan',
      moved: false,
      node: hitNode,
      sx: e.clientX,
      sy: e.clientY,
      vp: viewportRef.current,
    };
  };

  const onMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag.mode === 'none') {
      const { x, y } = localXY(e);
      const id = pickNode(x, y)?.id ?? null;
      const linkKey = id == null ? pickLink(x, y) : null;
      if (id !== hoverRef.current || linkKey !== hoveredLinkRef.current) {
        hoverRef.current = id;
        hoveredLinkRef.current = linkKey;
        invalidate();
      }
      return;
    }

    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      drag.moved = true;
    }
    if (drag.mode === 'node' && drag.node && drag.moved) {
      const { x, y } = localXY(e);
      const vp = viewportRef.current;
      drag.node.fx = (x - vp.x) / vp.k;
      drag.node.fy = (y - vp.y) / (vp.k * TILT);
      simRef.current?.alphaTarget(0.24).restart();
      invalidate();
      return;
    }
    if (drag.mode === 'pan') {
      viewportRef.current = { ...drag.vp, x: drag.vp.x + dx, y: drag.vp.y + dy };
      invalidate();
    }
  };

  const endDrag = () => {
    const drag = dragRef.current;
    if (drag.mode === 'node' && drag.node && drag.moved) {
      drag.node.fx = null;
      drag.node.fy = null;
      simRef.current?.alphaTarget(0);
    } else if ((drag.mode === 'pan' || drag.mode === 'node') && !drag.moved) {
      if (doubleTapRef.current()) {
        resetView();
        dragRef.current = { id: null, mode: 'none', moved: false, node: null, sx: 0, sy: 0, vp: viewportRef.current };
        return;
      }

      if (drag.id) {
        const nextId = selectedIdRef.current === drag.id ? null : drag.id;
        setSelectedId(nextId);
        if (nextId) {
          const clickedNode = nodesRef.current.find((n) => n.id === nextId);
          if (clickedNode) centerOnNode(clickedNode);
        }
      } else {
        setSelectedId(null);
      }
      invalidate();
    }
    dragRef.current = { id: null, mode: 'none', moved: false, node: null, sx: 0, sy: 0, vp: viewportRef.current };
  };

  const onMouseLeave = () => {
    hoverRef.current = null;
    hoveredLinkRef.current = null;
    invalidate();
    endDrag();
  };

  const onContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { x, y } = localXY(e);
    const node = pickNode(x, y);
    if (!node) {
      setMenuTarget(null);
      return;
    }
    setSelectedId(node.id);
    setMenuTarget({
      id: node.id,
      kind: node.kind === 'memory' ? 'memory' : 'skill',
      label: node.label,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (isSmartZoomWheel(e)) {
      resetView();
      return;
    }
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const vp = viewportRef.current;
    const k = clamp(vp.k * (e.deltaY > 0 ? 0.9 : 1.1), ZOOM_MIN, ZOOM_MAX);
    viewportRef.current = { k, x: px - ((px - vp.x) / vp.k) * k, y: py - ((py - vp.y) / vp.k) * k };
    invalidate();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedIdRef.current) {
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  /** The play button and Space share one toggle, so they can never disagree
   *  about whether the map is playing. */
  const togglePlayback = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (revealRef.current >= 0.99) {
      setReveal(0);
    }
    // Playback only makes sense with the scrubber visible; Space reveals it
    // rather than animating a map whose position the operator cannot see.
    setShowTimeline(true);
    setIsPlaying(true);
  }, [isPlaying]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (shouldIgnorePlaybackHotkey(event, document.activeElement)) {
        return;
      }
      event.preventDefault();
      togglePlayback();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlayback]);

  const onZoomIn = () => {
    const vp = viewportRef.current;
    const cx = sizeRef.current.w / 2;
    const cy = sizeRef.current.h / 2;
    const k = clamp(vp.k * 1.3, ZOOM_MIN, ZOOM_MAX);
    viewportRef.current = { k, x: cx - ((cx - vp.x) / vp.k) * k, y: cy - ((cy - vp.y) / vp.k) * k };
    invalidate();
  };

  const onZoomOut = () => {
    const vp = viewportRef.current;
    const cx = sizeRef.current.w / 2;
    const cy = sizeRef.current.h / 2;
    const k = clamp(vp.k * 0.77, ZOOM_MIN, ZOOM_MAX);
    viewportRef.current = { k, x: cx - ((cx - vp.x) / vp.k) * k, y: cy - ((cy - vp.y) / vp.k) * k };
    invalidate();
  };

  const onSearchChange = (query: string) => {
    setSearchQuery(query);
    if (!query.trim()) {
      setSelectedId(null);
      invalidate();
      return;
    }
    const q = query.toLowerCase();
    const match = nodesRef.current.find(
      (n) => n.label.toLowerCase().includes(q) || (n.category || '').toLowerCase().includes(q),
    );
    if (match) {
      setSelectedId(match.id);
      centerOnNode(match);
    }
    invalidate();
  };

  const selectedNode = useMemo(() => {
    if (!selectedId) return null;
    return graph.nodes.find((n) => n.id === selectedId) ?? null;
  }, [graph.nodes, selectedId]);

  const connectedNeighbors = useMemo(() => {
    if (!selectedId) return [];
    const neighborIds = adjacency.get(selectedId);
    if (!neighborIds) return [];
    return graph.nodes.filter((n) => neighborIds.has(n.id));
  }, [adjacency, graph.nodes, selectedId]);

  const selectedMemory = useMemo(() => {
    if (!selectedId) return null;
    return memById.get(selectedId) ?? null;
  }, [memById, selectedId]);

  return (
    <div data-testid="starmap-canvas-wrap" className="relative min-h-0 flex-1 overflow-hidden" ref={wrapRef}>
      <div
        ref={threeContainerRef}
        data-testid="starmap-3d-container"
        className={`absolute inset-0 z-10 ${is3DConstellation ? '' : 'hidden'}`}
      />
      {is3DConstellation && hover3DInfo && (
        <div
          data-testid="starmap-3d-tooltip"
          className="pointer-events-none absolute z-30 rounded-lg border border-zv-line bg-zv-overlay/95 px-2.5 py-1.5 shadow-zv-lg backdrop-blur-md"
          style={{
            left: Math.max(8, hover3DInfo.screenX + 14),
            top: Math.max(8, hover3DInfo.screenY - 16),
          }}
        >
          <div className="text-xs font-semibold text-zv-primary">{hover3DInfo.node.label}</div>
          <div className="font-mono text-[10px] text-zv-muted">
            {hover3DInfo.node.category} · {hover3DInfo.degree} connections
          </div>
        </div>
      )}
      <canvas
        className={`pointer-events-none absolute inset-0 block ${webglEnabled && !is3DConstellation ? '' : 'hidden'}`}
        data-testid="starmap-webgl-canvas"
        ref={webglCanvasRef}
      />
      <canvas
        className={`relative z-10 block touch-none select-none text-zv-primary cursor-grab active:cursor-grabbing ${is3DConstellation ? 'hidden' : ''}`}
        onContextMenu={onContextMenu}
        onDoubleClick={resetView}
        onMouseDown={onMouseDown}
        onMouseLeave={onMouseLeave}
        onMouseMove={onMouseMove}
        onMouseUp={endDrag}
        onWheel={onWheel}
        ref={canvasRef}
      />

      <NodeContextMenu
        onClose={() => setMenuTarget(null)}
        onNodeRemoved={() => {
          setMenuTarget(null);
          setSelectedId(null);
        }}
        target={menuTarget}
      />

      {/* Clean Top-Left Search & Quick Filters */}
      <div className="pointer-events-auto absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100%-24px)]">
        <div className="flex items-center gap-2 rounded-xl border border-zv-line bg-zv-canvas/85 px-3 py-1.5 text-xs text-zv-primary shadow-sm backdrop-blur-md focus-within:border-zv-primary/40 transition-colors">
          <IconSearch size={13} className="text-zv-muted" />
          <input
            className="w-32 bg-transparent text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none sm:w-44"
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('common.search')}
            type="text"
            value={searchQuery}
          />
          {searchQuery && (
            <button
              aria-label={t('action.clearSearch')}
              className="cursor-pointer text-zv-muted hover:text-zv-primary"
              onClick={() => onSearchChange('')}
              type="button"
            >
              <IconX size={12} />
            </button>
          )}
        </div>

        {/* Kind Filter Pills */}
        <div className="inline-flex items-center gap-0.5 rounded-xl border border-zv-line bg-zv-canvas/85 p-0.5 text-[11px] shadow-sm backdrop-blur-md">
          {(
            [
              { id: 'all', label: t('starmap.filterAll') },
              { id: 'skill', label: t('starmap.filterSkills') },
              { id: 'memory', label: t('starmap.filterMemories') },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`starmap-kind-${item.id}`}
              onClick={() => setKindFilter(item.id)}
              className={`px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                kindFilter === item.id
                  ? 'bg-zv-hover text-zv-primary'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Hide Orphans Toggle */}
        <button
          type="button"
          data-testid="starmap-hide-orphans"
          onClick={() => setHideOrphans((prev) => !prev)}
          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium shadow-sm backdrop-blur-md transition-colors cursor-pointer ${
            hideOrphans
              ? 'border-zv-primary/40 bg-zv-hover text-zv-primary'
              : 'border-zv-line bg-zv-canvas/85 text-zv-muted hover:text-zv-primary'
          }`}
        >
          {t('starmap.hideOrphans')}
        </button>

        {/* Local Depth Filter (1-hop / 2-hop / Global) when a node is focused */}
        {selectedId && (
          <div className="inline-flex items-center gap-0.5 rounded-xl border border-zv-line bg-zv-canvas/85 p-0.5 text-[11px] shadow-sm backdrop-blur-md">
            {(
              [
                { id: 'all', label: t('starmap.depthGlobal') },
                { id: 1, label: t('starmap.depth1Hop') },
                { id: 2, label: t('starmap.depth2Hop') },
              ] as const
            ).map((item) => (
              <button
                key={String(item.id)}
                type="button"
                data-testid={`starmap-depth-${item.id}`}
                onClick={() => setDepthFilter(item.id)}
                className={`px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                  depthFilter === item.id
                    ? 'bg-zv-hover text-zv-primary'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Viewport Zoom, Forces Popover & Fit Controls + ShareControls */}
      <div className="pointer-events-auto absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2">
        {showForces && (
          <div
            data-testid="starmap-forces-popover"
            className="w-60 rounded-2xl border border-zv-line bg-zv-canvas/95 p-3.5 shadow-lg backdrop-blur-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zv-primary">{t('starmap.forces.title')}</span>
              <button
                type="button"
                onClick={() => setShowForces(false)}
                aria-label={t('action.close')}
                className="cursor-pointer rounded-md p-0.5 text-zv-muted hover:text-zv-primary"
              >
                <IconX size={13} />
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zv-secondary">
                <span>{t('starmap.forces.repulsion')}</span>
                <span className="tabular-nums text-zv-muted">{repulsion}</span>
              </div>
              <input
                type="range"
                data-testid="starmap-repulsion-slider"
                min={150}
                max={850}
                step={10}
                value={repulsion}
                onChange={(e) => setRepulsion(Number(e.target.value))}
                className="h-1 w-full accent-zv-primary cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zv-secondary">
                <span>{t('starmap.forces.linkDistance')}</span>
                <span className="tabular-nums text-zv-muted">{linkDistance}px</span>
              </div>
              <input
                type="range"
                data-testid="starmap-link-distance-slider"
                min={70}
                max={260}
                step={5}
                value={linkDistance}
                onChange={(e) => setLinkDistance(Number(e.target.value))}
                className="h-1 w-full accent-zv-primary cursor-pointer"
              />
            </div>

            <label className="flex items-center justify-between gap-2 pt-1 border-t border-zv-line/60 text-[11px] text-zv-secondary cursor-pointer select-none">
              <span>{t('starmap.forces.alwaysLabels')}</span>
              <input
                type="checkbox"
                data-testid="starmap-always-labels-toggle"
                checked={alwaysShowLabels}
                onChange={(e) => setAlwaysShowLabels(e.target.checked)}
                className="accent-zv-primary cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-2 text-[11px] text-zv-secondary cursor-pointer select-none">
              <span>{t('starmap.forces.webglMode')}</span>
              <input
                type="checkbox"
                data-testid="starmap-webgl-toggle"
                checked={webglEnabled}
                onChange={(e) => setWebglEnabled(e.target.checked)}
                className="accent-zv-primary cursor-pointer"
              />
            </label>
          </div>
        )}

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-zv-line bg-zv-canvas/85 p-0.5 shadow-sm backdrop-blur-md">
            <button
              aria-label={t('starmap.forces.title')}
              data-testid="starmap-forces-toggle"
              className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                showForces
                  ? 'bg-zv-hover text-zv-primary'
                  : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
              }`}
              onClick={() => setShowForces((prev) => !prev)}
              title={t('starmap.forces.title')}
              type="button"
            >
              <IconAdjustmentsHorizontal size={14} />
            </button>
            <div className="my-1 h-3.5 w-px bg-zv-line" />
            <button
              aria-label={t('starmap.zoomIn')}
              className="cursor-pointer rounded-lg p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors"
              onClick={onZoomIn}
              title={t('starmap.zoomIn')}
              type="button"
            >
              <IconPlus size={14} />
            </button>
            <button
              aria-label={t('starmap.zoomOut')}
              className="cursor-pointer rounded-lg p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors"
              onClick={onZoomOut}
              title={t('starmap.zoomOut')}
              type="button"
            >
              <IconMinus size={14} />
            </button>
            <div className="my-1 h-3.5 w-px bg-zv-line" />
            <button
              aria-label={t('starmap.resetView')}
              className="cursor-pointer rounded-lg p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors"
              onClick={resetView}
              title={t('starmap.resetView')}
              type="button"
            >
              <IconFocus2 size={14} />
            </button>
          </div>
          {onImport && onResetMap && (
            <ShareControls
              graph={graph}
              imported={imported}
              onImport={onImport}
              onResetMap={onResetMap}
            />
          )}
        </div>
      </div>

      {/* Clean Note/Link Stats + Timeline Toggle */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-2">
        <div className="flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-canvas/90 px-3 py-1 text-xs font-medium text-zv-secondary tabular-nums shadow-sm backdrop-blur-md select-none">
          <span>
            {visibleIds ? visibleIds.size : graph.nodes.length} {t('starmap.nodesStat')}
          </span>
          <span className="text-zv-muted">·</span>
          <span>{graph.edges.length} {t('starmap.linksStat')}</span>
        </div>

        <div className="inline-flex items-center rounded-full border border-zv-line bg-zv-canvas/90 p-0.5 shadow-sm backdrop-blur-md">
          <button
            type="button"
            data-testid="starmap-mode-2d"
            onClick={() => setIs3DConstellation(false)}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
              !is3DConstellation
                ? 'bg-zv-accent-soft text-zv-accent'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            {t('starmap.mode.2d')}
          </button>
          <button
            type="button"
            data-testid="starmap-mode-3d"
            onClick={() => setIs3DConstellation(true)}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
              is3DConstellation
                ? 'bg-zv-accent-soft text-zv-accent'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            {t('starmap.mode.3d')}
          </button>
        </div>

        <button
          type="button"
          data-testid="starmap-timeline-toggle"
          onClick={() => {
            setShowTimeline((prev) => {
              const next = !prev;
              if (!next) {
                setIsPlaying(false);
                setReveal(1);
              }
              return next;
            });
          }}
          title={t('starmap.timelinePlay')}
          aria-label={t('starmap.timelinePlay')}
          className={`flex items-center justify-center rounded-full border p-1.5 shadow-sm backdrop-blur-md transition-colors cursor-pointer ${
            showTimeline
              ? 'border-zv-primary/40 bg-zv-hover text-zv-primary'
              : 'border-zv-line bg-zv-canvas/90 text-zv-muted hover:text-zv-primary'
          }`}
        >
          <IconHistory size={13} />
        </button>

        {showTimeline && (
          <div
            data-testid="starmap-timeline-bar"
            className="flex items-center gap-2 rounded-full border border-zv-line bg-zv-canvas/92 px-2.5 py-1 shadow-sm backdrop-blur-md"
          >
            <button
              type="button"
              data-testid="starmap-timeline-play"
              onClick={togglePlayback}
              title={isPlaying ? t('starmap.timelinePause') : t('starmap.timelinePlay')}
              aria-label={isPlaying ? t('starmap.timelinePause') : t('starmap.timelinePlay')}
              className="cursor-pointer rounded-full p-1 text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors"
            >
              {isPlaying ? <IconPlayerPause size={12} /> : <IconPlayerPlay size={12} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={reveal}
              onChange={(e) => {
                setIsPlaying(false);
                setReveal(Number(e.target.value));
              }}
              aria-label={t('starmap.timelinePlay')}
              className="h-1 w-28 accent-zv-primary cursor-pointer"
            />
            <span className="text-[10.5px] font-medium tabular-nums text-zv-muted w-8 text-right">
              {Math.round(reveal * 100)}%
            </span>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setReveal(1);
              }}
              title={t('starmap.timelineReset')}
              aria-label={t('starmap.timelineReset')}
              className="cursor-pointer rounded-full p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors"
            >
              <IconRotateClockwise size={11} />
            </button>
          </div>
        )}
      </div>

      <NodeInspector
        memoryCard={selectedMemory}
        neighbors={connectedNeighbors}
        node={selectedNode}
        onCenterNode={centerOnNode}
        onClose={() => setSelectedId(null)}
        onSelectNode={(id) => {
          setSelectedId(id);
          const target = graph.nodes.find((n) => n.id === id);
          if (target) centerOnNode(target);
        }}
      />
    </div>
  );
}
