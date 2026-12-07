import {
  computeKineticTilt,
  computeOrganicControlPoint,
  easeOutCubic,
  easeOutQuart,
  evaluateQuadraticBezier,
} from '../domain/SwarmBezierPhysics';
import { classifyElementRole } from '../domain/SwarmSemanticClassifier';
import type {
  SwarmAgentDescriptor,
  SwarmMotionConfig,
  SwarmRect,
  SwarmTaskCategory,
} from '../domain/SwarmMotionTypes';

interface InternalAgentState extends SwarmAgentDescriptor {
  busy: boolean;
  status: string;
  x: number;
  y: number;
  el: HTMLDivElement | null;
  actionEl: HTMLSpanElement | null;
}

export interface SwarmTask {
  readonly category: SwarmTaskCategory;
  readonly actionLabel: string;
  readonly execute: (agent: SwarmAgentDescriptor, engine: SwarmOverlayEngine) => Promise<void>;
}

/**
 * Real, event-driven multi-agent cursor overlay engine.
 * Driven strictly by real DOM mutations, tool executions, and workflow triggers.
 */
export class SwarmOverlayEngine {
  private readonly viewport: HTMLElement;
  private readonly agents: InternalAgentState[];
  private readonly queue: SwarmTask[] = [];
  private readonly rafIds = new Set<number>();
  private readonly observedElements = new WeakSet<Element>();
  private readonly onProgress?: SwarmMotionConfig['onProgress'];

  private overlay: HTMLDivElement | null = null;
  private mutationObserver: MutationObserver | null = null;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private parkTimer: ReturnType<typeof setTimeout> | null = null;
  private speedMultiplier: number;
  private reducedMotion: boolean;
  private totalTasks = 0;
  private doneTasks = 0;
  private destroyed = false;

  constructor(viewport: HTMLElement, config: SwarmMotionConfig) {
    this.viewport = viewport;
    this.speedMultiplier = config.speedMultiplier ?? 1;
    this.reducedMotion =
      config.reducedMotion ??
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.onProgress = config.onProgress;

    this.agents = config.agents.map((a, idx) => ({
      ...a,
      busy: false,
      status: 'idle',
      x: 64 + idx * 96,
      y: 36,
      el: null,
      actionEl: null,
    }));

    this.initOverlay();
    this.startDispatcherLoop();
  }

  public get isDestroyed(): boolean {
    return this.destroyed;
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  private initOverlay(): void {
    const existing = this.viewport.querySelector('.zv-swarm-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.className = 'zv-swarm-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    this.viewport.appendChild(overlay);
    this.overlay = overlay;

    for (const agent of this.agents) {
      const el = document.createElement('div');
      el.className = 'zv-swarm-cursor';
      el.style.opacity = '0';
      el.style.transform = `translate3d(${agent.x}px, ${agent.y}px, 0)`;

      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('class', 'zv-swarm-cursor-svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', agent.color);
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute(
        'd',
        'M4 2.5L20 11.8L12.6 13.7L16.3 20.8L13.5 22.2L9.8 15.1L4.8 19.3V2.5Z',
      );
      path.setAttribute('stroke', '#09090b');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);

      const pill = document.createElement('div');
      pill.className = 'zv-swarm-cursor-pill';
      pill.style.background = agent.color;
      const nameSpan = document.createElement('span');
      nameSpan.textContent = agent.name;
      const actionSpan = document.createElement('span');
      actionSpan.className = 'zv-swarm-cursor-action';
      actionSpan.textContent = agent.role;
      pill.append(nameSpan, actionSpan);

      el.append(svg, pill);
      overlay.appendChild(el);
      agent.el = el;
      agent.actionEl = actionSpan;
    }
  }

  public getRelativeRect(el: Element): SwarmRect {
    const vRect = this.viewport.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    return {
      left: eRect.left - vRect.left + this.viewport.scrollLeft,
      top: eRect.top - vRect.top + this.viewport.scrollTop,
      width: Math.max(eRect.width, 16),
      height: Math.max(eRect.height, 16),
    };
  }

  public enqueue(task: SwarmTask): void {
    if (this.destroyed) return;
    this.queue.push(task);
    this.totalTasks += 1;
    this.emitProgress();
  }

  private findAgentState(id: string): InternalAgentState | undefined {
    return this.agents.find((a) => a.id === id);
  }

  public flyCursor(
    agentDescriptor: SwarmAgentDescriptor,
    targetX: number,
    targetY: number,
    durationMs = 300,
  ): Promise<void> {
    const agent = this.findAgentState(agentDescriptor.id);
    if (this.destroyed || !agent || !agent.el) return Promise.resolve();

    if (this.reducedMotion) {
      agent.x = targetX;
      agent.y = targetY;
      agent.el.style.opacity = '1';
      agent.el.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`;
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const start = { x: agent.x, y: agent.y };
      const end = { x: targetX, y: targetY };
      const control = computeOrganicControlPoint(start, end);
      const startTime = performance.now();
      const duration = Math.max(120, durationMs * this.speedMultiplier);
      agent.el!.style.opacity = '1';

      const step = (now: number) => {
        if (this.destroyed || !agent.el) {
          resolve();
          return;
        }
        const rawT = Math.min(1, (now - startTime) / duration);
        const eased = easeOutQuart(rawT);
        const point = evaluateQuadraticBezier(start, control, end, eased);
        const tilt = computeKineticTilt(point.x - agent.x);
        agent.x = point.x;
        agent.y = point.y;
        agent.el.style.transform = `translate3d(${point.x}px, ${point.y}px, 0) rotate(${tilt.toFixed(2)}deg)`;

        if (rawT < 1) {
          const id = requestAnimationFrame(step);
          this.rafIds.add(id);
        } else {
          agent.el.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) rotate(0deg)`;
          resolve();
        }
      };

      const id = requestAnimationFrame(step);
      this.rafIds.add(id);
    });
  }

  public spawnRipple(x: number, y: number, color: string): void {
    if (this.destroyed || !this.overlay || this.reducedMotion) return;
    const ripple = document.createElement('div');
    ripple.className = 'zv-swarm-ripple';
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    ripple.style.borderColor = color;
    this.overlay.appendChild(ripple);
    setTimeout(() => ripple.remove(), 460);
  }

  /** Figma-style Drag-to-Draw Bounding Box + Smart Alignment Guides for real rendered DOM nodes. */
  public async animateDragToDraw(
    agentDescriptor: SwarmAgentDescriptor,
    targetEl: HTMLElement,
    label: string,
  ): Promise<void> {
    const agent = this.findAgentState(agentDescriptor.id);
    if (!agent || !agent.el || !this.overlay || this.destroyed) return;

    if (this.reducedMotion) {
      targetEl.classList.remove('zv-swarm-wireframe');
      targetEl.classList.add('zv-swarm-live');
      return;
    }

    targetEl.classList.add('zv-swarm-wireframe');
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    if (this.destroyed) return;

    const rect = this.getRelativeRect(targetEl);
    await this.flyCursor(agent, rect.left, rect.top, 240);
    if (this.destroyed || !this.overlay) return;

    agent.el.classList.add('is-pressed');
    this.spawnRipple(rect.left, rect.top, agent.color);

    const guideH = document.createElement('div');
    guideH.className = 'zv-swarm-guide-h';
    guideH.style.top = `${rect.top}px`;
    guideH.style.borderColor = agent.color;

    const guideV = document.createElement('div');
    guideV.className = 'zv-swarm-guide-v';
    guideV.style.left = `${rect.left}px`;
    guideV.style.borderColor = agent.color;

    const computedRadius = getComputedStyle(targetEl).borderRadius;
    const box = document.createElement('div');
    box.className = 'zv-swarm-bbox';
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = '4px';
    box.style.height = '4px';
    box.style.borderRadius = computedRadius && computedRadius !== '0px' ? computedRadius : '8px';
    box.style.borderColor = agent.color;
    box.style.color = agent.color;
    box.style.backgroundColor = `${agent.color}14`;

    for (const pos of ['tl', 'tr', 'bl', 'br']) {
      const corner = document.createElement('div');
      corner.className = `zv-swarm-bbox-corner ${pos}`;
      box.appendChild(corner);
    }

    const dimEl = document.createElement('div');
    dimEl.className = 'zv-swarm-bbox-dim';
    dimEl.style.background = agent.color;
    dimEl.textContent = `${label} · 0×0`;
    box.appendChild(dimEl);

    this.overlay.append(guideH, guideV, box);

    const dragDuration = Math.max(200, 320 * this.speedMultiplier);
    const t0 = performance.now();

    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        if (this.destroyed || !agent.el) {
          resolve();
          return;
        }
        const raw = Math.min(1, (now - t0) / dragDuration);
        const ease = easeOutCubic(raw);
        const curW = Math.max(8, rect.width * ease);
        const curH = Math.max(8, rect.height * ease);

        box.style.width = `${curW}px`;
        box.style.height = `${curH}px`;
        dimEl.textContent = `${label} · ${Math.round(curW)}×${Math.round(curH)}`;

        agent.x = rect.left + curW;
        agent.y = rect.top + curH;
        agent.el.style.transform = `translate3d(${agent.x}px, ${agent.y}px, 0)`;

        if (raw < 1) {
          const id = requestAnimationFrame(tick);
          this.rafIds.add(id);
        } else {
          resolve();
        }
      };
      const id = requestAnimationFrame(tick);
      this.rafIds.add(id);
    });

    if (this.destroyed) return;
    agent.el.classList.remove('is-pressed');
    targetEl.classList.remove('zv-swarm-wireframe');
    targetEl.classList.add('zv-swarm-live');

    box.style.opacity = '0';
    guideH.style.opacity = '0';
    guideV.style.opacity = '0';
    setTimeout(() => {
      box.remove();
      guideH.remove();
      guideV.remove();
    }, 280);
  }

  /**
   * Smooth typographic sweep reveal for headings & prose: glides the specialist cursor
   * across the text width with a progressive clip-path reveal instead of a generic box.
   */
  public async animateTextSweep(
    agentDescriptor: SwarmAgentDescriptor,
    targetEl: HTMLElement,
    label: string,
  ): Promise<void> {
    const agent = this.findAgentState(agentDescriptor.id);
    if (!agent || !agent.el || !this.overlay || this.destroyed) return;

    if (this.reducedMotion) {
      targetEl.style.clipPath = '';
      targetEl.classList.remove('zv-swarm-wireframe');
      targetEl.classList.add('zv-swarm-live');
      return;
    }

    const rect = this.getRelativeRect(targetEl);
    targetEl.style.clipPath = 'inset(0 100% 0 0)';
    targetEl.style.opacity = '1';

    await this.flyCursor(agent, rect.left, rect.top + rect.height * 0.5, 220);
    if (this.destroyed || !this.overlay) return;

    const caretBar = document.createElement('div');
    caretBar.style.position = 'absolute';
    caretBar.style.left = `${rect.left}px`;
    caretBar.style.top = `${rect.top}px`;
    caretBar.style.width = '2px';
    caretBar.style.height = `${Math.max(16, Math.min(rect.height, 44))}px`;
    caretBar.style.backgroundColor = agent.color;
    caretBar.style.borderRadius = '2px';
    caretBar.style.boxShadow = `0 0 10px ${agent.color}`;
    caretBar.style.zIndex = '80';
    this.overlay.appendChild(caretBar);

    const sweepDur = Math.max(240, 380 * this.speedMultiplier);
    const t0 = performance.now();

    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        if (this.destroyed || !agent.el) {
          resolve();
          return;
        }
        const raw = Math.min(1, (now - t0) / sweepDur);
        const ease = easeOutCubic(raw);
        const rightInset = Math.max(0, (1 - ease) * 100);
        targetEl.style.clipPath = `inset(0 ${rightInset.toFixed(1)}% 0 0)`;

        const curX = rect.left + rect.width * ease;
        const curY = rect.top + rect.height * 0.5;
        caretBar.style.left = `${curX}px`;
        agent.x = curX;
        agent.y = curY;
        agent.el.style.transform = `translate3d(${curX}px, ${curY}px, 0)`;

        if (raw < 1) {
          const id = requestAnimationFrame(tick);
          this.rafIds.add(id);
        } else {
          resolve();
        }
      };
      const id = requestAnimationFrame(tick);
      this.rafIds.add(id);
    });

    if (this.destroyed) return;
    targetEl.style.clipPath = '';
    targetEl.classList.add('zv-swarm-live');
    caretBar.remove();
    if (agent.actionEl) agent.actionEl.textContent = label;
  }

  /**
   * Agnostically discovers atomic visual targets (individual cards, headings, paragraphs,
   * buttons, SVGs) by drilling past transparent grid/flex layout wrappers.
   */
  public static discoverAtomicVisualTargets(root: HTMLElement, maxTargets = 16): HTMLElement[] {
    const results: HTMLElement[] = [];

    const getStyle = (el: HTMLElement): CSSStyleDeclaration =>
      (el.ownerDocument?.defaultView ?? window).getComputedStyle(el);

    const hasOwnVisualSurface = (el: HTMLElement): boolean => {
      const style = getStyle(el);
      const bg = style.backgroundColor;
      const hasBg = Boolean(bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent');
      const hasBorder =
        parseFloat(style.borderTopWidth) > 0 ||
        parseFloat(style.borderBottomWidth) > 0 ||
        parseFloat(style.borderLeftWidth) > 0;
      return hasBg || hasBorder;
    };

    const walk = (node: HTMLElement, depth: number): void => {
      if (results.length >= maxTargets || depth > 6) return;
      if (
        node.classList.contains('zv-swarm-overlay') ||
        node.tagName === 'SCRIPT' ||
        node.tagName === 'STYLE'
      ) {
        return;
      }

      const tag = node.tagName.toUpperCase();
      // Cross-realm safe element check (works across iframe document boundaries)
      const childEls = Array.from(node.children).filter(
        (c): c is HTMLElement => c.nodeType === 1 && !c.classList.contains('zv-swarm-overlay'),
      );

      if (tag === 'BODY') {
        for (const child of childEls) {
          walk(child, depth + 1);
        }
        return;
      }

      const rect = node.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 12) return;

      // Atomic text / button / media / header leaves
      if (['H1', 'H2', 'H3', 'H4', 'P', 'BUTTON', 'SVG', 'TABLE', 'HEADER', 'NAV'].includes(tag)) {
        results.push(node);
        return;
      }

      // If this container is a multi-child grid/flex wrapper without its own card surface, drill into children!
      const style = getStyle(node);
      const isLayoutGroup =
        (style.display === 'grid' || style.display === 'flex' || tag === 'MAIN' || tag === 'SECTION' || tag === 'ARTICLE') &&
        childEls.length > 0;

      if (isLayoutGroup && (!hasOwnVisualSurface(node) || depth <= 2)) {
        for (const child of childEls) {
          walk(child, depth + 1);
        }
        return;
      }

      // Otherwise treat as an individual visual card/component
      if (hasOwnVisualSurface(node) || childEls.length === 0) {
        results.push(node);
      } else {
        for (const child of childEls) {
          walk(child, depth + 1);
        }
      }
    };

    walk(root, 0);
    return results;
  }

  /** Live SVG Bezier cable dragging between two real port/node elements in a workflow graph. */
  public async dragSvgCable(
    agentDescriptor: SwarmAgentDescriptor,
    boardEl: HTMLElement,
    svgEl: SVGSVGElement,
    fromEl: HTMLElement,
    toEl: HTMLElement,
    color: string,
  ): Promise<void> {
    const agent = this.findAgentState(agentDescriptor.id);
    if (!agent || !agent.el || this.destroyed) return;

    const bRect = boardEl.getBoundingClientRect();
    const rA = fromEl.getBoundingClientRect();
    const rB = toEl.getBoundingClientRect();
    if (rA.width === 0 || rB.width === 0) return;

    const ax = rA.right - bRect.left;
    const ay = rA.top - bRect.top + rA.height / 2;
    const bx = rB.left - bRect.left;
    const by = rB.top - bRect.top + rB.height / 2;

    const vRect = this.viewport.getBoundingClientRect();
    const curStartX = rA.right - vRect.left + this.viewport.scrollLeft;
    const curStartY = rA.top - vRect.top + this.viewport.scrollTop + rA.height / 2;
    const curEndX = rB.left - vRect.left + this.viewport.scrollLeft;
    const curEndY = rB.top - vRect.top + this.viewport.scrollTop + rB.height / 2;

    await this.flyCursor(agent, curStartX, curStartY, 220);
    if (this.destroyed) return;

    agent.el.classList.add('is-pressed');
    this.spawnRipple(curStartX, curStartY, color);

    const ns = 'http://www.w3.org/2000/svg';
    const basePath = document.createElementNS(ns, 'path');
    basePath.setAttribute('fill', 'none');
    basePath.setAttribute('stroke', color);
    basePath.setAttribute('stroke-width', '2');
    basePath.setAttribute('stroke-opacity', '0.42');
    svgEl.appendChild(basePath);

    const dur = this.reducedMotion ? 0 : Math.max(220, 340 * this.speedMultiplier);
    const t0 = performance.now();

    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        if (this.destroyed || !agent.el) {
          resolve();
          return;
        }
        const raw = dur === 0 ? 1 : Math.min(1, (now - t0) / dur);
        const ease = easeOutCubic(raw);
        const cx = ax + (bx - ax) * ease;
        const cy = ay + (by - ay) * ease;
        const midX = (ax + cx) / 2;
        basePath.setAttribute('d', `M ${ax} ${ay} C ${midX} ${ay}, ${midX} ${cy}, ${cx} ${cy}`);

        agent.x = curStartX + (curEndX - curStartX) * ease;
        agent.y = curStartY + (curEndY - curStartY) * ease;
        agent.el.style.transform = `translate3d(${agent.x}px, ${agent.y}px, 0)`;

        if (raw < 1) {
          const id = requestAnimationFrame(tick);
          this.rafIds.add(id);
        } else {
          resolve();
        }
      };
      const id = requestAnimationFrame(tick);
      this.rafIds.add(id);
    });

    if (this.destroyed) return;
    agent.el.classList.remove('is-pressed');
    this.spawnRipple(curEndX, curEndY, color);

    const pulsePath = document.createElementNS(ns, 'path');
    pulsePath.setAttribute('d', basePath.getAttribute('d') ?? '');
    pulsePath.setAttribute('fill', 'none');
    pulsePath.setAttribute('stroke', color);
    pulsePath.setAttribute('stroke-width', '2');
    pulsePath.setAttribute('class', 'zv-dag-edge-active');
    svgEl.appendChild(pulsePath);
  }

  /** Attaches a real MutationObserver to animate newly streamed DOM nodes without fake timers. */
  public attachMutationObserver(targetRoot: HTMLElement): () => void {
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
    }
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          const el = node as HTMLElement;
          if (
            el.classList.contains('zv-swarm-overlay') ||
            el.closest('.zv-swarm-overlay') ||
            this.observedElements.has(el)
          ) {
            return;
          }
          const rect = el.getBoundingClientRect();
          if (rect.width < 20 || rect.height < 12) return;
          this.observedElements.add(el);
          const category = classifyElementRole(el.tagName);
          const label = el.dataset.swarmLabel || el.tagName.toLowerCase();
          this.enqueue({
            category,
            actionLabel: label,
            execute: (agent, engine) => engine.animateDragToDraw(agent, el, label),
          });
        });
      }
    });

    observer.observe(targetRoot, { childList: true, subtree: true });
    this.mutationObserver = observer;
    return () => {
      observer.disconnect();
      if (this.mutationObserver === observer) {
        this.mutationObserver = null;
      }
    };
  }

  private startDispatcherLoop(): void {
    this.loopTimer = setInterval(() => {
      if (this.destroyed) return;
      if (this.queue.length === 0) {
        if (
          !this.agents.some((a) => a.busy) &&
          this.doneTasks > 0 &&
          this.doneTasks === this.totalTasks
        ) {
          this.scheduleParkCursors();
        }
        return;
      }

      for (let i = 0; i < this.queue.length; i += 1) {
        const task = this.queue[i];
        if (!task) continue;
        const agent =
          this.agents.find((a) => !a.busy && a.categories.includes(task.category)) ??
          this.agents.find((a) => !a.busy);
        if (agent) {
          this.queue.splice(i, 1);
          i -= 1;
          void this.runTask(agent, task);
        }
      }
    }, 32);
  }

  private async runTask(agent: InternalAgentState, task: SwarmTask): Promise<void> {
    agent.busy = true;
    agent.status = task.actionLabel;
    if (agent.actionEl) agent.actionEl.textContent = task.actionLabel;

    try {
      await task.execute(agent, this);
    } catch (err) {
      console.error('[SwarmOverlayEngine] Task failed:', err);
    }

    if (this.destroyed) return;
    this.doneTasks += 1;
    agent.busy = false;
    agent.status = 'ready';
    if (agent.actionEl) agent.actionEl.textContent = agent.role;
    this.emitProgress();
  }

  private scheduleParkCursors(): void {
    if (this.parkTimer) clearTimeout(this.parkTimer);
    this.parkTimer = setTimeout(() => {
      if (this.destroyed || this.queue.length > 0 || this.agents.some((a) => a.busy)) return;
      for (const agent of this.agents) {
        if (agent.el) agent.el.style.opacity = '0';
      }
    }, 900);
  }

  private emitProgress(): void {
    const percent = this.totalTasks ? Math.round((this.doneTasks / this.totalTasks) * 100) : 0;
    this.onProgress?.({
      queued: this.queue.length,
      done: this.doneTasks,
      total: this.totalTasks,
      percent,
    });
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.loopTimer) clearInterval(this.loopTimer);
    if (this.parkTimer) clearTimeout(this.parkTimer);
    if (this.mutationObserver) this.mutationObserver.disconnect();
    this.rafIds.forEach((id) => cancelAnimationFrame(id));
    this.rafIds.clear();
    this.overlay?.remove();
    this.overlay = null;
  }
}
