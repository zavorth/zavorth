import { describe, expect, it } from 'vitest';
import { clamp, closeCurve, Ease, lerp, Spring, Tracked } from './core/anim';
import {
  botGlowColor,
  botPosition,
  islandSize,
  NOTCH_H,
  NOTCH_W,
  PANEL_H,
  PANEL_W,
} from './core/layout';
import { State } from './core/state';
import { IslandStateMachine } from './island/fsm';
import { UploadSeq, USC } from './upload/sequence';
import { dot, h } from './views/dom';
import { renderIntegrationCard, timeAgo } from './views/integrations';
import type { AgentTask } from './core/state';

describe('Zavorth Dynamic Island - Coucou Core Physics', () => {
  it('harmonic oscillator converges with sub-stepping', () => {
    const s = new Spring(0, 0.5, 0.72);
    s.target = 100;

    for (let i = 0; i < 120; i++) {
      s.step(1 / 60);
    }

    expect(s.value).toBeGreaterThan(95);
    expect(s.value).toBeLessThan(105);
  });

  it('tracked spring transitions through open spring and close curve', () => {
    const t = new Tracked(NOTCH_W);
    expect(t.value).toBe(NOTCH_W);

    t.springTo(640);
    expect(t.animating).toBe(true);
    for (let i = 0; i < 60; i++) {
      t.step(1 / 60);
    }
    expect(t.value).toBeGreaterThan(500);

    t.curveTowards(184, 340, 0);
    expect(t.animating).toBe(true);
    t.step(0.34, 340);
    expect(t.value).toBeCloseTo(184, 0);
  });

  it('cubic bezier and easing evaluate bounds accurately', () => {
    expect(Ease.out(0)).toBe(0);
    expect(Ease.out(1)).toBe(1);
    expect(clamp(150, 0, 100)).toBe(100);
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(closeCurve(0)).toBeCloseTo(0, 5);
    expect(closeCurve(1)).toBeCloseTo(1, 5);
  });
});

describe('Zavorth Dynamic Island - Optical Geometry', () => {
  it('computes correct panel dimensions and notch sizes', () => {
    expect(PANEL_W).toBe(720);
    expect(PANEL_H).toBe(320);

    const hidden = islandSize('hidden', 'overview');
    expect(hidden.w).toBe(NOTCH_W);
    expect(hidden.h).toBe(0);

    const compact = islandSize('compact', 'overview');
    expect(compact.w).toBe(288);
    expect(compact.h).toBe(NOTCH_H);

    const expanded = islandSize('expanded', 'overview');
    expect(expanded.w).toBe(640);
    expect(expanded.h).toBe(160);
  });

  it('calculates Aegis mascot placement in compact and expanded views', () => {
    const compactPos = botPosition('compact', 'overview', 32);
    expect(compactPos.cx).toBe(40);
    expect(compactPos.cy).toBe(16);
    expect(compactPos.diameter).toBe(20);

    const expandedPos = botPosition('expanded', 'overview', 160);
    expect(expandedPos.cx).toBe(68);
    expect(expandedPos.diameter).toBe(58);
  });

  it('returns appropriate emerald glow for active state', () => {
    expect(botGlowColor('working')).toBe('#10B981');
    expect(botGlowColor('error')).toBe('#F4505E');
  });
});

describe('Zavorth Dynamic Island - FSM State Machine', () => {
  it('transitions deterministically between hidden, compact, and expanded', () => {
    const fsm = new IslandStateMachine();
    expect(fsm.state).toBe('hidden');

    let lastTransition: [string, string] | null = null;
    fsm.onTransition = (from, to) => {
      lastTransition = [from, to];
    };

    fsm.mouseEntered();
    expect(fsm.state).toBe('petit');
    expect(lastTransition).toEqual(['hidden', 'petit']);

    fsm.click();
    expect(fsm.state).toBe('home');
    expect(lastTransition).toEqual(['petit', 'home']);

    fsm.forcePetit();
    expect(fsm.state).toBe('petit');
  });
});

describe('Zavorth Dynamic Island - Native App State', () => {
  it('manages task steps and focus selection', () => {
    State.loadTasks();
    expect(State.tasks.length).toBeGreaterThan(0);
    expect(State.focusId).toBe('session_main');

    State.appendStep('session_main', 'Parsing project structure');
    const mainTask = State.focusTask;
    expect(mainTask?.steps).toContain('Parsing project structure');

    State.tasks.push({
      id: 'subagent_research',
      name: 'Researcher',
      color: '#A78BFA',
      state: 'working',
      stepIndex: 0,
      steps: [],
      source: 'subagent',
      isIntegration: true,
    });
    State.setFocus('subagent_research');
    expect(State.focusId).toBe('subagent_research');
  });
});

describe('Zavorth Dynamic Island - Lightweight DOM Engine', () => {
  it('constructs elements and dot badges with zero framework overhead', () => {
    const el = h('div', { class: 'test-card', text: 'Aegis Active' });
    expect(el.className).toBe('test-card');
    expect(el.textContent).toBe('Aegis Active');

    const d = dot('#10B981', 8);
    expect(d.tagName.toLowerCase()).toBe('i');
    expect(d.style.background).toBe('rgb(16, 185, 129)');
  });
});

describe('Zavorth Dynamic Island - Upload Choreography', () => {
  it('computes upload sequence milestones and frame interpolation', () => {
    expect(USC.W).toBe(640);
    expect(USC.ISL_H).toBe(176);

    UploadSeq.enterZone(300, 50);
    expect(UploadSeq.isActive).toBe(true);

    const f = UploadSeq.frame();
    expect(f.d).toBe(USC.D_BOX);
    expect(f.fileVisible).toBe(true);

    UploadSeq.deactivate();
    expect(UploadSeq.isActive).toBe(false);
  });
});

describe('Zavorth Dynamic Island - Integrations & Subagents', () => {
  it('formats relative elapsed time accurately', () => {
    expect(timeAgo(Date.now() - 10000)).toBe('just now');
    expect(timeAgo(Date.now() - 120000)).toBe('2m');
    expect(timeAgo(Date.now() - 7200000)).toBe('2h');
  });

  it('renders native subagent overview and detail cards', () => {
    const task: AgentTask = {
      id: 'subagent_research',
      name: 'Researcher',
      color: '#A78BFA',
      state: 'working',
      stepIndex: 0,
      steps: ['Reading src/app/island.ts', 'Analyzing optics'],
      source: 'subagent',
      isIntegration: true,
    };

    let detailOpened = false;
    const hooks = {
      detailOpen: false,
      openDetail: () => { detailOpened = true; },
      closeDetail: () => {},
      openSettings: () => {},
    };

    const card = renderIntegrationCard(task, hooks);
    expect(card.classList.contains('int-card')).toBe(true);
    expect(card.textContent).toContain('Researcher');
    expect(card.textContent).toContain('Subagent');

    // Test detail view
    const detailCard = renderIntegrationCard(task, { ...hooks, detailOpen: true });
    expect(detailCard.classList.contains('detail')).toBe(true);
    expect(detailCard.textContent).toContain('Running');
    expect(detailCard.textContent).toContain('Reading src/app/island.ts');
  });
});
