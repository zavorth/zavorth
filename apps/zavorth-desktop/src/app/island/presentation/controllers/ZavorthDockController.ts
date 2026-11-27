import { AegisOrbBot, type OrbSkin } from '../../../../../../../packages/mascot-engine/src/index';
import {
  computeDockDimensions,
  computeSentinelPlacement,
  DOCK_GEOMETRY,
  resolveSentinelGlowColor,
  resolveSentinelGlowOpacity,
} from '../../domain/DockGeometry';
import { DockStateMachine, type DockPresenceState } from '../../domain/DockStateMachine';
import { DockStore } from '../../domain/DockStateStore';
import { resolveIslandHotkeyBridge } from '../../domain/hotkey-bridge-port';
import { parseColorLiteral } from '../../domain/skin-generator';
import type { DockMode, DockViewType, SentinelMood } from '../../domain/types';
import { DockAudioFeedback, type DockAudioCue } from '../../infrastructure/WebAudioFeedbackAdapter';
import { ParticleCanvasRenderer } from '../../infrastructure/ParticleCanvasRenderer';
import { computeIngestionFrame } from '../../infrastructure/IngestionSequenceEngine';
import { SpringSimulation, TrackedScalar } from '../../motion/SpringPhysics';
import {
  createElement,
} from '../components/ElementBuilder';
import { describeVoiceConsentGranted } from '../voice-dictation-copy';
import {
  applyMiniSentinelSkin,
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

const SWARM_COUNT_CEILING = 32;
const SLEEP_FRAME_INTERVAL_MS = 1000 / 12;
const FINISHED_CELEBRATION_MS = 1200;

/**
 * The mascot engine's subagent swarm uses fixed coordinate-space offsets
 * (±88 px around the orb) that assume a roomy canvas. The island canvas is
 * small (~97×137 CSS px), so the fleet spilled past the canvas edges and the
 * device-pixel mismatch pushed mini-orbs off the bottom edge. Rendering into
 * a virtual coordinate space of at least this many CSS-independent units
 * keeps the ring inside the canvas (and therefore inside the card) without
 * changing the orb's on-screen size: the engine derives the orb radius from
 * the canvas width, and the canvas is uniformly scaled back into its CSS box.
 */
const SWARM_COORD_SPACE = 240;

const MOOD_AUDIO_CUES: Partial<Record<SentinelMood, DockAudioCue>> = {
  thinking: 'think',
  searching: 'search',
  ratelimit: 'rate',
  dizzy: 'dizzy',
  finished: 'finish',
  error: 'error',
  approval: 'approval',
  question: 'question',
};

/**
 * Moods that demand the operator's attention. They always outrank a transient
 * tool context: approval/question/error/ratelimit visuals win over telemetry.
 */
const MANDATORY_ATTENTION_MOODS: ReadonlySet<SentinelMood> = new Set([
  'approval',
  'question',
  'error',
  'ratelimit',
]);

/**
 * Sentinel mood resolution, with the documented transient-context policy:
 *
 *  - Mandatory attention states (approval, question, error, ratelimit) always
 *    win — telemetry never masks a decision the operator must make.
 *  - A transient tool context outranks rest moods (idle, sleeping): a tool
 *    holding the wheel wakes the orb into `working`.
 *  - Other overrides (thinking, searching, dizzy, finished) keep priority:
 *    they describe agent cognition, and the transient skin still paints the
 *    telemetry color either way.
 */
export function resolveSentinelMood(
  moodOverride: SentinelMood | null,
  activeView: DockViewType,
  isFocusTaskActive: boolean,
  hasTransientContext = false,
): SentinelMood {
  if (moodOverride) {
    if (MANDATORY_ATTENTION_MOODS.has(moodOverride)) return moodOverride;
    if (moodOverride !== 'sleeping' || !hasTransientContext) return moodOverride;
    // sleeping + transient: a tool runs right now — fall through to `working`.
  }
  if (activeView === 'approval') return 'approval';
  if (activeView === 'question') return 'question';
  if (activeView === 'error') return 'error';
  if (hasTransientContext) return 'working';
  if (activeView === 'searching') return 'searching';
  if (isFocusTaskActive) return 'working';
  return 'idle';
}

/**
 * Aura color resolution — the DOM glow halo must agree with the canvas body.
 * A transient tool context tints body AND aura together: telemetry is one
 * chromatic signal, not a orange orb under a green halo. Mandatory attention
 * moods (approval/question/error/ratelimit) keep their own aura color —
 * telemetry never masks a decision the operator must make.
 */
export function resolveAuraGlowColor(mood: SentinelMood, contextColor: string | null): string {
  if (contextColor && !MANDATORY_ATTENTION_MOODS.has(mood)) return contextColor;
  return resolveSentinelGlowColor(mood);
}

/**
 * Renders a context color as a translucent rgba() wash for the aura halo.
 * Unified with the body, but softened: a flat hex halo reads as a hard ring,
 * a 55% wash blooms gently into the dock surface.
 */
function auraWashColor(contextColor: string): string {
  const rgb = parseColorLiteral(contextColor);
  if (!rgb) return contextColor;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.55)`;
}

/** Aura opacity while a transient context paints: softer than demand moods. */
const CONTEXT_AURA_OPACITY = 0.5;

export interface ZavorthDockControllerOptions {
  readonly onAction?: (action: string, data?: Readonly<Record<string, unknown>>) => void;
  readonly onModeChange?: (mode: DockMode) => void;
  readonly onViewChange?: (view: DockViewType) => void;
}

export class ZavorthDockController {
  readonly stateMachine = new DockStateMachine();

  private readonly rootContainer: HTMLElement;
  private readonly options: ZavorthDockControllerOptions;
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

  private absenceTimerId: number | null = null;
  private proudCueTimerId: number | null = null;
  private isAsleep = false;
  private lastResolvedMood: SentinelMood | null = null;
  private lastSleepFrameMs = 0;
  private lastChatHistoryLength = 0;
  private lastAppliedSkin: OrbSkin | null = null;
  private lastBaseDeckName: string | null = null;
  private readonly detachFromStore: () => void;
  private readonly islandHotkeyBridge = resolveIslandHotkeyBridge();

  constructor(rootContainer: HTMLElement, options: ZavorthDockControllerOptions = {}) {
    this.rootContainer = rootContainer;
    this.options = options;
    this.initializeDom();
    this.initializeStateMachine();
    this.initializeInputHandlers();
    this.lastChatHistoryLength = DockStore.chatHistory.length;

    // Boot-restore: persisted dock preferences (sound + auto-collapse) ride
    // into the live adapters before the first frame.
    DockAudioFeedback.setEnabled(DockStore.settings.soundEnabled);
    DockAudioFeedback.setVolume(DockStore.settings.soundVolume);
    this.stateMachine.delays.expandedToCompactSeconds = DockStore.settings.autoCloseInterval;

    this.detachFromStore = DockStore.subscribe(() => {
      this.isStateDirty = true;
      this.handleStoreActivity();
      this.ensureAnimationLoop();
    });

    this.scheduleAbsenceTimer();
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
        this.options.onAction?.('open-app');
      },
      openTargetWorkspace: () => {
        window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
        this.options.onAction?.('open-app');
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
        this.options.onAction?.(
          decision === 'allow' ? 'approve' : 'deny',
          {
            approvalId: pending.requestId,
            sessionId: pending.sessionId,
            serverRequestId: pending.serverRequestId,
          },
        );
        DockStore.pendingApproval = null;
        DockStore.isPinned = false;
        this.stateMachine.isPinned = false;
        DockStore.updateTaskState('session_main', 'running');
        this.switchView(DockStore.resolveDefaultView());
      },
      grantVoiceConsent: () => {
        // The runtime owns the grant; the desktop only carries the operator's
        // decision to it. Each capability is granted on its own, because a
        // grant of one is never a grant of another.
        const scopes = [...DockStore.voiceConsentScopes];
        if (scopes.length === 0) return;
        DockStore.voiceConsentScopes = [];
        DockStore.systemNote = describeVoiceConsentGranted();
        DockStore.notify();
        for (const scope of scopes) {
          void window.zavorthDesktop?.voice?.grantConsent?.(scope)?.catch?.(() => undefined);
        }
      },
      toggleAudioEnabled: () => {
        DockStore.setSoundEnabled(!DockStore.settings.soundEnabled);
        DockAudioFeedback.setEnabled(DockStore.settings.soundEnabled);
      },
      setAudioVolume: (volume) => {
        DockStore.setSoundVolume(volume);
        DockAudioFeedback.setVolume(DockStore.settings.soundVolume);
      },
      setAutoCollapseSeconds: (seconds) => {
        DockStore.setAutoCloseInterval(seconds);
        this.stateMachine.delays.expandedToCompactSeconds = DockStore.settings.autoCloseInterval;
      },
      applySkinDeck: (skin) => {
        DockStore.applySkinDeck(skin);
      },
      setContextBindingColor: (target, color) => {
        DockStore.handleSetContextColor({ target, color });
      },
      removeContextBinding: (target) => {
        DockStore.removeContextBinding(target);
      },
      setIslandHotkey: (action, accelerator) => {
        return this.islandHotkeyBridge?.setHotkey(action, accelerator);
      },
      openSettingsWindow: () => {
        window.zavorthDesktop?.island?.sendControl({ type: 'open-app' });
        this.options.onAction?.('open-settings');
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
        this.options.onAction?.('submit-prompt', {
          text: query,
          fileContext: DockStore.droppedFile?.path,
        });
      },
      markMailRead: (id) => {
        this.options.onAction?.('mark-mail-read', { mailId: id });
      },
    };

    this.wakeSensorStrip = createElement('div', { class: 'z-dock-wake-sensor' });
    this.sentinelGlow = createElement('div', { class: 'z-dock-bot-glow' });
    this.sentinelCanvas = createElement('canvas', { class: 'z-dock-canvas-bot' });

    this.sentinelEngine = new AegisOrbBot(this.sentinelCanvas);
    this.sentinelEngine.setSkinDefinition(DockStore.settings.skinDeck);
    this.lastAppliedSkin = DockStore.settings.skinDeck;
    this.lastBaseDeckName = DockStore.settings.skinDeck.name;

    const uploadCanvas = createElement('canvas', { class: 'z-dock-upload-layer' });
    this.particleRenderer = new ParticleCanvasRenderer(uploadCanvas);

    const stateProvider = (): DockPresenterStateSource => ({
      activeView: DockStore.activeView,
      focusedTask: DockStore.focusTask,
      secondaryTasks: DockStore.otherTasks,
      isSoundActive: DockStore.settings.soundEnabled,
      audioGain: DockStore.settings.soundVolume,
      autoCollapseSeconds: DockStore.settings.autoCloseInterval,
      skinDeck: DockStore.settings.skinDeck,
      isDragOver: DockStore.fileDragOver,
      uploadedFileName: DockStore.droppedFile?.name,
      uploadProgressFraction: DockStore.uploadProgress,
      pendingApprovalCommand: DockStore.pendingApproval?.command,
      pendingApprovalDiffSnippet: DockStore.pendingApproval?.diffSnippet,
      systemNotificationMessage: DockStore.systemNote ?? undefined,
      voiceLevel: DockStore.voiceLevel,
      voiceConsentScopes: DockStore.voiceConsentScopes,
      chatMessages: DockStore.chatHistory,
      isAgentThinking: DockStore.moodOverride === 'thinking',
      liveDiff: DockStore.liveDiff,
      planUsage: DockStore.planUsage,
      contextBindings: DockStore.settings.contextBindings,
      activeContext: DockStore.activeContext
        ? {
            toolId: DockStore.activeContext.toolId,
            label: DockStore.activeContext.label,
            color: DockStore.activeContext.color,
          }
        : null,
      mailItems: DockStore.mailItems,
      searchQuery: DockStore.searchQuery,
      resultDetail: DockStore.resultDetail,
    });

    this.headerHost = buildDockHeader(actionDelegates, stateProvider);
    this.viewHosts = buildCompleteViewRegistry(actionDelegates, stateProvider, () => this.syncPhysicalDimensions(false));

    this.viewsContainer = createElement('div', { class: 'z-dock-views' });
    for (const host of this.viewHosts.values()) {
      this.viewsContainer.append(host.element);
    }

    this.compactStatusText = createElement('span', { class: 'z-dock-compact-status', text: 'Standby' });
    this.syncCompactContextStatus();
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
      this.noteUserInteraction();
      this.stateMachine.handlePointerEnter();
    });

    this.dockShell.addEventListener('mouseenter', () => {
      this.isPointerInside = true;
      DockAudioFeedback.playCue('hover');
      this.noteUserInteraction();
      this.stateMachine.handlePointerEnter();
    });

    this.dockShell.addEventListener('mouseleave', () => {
      this.isPointerInside = false;
      this.noteUserInteraction();
      this.stateMachine.handlePointerLeave();
    });

    this.dockShell.addEventListener('click', (event: MouseEvent) => {
      this.noteUserInteraction();
      if (this.stateMachine.state === 'compact') {
        DockAudioFeedback.playCue('open');
        this.stateMachine.handleClick();
        event.stopPropagation();
      }
    });

    this.dockShell.addEventListener('dragover', (event: DragEvent) => {
      event.preventDefault();
      DockStore.fileDragOver = true;
      this.noteUserInteraction();
      DockStore.notify();
    });

    this.dockShell.addEventListener('dragleave', () => {
      DockStore.fileDragOver = false;
      this.noteUserInteraction();
      DockStore.notify();
    });

    this.dockShell.addEventListener('drop', (event: DragEvent) => {
      event.preventDefault();
      DockStore.fileDragOver = false;
      const file = event.dataTransfer?.files[0];
      if (file) {
        DockAudioFeedback.playCue('attach');
        DockStore.droppedFile = { name: file.name, path: (file as unknown as { path?: string }).path };
        DockStore.setView('uploading');
        this.startIngestionChoreography();
      }
      DockStore.notify();
      this.noteUserInteraction();
    });
  }

  private startIngestionChoreography(): void {
    this.isIngestionActive = true;
    this.ingestionTimelineSeconds = 1.6;
    DockAudioFeedback.playCue('gulp');
    this.particleRenderer.spawnAuraBurst(DOCK_GEOMETRY.EXPANDED_STAGE_WIDTH / 2, 80, 24);
  }

  private noteUserInteraction(): void {
    this.wakeFromSleep();
    this.scheduleAbsenceTimer();
  }

  private handleStoreActivity(): void {
    this.handleSkinDeckChange();
    if (DockStore.activeContext !== null && this.isAsleep) {
      // A tool holding the wheel wakes the sentinel: telemetry outranks sleep.
      this.wakeFromSleep();
    }
    this.syncCompactContextStatus();
    this.syncSwarmFleet();
    this.handleChatHistoryGrowth();
    if (this.hasAgentActivity()) {
      this.wakeFromSleep();
      this.scheduleAbsenceTimer();
    }
  }

  /**
   * Overlay semantics: the transient context skin paints the orb while a tool
   * holds the wheel; the persisted base deck paints it at rest. A base deck
   * change plays the `love` cue exactly once per deck; transient repaints are
   * silent visual telemetry.
   */
  private resolveEffectiveSkin(): OrbSkin {
    return DockStore.activeContext?.skin ?? DockStore.settings.skinDeck;
  }

  private handleSkinDeckChange(): void {
    const deck = DockStore.settings.skinDeck;
    if (deck.name !== this.lastBaseDeckName) {
      this.lastBaseDeckName = deck.name;
      DockAudioFeedback.playCue('love');
    }

    const effective = this.resolveEffectiveSkin();
    if (effective === this.lastAppliedSkin) return;
    this.lastAppliedSkin = effective;
    this.sentinelEngine.setSkinDefinition(effective);
    applyMiniSentinelSkin(effective);
  }

  /** Compact strip copy mirrors the active capability signal, if any. */
  private syncCompactContextStatus(): void {
    const status = DockStore.activeContext?.label ?? 'Standby';
    if (this.compactStatusText.textContent !== status) {
      this.compactStatusText.textContent = status;
    }
  }

  private hasAgentActivity(): boolean {
    return DockStore.tasks.some((task) => task.isActive());
  }

  private handleChatHistoryGrowth(): void {
    const currentLength = DockStore.chatHistory.length;
    if (currentLength > this.lastChatHistoryLength) {
      DockAudioFeedback.playCue('tick');
      this.wakeFromSleep();
      this.scheduleAbsenceTimer();
    }
    this.lastChatHistoryLength = currentLength;
  }

  private scheduleAbsenceTimer(): void {
    if (this.absenceTimerId !== null) {
      window.clearTimeout(this.absenceTimerId);
    }
    this.absenceTimerId = window.setTimeout(() => {
      this.absenceTimerId = null;
      if (this.canEnterSleep()) {
        this.enterSleep();
      } else {
        this.scheduleAbsenceTimer();
      }
    }, Math.max(1, DockStore.settings.absenceInterval) * 1000);
  }

  private canEnterSleep(): boolean {
    return (
      !this.isAsleep &&
      !this.isPointerInside &&
      !this.isIngestionActive &&
      DockStore.pendingApproval === null &&
      DockStore.activeContext === null &&
      !this.hasAgentActivity()
    );
  }

  private enterSleep(): void {
    this.isAsleep = true;
    this.lastSleepFrameMs = 0;
    DockStore.moodOverride = 'sleeping';
    DockAudioFeedback.playCue('yawn');
    this.ensureAnimationLoop();
  }

  private clearSleepOverride(): void {
    this.isAsleep = false;
    if (DockStore.moodOverride === 'sleeping') {
      DockStore.moodOverride = null;
    }
  }

  private wakeFromSleep(): void {
    if (!this.isAsleep) return;
    this.clearSleepOverride();
    this.ensureAnimationLoop();
  }

  private syncSwarmFleet(): void {
    const activeTaskCount = DockStore.tasks.filter((task) => task.isActive()).length;
    this.sentinelEngine.setSubagentCount(Math.min(SWARM_COUNT_CEILING, activeTaskCount));
  }

  private shouldSkipSleepFrame(nowMs: number): boolean {
    if (nowMs - this.lastSleepFrameMs < SLEEP_FRAME_INTERVAL_MS) return true;
    this.lastSleepFrameMs = nowMs;
    return false;
  }

  private playMoodTransitionCues(mood: SentinelMood): void {
    const cue = MOOD_AUDIO_CUES[mood];
    if (cue) {
      DockAudioFeedback.playCue(cue);
    }
    if (mood === 'finished') {
      this.scheduleProudCue();
    }
  }

  private scheduleProudCue(): void {
    if (this.proudCueTimerId !== null) {
      window.clearTimeout(this.proudCueTimerId);
    }
    this.proudCueTimerId = window.setTimeout(() => {
      this.proudCueTimerId = null;
      if (this.lastResolvedMood === 'finished') {
        DockAudioFeedback.playCue('proud');
      }
    }, FINISHED_CELEBRATION_MS);
  }

  private handleStateTransition(previous: DockPresenceState, next: DockPresenceState): void {
    const desktopMode = next === 'expanded' ? 'panel' : 'strip';
    window.zavorthDesktop?.island?.setMode(desktopMode);
    this.options.onModeChange?.(this.resolveModeFromPresence(next));

    if (next === 'compact') {
      DockAudioFeedback.playCue('peek');
    } else if (next === 'expanded') {
      DockAudioFeedback.playCue('open');
    } else if (next === 'hidden') {
      DockAudioFeedback.playCue('close');
    } else if (next === 'greeting') {
      DockAudioFeedback.playCue('greet');
      this.stateMachine.notifyGreetingFinished();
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
    this.options.onViewChange?.(targetView);
    this.isStateDirty = true;
    this.syncPhysicalDimensions(false);
    this.syncViewsNow();
    this.ensureAnimationLoop();
  }

  syncViewsNow(): void {
    const mode = this.resolveModeFromPresence(this.stateMachine.state);
    this.dockShell.classList.toggle('is-compact', mode === 'compact');
    this.dockShell.classList.toggle('is-expanded', mode === 'expanded');
    this.dockShell.classList.toggle('is-hidden', mode === 'hidden');
    this.dockContent.style.opacity = mode === 'expanded' ? '1' : '0';
    this.dockContent.style.pointerEvents = mode === 'expanded' ? 'auto' : 'none';
    this.dockShell.style.opacity = mode === 'hidden' ? '0' : '1';
    this.dockShell.style.pointerEvents = mode === 'hidden' ? 'none' : 'auto';
    this.isStateDirty = false;
    this.headerHost.sync();
    for (const [viewKey, host] of this.viewHosts.entries()) {
      const isCurrent = viewKey === DockStore.activeView;
      host.element.classList.toggle('is-visible', isCurrent);
      if (isCurrent) host.sync();
    }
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
    if (!this.isRunning) return;

    const mode = this.resolveModeFromPresence(this.stateMachine.state);

    if (this.isAsleep && mode !== 'hidden' && this.shouldSkipSleepFrame(nowMs)) {
      requestAnimationFrame((ts) => this.renderAnimationFrame(ts));
      return;
    }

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

    // Render in a virtual coordinate space (bufferScale) that is at least
    // SWARM_COORD_SPACE units wide, so the engine's fixed subagent-slot
    // offsets stay inside the canvas instead of spilling past the card.
    const nativeDpr = Math.min(2, window.devicePixelRatio || 1);
    const bufferScale = Math.max(nativeDpr, SWARM_COORD_SPACE / w);
    if (
      this.sentinelCanvas.width !== Math.round(w * bufferScale) ||
      this.sentinelCanvas.height !== Math.round(hCss * bufferScale)
    ) {
      this.sentinelCanvas.width = Math.round(w * bufferScale);
      this.sentinelCanvas.height = Math.round(hCss * bufferScale);
      this.sentinelCanvas.style.width = `${w}px`;
      this.sentinelCanvas.style.height = `${hCss}px`;
    }

    this.sentinelCanvas.style.left = `${botX - w / 2}px`;
    this.sentinelCanvas.style.top = `${botY - BOT_OVERHANG / 2 - hCss / 2}px`;

    const mood = resolveSentinelMood(
      DockStore.moodOverride,
      DockStore.activeView,
      DockStore.focusTask?.isActive() ?? false,
      DockStore.activeContext !== null,
    );
    if (mood !== this.lastResolvedMood) {
      this.lastResolvedMood = mood;
      this.playMoodTransitionCues(mood);
    }
    this.sentinelEngine.isMini = mode === 'compact';
    this.sentinelEngine.particleOverhang = BOT_OVERHANG * bufferScale;
    this.sentinelEngine.setState(mood);
    this.sentinelEngine.update(deltaSeconds);

    const ctx = this.sentinelCanvas.getContext('2d');
    if (ctx) {
      // Engine draws in its own canvas coordinate space; the canvas CSS box
      // scales it back down uniformly, so the orb keeps its designed size
      // while the swarm slots gain the room they expect.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.sentinelEngine.draw(ctx);
    }

    // Aura Glow — unified with the context color, but as a soft wash: the
    // satellite halo blooms with the accent instead of ringing it flat.
    if (mode === 'expanded' && DockStore.activeView !== 'uploading') {
      const d = botDiameter * 0.6;
      const contextColor = DockStore.activeContext?.color ?? null;
      const isContextAura = contextColor !== null && !MANDATORY_ATTENTION_MOODS.has(mood);
      const auraColor = resolveAuraGlowColor(mood, contextColor);
      this.sentinelGlow.style.display = 'block';
      this.sentinelGlow.style.width = `${d * 2.2}px`;
      this.sentinelGlow.style.height = `${d * 2.2}px`;
      this.sentinelGlow.style.left = `${botX - d * 1.1}px`;
      this.sentinelGlow.style.top = `${botY - d * 1.1}px`;
      this.sentinelGlow.style.background = `radial-gradient(circle, ${isContextAura ? auraWashColor(contextColor!) : auraColor} 0%, transparent 62%)`;
      this.sentinelGlow.style.opacity = String(
        isContextAura ? CONTEXT_AURA_OPACITY : resolveSentinelGlowOpacity(mood),
      );
    } else {
      this.sentinelGlow.style.display = 'none';
    }

    // Subagent mini avatars
    this.syncSwarmFleet();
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
    this.detachFromStore();
    this.clearSleepOverride();
    this.stateMachine.clearAllTimers();
    if (this.absenceTimerId !== null) {
      window.clearTimeout(this.absenceTimerId);
      this.absenceTimerId = null;
    }
    if (this.proudCueTimerId !== null) {
      window.clearTimeout(this.proudCueTimerId);
      this.proudCueTimerId = null;
    }
    this.wakeSensorStrip.remove();
    this.dockShell.remove();
  }
}
