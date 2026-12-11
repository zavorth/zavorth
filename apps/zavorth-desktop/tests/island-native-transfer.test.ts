import { describe, expect, it } from 'vitest';
import { DockStateMachine } from '../src/app/island/domain/DockStateMachine';
import { computeDockDimensions, computeSentinelPlacement } from '../src/app/island/domain/DockGeometry';
import {
  computeClickThroughState,
  getCenteredIslandOverlayBounds,
  getExpandedDefaultIslandRect,
  getIdleCollapsedIslandRect,
} from '../electron/surfaces/island-geometry';
import {
  describeHotkeyActions,
  isValidAccelerator,
  resolveEffectiveCombos,
  sanitizeHotkeyOverrides,
} from '../electron/surfaces/island-hotkeys';

describe('Native Dynamic Island faithful transfer', () => {
  it('drives DockStateMachine presence transitions and computes spring target dimensions', () => {
    const machine = new DockStateMachine();
    expect(machine.state).toBe('hidden');
    machine.handlePointerEnter();
    expect(machine.state).toBe('compact');
    machine.handleClick();
    expect(machine.state).toBe('expanded');

    const compactDims = computeDockDimensions('compact', 'overview');
    const expandedDims = computeDockDimensions('expanded', 'approval');
    expect(compactDims.height).toBe(32);
    expect(expandedDims.width).toBe(640);
    expect(expandedDims.height).toBeGreaterThan(compactDims.height);

    const orbPlacement = computeSentinelPlacement('expanded', 'uploading', expandedDims.height, 0.5);
    expect(orbPlacement.centerX).toBeGreaterThan(200);
  });

  it('computes overlay bounds and click-through hit testing accurately', () => {
    const bounds = getCenteredIslandOverlayBounds({ width: 1920, height: 1080 });
    expect(bounds.x).toBe(600);
    expect(bounds.y).toBe(0);

    // Display origin (secondary display) must offset the centered position.
    const offsetBounds = getCenteredIslandOverlayBounds({ x: 100, y: 50, width: 1920, height: 1080 });
    expect(offsetBounds.x).toBe(700);
    expect(offsetBounds.y).toBe(50);

    const collapsed = getIdleCollapsedIslandRect();
    expect(collapsed.w).toBe(288);
    const expanded = getExpandedDefaultIslandRect();
    expect(expanded.w).toBeGreaterThan(collapsed.w);

    const inside = computeClickThroughState(bounds.x + collapsed.x + 10, 12, bounds, collapsed);
    expect(inside.forward).toBe(false);
    expect(inside.hitTest).toBe(true);

    const outside = computeClickThroughState(bounds.x + 10, 260, bounds, collapsed);
    expect(outside.forward).toBe(true);
    expect(outside.hitTest).toBe(false);
  });

  it('validates accelerators and applies exclusive hotkey overrides', () => {
    expect(isValidAccelerator('CommandOrControl+Alt+I')).toBe(true);
    expect(isValidAccelerator('Shift')).toBe(false);

    const clean = sanitizeHotkeyOverrides({
      'island.toggle': 'CommandOrControl+Alt+Space',
      'island.dictate': 'invalid-chord',
    });
    expect(clean).toEqual({ 'island.toggle': 'CommandOrControl+Alt+Space' });

    const effective = resolveEffectiveCombos(clean['island.toggle'], ['CommandOrControl+Shift+Space', 'F8']);
    expect(effective).toEqual(['CommandOrControl+Alt+Space']);

    const state = describeHotkeyActions(clean, { 'island.toggle': ['CommandOrControl+Alt+Space'], 'island.dictate': ['F9'] });
    expect(state.actions).toHaveLength(2);
    expect(state.actions[0]?.taken).toEqual([]);
  });
});
