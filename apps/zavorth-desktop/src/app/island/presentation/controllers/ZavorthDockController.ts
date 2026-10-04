import { AegisOrbBot } from '../../../../../../../packages/mascot-engine/src/index';
import {
  computeDockDimensions,
  computeSentinelPlacement,
  DOCK_GEOMETRY,
  resolveSentinelGlowColor,
  resolveSentinelGlowOpacity,
} from '../../domain/DockGeometry';
import { DockStateMachine, type DockPresenceState } from '../../domain/DockStateMachine';
import { DockStore } from '../../domain/DockStateStore';
import type { DockMode, DockViewType, SentinelMood } from '../../domain/types';
import { DockAudioFeedback } from '../../infrastructure/WebAudioFeedbackAdapter';
import { ParticleCanvasRenderer } from '../../infrastructure/ParticleCanvasRenderer';
import { computeIngestionFrame } from '../../infrastructure/IngestionSequenceEngine';
import { SpringSimulation, TrackedScalar } from '../../motion/SpringPhysics';
import {
  createElement,
} from '../components/ElementBuilder';
import {
  renderMiniSentinels,
  syncMiniSentinelStates,
} from '../components/SubagentSentinelGrid';
import {
  buildCompleteViewRegistry,
  buildDockHeader,
  type DockPresenterStateSource,
  type DockViewActionDelegates,
  type DockViewHost,
} from '../view-registry/DockViewRegistry';

export class ZavorthDockController {
  readonly stateMachine = new DockStateMachine();

  private readonly rootContainer: HTMLElement;
  private dockShell!: HTMLElement;
  private dockClip!: HTMLElement;
  private dockContent!: HTMLElement;
  private viewsContainer!: HTMLElement;
  private sentinelCanvas!: HTMLCanvasElement;
  private sentinelGlow!: HTMLElement;
  private wakeSensorStrip!: HTMLElement;
  private compactStrip!: HTMLElement;
  private compactStatusText!: HTMLElement;

  private headerHost!: DockViewHost;
  private viewHosts!: Map<DockViewType, DockViewHost>;
  private particleRenderer!: ParticleCanvasRenderer;
  private sentinelEngine!: AegisOrbBot;

  private widthScalar = new TrackedScalar(DOCK_GEOMETRY.COLLAPSED_SLOT_WIDTH);
  private heightScalar = new TrackedScalar(0);
  private cornerRadiusScalar = new TrackedScalar(DOCK_GEOMETRY.CORNER_RADIUS_COLLAPSED);

  private sentinelCenterX = new SpringSimulation(46);
  private sentinelCenterY = new SpringSimulation(16);
  private sentinelDiameter = new SpringSimulation(10);

  private isRunning = false;
  private lastFrameTimestamp = 0;
  private isStateDirty = true;
  private reportedBounds = { x: -1, y: -1, w: -1, h: -1 };

  private isPointerInside = false;
  private ingestionTimelineSeconds = 0;
  private isIngestionActive = false;

  constructor(rootContainer: HTMLElement) {
    this.rootContainer = rootContainer;
    this.initializeDom();
    this.initializeStateMachine();
    this.initializeInputHandlers();

    DockStore.subscribe(() => {
      this.isStateDirty = true;
      this.ensureAnimationLoop();
    });
  }

  private initializeDom(): void {
    const actionDelegates: DockViewActionDelegates = {
      switchView: (view) => this.switchView(view),
      collapseDock: () => this.collapse(),
      focusTaskId: (id) => {
        DockStore.setFocusTask(id);
        DockAudioFeedback.playCue('blip');
      },
      openPrimaryTerminal: () => {
        window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
      },
      openTargetWorkspace: () => {
        window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
      },
      openExternalUrl: (url) => {
        if (url) window.open(url, '_blank');
      },
      decideHitlApproval: (decision) => {
        const pending = DockStore.pendingApproval;
        if (!pending) return;
        DockAudioFeedback.playCue(decision === 'deny' ? 'blip' : 'approve');
        window.zavorthDesktop?.island?.sendControl({
          type: 'approval-decision',
          sessionId: pending.sessionId,
          requestId: pending.requestId,
          serverRequestId: pending.serverRequestId,
          choice: decision === 'allow' ? 'once' : 'deny',
        });
        DockStore.pendingApproval = null;
        DockStore.isPinned = false;
        this.stateMachine.isPinned = false;
        DockStore.updateTaskState('session_main', 'running');
        this.switchView(DockStore.resolveDefaultView());
      },
      toggleAudioEnabled: () => {
        DockStore.settings.soundEnabled = !DockStore.settings.soundEnabled;
        DockAudioFeedback.setEnabled(DockStore.settings.soundEnabled);
        DockStore.notify();
      },
      setAudioVolume: (volume) => {
        DockStore.settings.soundVolume = volume;
        DockAudioFeedback.setVolume(volume);
        DockStore.notify();
      },
      setAutoCollapseSeconds: (seconds) => {
        DockStore.settings.autoCloseInterval = seconds;
        this.stateMachine.delays.expandedToCompactSeconds = seconds;
        DockStore.notify();
      },
      openSettingsWindow: () => {
        window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
      },
      playFeedbackChime: () => DockAudioFeedback.playCue('blip'),
      submitPrompt: async (query) => {
        const island = window.zavorthDesktop?.island;
        if (island) {
          island.sendControl({
            type: 'chat-query',
            query,
            fileContext: DockStore.droppedFile?.path,
          });
        }
      },
    };

    this.wakeSensorStrip = createElement('div', { class: 'z-dock-wake-sensor' });
    this.sentinelGlow = createElement('div', { class: 'z-dock-bot-glow' });
    this.sentinelCanvas = createElement('canvas', { class: 'z-dock-canvas-bot' });

    this.sentinelEngine = new AegisOrbBot(this.sentinelCanvas);
    this.sentinelEngine.setSkin('emerald');

    const uploadCanvas = createElement('canvas', { class: 'z-dock-upload-layer' });
    this.particleRenderer = new ParticleCanvasRenderer(uploadCanvas);

    const stateProvider = (): DockPresenterStateSource => ({
      activeView: DockStore.activeView,
      focusedTask: DockStore.focusTask,
      secondaryTasks: DockStore.otherTasks,
      isSoundActive: DockStore.settings.soundEnabled,
      audioGain: DockStore.settings.soundVolume,
      autoCollapseSeconds: DockStore.settings.autoCloseInterval,
      isDragOver: DockStore.fileDragOver,
      uploadedFileName: DockStore.droppedFile?.name,
      uploadProgressFraction: DockStore.uploadProgress,
      pendingApprovalCommand: DockStore.pendingApproval?.command,
      systemNotificationMessage: DockStore.systemNote ?? undefined,
      chatMessages: DockStore.chatHistory,
      isAgentThinking: DockStore.moodOverride === 'thinking',
    });

    this.headerHost = buildDockHeader(actionDelegates, stateProvider);
    this.viewHosts = buildCompleteViewRegistry(actionDelegates, stateProvider, () => this.syncPhysicalDimensions(false));

    this.viewsContainer = createElement('div', { class: 'z-dock-views' });
    for (const host of this.viewHosts.values()) {
      this.viewsContainer.append(host.element);
    }

    this.compactStatusText = createElement('span', { class: 'z-dock-compact-status', text: 'Standby' });
    this.compactStrip = createElement(
      'div',
      { class: 'z-dock-compact-strip' },
      createElement('span', { class: 'z-dock-compact-label', text: 'Zavorth' }),
      this.compactStatusText,
    );

    this.dockContent = createElement('div', { class: 'z-dock-content' }, this.headerHost.element, this.viewsContainer);
    this.dockClip = createElement(
      'div',
      { class: 'z-dock-clip' },
      this.dockContent,
      this.compactStrip,
      uploadCanvas,
    );

    this.dockShell = createElement(
      'div',
      { class: 'z-dock-shell' },
      this.dockClip,
      this.sentinelGlow,
      this.sentinelCanvas,
    );

    this.rootContainer.append(this.wakeSensorStrip, this.dockShell);
    this.syncPhysicalDimensions(true);
  }

  private initializeStateMachine(): void {
    this.stateMachine.onTransition = (from, to) => {
      this.handleStateTransition(from, to);
    };
  }

  private initializeInputHandlers(): void {
    this.wakeSensorStrip.addEventListener('mouseenter', () => {
      this.stateMachine.handlePointerEnter();
    });

    this.dockShell.addEventListener('mouseenter', () => {
      this.isPointerInside = true;
      this.stateMachine.handlePointerEnter();
    });

    this.dockShell.addEventListener('mouseleave', () => {
      this.isPointerInside = false;
      this.stateMachine.handlePointerLeave();
    });

    this.dockShell.addEventListener('click', (event: MouseEvent) => {
      if (this.stateMachine.state === 'compact') {
        DockAudioFeedback.playCue('open');
        this.stateMachine.handleClick();
        event.stopPropagation();
      }
    });

    this.dockShell.addEventListener('dragover', (event: DragEvent) => {
      event.preventDefault();
      DockStore.fileDragOver = true;
      DockStore.notify();
    });

    this.dockShell.addEventListener('dragleave', () => {
      DockStore.fileDragOver = false;
      DockStore.notify();
    });

    this.dockShell.addEventListener('drop', (event: DragEvent) => {
      event.preventDefault();
      DockStore.fileDragOver = false;
      const file = event.dataTransfer?.files[0];
      if (file) {
        DockStore.droppedFile = { name: file.name, path: (file as unknown as { path?: string }).path };
        DockStore.setView('uploading');
        this.startIngestionChoreography();
      }
      DockStore.notify();
    });
  }

  private startIngestionChoreography(): void {
    this.isIngestionActive = true;
    this.ingestionTimelineSeconds = 1.6;
    DockAudioFeedback.playCue('gulp');
    this.particleRenderer.spawnAuraBurst(DOCK_GEOMETRY.EXPANDED_STAGE_WIDTH / 2, 80, 24);
  }

  private handleStateTransition(previous: DockPresenceState, next: DockPresenceState): void {
    const desktopMode = next === 'expanded' ? 'panel' : 'strip';
    window.zavorthDesktop?.island?.setMode(desktopMode);

    if (next === 'compact') {
      DockAudioFeedback.playCue('peek');
    } else if (next === 'expanded') {
      DockAudioFeedback.playCue('open');
    } else if (next === 'hidden') {
      DockAudioFeedback.playCue('close');
    }

    this.syncPhysicalDimensions(false);
  }

  private resolveModeFromPresence(state: DockPresenceState): DockMode {
    if (state === 'hidden') return 'hidden';
    if (state === 'compact') return 'compact';
    return 'expanded';
  }

  switchView(targetView: DockViewType): void {
    DockStore.setView(targetView);
    this.isStateDirty = true;
    this.syncPhysicalDimensions(false);
    this.ensureAnimationLoop();
  }

  collapse(): void {
    this.stateMachine.forceCompact();
  }

  expand(): void {
    this.stateMachine.forceExpanded();
  }

  private syncPhysicalDimensions(instantSnap: boolean): void {
    const mode = this.resolveModeFromPresence(this.stateMachine.state);
    const targetDims = computeDockDimensions(mode, DockStore.activeView, DockStore.chatHistory.length);

    const cornerRadius =
      mode === 'expanded'
        ? DOCK_GEOMETRY.CORNER_RADIUS_EXPANDED
        : DOCK_GEOMETRY.CORNER_RADIUS_COLLAPSED;

    if (instantSnap) {
      this.widthScalar.snapTo(targetDims.width);
      this.heightScalar.snapTo(targetDims.height);
      this.cornerRadiusScalar.snapTo(cornerRadius);
    } else {
      this.widthScalar.animateSpring(targetDims.width);
      this.heightScalar.animateSpring(targetDims.height);
      this.cornerRadiusScalar.animateSpring(cornerRadius);
    }

    const sentinelPlacement = computeSentinelPlacement(
      mode,
      DockStore.activeView,
      targetDims.height,
      DockStore.uploadProgress,
    );

    const targetDiameter = sentinelPlacement.diameter / 0.6;

    if (instantSnap) {
      this.sentinelCenterX.snapTo(sentinelPlacement.centerX);
      this.sentinelCenterY.snapTo(sentinelPlacement.centerY);
      this.sentinelDiameter.snapTo(targetDiameter);
    } else {
      this.sentinelCenterX.target = sentinelPlacement.centerX;
      this.sentinelCenterY.target = sentinelPlacement.centerY;
      this.sentinelDiameter.target = targetDiameter;
    }

    this.ensureAnimationLoop();
  }

  private ensureAnimationLoop(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastFrameTimestamp = performance.now();
    requestAnimationFrame((ts) => this.renderAnimationFrame(ts));
  }

  private renderAnimationFrame(nowMs: number): void {
    const deltaSeconds = Math.min(0.05, (nowMs - this.lastFrameTimestamp) / 1000);
    this.lastFrameTimestamp = nowMs;

    this.widthScalar.step(deltaSeconds, nowMs);
    this.heightScalar.step(deltaSeconds, nowMs);
    this.cornerRadiusScalar.step(deltaSeconds, nowMs);

    this.sentinelCenterX.step(deltaSeconds);
    this.sentinelCenterY.step(deltaSeconds);
    this.sentinelDiameter.step(deltaSeconds);

    const currentWidth = this.widthScalar.value;
    const currentHeight = this.heightScalar.value;
    const currentRadius = this.cornerRadiusScalar.value;

    this.dockShell.style.width = `${currentWidth}px`;
    this.dockShell.style.height = `${currentHeight}px`;
    this.dockShell.style.transform = `translateX(-50%)`;
    this.dockShell.style.borderRadius = `0 0 ${currentRadius}px ${currentRadius}px`;

    const mode = this.resolveModeFromPresence(this.stateMachine.state);
    this.dockShell.classList.toggle('is-compact', mode === 'compact');
    this.dockShell.classList.toggle('is-expanded', mode === 'expanded');
    this.dockShell.classList.toggle('is-hidden', mode === 'hidden');
    this.dockContent.style.opacity = mode === 'expanded' ? '1' : '0';
    this.dockContent.style.pointerEvents = mode === 'expanded' ? 'auto' : 'none';
    this.dockShell.style.opacity = mode === 'hidden' ? '0' : '1';
    this.dockShell.style.pointerEvents = mode === 'hidden' ? 'none' : 'auto';

    // Sentinel Mascot Positioning
    const BOT_OVERHANG = 40;
    const botX = this.sentinelCenterX.value;
    const botY = this.sentinelCenterY.value;
    const botDiameter = Math.max(6, this.sentinelDiameter.value);
    const w = Math.max(1, Math.round(botDiameter));
    const hCss = w + BOT_OVERHANG;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.sentinelCanvas.width !== Math.round(w * dpr) || this.sentinelCanvas.height !== Math.round(hCss * dpr)) {
      this.sentinelCanvas.width = Math.round(w * dpr);
      this.sentinelCanvas.height = Math.round(hCss * dpr);
      this.sentinelCanvas.style.width = `${w}px`;
      this.sentinelCanvas.style.height = `${hCss}px`;
    }

    this.sentinelCanvas.style.left = `${botX - w / 2}px`;
    this.sentinelCanvas.style.top = `${botY - BOT_OVERHANG / 2 - hCss / 2}px`;

    let mood: SentinelMood = DockStore.moodOverride ?? 'idle';
    if (!DockStore.moodOverride) {
      if (DockStore.activeView === 'approval') {
        mood = 'approval';
      } else if (DockStore.activeView === 'question') {
        mood = 'question';
      } else if (DockStore.activeView === 'error') {
        mood = 'error';
      } else if (DockStore.activeView === 'searching') {
        mood = 'searching';
      } else if (DockStore.focusTask?.isActive()) {
        mood = 'working';
      }
    }
    this.sentinelEngine.isMini = mode === 'compact';
    this.sentinelEngine.particleOverhang = BOT_OVERHANG;
    this.sentinelEngine.setState(mood);
    this.sentinelEngine.update(deltaSeconds);

    const ctx = this.sentinelCanvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, hCss);
      this.sentinelEngine.draw(ctx, w, hCss);
    }

    // Aura Glow
    if (mode === 'expanded' && DockStore.activeView !== 'uploading') {
      const d = botDiameter * 0.6;
      this.sentinelGlow.style.display = 'block';
      this.sentinelGlow.style.width = `${d * 2.2}px`;
      this.sentinelGlow.style.height = `${d * 2.2}px`;
      this.sentinelGlow.style.left = `${botX - d * 1.1}px`;
      this.sentinelGlow.style.top = `${botY - d * 1.1}px`;
      this.sentinelGlow.style.background = `radial-gradient(circle, ${resolveSentinelGlowColor(mood)} 0%, transparent 62%)`;
      this.sentinelGlow.style.opacity = String(resolveSentinelGlowOpacity(mood));
    } else {
      this.sentinelGlow.style.display = 'none';
    }

    // Subagent mini avatars
    syncMiniSentinelStates(DockStore.tasks);
    renderMiniSentinels(deltaSeconds);

    // Ingestion particle canvas
    if (this.isIngestionActive) {
      this.ingestionTimelineSeconds += deltaSeconds;
      const frame = computeIngestionFrame(this.ingestionTimelineSeconds);
      this.particleRenderer.renderFrame(frame, DockStore.droppedFile?.name);
      DockStore.uploadProgress = frame.progressBarProgress;
      if (frame.progressBarProgress >= 1) {
        this.isIngestionActive = false;
        DockStore.setView('choose');
      }
    }

    // View synchronizer
    if (this.isStateDirty) {
      this.isStateDirty = false;
      this.headerHost.sync();
      for (const [viewKey, host] of this.viewHosts.entries()) {
        const isCurrent = viewKey === DockStore.activeView;
        host.element.classList.toggle('is-visible', isCurrent);
        if (isCurrent) host.sync();
      }
    }

    // Active animation ticker updates
    const activeHost = this.viewHosts.get(DockStore.activeView);
    activeHost?.updateAnimation?.(nowMs);

    // Report bounds to Electron
    this.reportBoundsToElectron(currentWidth, currentHeight);

    const shouldKeepAnimating =
      mode !== 'hidden' ||
      this.widthScalar.isAnimating ||
      this.heightScalar.isAnimating ||
      !this.sentinelCenterX.isSettled ||
      !this.sentinelCenterY.isSettled ||
      !this.sentinelDiameter.isSettled ||
      this.isIngestionActive ||
      activeHost?.updateAnimation !== undefined;

    if (shouldKeepAnimating) {
      requestAnimationFrame((ts) => this.renderAnimationFrame(ts));
    } else {
      this.isRunning = false;
    }
  }

  private reportBoundsToElectron(width: number, height: number): void {
    if (width === this.reportedBounds.w && height === this.reportedBounds.h) return;
    this.reportedBounds = { x: 0, y: 0, w: Math.round(width), h: Math.round(height) };
    window.zavorthDesktop?.island?.updateRect({
      x: Math.round(window.innerWidth / 2 - width / 2),
      y: 0,
      w: Math.round(width),
      h: Math.round(height),
    });
  }

  destroy(): void {
    this.isRunning = false;
    this.stateMachine.clearAllTimers();
    this.wakeSensorStrip.remove();
    this.dockShell.remove();
  }
}
