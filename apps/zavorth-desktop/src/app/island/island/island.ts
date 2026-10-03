// Zavorth Dynamic Island Controller.
// Direct architectural port from Coucou Windows with Aegis Sentinel mascot.

import { AegisOrbBot } from '../../../../../../packages/mascot-engine/src/index.js';
import { clamp, Spring, Tracked } from '../core/anim';
import {
  botGlowColor,
  botGlowOpacity,
  botPosition,
  EXPANDED_CORNER,
  EXPANDED_W,
  islandSize,
  NOTCH_W,
  PANEL_H,
  PANEL_W,
  ROUNDED_CORNER,
  VIEW_LAYOUTS,
  type IslandMode,
  type IslandViewName,
} from '../core/layout';
import { Sound } from '../core/sound';
import { State } from '../core/state';
import { UploadCanvas } from '../upload/canvas';
import { USC, UploadSeq } from '../upload/sequence';
import { h } from '../views/dom';
import { buildHeader, buildViews, type ViewActions, type ViewHost } from '../views/views';
import { IslandStateMachine } from './fsm';
import { createMiniBot, pruneMiniBots, syncMiniBotStates, tickMiniBots } from './minibots';

const BOT_OVERHANG = 40;
const HIT_MARGIN = 14;
const UPLOAD_VIEWS: ReadonlySet<IslandViewName> = new Set(['upload', 'uploading', 'choose']);
const PRE_PROGRESS = USC.T_PROG_START - USC.T_DROP;

const modeOrder = (m: IslandMode): number => (m === 'hidden' ? 0 : m === 'compact' ? 1 : 2);

export class Island {
  readonly fsm = new IslandStateMachine();

  private root: HTMLElement;
  private islandEl!: HTMLElement;
  private clipEl!: HTMLElement;
  private contentEl!: HTMLElement;
  private viewsEl!: HTMLElement;
  private botCanvas!: HTMLCanvasElement;
  private botGlow!: HTMLElement;
  private miniGrid!: HTMLElement;
  private countdown!: HTMLElement;
  private wakeStrip!: HTMLElement;

  private header!: ViewHost;
  private views!: Map<IslandViewName, ViewHost>;
  private uploadCanvas!: UploadCanvas;

  private width = new Tracked(NOTCH_W);
  private height = new Tracked(0);
  private radius = new Tracked(ROUNDED_CORNER);
  private botCx = new Spring(46);
  private botCy = new Spring(16);
  private botSize = new Spring(10);

  private engine!: AegisOrbBot;

  private running = false;
  private lastFrame = 0;
  private dirty = true;
  private canvasPx = 0;

  private wasInIsland = false;
  private pushedRect = { x: -1, y: -1, w: -1, h: -1 };
  private homeCollapseAt: number | null = null;

  private botHovering = false;
  private botHoverTimer: number | null = null;
  private lastLoveTime = 0;
  private botHoverStart = { x: 0, y: 0 };

  private confusedRecovery: number | null = null;
  private prevViewBeforeConfused: IslandViewName = 'overview';
  private lastSyncedView: IslandViewName | null = null;

  private uploadTens = 0;
  private uploadDone = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.build();
    this.wireFsm();
    this.wireInput();

    State.subscribe(() => {
      this.dirty = true;
      this.ensureRunning();
    });
  }

  // ── DOM Construction ────────────────────────────────────────────────────────

  private build(): void {
    const actions: ViewActions = {
      setView: (v) => this.setView(v),
      collapse: () => this.collapse(),
      setFocus: (id) => {
        State.setFocus(id);
        Sound.play('blip');
      },
      openTerminal: () => {
        window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
      },
      openTarget: () => {
        const task = State.focusTask;
        if (!task) return;
        const urls: Record<string, string> = {
          integration_resend: 'https://resend.com/emails',
          integration_vercel: 'https://vercel.com/dashboard',
          integration_github: 'https://github.com',
          integration_stripe: 'https://dashboard.stripe.com/payments',
          integration_notion: 'https://notion.so',
          integration_calcom: 'https://app.cal.com/bookings',
        };
        if (urls[task.id]) {
          window.open(urls[task.id], '_blank');
        } else {
          window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
        }
      },
      openUrl: (url) => {
        if (url) window.open(url, '_blank');
      },
      decide: (d) => {
        const req = State.pendingApproval;
        if (!req) return;
        Sound.play(d === 'deny' ? 'blip' : 'approve');
        window.zavorthDesktop?.island?.sendControl({
          type: 'approval-decision',
          sessionId: req.sessionId,
          requestId: req.requestId,
          serverRequestId: req.serverRequestId,
          choice: d === 'allow' ? 'once' : 'deny',
        });
        State.pendingApproval = null;
        State.isPinned = false;
        this.fsm.pinned = false;
        State.updateTask('session_main', 'working');
        State.setPillBadge('session_main', null);
        this.setView(State.defaultView());
      },
      toggleSound: () => {
        State.settings.soundEnabled = !State.settings.soundEnabled;
        Sound.setEnabled(State.settings.soundEnabled);
        State.notify();
      },
      setVolume: (v) => {
        State.settings.soundVolume = v;
        Sound.setVolume(v);
        State.notify();
      },
      setAutoClose: (s) => {
        State.settings.autoCloseInterval = s;
        this.fsm.homeToPetitDelay = s;
        State.notify();
      },
      openSettingsWindow: () => {
        window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
      },
      blip: () => Sound.play('blip'),
    };

    this.wakeStrip = h('div', { id: 'wake-strip' });
    this.botGlow = h('div', { id: 'bot-glow' });
    this.botCanvas = h('canvas', { id: 'bot-canvas' });
    this.engine = new AegisOrbBot(this.botCanvas);
    this.engine.onDizzy = () => this.handleDizzy();
    this.engine.setSkin('emerald');
    this.miniGrid = h('div', { id: 'mini-grid' });
    this.countdown = h('div', { id: 'countdown' });

    this.header = buildHeader(actions);
    this.views = buildViews(actions, () => this.animateGeometry(false));
    this.viewsEl = h('div', { id: 'views' });
    for (const v of this.views.values()) {
      this.viewsEl.append(v.el);
    }
    this.contentEl = h('div', { id: 'content' }, this.header.el, this.viewsEl);

    this.uploadCanvas = new UploadCanvas({
      ask: () => {
        State.promptContext = State.droppedFile
          ? { kind: 'file', name: State.droppedFile.name, path: State.droppedFile.path }
          : null;
        this.setView('prompt');
      },
      cancel: () => this.setView(State.defaultView()),
    });

    this.clipEl = h('div', { id: 'island-clip' }, this.uploadCanvas.el, this.contentEl);
    this.islandEl = h(
      'div',
      { id: 'island' },
      this.clipEl,
      this.botGlow,
      this.botCanvas,
      this.miniGrid,
      this.countdown,
    );

    this.root.append(this.wakeStrip, this.islandEl);
    this.applyGeometry();
  }

  // ── State Machine Wiring ────────────────────────────────────────────────────

  private wireFsm(): void {
    this.fsm.homeToPetitDelay = State.settings.autoCloseInterval;
    this.fsm.onTransition = (from, to) => {
      switch (to) {
        case 'hidden':
          this.setMode('hidden');
          break;
        case 'petit':
          if (from === 'hidden') Sound.play('peek');
          this.setMode('compact');
          if (!this.wasInIsland) this.fsm.mouseLeft();
          break;
        case 'home':
          this.expand(State.defaultView());
          if (!this.wasInIsland) this.fsm.mouseLeft();
          break;
        case 'coucou':
          this.setMode('compact');
          this.engine.emote('happy');
          break;
      }
      State.notify();
    };
  }

  launch(): void {
    this.fsm.reveal();
  }

  // ── Mode & View Transitions ─────────────────────────────────────────────────

  setMode(mode: IslandMode): void {
    const prev = State.mode;
    if (mode === prev) return;
    State.mode = mode;
    if (mode === 'expanded') Sound.play('open');
    if (prev === 'expanded') {
      Sound.play('close');
      State.isPinned = false;
    }
    if (mode !== 'expanded') {
      UploadSeq.deactivate();
    }
    this.animateGeometry(modeOrder(mode) < modeOrder(prev));
    State.notify();
  }

  private get uploadActive(): boolean {
    return State.mode === 'expanded' && UploadSeq.isActive && UPLOAD_VIEWS.has(State.view);
  }

  private stopSequenceIfLeaving(view: IslandViewName): void {
    if (UploadSeq.isActive && !UPLOAD_VIEWS.has(view)) {
      UploadSeq.deactivate();
    }
  }

  expand(view: IslandViewName): void {
    this.stopSequenceIfLeaving(view);
    State.view = view;
    if (State.mode !== 'expanded') this.setMode('expanded');
    else this.animateGeometry(false);
    State.lastActivity = performance.now();
    this.homeCollapseAt = null;
    State.notify();
  }

  setView(view: IslandViewName): void {
    this.stopSequenceIfLeaving(view);
    if (State.mode !== 'expanded') {
      this.fsm.forceHome();
      State.view = view;
      this.animateGeometry(false);
      State.notify();
      return;
    }
    const grew = VIEW_LAYOUTS[view].height >= VIEW_LAYOUTS[State.view].height;
    State.view = view;
    State.lastActivity = performance.now();
    this.animateGeometry(!grew);
    State.notify();
  }

  collapse(): void {
    State.isPinned = false;
    this.fsm.pinned = false;
    this.fsm.forcePetit();
  }

  alert(view: IslandViewName): void {
    this.fsm.pinned = State.isPinned;
    this.fsm.forceHome();
    this.expand(view);
  }

  reveal(): void {
    this.fsm.reveal();
  }

  dropPin(): void {
    this.fsm.pinned = false;
  }

  // ── File Drag & Drop ────────────────────────────────────────────────────────

  handleNativeDrop(paths: string[]): void {
    if (paths.length === 0) return;
    const path = paths[0];
    this.swallow(path);
  }

  private swallow(path: string): void {
    const name = path.split(/[\\/]/).pop() || 'file';
    State.droppedFile = { name, path };
    State.promptContext = { kind: 'file', name, path };
    State.chatHistory = [];

    UploadSeq.performDrop(State.uploadDuration);
    this.uploadTens = 0;
    this.uploadDone = false;

    this.engine.gulp();
    Sound.play('approve');
    this.engine.emote('happy');

    State.uploadProgress = 0;
    this.setView('uploading');
    this.ensureRunning();

    window.zavorthDesktop?.island?.sendControl({
      type: 'file-drop',
      filePaths: [path],
    });
  }

  private stepSequence(): void {
    const since = UploadSeq.sinceDrop();
    if (since == null) return;
    const dur = State.uploadDuration;
    const p = Math.max(0, Math.min(1, (since - PRE_PROGRESS) / dur));

    const tens = Math.floor(p * 10);
    if (tens > this.uploadTens && tens < 10) {
      this.uploadTens = tens;
      Sound.play('tick');
    }

    if (!this.uploadDone && since >= PRE_PROGRESS + dur) {
      this.uploadDone = true;
      Sound.play('approve');
      this.engine.emote('happy');
    }

    if (since >= PRE_PROGRESS + dur + 1 && State.view === 'uploading') {
      this.setView('choose');
    }
  }

  // ── Geometry Calculations & Springs ─────────────────────────────────────────

  private targetSize(): { w: number; h: number; r: number } {
    const { w, h } = islandSize(State.mode, State.view, State.chatHistory.length);
    const r = State.mode === 'expanded' ? EXPANDED_CORNER : ROUNDED_CORNER;
    return { w, h, r };
  }

  private animateGeometry(shrinking: boolean): void {
    const { w, h, r } = this.targetSize();
    if (shrinking) {
      this.width.curveTowards(w);
      this.height.curveTowards(h);
      this.radius.curveTowards(r);
    } else {
      this.width.springTo(w);
      this.height.springTo(h);
      this.radius.springTo(r);
    }
    this.ensureRunning();
  }

  private applyGeometry(): void {
    const w = this.width.value;
    const hh = this.height.value;
    const r = this.radius.value;
    this.islandEl.style.width = `${w}px`;
    this.islandEl.style.height = `${hh}px`;
    this.islandEl.style.borderRadius = `0 0 ${r}px ${r}px`;
    this.islandEl.style.transform = `translateX(-50%)`;

    this.miniGrid.style.left = `${w - 40 - 14.5}px`;
    this.miniGrid.style.top = `${hh / 2 - 14.5}px`;
    this.uploadCanvas.el.style.left = `${(w - EXPANDED_W) / 2}px`;

    const rect = { x: Math.round((PANEL_W - w) / 2), y: 0, w: Math.round(w), h: Math.round(hh) };
    const p = this.pushedRect;
    if (
      Math.abs(p.x - rect.x) > 0.5 ||
      Math.abs(p.w - rect.w) > 0.5 ||
      Math.abs(p.h - rect.h) > 0.5
    ) {
      this.pushedRect = rect;
      window.zavorthDesktop?.island?.updateRect(rect);
    }
  }

  private islandRect(): { x: number; y: number; w: number; h: number } {
    const w = this.width.value;
    const hh = this.height.value;
    return { x: (PANEL_W - w) / 2, y: 0, w, h: hh };
  }

  // ── Input Handling & Cursor Hit Testing ─────────────────────────────────────

  private wireInput(): void {
    this.wakeStrip.addEventListener('mouseenter', () => {
      Sound.resume();
      if (State.mode === 'hidden') this.fsm.mouseEntered();
    });

    this.islandEl.addEventListener('mousedown', (e) => {
      Sound.resume();
      State.lastActivity = performance.now();
      if (State.mode !== 'expanded') {
        this.fsm.click();
        return;
      }
      if (this.isBotHit(e.clientX, e.clientY)) {
        this.cancelBotHover();
        this.engine.emote('annoyed');
        Sound.play('slap');
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && State.mode === 'expanded' && !State.isPinned) {
        this.collapse();
      }
      State.lastActivity = performance.now();
    });

    window.addEventListener('mousemove', (e) => {
      this.onCursor(e.clientX, e.clientY);
    });

    // Native Drag and Drop events
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
      State.fileDragOver = true;
      UploadSeq.enterZone(State.mouseInIsland.x, State.mouseInIsland.y);
      if (State.mode !== 'expanded') this.alert('upload');
    });

    window.addEventListener('dragleave', () => {
      State.fileDragOver = false;
      UploadSeq.exitZone();
      State.notify();
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      State.fileDragOver = false;
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length > 0) {
        const filePaths = files
          .map((f) => (f as unknown as { path?: string }).path || f.name)
          .filter(Boolean);
        this.handleNativeDrop(filePaths);
      }
    });
  }

  onCursor(x: number, y: number): void {
    State.mouse = { x, y };
    const rect = this.islandRect();
    State.mouseInIsland = { x: x - rect.x, y: y - rect.y };

    if (UploadSeq.isActive && !UploadSeq.dropped) {
      UploadSeq.updateCursor(State.mouseInIsland.x, State.mouseInIsland.y);
    }

    const inIsland =
      x >= rect.x - HIT_MARGIN &&
      x <= rect.x + rect.w + HIT_MARGIN &&
      y >= rect.y - HIT_MARGIN &&
      y <= rect.y + rect.h + HIT_MARGIN;

    if (inIsland && !this.wasInIsland) {
      this.fsm.mouseEntered();
      this.homeCollapseAt = null;
    }
    if (!inIsland && this.wasInIsland) {
      this.fsm.mouseLeft();
      if (this.fsm.state === 'home' && !State.isPinned) {
        this.homeCollapseAt = performance.now() + State.settings.autoCloseInterval * 1000;
      }
    }
    this.wasInIsland = inIsland;

    const overBot =
      State.mode === 'expanded' && State.stateOverride == null && this.isBotHit(x, y);
    if (overBot && !this.botHovering) this.botHoverIn(x, y);
    if (!overBot && this.botHovering) this.cancelBotHover();
    this.botHovering = overBot;
    if (this.botHovering) {
      const d = Math.hypot(x - this.botHoverStart.x, y - this.botHoverStart.y);
      if (d > 40) {
        this.botHoverStart = { x, y };
        this.scheduleLove();
      }
    }

    this.ensureRunning();
  }

  private isBotHit(x: number, y: number): boolean {
    const rect = this.islandRect();
    const cx = rect.x + this.botCx.value;
    const cy = rect.y + this.botCy.value;
    const radius = this.botSize.value / 2;
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius;
  }

  private botHoverIn(x: number, y: number): void {
    if (performance.now() / 1000 - this.lastLoveTime < 6) return;
    this.botHoverStart = { x, y };
    this.engine.blink();
    Sound.play('hover');
    this.scheduleLove();
  }

  private scheduleLove(): void {
    if (this.botHoverTimer != null) window.clearTimeout(this.botHoverTimer);
    this.botHoverTimer = window.setTimeout(() => {
      this.botHoverTimer = null;
      if (!this.botHovering || State.stateOverride != null) return;
      if (performance.now() / 1000 - this.lastLoveTime < 6) return;
      this.lastLoveTime = performance.now() / 1000;
      this.engine.emote('love');
      Sound.play('love');
    }, 1900);
  }

  private cancelBotHover(): void {
    if (this.botHoverTimer != null) window.clearTimeout(this.botHoverTimer);
    this.botHoverTimer = null;
  }

  private handleDizzy(): void {
    this.prevViewBeforeConfused = State.view;
    State.stateOverride = 'dizzy';
    this.engine.setState('error');
    Sound.play('dizzy');
    this.alert('confused');
    if (this.confusedRecovery != null) window.clearTimeout(this.confusedRecovery);
    this.confusedRecovery = window.setTimeout(() => {
      this.confusedRecovery = null;
      State.stateOverride = null;
      this.engine.setState(State.effectiveState);
      if (State.view === 'confused') {
        const fallback = State.defaultView();
        this.setView(
          this.prevViewBeforeConfused === 'confused' ? fallback : this.prevViewBeforeConfused,
        );
      }
      this.engine.emote('happy');
    }, 3300);
  }

  // ── Frame Loop ──────────────────────────────────────────────────────────────

  ensureRunning(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    requestAnimationFrame(this.frame);
  }

  private frame = (nowMs: number): void => {
    const dt = Math.min(0.05, (nowMs - this.lastFrame) / 1000);
    this.lastFrame = nowMs;

    this.width.step(dt, nowMs);
    this.height.step(dt, nowMs);
    this.radius.step(dt, nowMs);
    this.applyGeometry();

    if (this.dirty) {
      this.dirty = false;
      this.syncDom();
    }

    this.updateBotTargets();
    this.botCx.step(dt);
    this.botCy.step(dt);
    this.botSize.step(dt);

    this.drawBot(dt);

    const uploadActive = this.uploadActive;
    if (uploadActive) this.uploadCanvas.draw(UploadSeq.frame(), nowMs / 1000);
    this.uploadCanvas.el.classList.toggle('on', uploadActive);
    this.viewsEl.classList.toggle('hidden-by-upload', uploadActive);

    tickMiniBots(dt);
    this.views.get(State.view)?.tick?.(nowMs);
    if (UploadSeq.isActive) this.stepSequence();
    this.updateCountdown(nowMs);

    const settling = this.width.animating || this.height.animating || this.radius.animating;
    const busy =
      State.mode === 'hidden'
        ? settling
        : settling ||
          !this.botCx.settled ||
          !this.botCy.settled ||
          !this.botSize.settled ||
          this.engine.busy ||
          UploadSeq.isActive;

    if (busy) {
      requestAnimationFrame(this.frame);
    } else {
      this.running = false;
      Sound.idle();
    }
  };

  private updateBotTargets(): void {
    const p = botPosition(
      State.mode,
      State.view,
      this.height.value,
      State.uploadProgress,
    );
    this.botCx.target = p.cx;
    this.botCy.target = p.cy;
    this.botSize.target = p.diameter / 0.6;

    const visible = p.opacity > 0 && !this.uploadActive;
    this.botCanvas.style.opacity = visible ? '1' : '0';

    if (State.mode === 'expanded' && State.view !== 'uploading' && !this.uploadActive) {
      const d = p.diameter;
      const color = botGlowColor(State.effectiveState);
      this.botGlow.style.display = 'block';
      this.botGlow.style.width = `${d * 2.2}px`;
      this.botGlow.style.height = `${d * 2.2}px`;
      this.botGlow.style.left = `${this.botCx.value - d * 1.1}px`;
      this.botGlow.style.top = `${this.botCy.value - d * 1.1}px`;
      this.botGlow.style.background = `radial-gradient(circle, ${color} 0%, transparent 62%)`;
      this.botGlow.style.opacity = String(botGlowOpacity(State.effectiveState));
    } else {
      this.botGlow.style.display = 'none';
    }
  }

  private drawBot(dt: number): void {
    const size = this.botSize.value;
    const w = Math.max(1, Math.round(size));
    const hCss = w + BOT_OVERHANG;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvasPx !== w) {
      this.canvasPx = w;
      this.botCanvas.width = Math.round(w * dpr);
      this.botCanvas.height = Math.round(hCss * dpr);
      this.botCanvas.style.width = `${w}px`;
      this.botCanvas.style.height = `${hCss}px`;
    }
    this.botCanvas.style.left = `${this.botCx.value - w / 2}px`;
    this.botCanvas.style.top = `${this.botCy.value - BOT_OVERHANG / 2 - hCss / 2}px`;

    const ctx = this.botCanvas.getContext('2d');
    if (!ctx) return;

    this.engine.particleOverhang = BOT_OVERHANG;
    this.engine.look.x = this.lookX();
    this.engine.look.y = this.lookY();
    this.engine.update(dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hCss);
    this.engine.draw(ctx, w, hCss);
  }

  /** Normalised gaze direction towards cursor */
  private lookX(): number {
    const rect = this.islandRect();
    const botScreenX = rect.x + this.botCx.value;
    return Math.tanh((State.mouse.x - botScreenX) / 260);
  }

  private lookY(): number {
    return -Math.tanh((State.mouse.y - this.botCy.value) / 200);
  }

  private updateCountdown(nowMs: number): void {
    if (State.mode !== 'expanded' || State.isPinned || this.homeCollapseAt == null) {
      this.countdown.style.width = '0px';
      return;
    }
    const autoClose = State.settings.autoCloseInterval;
    const windowS = Math.min(10, autoClose * 0.6);
    const remaining = (this.homeCollapseAt - nowMs) / 1000;
    this.countdown.style.width =
      remaining < windowS ? `${Math.max(0, clamp(remaining / windowS, 0, 1) * 160)}px` : '0px';
  }

  // ── DOM Synchronization ─────────────────────────────────────────────────────

  private syncDom(): void {
    const expanded = State.mode === 'expanded';

    this.contentEl.style.opacity = expanded ? '1' : '0';
    this.contentEl.style.pointerEvents = expanded ? 'auto' : 'none';

    this.header.sync();
    for (const [name, view] of this.views) {
      const on = name === State.view;
      view.el.classList.toggle('on', on);
      if (on) view.sync();
    }

    if (this.lastSyncedView !== State.view) {
      this.lastSyncedView = State.view;
      if (State.view === 'prompt') {
        window.setTimeout(() => this.views.get('prompt')?.focus?.(), 120);
      }
    }

    const showGrid = State.mode === 'compact';
    this.miniGrid.style.opacity = showGrid ? '1' : '0';
    if (showGrid) {
      const others = State.otherTasks.slice(0, 4);
      const key = others.map((t) => t.id).join('|');
      if (this.miniGrid.dataset.key !== key) {
        this.miniGrid.dataset.key = key;
        this.miniGrid.replaceChildren();
        for (const t of others) {
          this.miniGrid.append(createMiniBot(t, 13));
        }
        pruneMiniBots();
      }
    }

    syncMiniBotStates(State.tasks);
    this.engine.setState(State.effectiveState);
  }

  applySettings(): void {
    Sound.setEnabled(State.settings.soundEnabled);
    Sound.setVolume(State.settings.soundVolume);
    this.fsm.homeToPetitDelay = State.settings.autoCloseInterval;
    State.notify();
  }

  get panelSize(): { w: number; h: number } {
    return { w: PANEL_W, h: PANEL_H };
  }
}
