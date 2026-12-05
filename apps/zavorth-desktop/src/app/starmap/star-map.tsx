import { type Simulation } from 'd3-force';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZAVORTH_MODE_ATTRIBUTE, useTranslator } from '@zavorth/ui';
import { IconFocus2, IconMinus, IconPlus, IconSearch, IconX } from '@tabler/icons-react';
import type { StarmapGraph, StarmapNode } from '@/core/starmap/StarmapContracts';
import { computePalette } from './color';
import { RING_OUTER, TILT, ZOOM_MAX, ZOOM_MIN } from './constants';
import { clamp, distToSegmentSq, fitScale, fitViewport, nodeRadius } from './geometry';
import { NodeContextMenu, type NodeMenuTarget } from './node-context-menu';
import { NodeInspector } from './node-inspector';
import { drawScene } from './render';
import { ShareControls } from './share-controls';
import { buildSimulation } from './simulation';
import { buildTimeAxis, computeRecency } from './time-axis';
import { Timeline, type RevealSignal } from './timeline';
import { createDoubleTapDetector, isSmartZoomWheel } from './trackpad-gestures';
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
    mode: 'none' | 'pan';
    moved: boolean;
    sx: number;
    sy: number;
    vp: Viewport;
  }>({ id: null, mode: 'none', moved: false, sx: 0, sy: 0, vp: { k: 1, x: 0, y: 0 } });

  const [selectedId, setSelectedId] = useState<null | string>(null);
  const [menuTarget, setMenuTarget] = useState<NodeMenuTarget | null>(null);
  const [size, setSize] = useState({ h: 0, w: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [reveal, setReveal] = useState(1);
  const [playing, setPlaying] = useState(false);

  const revealListenersRef = useRef(new Set<(value: number) => void>());
  const revealValueRef = useRef(1);
  const revealStore = useMemo<RevealSignal>(
    () => ({
      get: () => revealValueRef.current,
      subscribe: (listener) => {
        revealListenersRef.current.add(listener);
        return () => revealListenersRef.current.delete(listener);
      },
    }),
    [],
  );

  const updateReveal = useCallback((next: number) => {
    const clamped = clamp(next, 0, 1);
    revealValueRef.current = clamped;
    setReveal(clamped);
    for (const listener of revealListenersRef.current) {
      listener(clamped);
    }
    invalidateRef.current();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const next = revealValueRef.current + dt * 0.18;
      if (next >= 1) {
        updateReveal(1);
        setPlaying(false);
        return;
      }
      updateReveal(next);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing, updateReveal]);

  const timeAxis = useMemo(() => buildTimeAxis(graph), [graph]);
  const recency = useMemo(() => computeRecency(graph.nodes), [graph.nodes]);
  const recencyRef = useRef(recency.rec);
  useEffect(() => {
    recencyRef.current = recency.rec;
  }, [recency.rec]);

  const activeGraph = useMemo<StarmapGraph>(() => {
    if (reveal >= 0.995) return graph;
    const visibleIds = new Set<string>();
    const nodes = graph.nodes.filter((n) => {
      const r = recency.rec.get(n.id) ?? 0;
      const ok = r <= reveal;
      if (ok) visibleIds.add(n.id);
      return ok;
    });
    const edges = graph.edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
    return { ...graph, nodes, edges };
  }, [graph, recency.rec, reveal]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    invalidateRef.current();
  }, [selectedId]);

  const invalidate = useCallback(() => invalidateRef.current(), []);

  const memById = useMemo(() => {
    const m = new Map<string, MemoryCard>();
    graph.memory.forEach((card, i) => m.set(`memory:${card.source}:${i}`, card));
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
        const curReveal = revealValueRef.current;
        const visibleNodes =
          curReveal >= 0.995
            ? nodesRef.current
            : nodesRef.current.filter((n) => (recencyRef.current.get(n.id) ?? 0) <= curReveal);
        const visibleSet = curReveal >= 0.995 ? null : new Set(visibleNodes.map((n) => n.id));
        const visibleLinks = visibleSet
          ? linksRef.current.filter((l) => {
              const s = typeof l.source === 'string' ? l.source : l.source.id;
              const t = typeof l.target === 'string' ? l.target : l.target.id;
              return visibleSet.has(s) && visibleSet.has(t);
            })
          : linksRef.current;

        const { animating } = drawScene({
          adjacency: adjacencyRef.current,
          byId: byIdRef.current,
          ctx,
          dpr: dprRef.current,
          fades: fadeRef.current,
          focusId: selectedIdRef.current ?? hoverRef.current,
          hoverId: hoverRef.current,
          hoverLink: hoveredLinkRef.current,
          hoverRing: null,
          links: visibleLinks,
          memById: memByIdRef.current,
          nodes: visibleNodes,
          palette,
          reveal: curReveal,
          rings: ringsRef.current,
          selectedRing: null,
          size: sizeRef.current,
          snapMotion: false,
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
    invalidate();
  }, [invalidate, size]);

  const pickNode = (cssX: number, cssY: number): null | SimNode => {
    const vp = viewportRef.current;
    const nodeK = fitScale(sizeRef.current.w, sizeRef.current.h, ringsRef.current);
    let best: null | SimNode = null;
    let bestD = Infinity;

    for (const n of nodesRef.current) {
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
    const nodeId = pickNode(x, y)?.id ?? null;
    dragRef.current = {
      id: nodeId,
      mode: 'pan',
      moved: false,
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
    if (drag.mode === 'pan') {
      viewportRef.current = { ...drag.vp, x: drag.vp.x + dx, y: drag.vp.y + dy };
      invalidate();
    }
  };

  const endDrag = () => {
    const drag = dragRef.current;
    if (drag.mode === 'pan' && !drag.moved) {
      if (doubleTapRef.current()) {
        resetView();
        dragRef.current = { id: null, mode: 'none', moved: false, sx: 0, sy: 0, vp: viewportRef.current };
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
    dragRef.current = { id: null, mode: 'none', moved: false, sx: 0, sy: 0, vp: viewportRef.current };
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
      <canvas
        className="block touch-none select-none text-zv-primary cursor-grab active:cursor-grabbing"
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

      {/* Obsidian-Style Clean Top-Left Search */}
      <div className="pointer-events-auto absolute top-3 left-3 z-20 flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-xl border border-zv-line bg-zv-canvas/85 px-3 py-1.5 text-xs text-zv-primary shadow-sm backdrop-blur-md focus-within:border-zv-primary/40 transition-colors">
          <IconSearch size={13} className="text-zv-muted" />
          <input
            className="w-36 bg-transparent text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none sm:w-48"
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
      </div>

      {/* Viewport Zoom & Fit Controls + ShareControls */}
      <div className="pointer-events-auto absolute bottom-3 right-3 z-20 flex items-center gap-2">
        <div className="flex items-center rounded-xl border border-zv-line bg-zv-canvas/85 p-0.5 shadow-sm backdrop-blur-md">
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

      {/* Obsidian-Style Clean Note/Link Stats */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-canvas/90 px-3 py-1 text-xs font-medium text-zv-secondary tabular-nums shadow-sm backdrop-blur-md select-none">
        <span>{activeGraph.nodes.length} {t('starmap.nodesStat')}</span>
        <span className="text-zv-muted">·</span>
        <span>{activeGraph.edges.length} {t('starmap.linksStat')}</span>
      </div>

      {graph.nodes.length > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 hidden -translate-x-1/2 md:block">
          <Timeline
            axis={timeAxis}
            onScrub={(next) => {
              setPlaying(false);
              updateReveal(next);
            }}
            onTogglePlay={() => {
              if (!playing && revealValueRef.current >= 0.995) {
                updateReveal(0.06);
              }
              setPlaying((prev) => !prev);
            }}
            playing={playing}
            revealStore={revealStore}
          />
        </div>
      )}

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
