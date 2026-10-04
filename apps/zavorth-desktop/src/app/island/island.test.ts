import { describe, expect, it } from 'vitest';
import {
  computeDockDimensions,
  computeSentinelPlacement,
  DOCK_GEOMETRY,
  resolveSentinelGlowColor,
} from './domain/DockGeometry';
import { AgentExecutionTask } from './domain/AgentExecutionTask';
import { DockStateMachine } from './domain/DockStateMachine';
import { DockStore } from './domain/DockStateStore';
import {
  clampScalar,
  createCubicBezierSolver,
  lerpScalar,
  MotionCurves,
  SmoothCollapseCurve,
} from './motion/Interpolation';
import { SpringSimulation, TrackedScalar } from './motion/SpringPhysics';
import {
  computeIngestionFrame,
  computeIngestionProgress,
  INGESTION_METRICS,
} from './infrastructure/IngestionSequenceEngine';
import {
  createElement,
  createIndicatorDot,
} from './presentation/components/ElementBuilder';
import {
  renderAgnosticDetailCard,
  renderAgnosticEntityCard,
  renderAgnosticOverviewCard,
} from './presentation/view-registry/AgnosticEntityCard';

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
