import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT_BINDINGS_STORAGE_KEY,
  DockStore,
  INITIAL_DOCK_SETTINGS,
  readStoredContextBindings,
} from '../../src/app/island/domain/DockStateStore';
import {
  categorizeToolId,
  CONTEXT_TOOL_CATEGORIES,
  humanizeContextLabel,
  isContextCategoryId,
  normalizeContextTarget,
  resolveContextColor,
  type ContextColorBinding,
} from '../../src/app/island/domain/context-color';
import { generateSkinFromColor, generateTransientSkinFromColor } from '../../src/app/island/domain/skin-generator';
import {
  ISLAND_SET_CONTEXT_COLOR_TOOL,
  ISLAND_SET_CONTEXT_COLOR_TOOL_NAME,
  isIslandSetContextColorParams,
} from '../../src/app/island/domain/island-tools';
import {
  resolveSentinelMood,
  ZavorthDockController,
} from '../../src/app/island/presentation/controllers/ZavorthDockController';
import {
  buildDockSettingsView,
  type DockPresenterStateSource,
} from '../../src/app/island/presentation/view-registry/DockViewRegistry';

// jsdom ships no canvas 2D backend; the aura renderer is out of scope here.
vi.mock('../../src/app/island/infrastructure/ParticleCanvasRenderer', () => ({
  ParticleCanvasRenderer: class {
    spawnAuraBurst(): void {}
    renderFrame(): void {}
  },
}));

// The dock render loop schedules frames through rAF; jsdom may not provide it,
// so fall back to a timer-backed frame source for these tests.
if (typeof requestAnimationFrame !== 'function') {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 16) as unknown as number,
  );
}

function resetContextFixture(): void {
  DockStore.activeContext = null;
  DockStore.settings.skinDeck = INITIAL_DOCK_SETTINGS.skinDeck;
  DockStore.settings.contextBindings = [];
  DockStore.moodOverride = null;
  DockStore.pendingApproval = null;
  DockStore.activeView = 'overview';
  DockStore.settings.absenceInterval = INITIAL_DOCK_SETTINGS.absenceInterval;
  DockStore.setSubagentTasks([]);
  window.localStorage.removeItem(CONTEXT_BINDINGS_STORAGE_KEY);
}

function mountDockController(): { container: HTMLDivElement; controller: ZavorthDockController } {
  const container = document.createElement('div');
  document.body.append(container);
  const controller = new ZavorthDockController(container);
  return { container, controller };
}

function enginePalette(controller: ZavorthDockController): { name: string; glow: string } {
  return (
    controller as unknown as {
      sentinelEngine: { palette: { name: string; glow: string } };
    }
  ).sentinelEngine.palette;
}

function engineState(controller: ZavorthDockController): string {
  return (controller as unknown as { sentinelEngine: { state: string } }).sentinelEngine.state;
}

function buildSettingsState(
  overrides: Partial<DockPresenterStateSource>,
): () => DockPresenterStateSource {
  const snapshot: DockPresenterStateSource = {
    activeView: 'settings',
    focusedTask: null,
    secondaryTasks: [],
    isSoundActive: true,
    audioGain: 0.12,
    autoCollapseSeconds: 15,
    skinDeck: INITIAL_DOCK_SETTINGS.skinDeck,
    isDragOver: false,
    uploadProgressFraction: 0,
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

describe('Context Telemetry - Tool Categorization Table', () => {
  it('routes the factory example drivers to their categories', () => {
    expect(categorizeToolId('bash')).toBe('terminal');
    expect(categorizeToolId('brave')).toBe('browser');
    expect(categorizeToolId('docker')).toBe('terminal');
    expect(categorizeToolId('terminal')).toBe('terminal');
    expect(categorizeToolId('shell')).toBe('terminal');
    expect(categorizeToolId('browser')).toBe('browser');
    expect(categorizeToolId('file')).toBe('filesystem');
    expect(categorizeToolId('fs')).toBe('filesystem');
    expect(categorizeToolId('filesystem')).toBe('filesystem');
  });

  it('matches token boundaries, not raw substrings', () => {
    expect(categorizeToolId('vscode')).toBe('internal'); // 'code' inside 'vscode' must not match
    expect(categorizeToolId('digit_read')).toBe('filesystem'); // 'git' inside 'digit' must not match
    expect(categorizeToolId('gui_takeover')).toBe('gui');
    expect(categorizeToolId('desktop_click')).toBe('gui');
    expect(categorizeToolId('http_request')).toBe('browser');
    expect(categorizeToolId('read_file')).toBe('filesystem');
    expect(categorizeToolId('write_file')).toBe('filesystem');
    expect(categorizeToolId('open_browser')).toBe('browser');
  });

  it('treats reasoning and unknown tools as internal, and normalizes case', () => {
    expect(categorizeToolId('reasoning')).toBe('internal');
    expect(categorizeToolId('plan')).toBe('internal');
    expect(categorizeToolId('DOCKER')).toBe('terminal');
    expect(categorizeToolId('Brave-Browser')).toBe('browser');
    expect(categorizeToolId('')).toBe('internal');
    expect(categorizeToolId('weird-unknown-tool')).toBe('internal');
  });

  it('exposes the four tool-facing factory categories with documented defaults', () => {
    expect(CONTEXT_TOOL_CATEGORIES.map((c) => c.category)).toEqual([
      'browser',
      'terminal',
      'filesystem',
      'gui',
    ]);
    expect(resolveContextColor([], 'brave', undefined, '#10B981')).toMatchObject({
      color: '#FF5A00',
      source: 'factory',
    });
    expect(resolveContextColor([], 'bash', undefined, '#10B981')).toMatchObject({
      color: '#22C55E',
      source: 'factory',
    });
    expect(resolveContextColor([], 'read_file', undefined, '#10B981')).toMatchObject({
      color: '#0284C7',
      source: 'factory',
    });
    expect(resolveContextColor([], 'gui_takeover', undefined, '#10B981')).toMatchObject({
      color: '#A855F7',
      source: 'factory',
    });
  });

  it('reserves the category ids and humanizes labels safely', () => {
    for (const id of ['internal', 'browser', 'terminal', 'filesystem', 'gui']) {
      expect(isContextCategoryId(id)).toBe(true);
    }
    expect(isContextCategoryId('docker')).toBe(false);
    expect(humanizeContextLabel('docker_compose')).toBe('Docker Compose');
    expect(humanizeContextLabel('  brave ')).toBe('Brave');
    expect(normalizeContextTarget('  Docker ')).toBe('docker');
  });
});

describe('Context Telemetry - Resolution Cascade (1 > 2 > 3 > 4)', () => {
  const BASE = '#10B981';

  it('rung 1: a driver override wins over everything below', () => {
    const bindings: ContextColorBinding[] = [
      { targetId: 'browser', baseColor: '#EC4899', label: 'Pink Browser', isCategory: true },
      { targetId: 'brave', baseColor: '#0DB7ED', label: 'Brave Driver' },
    ];
    expect(resolveContextColor(bindings, 'brave', undefined, BASE)).toEqual({
      color: '#0DB7ED',
      label: 'Brave Driver',
      source: 'driver',
    });
  });

  it('rung 2: a category customization wins over factory defaults', () => {
    const bindings: ContextColorBinding[] = [
      { targetId: 'browser', baseColor: '#EC4899', label: 'Pink Browser', isCategory: true },
    ];
    expect(resolveContextColor(bindings, 'brave', undefined, BASE)).toEqual({
      color: '#EC4899',
      label: 'Pink Browser',
      source: 'category',
    });
    // A driver outside the customized category still uses its factory color.
    expect(resolveContextColor(bindings, 'bash', undefined, BASE)).toMatchObject({
      color: '#22C55E',
      source: 'factory',
    });
  });

  it('rung 3: factory defaults resolve without any configuration', () => {
    expect(resolveContextColor([], 'docker', undefined, BASE)).toEqual({
      color: '#22C55E',
      label: 'Terminal / Exec',
      source: 'factory',
    });
  });

  it('rung 4: internal and unknown tools fall back to the operator base color', () => {
    expect(resolveContextColor([], 'zavorth-reasoning', undefined, '#FDE047')).toEqual({
      color: '#FDE047',
      label: 'Zavorth Reasoning',
      source: 'base',
    });
    expect(resolveContextColor([], 'weirdtool', undefined, BASE)).toEqual({
      color: BASE,
      label: 'Weirdtool',
      source: 'base',
    });
  });

  it('treats bindings with unparseable colors as absent (fail-closed)', () => {
    const bindings: ContextColorBinding[] = [
      { targetId: 'brave', baseColor: 'javascript:alert(1)', label: 'Hostile' },
      { targetId: 'browser', baseColor: 'not-a-color', label: 'Broken', isCategory: true },
    ];
    expect(resolveContextColor(bindings, 'brave', undefined, BASE)).toMatchObject({
      color: '#FF5A00',
      source: 'factory',
    });
  });

  it('accepts named CSS colors inside bindings and canonicalizes them', () => {
    const bindings: ContextColorBinding[] = [
      { targetId: 'docker', baseColor: 'darkblue', label: 'Docker' },
    ];
    expect(resolveContextColor(bindings, 'docker', undefined, BASE)).toEqual({
      color: '#00008B',
      label: 'Docker',
      source: 'driver',
    });
  });

  it('an explicit category argument overrides the inferred one', () => {
    expect(resolveContextColor([], 'docker', 'browser', BASE)).toMatchObject({
      color: '#FF5A00',
      source: 'factory',
    });
  });
});

describe('Context Telemetry - DockStore Cascade', () => {
  beforeEach(() => {
    resetContextFixture();
  });

  afterEach(() => {
    resetContextFixture();
  });

  it('resolves through the store settings with the persisted base color', () => {
    expect(DockStore.resolveContextOrbColor('bash')).toMatchObject({
      color: '#22C55E',
      source: 'factory',
    });

    DockStore.handleSetContextColor({ target: 'bash', color: 'crimson' });
    expect(DockStore.resolveContextOrbColor('bash')).toMatchObject({
      color: '#DC143C',
      source: 'driver',
    });

    DockStore.removeContextBinding('bash');
    expect(DockStore.resolveContextOrbColor('bash')).toMatchObject({
      color: '#22C55E',
      source: 'factory',
    });
  });

  it('falls back to the operator rest color when the base deck changes', () => {
    DockStore.applySkinDeck(generateSkinFromColor('#FDE047', 'Sol'));
    expect(DockStore.resolveContextOrbColor('mystery-tool')).toMatchObject({
      color: '#FDE047',
      source: 'base',
    });
  });
});

describe('Context Telemetry - Transient Context Lifecycle', () => {
  beforeEach(() => {
    resetContextFixture();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetContextFixture();
  });

  it('signals the active capability and derives the transient skin deterministically', () => {
    DockStore.setTransientContext('docker');
    expect(DockStore.activeContext).not.toBeNull();
    expect(DockStore.activeContext).toMatchObject({
      toolId: 'docker',
      category: 'terminal',
      label: 'Terminal / Exec',
      color: '#22C55E',
    });
    expect(DockStore.activeContext?.skin).toEqual(
      generateTransientSkinFromColor('#22C55E', 'Terminal / Exec'),
    );
    // The base deck is never clobbered by a transient context.
    expect(DockStore.settings.skinDeck).toBe(INITIAL_DOCK_SETTINGS.skinDeck);
  });

  it('honors an explicit category argument and driver bindings via the cascade', () => {
    DockStore.handleSetContextColor({
      target: 'docker',
      color: 'darkblue',
      label: 'Docker Container Engine',
    });
    DockStore.setTransientContext('docker');
    expect(DockStore.activeContext).toMatchObject({
      label: 'Docker Container Engine',
      color: '#00008B',
    });

    // Explicit category wins for a tool with no driver binding of its own.
    DockStore.setTransientContext('internal_probe', 'browser');
    expect(DockStore.activeContext).toMatchObject({
      category: 'browser',
      color: '#FF5A00',
      label: 'Browser / Web',
    });
  });

  it('notifies subscribers on set and clear, and clear is idempotent', () => {
    let notifications = 0;
    const unsubscribe = DockStore.subscribe(() => {
      notifications += 1;
    });

    DockStore.setTransientContext('brave');
    expect(notifications).toBe(1);
    DockStore.clearTransientContext();
    expect(notifications).toBe(2);
    DockStore.clearTransientContext();
    expect(notifications).toBe(2);

    unsubscribe();
  });

  it('paints the sentinel engine with the transient skin and restores the base on clear', () => {
    const { container, controller } = mountDockController();
    const base = enginePalette(controller);
    expect(base.name).toBe(INITIAL_DOCK_SETTINGS.skinDeck.name);

    DockStore.setTransientContext('docker');
    const transient = enginePalette(controller);
    expect(transient.name).toBe('Terminal / Exec');
    expect(transient.glow).toBe('#22C55E');

    DockStore.clearTransientContext();
    expect(enginePalette(controller).name).toBe(INITIAL_DOCK_SETTINGS.skinDeck.name);

    controller.destroy();
    container.remove();
  });

  it('keeps the transient skin alive while the base deck changes underneath', () => {
    const { container, controller } = mountDockController();

    DockStore.setTransientContext('docker');
    const navyBase = generateSkinFromColor('#123456', 'Navy Base');
    DockStore.applySkinDeck(navyBase);

    expect(DockStore.settings.skinDeck).toBe(navyBase);
    expect(enginePalette(controller).name).toBe('Terminal / Exec');

    DockStore.clearTransientContext();
    expect(enginePalette(controller).name).toBe('Navy Base');

    controller.destroy();
    container.remove();
  });

  it('wakes a sleeping sentinel and mirrors the capability label on the compact strip', () => {
    vi.useFakeTimers();
    DockStore.settings.absenceInterval = 2;
    const { container, controller } = mountDockController();

    vi.advanceTimersByTime(2_001);
    expect(DockStore.moodOverride).toBe('sleeping');

    DockStore.setTransientContext('docker');
    expect(DockStore.moodOverride).toBeNull();
    expect(DockStore.activeContext?.label).toBe('Terminal / Exec');
    const compactStatus = container.querySelector(
      '.z-dock-compact-status',
    ) as HTMLElement | null;
    expect(compactStatus?.textContent).toBe('Terminal / Exec');

    controller.destroy();
    container.remove();
  });

  it('does not fall asleep while a tool holds the wheel', () => {
    vi.useFakeTimers();
    DockStore.settings.absenceInterval = 2;
    const { container, controller } = mountDockController();

    DockStore.setTransientContext('brave');
    vi.advanceTimersByTime(5_001);
    expect(DockStore.moodOverride).toBeNull();

    controller.destroy();
    container.remove();
  });

  it('mandatory attention moods still outrank the transient context on the engine', () => {
    vi.useFakeTimers();
    const { container, controller } = mountDockController();

    DockStore.setTransientContext('docker');
    vi.advanceTimersByTime(20);
    expect(engineState(controller)).toBe('working');

    DockStore.moodOverride = 'approval';
    DockStore.notify();
    vi.advanceTimersByTime(20);
    expect(engineState(controller)).toBe('approval');

    DockStore.moodOverride = null;
    DockStore.setView('error');
    vi.advanceTimersByTime(20);
    expect(engineState(controller)).toBe('error');

    DockStore.setView('overview');
    controller.destroy();
    container.remove();
  });

  it('leaves no orphan timers behind after dispose', () => {
    vi.useFakeTimers();
    DockStore.settings.absenceInterval = 2;
    const { container, controller } = mountDockController();

    DockStore.setTransientContext('docker');
    DockStore.clearTransientContext();
    DockStore.setTransientContext('brave');

    controller.destroy();
    container.remove();
    vi.advanceTimersByTime(100); // flush any in-flight frame callbacks
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Context Telemetry - Sentinel Mood Policy', () => {
  it('a transient context outranks rest moods but never mandatory attention', () => {
    expect(resolveSentinelMood('sleeping', 'overview', false, true)).toBe('working');
    expect(resolveSentinelMood(null, 'overview', false, true)).toBe('working');
    expect(resolveSentinelMood('approval', 'overview', false, true)).toBe('approval');
    expect(resolveSentinelMood('question', 'overview', false, true)).toBe('question');
    expect(resolveSentinelMood('error', 'overview', false, true)).toBe('error');
    expect(resolveSentinelMood('ratelimit', 'overview', false, true)).toBe('ratelimit');
    expect(resolveSentinelMood(null, 'approval', false, true)).toBe('approval');
    expect(resolveSentinelMood(null, 'error', false, true)).toBe('error');
    expect(resolveSentinelMood(null, 'question', false, true)).toBe('question');
  });

  it('preserves the resting behavior when no transient context is active', () => {
    expect(resolveSentinelMood('sleeping', 'overview', true, false)).toBe('sleeping');
    expect(resolveSentinelMood('sleeping', 'approval', false, false)).toBe('sleeping');
    expect(resolveSentinelMood(null, 'overview', true, false)).toBe('working');
    expect(resolveSentinelMood(null, 'overview', false, false)).toBe('idle');
  });

  it('keeps cognition overrides visible while telemetry paints the skin', () => {
    expect(resolveSentinelMood('thinking', 'overview', false, true)).toBe('thinking');
    expect(resolveSentinelMood('searching', 'overview', false, true)).toBe('searching');
    expect(resolveSentinelMood('dizzy', 'overview', false, true)).toBe('dizzy');
  });
});

describe('Context Telemetry - Binding Persistence', () => {
  beforeEach(() => {
    resetContextFixture();
  });

  afterEach(() => {
    resetContextFixture();
  });

  it('persists bindings under the island storage key and reloads them', () => {
    DockStore.handleSetContextColor({
      target: 'docker',
      color: '#0DB7ED',
      label: 'Docker Container Engine',
    });
    DockStore.handleSetContextColor({ target: 'terminal', color: 'darkblue' });

    const stored = window.localStorage.getItem(CONTEXT_BINDINGS_STORAGE_KEY);
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored as string)).toEqual([
      { targetId: 'docker', baseColor: '#0DB7ED', label: 'Docker Container Engine' },
      { targetId: 'terminal', baseColor: '#00008B', label: 'Terminal / Exec', isCategory: true },
    ]);

    const reloaded = readStoredContextBindings();
    expect(reloaded).toHaveLength(2);
    expect(reloaded[1].isCategory).toBe(true);
  });

  it('returns a clean default when the stored JSON is corrupted', () => {
    window.localStorage.setItem(CONTEXT_BINDINGS_STORAGE_KEY, '{not json');
    expect(readStoredContextBindings()).toEqual([]);
  });

  it('returns a clean default for non-array payloads', () => {
    window.localStorage.setItem(CONTEXT_BINDINGS_STORAGE_KEY, '"nope"');
    expect(readStoredContextBindings()).toEqual([]);
    window.localStorage.setItem(CONTEXT_BINDINGS_STORAGE_KEY, '{"a":1}');
    expect(readStoredContextBindings()).toEqual([]);
  });

  it('drops invalid entries while keeping their valid siblings', () => {
    window.localStorage.setItem(
      CONTEXT_BINDINGS_STORAGE_KEY,
      JSON.stringify([
        { targetId: 'brave', baseColor: '#FF5A00', label: 'Brave' },
        { targetId: '', baseColor: '#FFF', label: 'Empty target' },
        { targetId: 'hostile', baseColor: 'javascript:alert(1)', label: 'Hostile' },
        { targetId: 'no-label', baseColor: '#FFF' },
        { targetId: 'bad-isCategory', baseColor: '#FFF', label: 'X', isCategory: 'yes' },
        'just a string',
      ]),
    );
    expect(readStoredContextBindings()).toEqual([
      { targetId: 'brave', baseColor: '#FF5A00', label: 'Brave' },
    ]);
  });

  it('survives reload with the cascade intact', () => {
    DockStore.handleSetContextColor({ target: 'brave', color: '#EC4899' });
    const reloaded = readStoredContextBindings();
    expect(
      resolveContextColor(reloaded, 'brave', undefined, INITIAL_DOCK_SETTINGS.skinDeck.glow),
    ).toMatchObject({ color: '#EC4899', source: 'driver' });
  });
});

describe('Context Telemetry - island_set_context_color Tool Handler', () => {
  beforeEach(() => {
    resetContextFixture();
  });

  afterEach(() => {
    resetContextFixture();
  });

  it('exposes a formal, registration-ready tool contract', () => {
    expect(ISLAND_SET_CONTEXT_COLOR_TOOL.name).toBe(ISLAND_SET_CONTEXT_COLOR_TOOL_NAME);
    expect(ISLAND_SET_CONTEXT_COLOR_TOOL.parameters.required).toEqual(['target', 'color']);
    expect(isIslandSetContextColorParams({ target: 'docker', color: '#0DB7ED' })).toBe(true);
    expect(isIslandSetContextColorParams({ target: '', color: '#0DB7ED' })).toBe(false);
    expect(isIslandSetContextColorParams({ target: 'docker' })).toBe(false);
    expect(isIslandSetContextColorParams('nonsense')).toBe(false);
    expect(isIslandSetContextColorParams(null)).toBe(false);
    expect(isIslandSetContextColorParams({ target: 'docker', color: '#0DB7ED', label: 42 })).toBe(false);
  });

  it('creates, persists, and confirms a driver binding with a named color', () => {
    const result = DockStore.handleSetContextColor({
      target: 'docker',
      color: 'darkblue',
      label: 'Docker Container Engine',
    });
    expect(result).toEqual({
      ok: true,
      target: 'docker',
      isCategory: false,
      resolvedColor: '#00008B',
      label: 'Docker Container Engine',
    });
    expect(DockStore.settings.contextBindings).toEqual([
      { targetId: 'docker', baseColor: '#00008B', label: 'Docker Container Engine' },
    ]);
    expect(readStoredContextBindings()).toHaveLength(1);
  });

  it('creates category bindings for reserved category ids with default labels', () => {
    const result = DockStore.handleSetContextColor({ target: 'terminal', color: '#FF00FF' });
    expect(result).toEqual({
      ok: true,
      target: 'terminal',
      isCategory: true,
      resolvedColor: '#FF00FF',
      label: 'Terminal / Exec',
    });
  });

  it('humanizes a missing label for driver bindings', () => {
    const result = DockStore.handleSetContextColor({ target: 'brave-browser', color: 'teal' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.label).toBe('Brave Browser');
      expect(result.resolvedColor).toBe('#008080');
    }
  });

  it('updates an existing binding instead of duplicating it', () => {
    DockStore.handleSetContextColor({ target: 'docker', color: '#0DB7ED' });
    const second = DockStore.handleSetContextColor({ target: 'Docker ', color: 'crimson' });
    expect(second.ok).toBe(true);
    expect(DockStore.settings.contextBindings).toHaveLength(1);
    expect(DockStore.settings.contextBindings[0].baseColor).toBe('#DC143C');
  });

  it('rejects an invalid color with a typed failure and persists nothing', () => {
    const before = DockStore.settings.contextBindings.length;
    const result = DockStore.handleSetContextColor({
      target: 'docker',
      color: 'javascript:alert(1)',
    });
    expect(result).toEqual({
      ok: false,
      code: 'invalid_color',
      message: expect.stringContaining('Unrecognized color'),
    });
    expect(DockStore.settings.contextBindings).toHaveLength(before);
    expect(window.localStorage.getItem(CONTEXT_BINDINGS_STORAGE_KEY)).toBeNull();
  });

  it('rejects malformed parameters with a typed target failure', () => {
    expect(DockStore.handleSetContextColor(null)).toMatchObject({ ok: false, code: 'invalid_target' });
    expect(DockStore.handleSetContextColor('x')).toMatchObject({ ok: false, code: 'invalid_target' });
    expect(DockStore.handleSetContextColor({ color: '#FFF' })).toMatchObject({
      ok: false,
      code: 'invalid_target',
    });
    expect(DockStore.handleSetContextColor({ target: 'x'.repeat(80), color: '#FFF' })).toMatchObject({
      ok: false,
      code: 'invalid_target',
    });
    expect(DockStore.settings.contextBindings).toHaveLength(0);
  });

  it('re-applies the live skin when the active context is the addressed driver', () => {
    const { container, controller } = mountDockController();

    DockStore.setTransientContext('docker');
    expect(enginePalette(controller).glow).toBe('#22C55E');

    const result = DockStore.handleSetContextColor({ target: 'docker', color: 'darkblue' });
    expect(result).toMatchObject({ ok: true, resolvedColor: '#00008B' });
    expect(DockStore.activeContext?.color).toBe('#00008B');
    expect(enginePalette(controller).glow).toBe('#00008B');

    DockStore.clearTransientContext();
    controller.destroy();
    container.remove();
  });

  it('re-applies the live skin when a category binding addresses the active category', () => {
    const { container, controller } = mountDockController();

    DockStore.setTransientContext('bash'); // category: terminal
    DockStore.handleSetContextColor({ target: 'terminal', color: '#A855F7' });
    expect(DockStore.activeContext?.color).toBe('#A855F7');
    expect(enginePalette(controller).glow).toBe('#A855F7');

    DockStore.clearTransientContext();
    controller.destroy();
    container.remove();
  });

  it('removing the active binding re-resolves the transient context to the lower rungs', () => {
    DockStore.handleSetContextColor({ target: 'docker', color: 'darkblue' });
    DockStore.setTransientContext('docker');
    expect(DockStore.activeContext?.color).toBe('#00008B');

    DockStore.removeContextBinding('docker');
    expect(DockStore.activeContext?.color).toBe('#22C55E');
    expect(DockStore.activeContext?.label).toBe('Terminal / Exec');

    DockStore.removeContextBinding('nonexistent');
    expect(DockStore.activeContext?.color).toBe('#22C55E');
  });
});

describe('Context Telemetry - Settings Panel', () => {
  beforeEach(() => {
    resetContextFixture();
  });

  afterEach(() => {
    resetContextFixture();
  });

  function wireRealStoreDelegates() {
    const calls: { target: string; color?: string }[] = [];
    const view = buildDockSettingsView(
      {
        switchView: () => undefined,
        collapseDock: () => undefined,
        focusTaskId: () => undefined,
        openPrimaryTerminal: () => undefined,
        openTargetWorkspace: () => undefined,
        openExternalUrl: () => undefined,
        decideHitlApproval: () => undefined,
        toggleAudioEnabled: () => undefined,
        setAudioVolume: () => undefined,
        setAutoCollapseSeconds: () => undefined,
        applySkinDeck: (skin) => DockStore.applySkinDeck(skin),
        setContextBindingColor: (target, color) => {
          calls.push({ target, color });
          DockStore.handleSetContextColor({ target, color });
        },
        removeContextBinding: (target) => {
          calls.push({ target });
          DockStore.removeContextBinding(target);
        },
        setIslandHotkey: () => undefined,
        openSettingsWindow: () => undefined,
        playFeedbackChime: () => undefined,
        grantVoiceConsent: () => undefined,
        submitPrompt: () => undefined,
      },
      () => ({
        activeView: 'settings',
        focusedTask: null,
        secondaryTasks: [],
        isSoundActive: true,
        audioGain: 0.12,
        autoCollapseSeconds: 15,
        skinDeck: DockStore.settings.skinDeck,
        isDragOver: false,
        uploadProgressFraction: 0,
        chatMessages: [],
        isAgentThinking: false,
        liveDiff: null,
        planUsage: null,
        contextBindings: DockStore.settings.contextBindings,
        activeContext: DockStore.activeContext,
      }),
    );
    return { view, calls };
  }

  it('replaces the cosmetic name picker with the rest color and telemetry sections', () => {
    const { view } = wireRealStoreDelegates();
    view.sync();

    expect(view.element.querySelector('.z-dock-skin-name')).toBeNull();
    const subheads = [...view.element.querySelectorAll('.z-dock-settings-subhead')].map(
      (node) => node.textContent,
    );
    expect(subheads).toEqual(['Rest Color / Base', 'Tool Telemetry', 'Global Hotkeys']);
  });

  it('lists the four factory categories with swatches, default tags, and no remove button', () => {
    const { view } = wireRealStoreDelegates();
    view.sync();

    const rows = view.element.querySelectorAll('.z-dock-ctx-row');
    expect(rows.length).toBe(4);
    const labels = [...rows].map((row) => row.querySelector('.z-dock-ctx-label')?.textContent);
    expect(labels).toEqual(['Browser / Web', 'Terminal / Exec', 'Filesystem / Code', 'GUI Takeover / Desktop']);
    for (const row of rows) {
      expect(row.querySelector('.z-dock-ctx-state')?.textContent).toBe('Default');
      expect(row.querySelector('.z-dock-ctx-remove')).toBeNull();
    }
    const swatch = rows[1].querySelector('.z-dock-ctx-swatch') as HTMLElement;
    // jsdom normalizes inline background colors to the rgb() form.
    expect(swatch.style.background).toBe('rgb(34, 197, 94)');
  });

  it('changing a category row color manages a category binding through the cascade', () => {
    const { view, calls } = wireRealStoreDelegates();
    view.sync();

    const terminalRow = view.element.querySelectorAll('.z-dock-ctx-row')[1];
    const colorInput = terminalRow.querySelector('input[type="color"]') as HTMLInputElement;
    colorInput.value = '#EC4899';
    colorInput.dispatchEvent(new Event('change'));

    // jsdom lowercases color-input values; the handler canonicalizes on top.
    expect(calls).toEqual([{ target: 'terminal', color: '#ec4899' }]);
    expect(DockStore.settings.contextBindings).toEqual([
      { targetId: 'terminal', baseColor: '#EC4899', label: 'Terminal / Exec', isCategory: true },
    ]);

    // Re-sync: the row now reads as customized and offers removal.
    view.sync();
    const refreshed = view.element.querySelectorAll('.z-dock-ctx-row');
    expect(refreshed.length).toBe(4); // still only category rows
    expect(refreshed[1].querySelector('.z-dock-ctx-state')?.textContent).toBe('Custom');
    expect(refreshed[1].querySelector('.z-dock-ctx-remove')).not.toBeNull();
  });

  it('lists driver overrides with a working remove control', () => {
    DockStore.handleSetContextColor({ target: 'docker', color: 'darkblue', label: 'Docker Engine' });
    const { view, calls } = wireRealStoreDelegates();
    view.sync();

    const rows = view.element.querySelectorAll('.z-dock-ctx-row');
    expect(rows.length).toBe(5);
    const driverRow = rows[4];
    expect(driverRow.querySelector('.z-dock-ctx-label')?.textContent).toBe('Docker Engine');
    expect(driverRow.querySelector('.z-dock-ctx-state')?.textContent).toBe('Override');

    (driverRow.querySelector('.z-dock-ctx-remove') as HTMLElement).click();
    expect(calls).toEqual([{ target: 'docker' }]);
    expect(DockStore.settings.contextBindings).toHaveLength(0);
  });

  it('applies the chosen rest color to the base deck without touching bindings', () => {
    const { view } = wireRealStoreDelegates();
    view.sync();

    const colorInput = view.element.querySelector(
      '.z-dock-settings-row .z-dock-skin-color',
    ) as HTMLInputElement;
    colorInput.value = '#FDE047';
    colorInput.dispatchEvent(new Event('input'));

    const applyButton = view.element.querySelector('.z-dock-skin-apply') as HTMLElement;
    applyButton.click();

    expect(DockStore.settings.skinDeck.glow).toBe('#FDE047');
    expect(DockStore.settings.contextBindings).toHaveLength(0);
  });
});
