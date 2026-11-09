import { describe, it, expect, beforeEach } from 'vitest';
import {
  staticMascotPose,
  lerpMascotPose,
  createMascotPose,
  type MascotMoodId,
} from './mascot-pose.js';
import {
  MascotLifecycleSyncService,
  type AgentLifecycleEventKind,
} from './MascotLifecycleSyncService.js';

describe('Mascot Engine - 13 Emotional Moods & Geometry Poses', () => {
  const ALL_13_MOODS: readonly MascotMoodId[] = [
    'idle',
    'thinking',
    'coding',
    'browsing',
    'processing',
    'eureka',
    'confused',
    'approval-pending',
    'listening',
    'greeting',
    'success',
    'error',
    'sleeping',
  ];

  it('generates distinct, valid bounded poses for all 13 emotional moods', () => {
    expect(ALL_13_MOODS).toHaveLength(13);

    for (const mood of ALL_13_MOODS) {
      const pose = staticMascotPose(mood);
      expect(pose).toBeDefined();
      expect(pose.eyeOpen).toBeGreaterThanOrEqual(0);
      expect(pose.eyeOpen).toBeLessThanOrEqual(1);
      expect(pose.glow).toBeGreaterThanOrEqual(0);
      expect(pose.glow).toBeLessThanOrEqual(1);
      expect(pose.leftArmRaise).toBeGreaterThanOrEqual(0);
      expect(pose.leftArmRaise).toBeLessThanOrEqual(1);
      expect(pose.rightArmRaise).toBeGreaterThanOrEqual(0);
      expect(pose.rightArmRaise).toBeLessThanOrEqual(1);
    }
  });

  it('correctly models specific emotional nuances', () => {
    const sleepingPose = staticMascotPose('sleeping');
    expect(sleepingPose.eyeOpen).toBe(0);
    expect(sleepingPose.glow).toBeLessThan(0.3);

    const eurekaPose = staticMascotPose('eureka');
    expect(eurekaPose.glow).toBeCloseTo(0.98, 2);
    expect(eurekaPose.leftArmRaise).toBeGreaterThan(0.8);
    expect(eurekaPose.rightArmRaise).toBeGreaterThan(0.8);

    const listeningPose = staticMascotPose('listening');
    expect(listeningPose.antennaWag).toBeGreaterThan(0.2);
    expect(listeningPose.tilt).toBeCloseTo(0.22, 2);

    const codingPose = staticMascotPose('coding');
    expect(codingPose.leftArmRaise).toBeCloseTo(0.32, 2);
    expect(codingPose.rightArmRaise).toBeCloseTo(0.32, 2);

    const approvalPose = staticMascotPose('approval-pending');
    expect(approvalPose.tilt).toBeCloseTo(0.22, 2);
    expect(approvalPose.leftArmRaise).toBeGreaterThan(0.4);
  });

  it('smoothly interpolates poses via lerpMascotPose without boundary violations', () => {
    const idle = staticMascotPose('idle');
    const eureka = staticMascotPose('eureka');

    const startPose = lerpMascotPose(idle, eureka, 0);
    expect(startPose.glow).toBeCloseTo(idle.glow, 2);
    expect(startPose.leftArmRaise).toBeCloseTo(idle.leftArmRaise, 2);

    const endPose = lerpMascotPose(idle, eureka, 1);
    expect(endPose.glow).toBeCloseTo(eureka.glow, 2);
    expect(endPose.leftArmRaise).toBeCloseTo(eureka.leftArmRaise, 2);

    const midPose = lerpMascotPose(idle, eureka, 0.5);
    const expectedGlow = (idle.glow + eureka.glow) / 2;
    expect(midPose.glow).toBeCloseTo(expectedGlow, 2);
  });
});

describe('MascotLifecycleSyncService - Dynamic Island & Agent Event Synchronization', () => {
  let service: MascotLifecycleSyncService;

  beforeEach(() => {
    service = new MascotLifecycleSyncService();
  });

  it('starts in idle mood and produces base idle pose', () => {
    expect(service.getCurrentMood()).toBe('idle');
    const pose = service.getCurrentPose();
    expect(pose.eyeOpen).toBe(1);
  });

  it('dispatches core agent events across all primary lifecycle stages', () => {
    const eventTransitions: Array<[AgentLifecycleEventKind, MascotMoodId]> = [
      ['listening_started', 'listening'],
      ['thought_generating', 'thinking'],
      ['code_execution_started', 'coding'],
      ['web_browsing_started', 'browsing'],
      ['background_processing', 'processing'],
      ['approval_requested', 'approval-pending'],
      ['approval_resolved', 'idle'],
      ['eureka_discovery', 'eureka'],
      ['greeting_user', 'greeting'],
      ['turn_completed_success', 'success'],
      ['turn_completed_error', 'error'],
      ['question_confused', 'confused'],
      ['sleep_inactivity', 'sleeping'],
      ['wake_up', 'idle'],
    ];

    for (const [kind, expectedMood] of eventTransitions) {
      const resultingMood = service.dispatch({ kind });
      expect(resultingMood).toBe(expectedMood);
      expect(service.getCurrentMood()).toBe(expectedMood);
    }
  });

  it('synchronizes dynamically from Dynamic Island state payloads', () => {
    expect(
      service.syncFromIslandState({
        approvalRequest: { id: 'appr-1' },
      }),
    ).toBe('approval-pending');

    expect(
      service.syncFromIslandState({
        moodOverride: 'ratelimit',
      }),
    ).toBe('error');

    expect(
      service.syncFromIslandState({
        isBusy: true,
        subagents: [{ currentTool: 'web_search_browser' }],
      }),
    ).toBe('browsing');

    expect(
      service.syncFromIslandState({
        isBusy: true,
        subagents: [{ currentTool: 'execute_bash_command' }],
      }),
    ).toBe('coding');

    expect(
      service.syncFromIslandState({
        isBusy: true,
        subagents: [{ currentTool: 'internal_planning_synthesizer' }],
      }),
    ).toBe('thinking');

    expect(
      service.syncFromIslandState({
        isAwaiting: true,
      }),
    ).toBe('listening');

    expect(
      service.syncFromIslandState({
        isBusy: false,
        isAwaiting: false,
      }),
    ).toBe('idle');
  });

  it('notifies subscribers upon mood transition and supports clean unsubscribe', () => {
    const receivedMoods: MascotMoodId[] = [];
    const unsubscribe = service.subscribe((mood) => {
      receivedMoods.push(mood);
    });

    service.setMood('thinking');
    service.setMood('coding');
    service.setMood('eureka');

    expect(receivedMoods).toEqual(['thinking', 'coding', 'eureka']);

    unsubscribe();
    service.setMood('idle');
    expect(receivedMoods).toHaveLength(3);
  });

  it('interpolates smooth transition to a target mood pose', () => {
    service.setMood('idle');
    const midPose = service.interpolateTransition('sleeping', 0.5);

    const idlePose = staticMascotPose('idle');
    const sleepPose = staticMascotPose('sleeping');

    expect(midPose.eyeOpen).toBeCloseTo((idlePose.eyeOpen + sleepPose.eyeOpen) / 2, 2);
    expect(midPose.glow).toBeCloseTo((idlePose.glow + sleepPose.glow) / 2, 2);
  });
});
