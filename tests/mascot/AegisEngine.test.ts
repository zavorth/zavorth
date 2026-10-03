import { describe, it, expect } from 'vitest';
import { Spring, SPRING_PRESETS } from '../../packages/mascot-engine/src/core/SpringKinematics.js';
import { BusyGate } from '../../packages/mascot-engine/src/core/BusyGate.js';
import { AegisSwarmManager } from '../../packages/mascot-engine/src/aegis/AegisSwarm.js';
import { CANONICAL_STATES } from '../../packages/mascot-engine/src/core/StateMachine.js';

describe('SpringKinematics', () => {
  it('converges to target value smoothly and settles', () => {
    const spring = new Spring(0, SPRING_PRESETS.snappy);
    spring.setTarget(100);

    expect(spring.isSettled()).toBe(false);

    // Simulate frames (80 frames @ 16ms = ~1.28s)
    for (let i = 0; i < 80; i++) {
      spring.update(0.016);
    }

    expect(spring.isSettled()).toBe(true);
    expect(Math.abs(spring.value - 100)).toBeLessThan(0.05);
  });
});

describe('BusyGate', () => {
  it('correctly tracks spring activity and sleeps when settled', () => {
    const gate = new BusyGate();
    const spring = new Spring(0, SPRING_PRESETS.snappy);
    gate.register(spring);

    expect(gate.isBusy()).toBe(false);

    spring.setTarget(50);
    expect(gate.isBusy()).toBe(true);

    // Advance simulation until settled (80 frames)
    for (let i = 0; i < 80; i++) {
      spring.update(0.016);
    }

    expect(gate.isBusy()).toBe(false);
  });
});

describe('AegisSwarmManager', () => {
  it('handles 1 to 32 adaptive subagent scaling', () => {
    const swarm = new AegisSwarmManager();

    // Scale to 2 (Tier 1: Duo)
    swarm.setSubagentCount(2);
    expect(swarm.subagents.filter((s) => s.state === 'active').length).toBe(2);

    // Scale to 6 (Tier 2: Hexagon)
    swarm.setSubagentCount(6);
    expect(swarm.subagents.filter((s) => s.state === 'active').length).toBe(6);

    // Scale to 16 (Tier 3: Halo)
    swarm.setSubagentCount(16);
    expect(swarm.subagents.filter((s) => s.state === 'active').length).toBe(16);

    // Scale to 32 (Tier 4: Nebula)
    swarm.setSubagentCount(32);
    expect(swarm.subagents.filter((s) => s.state === 'active').length).toBe(32);

    // Complete one drone
    const completed = swarm.completeOne();
    expect(completed).not.toBeNull();
    expect(completed?.state).toBe('completing');

    // Fail one drone
    const failed = swarm.failOne();
    expect(failed).not.toBeNull();
    expect(failed?.state).toBe('failing');

    // Run simulation frames
    for (let f = 0; f < 80; f++) {
      swarm.update(0.016, 240, 240, 180);
    }

    // Dead drones should be filtered out
    expect(swarm.subagents.some((s) => s.state === 'dead')).toBe(false);
  });
});

describe('Canonical States', () => {
  it('defines 13 valid canonical states with complete styling contracts', () => {
    const states = Object.keys(CANONICAL_STATES);
    expect(states.length).toBe(13);
    expect(states).toContain('idle');
    expect(states).toContain('working');
    expect(states).toContain('thinking');
    expect(states).toContain('approval');
    expect(states).toContain('streaming');
  });
});
