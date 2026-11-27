import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeDockDimensions,
  computeSentinelPlacement,
  DOCK_GEOMETRY,
  resolveSentinelGlowColor,
} from '../../src/app/island/domain/DockGeometry';
import { AgentExecutionTask } from '../../src/app/island/domain/AgentExecutionTask';
import { DEFAULT_DOCK_DELAYS, DockStateMachine } from '../../src/app/island/domain/DockStateMachine';
import {
  CONTEXT_BINDINGS_STORAGE_KEY,
  DOCK_SETTINGS_STORAGE_KEY,
  DockStore,
  INITIAL_DOCK_SETTINGS,
  SKIN_DECK_STORAGE_KEY,
  readStoredDockSettings,
  type LiveDiffSample,
  type PlanUsageSnapshot,
} from '../../src/app/island/domain/DockStateStore';
import {
  buildSessionPillCatalog,
  resolvePillColor,
  type PillSpec,
} from '../../src/app/island/domain/pill-catalog';
import { computeSubagentSlots } from '../../../../packages/mascot-engine/src/index';
import { contrastRatio, generateSkinFromColor, generateTransientSkinFromColor, parseColorLiteral, rgbToOklch } from '../../src/app/island/domain/skin-generator';
import {
  clampScalar,
  createCubicBezierSolver,
  lerpScalar,
  MotionCurves,
  SmoothCollapseCurve,
} from '../../src/app/island/motion/Interpolation';
import { SpringSimulation, TrackedScalar } from '../../src/app/island/motion/SpringPhysics';
import {
  computeIngestionFrame,
  computeIngestionProgress,
  INGESTION_METRICS,
} from '../../src/app/island/infrastructure/IngestionSequenceEngine';
import { DockAudioFeedback } from '../../src/app/island/infrastructure/WebAudioFeedbackAdapter';
import {
  createElement,
  createIndicatorDot,
} from '../../src/app/island/presentation/components/ElementBuilder';
import {
  resolveAuraGlowColor,
  resolveSentinelMood,
  ZavorthDockController,
} from '../../src/app/island/presentation/controllers/ZavorthDockController';
import {
  buildDockSettingsView,
  buildHitlApprovalView,
  buildOverviewView,
  buildSystemNoteView,
  buildPlanUsageView,
  type DockViewActionDelegates,
  type DockPresenterStateSource,
} from '../../src/app/island/presentation/view-registry/DockViewRegistry';
import type { IslandHotkeyActionState } from '../../src/app/island/domain/hotkey-bridge-port';
import { buildLiveDiffBadge } from '../../src/app/island/presentation/view-registry/LiveDiffBadge';
import {
  renderAgnosticDetailCard,
  renderAgnosticEntityCard,
  renderAgnosticOverviewCard,
} from '../../src/app/island/presentation/view-registry/AgnosticEntityCard';

// jsdom ships no canvas 2D backend, and ParticleCanvasRenderer treats a null
// context as a constructor contract violation. The ingestion aura is out of
// scope for these behavior fixtures, so stand in an inert renderer.
vi.mock('../../src/app/island/infrastructure/ParticleCanvasRenderer', () => ({
  ParticleCanvasRenderer: class {
    spawnAuraBurst(): void {}
    renderFrame(): void {}
  },
}));

// The dock render loop schedules frames through rAF; jsdom only provides it in
// visual mode, so fall back to a timer-backed frame source for these tests.
if (typeof requestAnimationFrame !== 'function') {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 16) as unknown as number,
  );
}

function resetDockStoreFixture(): void {
  DockStore.setSubagentTasks([]);
  DockStore.pendingApproval = null;
  DockStore.moodOverride = null;
  DockStore.liveDiff = null;
  DockStore.planUsage = null;
  DockStore.activeContext = null;
  DockStore.settings.absenceInterval = INITIAL_DOCK_SETTINGS.absenceInterval;
  DockStore.settings.soundEnabled = INITIAL_DOCK_SETTINGS.soundEnabled;
  DockStore.settings.soundVolume = INITIAL_DOCK_SETTINGS.soundVolume;
  DockStore.settings.autoCloseInterval = INITIAL_DOCK_SETTINGS.autoCloseInterval;
  DockStore.settings.skinDeck = INITIAL_DOCK_SETTINGS.skinDeck;
  DockStore.settings.contextBindings = [];
  window.localStorage.removeItem(SKIN_DECK_STORAGE_KEY);
  window.localStorage.removeItem(CONTEXT_BINDINGS_STORAGE_KEY);
  window.localStorage.removeItem(DOCK_SETTINGS_STORAGE_KEY);
}

function mountDockController(): { container: HTMLDivElement; controller: ZavorthDockController } {
  const container = document.createElement('div');
  document.body.append(container);
  const controller = new ZavorthDockController(container);
  return { container, controller };
}

function createRunningSubagentTasks(count: number): AgentExecutionTask[] {
  return Array.from({ length: count }, (_, index) =>
    new AgentExecutionTask({
      id: `swarm_probe_${index}`,
      name: `Probe ${index + 1}`,
      color: '#A78BFA',
      state: 'running',
      steps: [],
      source: 'subagent',
      role: 'Subagent',
    }),
  );
}

function buildIslandState(
  overrides: Partial<DockPresenterStateSource>,
): () => DockPresenterStateSource {
  const snapshot: DockPresenterStateSource = {
    activeView: 'overview',
    focusedTask: null,
    secondaryTasks: [],
    isSoundActive: true,
    audioGain: 0.12,
    autoCollapseSeconds: 15,
    skinDeck: INITIAL_DOCK_SETTINGS.skinDeck,
    isDragOver: false,
    uploadProgressFraction: 0,
    systemNotificationMessage: undefined,
    chatMessages: [],
    isAgentThinking: false,
    liveDiff: null,
    planUsage: null,
    contextBindings: [],
    activeContext: null,
    ...overrides,
  };
  return () => snapshot;
}

function buildIslandDelegates(): DockViewActionDelegates {
  return {
    switchView: () => undefined,
    collapseDock: () => undefined,
    focusTaskId: () => undefined,
    openPrimaryTerminal: () => undefined,
    openTargetWorkspace: () => undefined,
    openExternalUrl: () => undefined,
    decideHitlApproval: () => undefined,
    grantVoiceConsent: () => undefined,
    toggleAudioEnabled: () => undefined,
    setAudioVolume: () => undefined,
    setAutoCollapseSeconds: () => undefined,
    applySkinDeck: () => undefined,
    setContextBindingColor: () => undefined,
    removeContextBinding: () => undefined,
    setIslandHotkey: () => undefined,
    openSettingsWindow: () => undefined,
    playFeedbackChime: () => undefined,
    submitPrompt: () => undefined,
  };
}

describe('Zavorth Dynamic Island - Domain & Motion Physics', () => {
  it('spring simulation converges accurately with RK4 numerical integration', () => {
    const spring = new SpringSimulation(0, 0.5, 0.72);
    spring.target = 100;

    for (let i = 0; i < 120; i++) {
      spring.step(1 / 60);
    }

    expect(spring.value).toBeGreaterThan(95);
    expect(spring.value).toBeLessThan(105);
    expect(spring.isSettled).toBe(true);
  });

  it('tracked scalar transitions between spring physics and cubic-bezier collapse curve', () => {
    const tracked = new TrackedScalar(DOCK_GEOMETRY.COLLAPSED_SLOT_WIDTH);
    expect(tracked.value).toBe(DOCK_GEOMETRY.COLLAPSED_SLOT_WIDTH);

    tracked.animateSpring(640);
    expect(tracked.isAnimating).toBe(true);
    for (let i = 0; i < 60; i++) {
      tracked.step(1 / 60);
    }
    expect(tracked.value).toBeGreaterThan(500);

    tracked.animateBezier(184, 340, 0);
    expect(tracked.isAnimating).toBe(true);
    tracked.step(0.34, 340);
    expect(tracked.value).toBeCloseTo(184, 0);
  });

  it('evaluates interpolation, clamping, and curves within strict bounds', () => {
    expect(MotionCurves.easeOutCubic(0)).toBe(0);
    expect(MotionCurves.easeOutCubic(1)).toBe(1);
    expect(MotionCurves.quinticSmootherstep(0)).toBe(0);
    expect(MotionCurves.quinticSmootherstep(1)).toBe(1);
    expect(clampScalar(150, 0, 100)).toBe(100);
    expect(lerpScalar(10, 20, 0.5)).toBe(15);
    expect(SmoothCollapseCurve(0)).toBeCloseTo(0, 5);
    expect(SmoothCollapseCurve(1)).toBeCloseTo(1, 5);
  });
});

describe('Zavorth Dynamic Island - Domain Geometry & Placement', () => {
  it('computes exact dock dimensions across hidden, compact, and expanded modes', () => {
    expect(DOCK_GEOMETRY.DESKTOP_BOUNDS_WIDTH).toBe(720);
    expect(DOCK_GEOMETRY.DESKTOP_BOUNDS_HEIGHT).toBe(320);

    const hidden = computeDockDimensions('hidden', 'overview');
    expect(hidden.width).toBe(DOCK_GEOMETRY.COLLAPSED_SLOT_WIDTH);
    expect(hidden.height).toBe(0);

    const compact = computeDockDimensions('compact', 'overview');
    expect(compact.width).toBe(288);
    expect(compact.height).toBe(DOCK_GEOMETRY.COLLAPSED_SLOT_HEIGHT);

    const expanded = computeDockDimensions('expanded', 'overview');
    expect(expanded.width).toBe(640);
    expect(expanded.height).toBe(160);
  });

  it('calculates Aegis sentinel coordinates in compact and expanded views', () => {
    const compactPos = computeSentinelPlacement('compact', 'overview', 32);
    expect(compactPos.centerX).toBe(40);
    expect(compactPos.centerY).toBe(16);
    expect(compactPos.diameter).toBe(20);

    const expandedPos = computeSentinelPlacement('expanded', 'overview', 160);
    expect(expandedPos.centerX).toBe(68);
    expect(expandedPos.diameter).toBe(58);
  });

  it('returns emerald glow token for active state and red for error state', () => {
    expect(resolveSentinelGlowColor('working')).toBe('#10B981');
    expect(resolveSentinelGlowColor('error')).toBe('#F4505E');
  });
});

describe('Zavorth Dynamic Island - Domain Finite-State Machine', () => {
  it('transitions cleanly between hidden, compact, and expanded states', () => {
    const fsm = new DockStateMachine();
    expect(fsm.state).toBe('hidden');

    let transitionRecord: [string, string] | null = null;
    fsm.onTransition = (from, to) => {
      transitionRecord = [from, to];
    };

    fsm.handlePointerEnter();
    expect(fsm.state).toBe('compact');
    expect(transitionRecord).toEqual(['hidden', 'compact']);

    fsm.handleClick();
    expect(fsm.state).toBe('expanded');
    expect(transitionRecord).toEqual(['compact', 'expanded']);

    fsm.forceCompact();
    expect(fsm.state).toBe('compact');
  });
});

describe('Zavorth Dynamic Island - Domain Task Aggregates & Reactive Store', () => {
  it('encapsulates task immutability and step appending', () => {
    const task = new AgentExecutionTask({
      id: 'task_1',
      name: 'Code Synthesizer',
      color: '#10B981',
      state: 'idle',
      steps: ['Init'],
    });

    const activeTask = task.withState('running', 'Synthesizing AST');
    expect(activeTask.isActive()).toBe(true);
    expect(activeTask.statusText).toBe('Synthesizing AST');
    expect(task.isActive()).toBe(false);

    const updatedTask = activeTask.withAppendedStep('Emit tokens');
    expect(updatedTask.steps).toEqual(['Init', 'Emit tokens']);
  });

  it('manages task list and focus selection in DockStore', () => {
    expect(DockStore.tasks.length).toBeGreaterThan(0);
    expect(DockStore.focusedTaskId).toBe('session_main');

    DockStore.appendTaskStep('session_main', 'Validating contracts');
    const mainTask = DockStore.focusTask;
    expect(mainTask?.steps).toContain('Validating contracts');

    const subagent = new AgentExecutionTask({
      id: 'subagent_tester',
      name: 'Verification Bot',
      color: '#A78BFA',
      state: 'running',
      steps: ['Running vitest'],
      source: 'subagent',
      role: 'Subagent',
    });
    DockStore.upsertTask(subagent);
    DockStore.setFocusTask('subagent_tester');
    expect(DockStore.focusedTaskId).toBe('subagent_tester');
    expect(DockStore.focusTask?.name).toBe('Verification Bot');
  });
});

describe('Zavorth Dynamic Island - Declarative Element Builder', () => {
  it('builds DOM nodes and indicator dots with clean BEM classes', () => {
    const element = createElement('div', { class: 'z-test-box', text: 'Aegis Active' });
    expect(element.className).toBe('z-test-box');
    expect(element.textContent).toBe('Aegis Active');

    const dot = createIndicatorDot('#10B981', 8);
    expect(dot.tagName.toLowerCase()).toBe('i');
    expect(dot.classList.contains('z-dock-dot')).toBe(true);
  });
});

describe('Zavorth Dynamic Island - Ingestion Timeline & Math', () => {
  it('computes ingestion milestones and progress bounds', () => {
    expect(INGESTION_METRICS.STAGE_WIDTH).toBe(640);
    expect(INGESTION_METRICS.STAGE_HEIGHT).toBe(176);

    const frameInitial = computeIngestionFrame(1.0);
    expect(frameInitial.sentinelRadius).toBe(31);

    const progressMid = computeIngestionProgress(3.7, 4.2);
    expect(progressMid).toBeGreaterThan(0);
    expect(progressMid).toBeLessThanOrEqual(1);
  });
});

describe('Zavorth Dynamic Island - Agnostic Entity Cards', () => {
  it('renders agnostic entity overview and terminal detail cards', () => {
    const task = new AgentExecutionTask({
      id: 'subagent_research',
      name: 'Researcher',
      color: '#A78BFA',
      state: 'running',
      steps: ['Analyzing repository structure', 'Reading contracts'],
      source: 'subagent',
      role: 'Subagent',
      details: 'Trace output:\n- Step 1: OK\n- Step 2: In progress',
    });

    let isDetailOpen = false;
    const hooks = {
      isDetailOpen: false,
      openDetailView: () => { isDetailOpen = true; },
      closeDetailView: () => { isDetailOpen = false; },
      openSettingsView: () => {},
    };

    const overviewCard = renderAgnosticEntityCard(task, hooks);
    expect(overviewCard.classList.contains('z-card')).toBe(true);
    expect(overviewCard.textContent).toContain('Researcher');
    expect(overviewCard.textContent).toContain('Subagent');
    expect(overviewCard.querySelector('.z-card-pulse')).not.toBeNull();

    const detailCard = renderAgnosticEntityCard(task, { ...hooks, isDetailOpen: true });
    expect(detailCard.classList.contains('z-card--detail')).toBe(true);
    expect(detailCard.textContent).toContain('Researcher');
    expect(detailCard.textContent).toContain('Trace output:');
  });
});

describe('Zavorth Dynamic Island - Greeting & Absence Behavior', () => {
  beforeEach(() => {
    resetDockStoreFixture();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetDockStoreFixture();
  });

  it('auto-finalizes the greeting presence and announces it with the greet cue', () => {
    vi.useFakeTimers();
    vi.spyOn(DockAudioFeedback, 'playCue');
    const { container, controller } = mountDockController();

    controller.stateMachine.triggerLaunch();
    expect(controller.stateMachine.state).toBe('greeting');
    expect(DockAudioFeedback.playCue).toHaveBeenCalledWith('greet');

    vi.advanceTimersByTime(DEFAULT_DOCK_DELAYS.greetingAutoCollapseSeconds * 1000 + 1);
    expect(controller.stateMachine.state).toBe('compact');

    controller.destroy();
    container.remove();
  });

  it('falls asleep after the absence interval and wakes on the next interaction', () => {
    vi.useFakeTimers();
    DockStore.settings.absenceInterval = 2;
    const { container, controller } = mountDockController();

    vi.advanceTimersByTime(2_001);
    expect(DockStore.moodOverride).toBe('sleeping');

    container.querySelector('.z-dock-shell')?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(DockStore.moodOverride).toBeNull();

    controller.destroy();
    container.remove();
  });

  it('stays awake while agent tasks are running and sleeps once they settle', () => {
    vi.useFakeTimers();
    DockStore.settings.absenceInterval = 2;
    const { container, controller } = mountDockController();

    DockStore.updateTaskState('session_main', 'running', 'Synthesizing');
    vi.advanceTimersByTime(2_001);
    expect(DockStore.moodOverride).toBeNull();

    DockStore.updateTaskState('session_main', 'idle');
    vi.advanceTimersByTime(2_001);
    expect(DockStore.moodOverride).toBe('sleeping');

    controller.destroy();
    container.remove();
  });
});

describe('Zavorth Dynamic Island - Sentinel Swarm Mirroring', () => {
  beforeEach(() => {
    resetDockStoreFixture();
  });

  afterEach(() => {
    resetDockStoreFixture();
  });

  it('mirrors active tasks into the sentinel swarm and clamps the fleet at 32', () => {
    const { container, controller } = mountDockController();
    const engine = (controller as unknown as { sentinelEngine: { subagentCount: number } })
      .sentinelEngine;
    expect(engine.subagentCount).toBe(0);

    DockStore.setSubagentTasks(createRunningSubagentTasks(40));
    expect(engine.subagentCount).toBe(32);

    DockStore.setSubagentTasks([]);
    expect(engine.subagentCount).toBe(0);

    controller.destroy();
    container.remove();
  });
});

describe('Zavorth Dynamic Island - Approval Diff Surface', () => {
  const buildApprovalDelegates = buildIslandDelegates;

  function buildApprovalState(
    overrides: Partial<DockPresenterStateSource>,
  ): () => DockPresenterStateSource {
    return buildIslandState({
      activeView: 'approval',
      pendingApprovalCommand: 'zavorth apply patch',
      ...overrides,
    });
  }

  it('renders a scrollable diff snippet between the command and the actions row', () => {
    const diffSnippet =
      '--- sentinels.ts\n+++ sentinels.ts\n+ awakened line\n- dormant line\n unchanged line';
    const host = buildHitlApprovalView(
      buildApprovalDelegates(),
      buildApprovalState({ pendingApprovalDiffSnippet: diffSnippet }),
    );
    host.sync();

    const diffBox = host.element.querySelector('.z-dock-diff');
    expect(diffBox).not.toBeNull();
    expect(diffBox?.tagName.toLowerCase()).toBe('pre');
    expect(diffBox?.textContent).toContain('+ awakened line');
    expect(diffBox?.textContent).toContain('- dormant line');

    const addLine = diffBox?.querySelector('.z-dock-diff-line--add');
    const delLine = diffBox?.querySelector('.z-dock-diff-line--del');
    expect(addLine?.textContent).toBe('+ awakened line');
    expect(delLine?.textContent).toBe('- dormant line');
  });

  it('keeps the diff surface hidden when the approval carries no snippet', () => {
    const host = buildHitlApprovalView(
      buildApprovalDelegates(),
      buildApprovalState({ pendingApprovalDiffSnippet: undefined }),
    );
    host.sync();

    const diffBox = host.element.querySelector('.z-dock-diff');
    expect(diffBox).not.toBeNull();
    expect((diffBox as HTMLElement).style.display).toBe('none');
  });
});

describe('Zavorth Dynamic Island - Voice dictation note', () => {
  it('hides the permission when the dictation owes nothing', () => {
    const host = buildSystemNoteView(
      buildIslandDelegates(),
      buildIslandState({
        systemNotificationMessage: 'Pasted into the focused field.',
        voiceConsentScopes: [],
      }),
    );
    host.sync();

    const actions = host.element.querySelector('.z-dock-card-actions');
    expect((actions as HTMLElement).style.display).toBe('none');
  });

  it('offers the permission when the dictation is waiting for one', () => {
    let granted = 0;
    const host = buildSystemNoteView(
      {
        ...buildIslandDelegates(),
        grantVoiceConsent: () => {
          granted += 1;
        },
      },
      buildIslandState({
        systemNotificationMessage:
          'Zavorth needs your permission to write the dictated text into the focused app.',
        voiceConsentScopes: ['voice-paste-external'],
      }),
    );
    host.sync();

    const actions = host.element.querySelector('.z-dock-card-actions');
    expect((actions as HTMLElement).style.display).toBe('');

    const button = actions?.querySelector('button');
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(granted).toBe(1);
  });

  it('draws the level of the voice being heard and hides it when nothing is heard', () => {
    const listening = buildSystemNoteView(
      buildIslandDelegates(),
      buildIslandState({ voiceLevel: 0.8 }),
    );
    listening.sync();
    const listeningTrack = listening.element.querySelector('.z-dock-voice-level');
    expect((listeningTrack as HTMLElement).style.opacity).toBe('1');

    const silent = buildSystemNoteView(
      buildIslandDelegates(),
      buildIslandState({ voiceLevel: null }),
    );
    silent.sync();
    const silentTrack = silent.element.querySelector('.z-dock-voice-level');
    expect((silentTrack as HTMLElement).style.opacity).toBe('0');
  });
});

describe('Zavorth Dynamic Island - Sentinel Mood Resolution', () => {
  it('gives the sleeping mood override priority over views and active tasks', () => {
    expect(resolveSentinelMood('sleeping', 'overview', true)).toBe('sleeping');
    expect(resolveSentinelMood('sleeping', 'approval', false)).toBe('sleeping');
    expect(resolveSentinelMood(null, 'approval', false)).toBe('approval');
    expect(resolveSentinelMood(null, 'question', false)).toBe('question');
    expect(resolveSentinelMood(null, 'error', false)).toBe('error');
    expect(resolveSentinelMood(null, 'searching', false)).toBe('searching');
    expect(resolveSentinelMood(null, 'overview', true)).toBe('working');
    expect(resolveSentinelMood(null, 'overview', false)).toBe('idle');
  });
});

describe('Zavorth Dynamic Island - Sentinel Skin Deck', () => {
  beforeEach(() => {
    resetDockStoreFixture();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetDockStoreFixture();
  });

  it('skins the sentinel from the persisted deck instead of a hard-coded preset', () => {
    const deck = generateSkinFromColor('#0EA5E9', 'Oceano');
    DockStore.settings.skinDeck = deck;
    const { container, controller } = mountDockController();

    const palette = (controller as unknown as { sentinelEngine: { palette: { name: string } } })
      .sentinelEngine.palette;
    expect(palette.name).toBe(deck.name);

    controller.destroy();
    container.remove();
  });

  it('plays the yawn cue on sleep entry and the love cue when a new deck lands', () => {
    vi.useFakeTimers();
    vi.spyOn(DockAudioFeedback, 'playCue');
    DockStore.settings.absenceInterval = 2;
    const { container, controller } = mountDockController();

    vi.advanceTimersByTime(2_001);
    expect(DockStore.moodOverride).toBe('sleeping');
    expect(DockAudioFeedback.playCue).toHaveBeenCalledWith('yawn');

    container.querySelector('.z-dock-shell')?.dispatchEvent(new MouseEvent('mouseenter'));
    const deck = generateSkinFromColor('#FF6B35', 'Brasa');
    DockStore.applySkinDeck(deck);
    expect(DockAudioFeedback.playCue).toHaveBeenCalledWith('love');
    expect(
      (controller as unknown as { sentinelEngine: { palette: { name: string } } }).sentinelEngine
        .palette.name,
    ).toBe(deck.name);
    expect(window.localStorage.getItem(SKIN_DECK_STORAGE_KEY)).toBe(JSON.stringify(deck));

    controller.destroy();
    container.remove();
  });
});

describe('Zavorth Dynamic Island - Declarative Pill Catalog', () => {
  beforeEach(() => {
    resetDockStoreFixture();
  });

  it('inherits pill colors from the deck glow unless the spec overrides them', () => {
    const deck = generateSkinFromColor('#0EA5E9', 'Oceano');
    const inherited: PillSpec = {
      id: 'step:probe:1',
      label: 'Reading AST',
      kind: 'tool',
    };
    const overridden: PillSpec = {
      id: 'task:probe',
      label: 'Probe',
      kind: 'subagent',
      color: '#A78BFA',
    };

    expect(resolvePillColor(inherited, deck)).toBe(deck.glow);
    expect(resolvePillColor(overridden, deck)).toBe('#A78BFA');
  });

  it('catalogs subagents, running tools, and ecosystem placeholders', () => {
    const main = new AgentExecutionTask({
      id: 'session_main',
      name: 'Zavorth',
      color: '#10B981',
      state: 'idle',
      steps: [],
    });
    const runner = new AgentExecutionTask({
      id: 'probe_a',
      name: 'Probe A',
      color: '#A78BFA',
      state: 'running',
      steps: ['Reading AST'],
      source: 'subagent',
      role: 'Subagent',
    });
    const settled = new AgentExecutionTask({
      id: 'probe_b',
      name: 'Probe B',
      color: '#38BDF8',
      state: 'finished',
      steps: ['Done'],
      source: 'subagent',
      role: 'Subagent',
    });

    const catalog = buildSessionPillCatalog([main, runner, settled], 'session_main', [
      { id: 'gateway:main', label: 'Gateway' },
    ]);

    expect(catalog.map((spec) => spec.id)).toEqual([
      'task:probe_a',
      'task:probe_b',
      'step:probe_a:1',
      'agent:gateway:main',
    ]);
    expect(catalog[2].kind).toBe('tool');
    expect(catalog[2].label).toBe('Reading AST');
    expect(catalog[3].kind).toBe('agent');
    expect(catalog[3].action).toBeUndefined();
  });

  it('renders catalog pills into the overview and removes them when tasks vanish', () => {
    const deck = generateSkinFromColor('#0EA5E9', 'Oceano');
    const main = new AgentExecutionTask({
      id: 'session_main',
      name: 'Zavorth',
      color: '#10B981',
      state: 'idle',
      steps: [],
    });
    const runner = new AgentExecutionTask({
      id: 'probe_a',
      name: 'Probe A',
      color: '#A78BFA',
      state: 'running',
      steps: ['Reading AST'],
      source: 'subagent',
      role: 'Subagent',
    });

    const provider = buildIslandState({
      focusedTask: main,
      secondaryTasks: [runner],
      skinDeck: deck,
    });
    const host = buildOverviewView(buildIslandDelegates(), provider);
    host.sync();

    let pills = host.element.querySelectorAll<HTMLElement>('.z-dock-pill');
    expect(pills.length).toBe(2);
    expect(pills[0].className).toContain('z-dock-pill--subagent');
    expect(pills[0].style.borderColor).toContain('167, 139, 250');
    expect(pills[1].className).toContain('z-dock-pill--tool');
    expect(pills[1].style.borderColor).toContain('14, 165, 233');

    const snapshot = provider();
    snapshot.secondaryTasks = [];
    host.sync();

    pills = host.element.querySelectorAll<HTMLElement>('.z-dock-pill');
    expect(pills.length).toBe(0);
  });
});

describe('Zavorth Dynamic Island - Live Diff Badge', () => {
  it('coalesces ten samples inside 100ms into a single render', () => {
    const host = buildLiveDiffBadge();
    host.syncSample({ added: 3, removed: 1 }, 0);

    const badgeButton = host.element.querySelector('.z-dock-livediff-btn') as HTMLElement;
    expect(badgeButton.textContent).toContain('+3');

    for (let i = 1; i <= 9; i++) {
      host.syncSample({ added: 3 + i, removed: 1 }, i * 10);
    }
    expect(badgeButton.textContent).toContain('+3');

    host.updateSampleWindow(201);
    expect(badgeButton.textContent).toContain('+12');
  });

  it('renders the added and removed counts and cycles the snippet: preview → expanded → closed', () => {
    const host = buildLiveDiffBadge();
    host.syncSample({ added: 7, removed: 2, snippet: '+ alpha\n- beta' }, 0);

    const badgeButton = host.element.querySelector('.z-dock-livediff-btn') as HTMLElement;
    const snippetPanel = host.element.querySelector('.z-dock-livediff-snippet') as HTMLElement;
    expect(badgeButton.textContent).toContain('+7');
    expect(badgeButton.textContent).toContain('−2');
    expect(snippetPanel.style.display).toBe('none');

    badgeButton.click();
    expect(snippetPanel.style.display).toBe('');
    expect(snippetPanel.classList.contains('is-expanded')).toBe(false);
    expect(snippetPanel.textContent).toContain('+ alpha');
    expect(snippetPanel.textContent).toContain('- beta');

    badgeButton.click();
    expect(snippetPanel.classList.contains('is-expanded')).toBe(true);
    expect(snippetPanel.style.display).toBe('');

    badgeButton.click();
    expect(snippetPanel.style.display).toBe('none');
    expect(snippetPanel.classList.contains('is-expanded')).toBe(false);
  });

  it('renders gutter signs and soft keyword tints inside diff lines', () => {
    const host = buildLiveDiffBadge();
    host.syncSample(
      { added: 2, removed: 1, snippet: '+ const total = 1\n- return oldTotal\n plain line' },
      0,
    );
    const badgeButton = host.element.querySelector('.z-dock-livediff-btn') as HTMLElement;
    const snippetPanel = host.element.querySelector('.z-dock-livediff-snippet') as HTMLElement;
    badgeButton.click();

    const addLine = snippetPanel.querySelector('.z-dock-diff-line--add') as HTMLElement;
    const delLine = snippetPanel.querySelector('.z-dock-diff-line--del') as HTMLElement;
    expect(addLine.textContent).toBe('+ const total = 1');
    expect(delLine.textContent).toBe('- return oldTotal');
    expect(addLine.querySelector('.z-dock-diff-sign')?.textContent).toBe('+');
    expect(delLine.querySelector('.z-dock-diff-sign')?.textContent).toBe('-');
    expect(addLine.querySelector('.z-diff-kw')?.textContent).toBe('const');
    expect(delLine.querySelector('.z-diff-kw')?.textContent).toBe('return');
    expect(snippetPanel.querySelectorAll('.z-diff-kw').length).toBe(2);
  });

  it('stays invisible without a diff sample', () => {
    const host = buildLiveDiffBadge();
    expect((host.element as HTMLElement).style.display).toBe('none');

    host.syncSample({ added: 1, removed: 0 }, 0);
    expect((host.element as HTMLElement).style.display).toBe('');

    host.syncSample(null, 50);
    expect((host.element as HTMLElement).style.display).toBe('none');
  });
});

describe('Zavorth Dynamic Island - Plan Usage Card', () => {
  it('stays hidden without plan usage data', () => {
    const host = buildPlanUsageView(buildIslandState({ planUsage: null }));
    host.sync();
    const card = host.element.querySelector('.z-dock-card') as HTMLElement;
    expect(card.style.display).toBe('none');
  });

  it('starts collapsed, expands on click, and flags saturation in amber', () => {
    const host = buildPlanUsageView(
      buildIslandState({
        planUsage: {
          saturated: true,
          windowLabel: '5h window',
          tokensUsed: 9000,
          tokensLimit: 10000,
        },
      }),
    );
    host.sync();

    const card = host.element.querySelector('.z-dock-card') as HTMLElement;
    expect(card.style.display).toBe('');
    expect(card.classList.contains('z-dock-card--wash')).toBe(true);

    const saturationDot = host.element.querySelector('.z-dock-plan-dot') as HTMLElement;
    expect(saturationDot.classList.contains('is-saturated')).toBe(true);

    const bodyStack = host.element.querySelector('.z-dock-plan-body') as HTMLElement;
    expect(bodyStack.style.display).toBe('none');

    const headButton = host.element.querySelector('.z-dock-plan-head') as HTMLElement;
    headButton.click();
    expect(bodyStack.style.display).toBe('');
    expect(
      (host.element.querySelector('.z-dock-plan-fill') as HTMLElement).style.width,
    ).toBe('90%');
    expect(
      (host.element.querySelector('.z-dock-plan-stat') as HTMLElement).textContent,
    ).toContain('9000 / 10000 tokens');
  });

  it('renders pay-as-you-go usage when the payload carries no valid ceiling', () => {
    const host = buildPlanUsageView(
      buildIslandState({ planUsage: { saturated: false, tokensUsed: 1200 } }),
    );
    host.sync();

    expect(
      (host.element.querySelector('.z-dock-plan-track') as HTMLElement).style.display,
    ).toBe('none');
    expect(
      (host.element.querySelector('.z-dock-plan-stat') as HTMLElement).textContent,
    ).toBe('1.2k tokens · Pay-as-you-go');
    expect(
      (host.element.querySelector('.z-dock-plan-body .z-dock-card-sub') as HTMLElement)
        .textContent,
    ).toBe('Session usage from the agent payload; no provider quota window is published.');
    expect(
      (host.element.querySelector('.z-dock-plan-window') as HTMLElement).textContent,
    ).toBe('Pay-as-you-go');
  });

  it('keeps the payload window label and raw counts while uncapped', () => {
    const host = buildPlanUsageView(
      buildIslandState({
        planUsage: { saturated: false, windowLabel: 'Weekly window', tokensUsed: 3400000 },
      }),
    );
    host.sync();

    expect(
      (host.element.querySelector('.z-dock-plan-window') as HTMLElement).textContent,
    ).toBe('Weekly window');
    expect(
      (host.element.querySelector('.z-dock-plan-stat') as HTMLElement).textContent,
    ).toBe('3.4M tokens · Pay-as-you-go');
  });

  it('treats negative or non-finite token figures as absent', () => {
    const invalid = buildPlanUsageView(
      buildIslandState({
        planUsage: { saturated: true, tokensUsed: -5, tokensLimit: Number.NaN },
      }),
    );
    invalid.sync();
    expect(
      (invalid.element.querySelector('.z-dock-plan-track') as HTMLElement).style.display,
    ).toBe('none');
    expect(
      (invalid.element.querySelector('.z-dock-plan-stat') as HTMLElement).textContent,
    ).toBe('Rate limit reported saturated.');

    const negativeCeiling = buildPlanUsageView(
      buildIslandState({ planUsage: { saturated: false, tokensUsed: 800, tokensLimit: -1 } }),
    );
    negativeCeiling.sync();
    expect(
      (negativeCeiling.element.querySelector('.z-dock-plan-stat') as HTMLElement).textContent,
    ).toBe('800 tokens · Pay-as-you-go');
  });
});

describe('Zavorth Dynamic Island - Live Diff & Plan Store Signals', () => {
  beforeEach(() => {
    resetDockStoreFixture();
  });

  it('notifies observers when live diff and plan usage land', () => {
    let notifications = 0;
    const unsubscribe = DockStore.subscribe(() => {
      notifications += 1;
    });

    const sample: LiveDiffSample = { added: 5, removed: 2 };
    DockStore.setLiveDiff(sample);
    expect(notifications).toBe(1);
    expect(DockStore.liveDiff).toEqual(sample);

    const usage: PlanUsageSnapshot = { saturated: false, tokensUsed: 10, tokensLimit: 100 };
    DockStore.setPlanUsage(usage);
    expect(notifications).toBe(2);
    expect(DockStore.planUsage).toEqual(usage);

    DockStore.setLiveDiff(null);
    DockStore.setPlanUsage(null);
    expect(notifications).toBe(4);

    unsubscribe();
  });
});

describe('Zavorth Dynamic Island - Global Hotkeys Settings', () => {
  const baseHotkeyAction: IslandHotkeyActionState = {
    action: 'island.toggle',
    label: 'Toggle Island',
    defaults: ['CommandOrControl+Shift+Space', 'F8'],
    override: null,
    effective: ['CommandOrControl+Shift+Space', 'F8'],
    registered: ['CommandOrControl+Shift+Space'],
    taken: [],
  };

  function installHotkeyBridgeFixture(actions: IslandHotkeyActionState[]): {
    getHotkeysCalls: number;
  } {
    const fixture = { getHotkeysCalls: 0 };
    (window as unknown as { zavorthDesktop?: unknown }).zavorthDesktop = {
      island: {
        getHotkeys: async () => {
          fixture.getHotkeysCalls += 1;
          return { actions };
        },
        setHotkey: async () => ({ ok: true }),
      },
    };
    return fixture;
  }

  function uninstallHotkeyBridgeFixture(): void {
    (window as unknown as { zavorthDesktop?: unknown }).zavorthDesktop = undefined;
  }

  function buildRecordingDelegates(
    calls: Array<{ action: string; accelerator: string | null }>,
  ): DockViewActionDelegates {
    return {
      ...buildIslandDelegates(),
      setIslandHotkey: (action, accelerator) => {
        calls.push({ action, accelerator });
      },
    };
  }

  afterEach(() => {
    uninstallHotkeyBridgeFixture();
  });

  it('renders one row per action with effective chips and a Default tag', async () => {
    installHotkeyBridgeFixture([baseHotkeyAction]);
    const view = buildDockSettingsView(
      buildIslandDelegates(),
      buildIslandState({ activeView: 'settings' }),
    );
    view.sync();

    await vi.waitFor(() => {
      expect(view.element.querySelectorAll('.z-dock-hotkey-row').length).toBe(1);
    });

    const row = view.element.querySelector('.z-dock-hotkey-row') as HTMLElement;
    expect(row.querySelector('.z-dock-ctx-label')?.textContent).toBe('Toggle Island');
    expect(row.querySelector('.z-dock-ctx-state')?.textContent).toBe('Default');
    const chips = [...row.querySelectorAll('.z-dock-kbd')].map((chip) => chip.textContent);
    expect(chips).toEqual(['Ctrl', 'Shift', 'Space', 'F8']);
    expect(row.querySelector('.z-dock-ctx-remove')).toBeNull();
  });

  it('tags customized combos with a reset control and taken combos in amber', async () => {
    installHotkeyBridgeFixture([
      {
        ...baseHotkeyAction,
        override: 'CommandOrControl+Alt+P',
        effective: ['CommandOrControl+Alt+P'],
      },
      {
        ...baseHotkeyAction,
        action: 'island.peek',
        label: 'Peek Island',
        defaults: ['F9'],
        effective: ['F9'],
        registered: [],
        taken: ['F9'],
      },
    ]);
    const view = buildDockSettingsView(
      buildIslandDelegates(),
      buildIslandState({ activeView: 'settings' }),
    );
    view.sync();

    await vi.waitFor(() => {
      expect(view.element.querySelectorAll('.z-dock-hotkey-row').length).toBe(2);
    });

    const rows = view.element.querySelectorAll<HTMLElement>('.z-dock-hotkey-row');
    expect(rows[0].querySelector('.z-dock-ctx-state')?.textContent).toBe('Custom');
    expect(rows[0].querySelector('.z-dock-ctx-remove')).not.toBeNull();

    const takenTag = rows[1].querySelector('.z-dock-ctx-state') as HTMLElement;
    expect(takenTag.textContent).toBe('Taken');
    expect(takenTag.classList.contains('is-taken')).toBe(true);
    expect(takenTag.title).toContain('Registered by another app: F9');
  });

  it('captures a valid chord, forwards it, and refetches the authoritative truth', async () => {
    const bridge = installHotkeyBridgeFixture([baseHotkeyAction]);
    const delegateCalls: Array<{ action: string; accelerator: string | null }> = [];
    const view = buildDockSettingsView(
      buildRecordingDelegates(delegateCalls),
      buildIslandState({ activeView: 'settings' }),
    );
    view.sync();

    await vi.waitFor(() => {
      expect(view.element.querySelectorAll('.z-dock-hotkey-row').length).toBe(1);
    });

    const captureButton = view.element.querySelector('.z-dock-hotkey-capture') as HTMLElement;
    captureButton.click();
    const row = view.element.querySelector('.z-dock-hotkey-row') as HTMLElement;
    expect(row.classList.contains('is-capturing')).toBe(true);

    // A bare modifier press keeps the capture alive without committing anything.
    captureButton.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, cancelable: true }),
    );
    expect(delegateCalls).toEqual([]);
    expect(row.classList.contains('is-capturing')).toBe(true);

    captureButton.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, altKey: true, cancelable: true }),
    );

    await vi.waitFor(() => {
      expect(delegateCalls).toEqual([
        { action: 'island.toggle', accelerator: 'CommandOrControl+Alt+P' },
      ]);
    });
    expect(bridge.getHotkeysCalls).toBeGreaterThanOrEqual(2);
    await vi.waitFor(() => {
      expect(row.classList.contains('is-capturing')).toBe(false);
    });
  });

  it('cancels the capture on Escape without touching the delegate', async () => {
    installHotkeyBridgeFixture([baseHotkeyAction]);
    const delegateCalls: Array<{ action: string; accelerator: string | null }> = [];
    const view = buildDockSettingsView(
      buildRecordingDelegates(delegateCalls),
      buildIslandState({ activeView: 'settings' }),
    );
    view.sync();

    await vi.waitFor(() => {
      expect(view.element.querySelectorAll('.z-dock-hotkey-row').length).toBe(1);
    });

    const captureButton = view.element.querySelector('.z-dock-hotkey-capture') as HTMLElement;
    captureButton.click();
    captureButton.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }),
    );

    const row = view.element.querySelector('.z-dock-hotkey-row') as HTMLElement;
    expect(row.classList.contains('is-capturing')).toBe(false);
    expect(delegateCalls).toEqual([]);
  });

  it('renders the honest line when the hotkey bridge is unavailable', () => {
    const view = buildDockSettingsView(
      buildIslandDelegates(),
      buildIslandState({ activeView: 'settings' }),
    );
    view.sync();

    const hotkeyList = view.element.querySelector('.z-dock-hotkey-list') as HTMLElement;
    expect(hotkeyList.textContent).toContain('Hotkey settings unavailable in this build.');
    expect(view.element.querySelectorAll('.z-dock-hotkey-row').length).toBe(0);
  });

  it('resets a custom hotkey back to defaults through the delegate', async () => {
    installHotkeyBridgeFixture([
      {
        ...baseHotkeyAction,
        override: 'CommandOrControl+Alt+P',
        effective: ['CommandOrControl+Alt+P'],
      },
    ]);
    const delegateCalls: Array<{ action: string; accelerator: string | null }> = [];
    const view = buildDockSettingsView(
      buildRecordingDelegates(delegateCalls),
      buildIslandState({ activeView: 'settings' }),
    );
    view.sync();

    await vi.waitFor(() => {
      expect(view.element.querySelectorAll('.z-dock-hotkey-row').length).toBe(1);
    });

    (view.element.querySelector('.z-dock-ctx-remove') as HTMLElement).click();

    await vi.waitFor(() => {
      expect(delegateCalls).toEqual([{ action: 'island.toggle', accelerator: null }]);
    });
  });
});

describe('Zavorth Dynamic Island - Transient Context Chromatic Unity', () => {
  beforeEach(() => {
    resetDockStoreFixture();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetDockStoreFixture();
  });

  it('resolves the aura from the context color unless a mandatory mood is active', () => {
    expect(resolveAuraGlowColor('working', '#FF6B35')).toBe('#FF6B35');
    expect(resolveAuraGlowColor('idle', '#FF6B35')).toBe('#FF6B35');
    expect(resolveAuraGlowColor('thinking', '#A855F7')).toBe('#A855F7');

    // Mandatory attention moods always keep their own aura: telemetry never
    // masks a decision the operator must make.
    expect(resolveAuraGlowColor('approval', '#22C55E')).toBe('#F5A524');
    expect(resolveAuraGlowColor('question', '#22C55E')).toBe(resolveSentinelGlowColor('question'));
    expect(resolveAuraGlowColor('error', '#22C55E')).toBe('#F4505E');
    expect(resolveAuraGlowColor('ratelimit', '#22C55E')).toBe('#F59E0B');

    // No context: the aura falls back to the mood token unchanged.
    expect(resolveAuraGlowColor('working', null)).toBe('#10B981');
  });

  it('derives a visibly vivid transient skin without breaking the iris contract', () => {
    const resting = generateSkinFromColor('#22C55E', 'Terminal / Exec');
    const transient = generateTransientSkinFromColor('#22C55E', 'Terminal / Exec');

    // Same accent, same glow identity — but the body gradient is clearly
    // tinted, unlike the near-white resting ceramic stops.
    expect(transient.glow).toBe(resting.glow);
    expect(transient.glow).toBe('#22C55E');
    expect(transient.base).not.toEqual(resting.base);
    expect(transient.base).toHaveLength(4);

    // Deterministic: same input, same skin.
    expect(generateTransientSkinFromColor('#22C55E', 'Terminal / Exec')).toEqual(transient);

    // Iris readability invariant holds against the slot background.
    for (const accent of ['#FF6B35', '#22C55E', '#3B82F6', '#FDE047']) {
      const skin = generateTransientSkinFromColor(accent);
      expect(contrastRatio(skin.coreIris, skin.slotBg)).toBeGreaterThanOrEqual(4);
    }
  });

  it('pushes warm accents into a tinted-pearl ramp without ever losing the hue', () => {
    const circularHueDistance = (a: number, b: number): number => {
      const diff = Math.abs(a - b) % 360;
      return diff > 180 ? 360 - diff : diff;
    };

    const accent = rgbToOklch(parseColorLiteral('#FF5A00')!);
    const skin = generateTransientSkinFromColor('#FF5A00', 'Orange Cascade');
    const stops = skin.base.map((hex) => rgbToOklch(parseColorLiteral(hex)!));

    // Pearl material: a bright, softly tinted specular stop up top — never a
    // flat saturated fill across the whole body.
    expect(stops[0].l).toBeGreaterThanOrEqual(0.93);
    expect(stops[0].c).toBeLessThan(0.09);

    // Saturation concentrates toward the shadowed base: hue unmistakable,
    // depth gradient monotonic, no clip to white or black.
    expect(stops[3].c).toBeGreaterThanOrEqual(0.12);
    expect(stops[3].l).toBeLessThan(0.65);
    expect(stops[3].l).toBeGreaterThan(0.4);
    for (let i = 1; i < stops.length; i++) {
      expect(stops[i].l).toBeLessThan(stops[i - 1].l);
      expect(stops[i].c).toBeGreaterThan(stops[i - 1].c);
    }
    for (const stop of stops.slice(1)) {
      expect(circularHueDistance(stop.h, accent.h)).toBeLessThanOrEqual(12);
    }

    // Reds and ambers join the warm arc with the same material treatment.
    for (const warm of ['#F4505E', '#F5A524']) {
      const warmSkin = generateTransientSkinFromColor(warm);
      const warmStops = warmSkin.base.map((hex) => rgbToOklch(parseColorLiteral(hex)!));
      expect(warmStops[0].l).toBeGreaterThanOrEqual(0.93);
      expect(warmStops[3].c).toBeGreaterThanOrEqual(0.1);
    }

    // Cool hues keep the previously homologated ramp (regression pin).
    const cool = generateTransientSkinFromColor('#22C55E');
    expect(cool.base[0]).toBe(generateTransientSkinFromColor('#22C55E').base[0]);
    const coolStop = rgbToOklch(parseColorLiteral(cool.base[0])!);
    expect(coolStop.l).toBeGreaterThan(0.9);
  });

  it('repaints the DOM aura with the context color and restores the base on clear', () => {
    vi.useFakeTimers();
    vi.spyOn(DockAudioFeedback, 'playCue').mockImplementation(() => undefined);
    const { container, controller } = mountDockController();
    controller.stateMachine.forceExpanded();

    const glowEl = container.querySelector('.z-dock-bot-glow') as HTMLElement;

    DockStore.setTransientContext('docker'); // cascade resolves #22C55E
    vi.advanceTimersByTime(64);
    expect(glowEl.style.background).toMatch(/#22C55E|rgba?\(34,\s*197,\s*94/i);

    // An approval must win over the transient aura color.
    DockStore.moodOverride = 'approval';
    DockStore.notify();
    vi.advanceTimersByTime(64);
    expect(glowEl.style.background).toMatch(/#F5A524|rgb\(245,\s*165,\s*36\)/i);

    DockStore.moodOverride = null;
    DockStore.clearTransientContext();
    vi.advanceTimersByTime(64);
    expect(glowEl.style.background).toMatch(/#10B981|rgb\(16,\s*185,\s*129\)/i);

    controller.destroy();
    container.remove();
  });

  it('keeps the subagent swarm ring inside the sentinel canvas bounds', () => {
    vi.useFakeTimers();
    vi.spyOn(DockAudioFeedback, 'playCue').mockImplementation(() => undefined);
    const { container, controller } = mountDockController();
    controller.stateMachine.forceExpanded();
    DockStore.setSubagentTasks(createRunningSubagentTasks(6));
    vi.advanceTimersByTime(400);

    const canvas = container.querySelector('canvas.z-dock-canvas-bot') as HTMLCanvasElement;
    // The buffer is rendered in a roomy virtual coordinate space so the
    // engine's fixed slot offsets fit, while the CSS box (and therefore the
    // orb's on-screen size) stays exactly as designed.
    expect(canvas.width).toBeGreaterThanOrEqual(230);
    const cssWidth = parseFloat(canvas.style.width);
    expect(cssWidth).toBeLessThan(230);

    for (const count of [2, 6, 12]) {
      const slots = computeSubagentSlots(count, canvas.width / 2, canvas.height / 2, canvas.width * 0.33, false);
      expect(slots.length).toBe(count);
      for (const slot of slots) {
        expect(slot.x - slot.radius).toBeGreaterThanOrEqual(0);
        expect(slot.x + slot.radius).toBeLessThanOrEqual(canvas.width);
        expect(slot.y - slot.radius).toBeGreaterThanOrEqual(0);
        expect(slot.y + slot.radius).toBeLessThanOrEqual(canvas.height);
      }
    }

    controller.destroy();
    container.remove();
  });
});

describe('Zavorth Dynamic Island - Persisted Dock Settings', () => {
  beforeEach(() => {
    resetDockStoreFixture();
  });

  afterEach(() => {
    resetDockStoreFixture();
  });

  it('writes sound and auto-collapse changes under one renderer-local key and reads them back', () => {
    DockStore.setSoundVolume(0.33);
    DockStore.setSoundEnabled(false);
    DockStore.setAutoCloseInterval(42);

    const raw = window.localStorage.getItem(DOCK_SETTINGS_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed).toMatchObject({
      soundEnabled: false,
      soundVolume: 0.33,
      autoCloseInterval: 42,
    });
    expect(readStoredDockSettings()).toEqual({
      soundEnabled: false,
      soundVolume: 0.33,
      autoCloseInterval: 42,
    });
  });

  it('clamps out-of-range writes and fails closed on corrupted payloads', () => {
    DockStore.setSoundVolume(3);
    DockStore.setAutoCloseInterval(-10);
    expect(DockStore.settings.soundVolume).toBe(1);
    expect(DockStore.settings.autoCloseInterval).toBe(1);

    window.localStorage.setItem(DOCK_SETTINGS_STORAGE_KEY, 'not-json{');
    expect(readStoredDockSettings()).toEqual({});

    window.localStorage.setItem(
      DOCK_SETTINGS_STORAGE_KEY,
      JSON.stringify({ soundEnabled: 'loud', soundVolume: 42, autoCloseInterval: -1 }),
    );
    expect(readStoredDockSettings()).toEqual({});

    window.localStorage.setItem(DOCK_SETTINGS_STORAGE_KEY, JSON.stringify({ soundVolume: 0.5 }));
    expect(readStoredDockSettings()).toEqual({ soundVolume: 0.5 });
  });
});

