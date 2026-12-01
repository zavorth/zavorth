import {
  $workspaceLayout,
  loadWorkspaceLayout,
  saveWorkspaceLayout,
  setRightPaneWidthAction,
  setLeftSidebarWidthAction,
  setFilesTreeWidthAction,
  setSplitRatioAction,
  openSecondaryRightPaneTab,
  closeSecondaryRightPane,
  setRightPaneSplitRatioAction,
  setUiScaleAction,
  adjustUiScaleAction,
  resetUiScaleAction,
  startHorizontalDrag,
  startVerticalDrag,
  MIN_PANE_WIDTH,
  MAX_PANE_WIDTH,
  MIN_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_FILES_TREE_WIDTH,
  MAX_FILES_TREE_WIDTH,
  MIN_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  MIN_RIGHT_PANE_SPLIT_RATIO,
  MAX_RIGHT_PANE_SPLIT_RATIO,
  MIN_UI_SCALE,
  MAX_UI_SCALE,
  DEFAULT_UI_SCALE,
} from '../../../apps/zavorth-desktop/src/core/workspace/workspaceLayoutStorage';

describe('WorkspaceLayoutStorage (ADR-037)', () => {
  const originalLocalStorage = global.localStorage;

  let store: Record<string, string> = {};

  beforeEach(() => {
    store = {};
    const mockLocalStorage = {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        store = {};
      },
      length: 0,
      key: () => null,
    };

    Object.defineProperty(global, 'localStorage', {
      value: mockLocalStorage,
      writable: true,
      configurable: true,
    });
  });

  afterAll(() => {
    Object.defineProperty(global, 'localStorage', {
      value: originalLocalStorage,
      writable: true,
      configurable: true,
    });
  });

  it('loads sane defaults when storage is empty', () => {
    const layout = loadWorkspaceLayout();
    expect(layout.isRightPaneOpen).toBe(false);
    expect(layout.rightPanelTab).toBe('terminal');
    expect(layout.rightPaneWidth).toBe(420);
    expect(layout.leftSidebarWidth).toBe(248);
    expect(layout.filesTreeWidth).toBe(175);
    expect(layout.splitRatio).toBe(0.5);
  });

  it('persists and reloads valid layout state', () => {
    saveWorkspaceLayout({
      isRightPaneOpen: true,
      rightPanelTab: 'files',
      rightPaneWidth: 640,
      leftSidebarWidth: 320,
      filesTreeWidth: 240,
      splitRatio: 0.6,
    });

    const layout = loadWorkspaceLayout();
    expect(layout.isRightPaneOpen).toBe(true);
    expect(layout.rightPanelTab).toBe('files');
    expect(layout.rightPaneWidth).toBe(640);
    expect(layout.leftSidebarWidth).toBe(320);
    expect(layout.filesTreeWidth).toBe(240);
    expect(layout.splitRatio).toBe(0.6);
  });

  it('clamps pane width within [MIN_PANE_WIDTH, MAX_PANE_WIDTH]', () => {
    saveWorkspaceLayout({ rightPaneWidth: 100 });
    expect(loadWorkspaceLayout().rightPaneWidth).toBe(MIN_PANE_WIDTH);

    saveWorkspaceLayout({ rightPaneWidth: 2000 });
    expect(loadWorkspaceLayout().rightPaneWidth).toBe(MAX_PANE_WIDTH);
  });

  it('clamps leftSidebarWidth within [180, 420], filesTreeWidth within [120, 360], and splitRatio within [0.28, 0.72]', () => {
    expect(MIN_SIDEBAR_WIDTH).toBe(180);
    expect(MAX_SIDEBAR_WIDTH).toBe(420);
    expect(MIN_FILES_TREE_WIDTH).toBe(120);
    expect(MAX_FILES_TREE_WIDTH).toBe(360);
    expect(MIN_SPLIT_RATIO).toBe(0.28);
    expect(MAX_SPLIT_RATIO).toBe(0.72);

    saveWorkspaceLayout({
      leftSidebarWidth: 80,
      filesTreeWidth: 40,
      splitRatio: 0.05,
    });
    let layout = loadWorkspaceLayout();
    expect(layout.leftSidebarWidth).toBe(180);
    expect(layout.filesTreeWidth).toBe(120);
    expect(layout.splitRatio).toBe(0.28);

    saveWorkspaceLayout({
      leftSidebarWidth: 900,
      filesTreeWidth: 700,
      splitRatio: 0.99,
    });
    layout = loadWorkspaceLayout();
    expect(layout.leftSidebarWidth).toBe(420);
    expect(layout.filesTreeWidth).toBe(360);
    expect(layout.splitRatio).toBe(0.72);

    store['zavorth:workspace:layout'] = JSON.stringify({
      leftSidebarWidth: 'invalid',
      filesTreeWidth: Number.NaN,
      splitRatio: null,
    });
    layout = loadWorkspaceLayout();
    expect(layout.leftSidebarWidth).toBe(248);
    expect(layout.filesTreeWidth).toBe(175);
    expect(layout.splitRatio).toBe(0.5);
  });

  it('updates and clamps store actions for leftSidebarWidth, filesTreeWidth, splitRatio, and rightPaneWidth', () => {
    setLeftSidebarWidthAction(120);
    expect($workspaceLayout.get().leftSidebarWidth).toBe(180);
    expect(loadWorkspaceLayout().leftSidebarWidth).toBe(180);

    setLeftSidebarWidthAction(550);
    expect($workspaceLayout.get().leftSidebarWidth).toBe(420);
    setLeftSidebarWidthAction(305);
    expect($workspaceLayout.get().leftSidebarWidth).toBe(305);
    expect(loadWorkspaceLayout().leftSidebarWidth).toBe(305);

    setFilesTreeWidthAction(50);
    expect($workspaceLayout.get().filesTreeWidth).toBe(120);
    expect(loadWorkspaceLayout().filesTreeWidth).toBe(120);

    setFilesTreeWidthAction(500);
    expect($workspaceLayout.get().filesTreeWidth).toBe(360);
    setFilesTreeWidthAction(225);
    expect($workspaceLayout.get().filesTreeWidth).toBe(225);
    expect(loadWorkspaceLayout().filesTreeWidth).toBe(225);

    setSplitRatioAction(0.1);
    expect($workspaceLayout.get().splitRatio).toBe(0.28);
    expect(loadWorkspaceLayout().splitRatio).toBe(0.28);

    setSplitRatioAction(0.95);
    expect($workspaceLayout.get().splitRatio).toBe(0.72);
    setSplitRatioAction(0.64);
    expect($workspaceLayout.get().splitRatio).toBe(0.64);
    expect(loadWorkspaceLayout().splitRatio).toBe(0.64);

    setRightPaneWidthAction(100);
    expect($workspaceLayout.get().rightPaneWidth).toBe(240);
    setRightPaneWidthAction(1200);
    expect($workspaceLayout.get().rightPaneWidth).toBe(920);
  });

  it('attaches and cleans up window listeners in startHorizontalDrag on mouseup, blur, or manual abort', () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    const listeners = new Map<string, Set<EventListener>>();

    const mockWindow = {
      addEventListener: (type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      },
    };

    Object.defineProperty(globalThis, 'window', {
      value: mockWindow,
      writable: true,
      configurable: true,
    });

    try {
      const deltas: number[] = [];
      let endCount = 0;

      startHorizontalDrag(
        100,
        (deltaX) => deltas.push(deltaX),
        () => {
          endCount += 1;
        },
      );

      expect(listeners.get('mousemove')?.size).toBe(1);
      expect(listeners.get('mouseup')?.size).toBe(1);
      expect(listeners.get('blur')?.size).toBe(1);

      for (const fn of listeners.get('mousemove') ?? []) {
        fn({ clientX: 145 } as unknown as Event);
      }
      expect(deltas).toEqual([45]);

      for (const fn of [...(listeners.get('mouseup') ?? [])]) {
        fn({} as Event);
      }
      for (const fn of [...(listeners.get('blur') ?? [])]) {
        fn({} as Event);
      }

      expect(endCount).toBe(1);
      expect(listeners.get('mousemove')?.size).toBe(0);
      expect(listeners.get('mouseup')?.size).toBe(0);
      expect(listeners.get('blur')?.size).toBe(0);

      let abortEndCount = 0;
      const cleanup = startHorizontalDrag(
        200,
        () => {},
        () => {
          abortEndCount += 1;
        },
      );
      expect(listeners.get('mousemove')?.size).toBe(1);
      cleanup();
      cleanup();
      expect(abortEndCount).toBe(1);
      expect(listeners.get('mousemove')?.size).toBe(0);
      expect(listeners.get('mouseup')?.size).toBe(0);
      expect(listeners.get('blur')?.size).toBe(0);
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, 'window', {
          value: originalWindow,
          writable: true,
          configurable: true,
        });
      }
    }
  });

  it('safely falls back on corrupt JSON data without throwing', () => {
    store['zavorth:workspace:layout'] = 'not-json{{{';
    const layout = loadWorkspaceLayout();
    expect(layout.isRightPaneOpen).toBe(false);
    expect(layout.rightPanelTab).toBe('terminal');
    expect(layout.rightPaneWidth).toBe(420);
  });

  it('rejects invalid or unauthorized tab names', () => {
    store['zavorth:workspace:layout'] = JSON.stringify({
      isRightPaneOpen: true,
      rightPanelTab: 'hacked_tab_injection',
      rightPaneWidth: 500,
    });

    const layout = loadWorkspaceLayout();
    expect(layout.rightPanelTab).toBe('terminal');
  });

  it('supports partial updates preserving unmodified layout fields', () => {
    saveWorkspaceLayout({
      isRightPaneOpen: true,
      rightPanelTab: 'browser',
      rightPaneWidth: 700,
    });

    saveWorkspaceLayout({
      isRightPaneOpen: false,
    });

    const layout = loadWorkspaceLayout();
    expect(layout.isRightPaneOpen).toBe(false);
    expect(layout.rightPanelTab).toBe('browser');
    expect(layout.rightPaneWidth).toBe(700);
  });

  it('loads, clamps, and persists secondaryRightPanelTab, rightPaneSplitRatio, and uiScale', () => {
    // Initial defaults
    const initial = loadWorkspaceLayout();
    expect(initial.secondaryRightPanelTab).toBeNull();
    expect(initial.rightPaneSplitRatio).toBe(0.55);
    expect(initial.uiScale).toBe(DEFAULT_UI_SCALE);
    expect(MIN_RIGHT_PANE_SPLIT_RATIO).toBe(0.25);
    expect(MAX_RIGHT_PANE_SPLIT_RATIO).toBe(0.75);
    expect(MIN_UI_SCALE).toBe(0.75);
    expect(MAX_UI_SCALE).toBe(1.5);

    // Persist valid values
    saveWorkspaceLayout({
      secondaryRightPanelTab: 'browser',
      rightPaneSplitRatio: 0.65,
      uiScale: 1.2,
    });
    let reloaded = loadWorkspaceLayout();
    expect(reloaded.secondaryRightPanelTab).toBe('browser');
    expect(reloaded.rightPaneSplitRatio).toBe(0.65);
    expect(reloaded.uiScale).toBe(1.2);

    // Clamping: below minimums
    saveWorkspaceLayout({
      rightPaneSplitRatio: 0.1,
      uiScale: 0.5,
    });
    reloaded = loadWorkspaceLayout();
    expect(reloaded.rightPaneSplitRatio).toBe(MIN_RIGHT_PANE_SPLIT_RATIO);
    expect(reloaded.uiScale).toBe(MIN_UI_SCALE);

    // Clamping: above maximums
    saveWorkspaceLayout({
      rightPaneSplitRatio: 0.99,
      uiScale: 2.0,
    });
    reloaded = loadWorkspaceLayout();
    expect(reloaded.rightPaneSplitRatio).toBe(MAX_RIGHT_PANE_SPLIT_RATIO);
    expect(reloaded.uiScale).toBe(MAX_UI_SCALE);

    // Invalid tab name falls back to null
    saveWorkspaceLayout({
      secondaryRightPanelTab: 'invalid_malicious_tab' as unknown as import('../../../apps/zavorth-desktop/src/presentation/zones/workspace/DevPreviewPane').RightRailTab,
    });
    reloaded = loadWorkspaceLayout();
    expect(reloaded.secondaryRightPanelTab).toBeNull();
  });

  it('updates reactive store and clamps actions for secondaryRightPanelTab, rightPaneSplitRatio, and uiScale', () => {
    // openSecondaryRightPaneTab & closeSecondaryRightPane
    openSecondaryRightPaneTab('terminal');
    expect($workspaceLayout.get().secondaryRightPanelTab).toBe('terminal');
    expect($workspaceLayout.get().isRightPaneOpen).toBe(true);

    closeSecondaryRightPane();
    expect($workspaceLayout.get().secondaryRightPanelTab).toBeNull();

    // setRightPaneSplitRatioAction clamping
    setRightPaneSplitRatioAction(0.1);
    expect($workspaceLayout.get().rightPaneSplitRatio).toBe(0.25);
    setRightPaneSplitRatioAction(0.9);
    expect($workspaceLayout.get().rightPaneSplitRatio).toBe(0.75);
    setRightPaneSplitRatioAction(0.45);
    expect($workspaceLayout.get().rightPaneSplitRatio).toBe(0.45);

    // setUiScaleAction clamping
    setUiScaleAction(0.4);
    expect($workspaceLayout.get().uiScale).toBe(0.75);
    setUiScaleAction(2.5);
    expect($workspaceLayout.get().uiScale).toBe(1.5);
    setUiScaleAction(1.25);
    expect($workspaceLayout.get().uiScale).toBe(1.25);

    // adjustUiScaleAction & resetUiScaleAction
    resetUiScaleAction();
    expect($workspaceLayout.get().uiScale).toBe(1);

    adjustUiScaleAction(0.1);
    expect($workspaceLayout.get().uiScale).toBe(1.1);

    adjustUiScaleAction(-0.2);
    expect($workspaceLayout.get().uiScale).toBe(0.9);

    adjustUiScaleAction(1.0);
    expect($workspaceLayout.get().uiScale).toBe(1.5);

    adjustUiScaleAction(-1.5);
    expect($workspaceLayout.get().uiScale).toBe(0.75);

    resetUiScaleAction();
    expect($workspaceLayout.get().uiScale).toBe(1);
  });

  it('attaches and cleans up window listeners in startVerticalDrag on mouseup, blur, or manual abort', () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    const listeners = new Map<string, Set<EventListener>>();

    const mockWindow = {
      addEventListener: (type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      },
    };

    Object.defineProperty(globalThis, 'window', {
      value: mockWindow,
      writable: true,
      configurable: true,
    });

    try {
      const deltas: number[] = [];
      let endCount = 0;

      startVerticalDrag(
        150,
        (deltaY) => deltas.push(deltaY),
        () => {
          endCount += 1;
        },
      );

      expect(listeners.get('mousemove')?.size).toBe(1);
      expect(listeners.get('mouseup')?.size).toBe(1);
      expect(listeners.get('blur')?.size).toBe(1);

      for (const fn of listeners.get('mousemove') ?? []) {
        fn({ clientY: 210 } as unknown as Event);
      }
      expect(deltas).toEqual([60]);

      for (const fn of [...(listeners.get('mouseup') ?? [])]) {
        fn({} as Event);
      }
      for (const fn of [...(listeners.get('blur') ?? [])]) {
        fn({} as Event);
      }

      expect(endCount).toBe(1);
      expect(listeners.get('mousemove')?.size).toBe(0);
      expect(listeners.get('mouseup')?.size).toBe(0);
      expect(listeners.get('blur')?.size).toBe(0);

      let abortEndCount = 0;
      const cleanup = startVerticalDrag(
        300,
        () => {},
        () => {
          abortEndCount += 1;
        },
      );
      expect(listeners.get('mousemove')?.size).toBe(1);
      cleanup();
      cleanup();
      expect(abortEndCount).toBe(1);
      expect(listeners.get('mousemove')?.size).toBe(0);
      expect(listeners.get('mouseup')?.size).toBe(0);
      expect(listeners.get('blur')?.size).toBe(0);
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, 'window', {
          value: originalWindow,
          writable: true,
          configurable: true,
        });
      }
    }
  });

  describe('Prompt History Extraction (ADR-037)', () => {
    interface Message {
      readonly role: string;
      readonly content: string;
    }

    function extractUserPromptHistory(messages: readonly Message[]): readonly string[] {
      return messages
        .filter((m) => m.role === 'user')
        .map((m) => m.content)
        .reverse();
    }

    it('extracts and reverses user prompts correctly', () => {
      const messages: readonly Message[] = [
        { role: 'user', content: 'First prompt' },
        { role: 'assistant', content: 'First reply' },
        { role: 'user', content: 'Second prompt' },
        { role: 'tool', content: 'Tool output' },
        { role: 'user', content: 'Third prompt' },
      ];

      const history = extractUserPromptHistory(messages);
      expect(history).toEqual(['Third prompt', 'Second prompt', 'First prompt']);
    });

    it('returns empty array when no user messages exist', () => {
      const messages: readonly Message[] = [
        { role: 'assistant', content: 'Greeting' },
        { role: 'system', content: 'System prompt' },
      ];

      const history = extractUserPromptHistory(messages);
      expect(history).toEqual([]);
    });
  });

  describe('Command Palette Actions Integration (Bloco 2)', () => {
    it('generates all workspace tool, split view and theme switching actions', async () => {
      const { buildPaletteItems, filterPaletteItems } = await import(
        '../../../apps/zavorth-desktop/src/presentation/shell/CommandPaletteModal'
      );
      const { $workspaceLayout } = await import(
        '../../../apps/zavorth-desktop/src/core/workspace/workspaceLayoutStorage'
      );

      const items = buildPaletteItems({
        translate: (key) => key,
      });

      const itemIds = items.map((i) => i.id);
      expect(itemIds).toContain('action-toggle-right-panel');
      expect(itemIds).toContain('action-open-terminal');
      expect(itemIds).toContain('action-open-files');
      expect(itemIds).toContain('action-open-browser');
      expect(itemIds).toContain('action-open-changes');
      expect(itemIds).toContain('action-toggle-split');
      expect(itemIds).toContain('action-theme-dark');
      expect(itemIds).toContain('action-theme-light');
      expect(itemIds).toContain('action-theme-system');
      expect(itemIds).toContain('action-zoom-in');
      expect(itemIds).toContain('action-zoom-out');
      expect(itemIds).toContain('action-zoom-reset');

      // Test zoom actions wired to layout scale
      const zoomInAction = items.find((i) => i.id === 'action-zoom-in');
      expect(zoomInAction).toBeDefined();
      expect(zoomInAction?.shortcut).toBe('Ctrl+=');
      resetUiScaleAction();
      zoomInAction?.onSelect();
      expect($workspaceLayout.get().uiScale).toBe(1.1);

      const zoomOutAction = items.find((i) => i.id === 'action-zoom-out');
      expect(zoomOutAction).toBeDefined();
      expect(zoomOutAction?.shortcut).toBe('Ctrl+-');
      zoomOutAction?.onSelect();
      expect($workspaceLayout.get().uiScale).toBe(1.0);

      const resetZoomAction = items.find((i) => i.id === 'action-zoom-reset');
      expect(resetZoomAction).toBeDefined();
      expect(resetZoomAction?.shortcut).toBe('Ctrl+0');
      adjustUiScaleAction(0.3);
      expect($workspaceLayout.get().uiScale).toBe(1.3);
      resetZoomAction?.onSelect();
      expect($workspaceLayout.get().uiScale).toBe(1.0);

      // Test action-toggle-right-panel toggling layout store
      const initialOpen = $workspaceLayout.get().isRightPaneOpen;
      const toggleAction = items.find((i) => i.id === 'action-toggle-right-panel');
      expect(toggleAction).toBeDefined();
      toggleAction?.onSelect();
      expect($workspaceLayout.get().isRightPaneOpen).toBe(!initialOpen);

      // Test action-open-files sets files tab and opens pane
      const openFilesAction = items.find((i) => i.id === 'action-open-files');
      expect(openFilesAction).toBeDefined();
      openFilesAction?.onSelect();
      expect($workspaceLayout.get().rightPanelTab).toBe('files');
      expect($workspaceLayout.get().isRightPaneOpen).toBe(true);

      // Test filterPaletteItems matching keywords
      const terminalMatches = filterPaletteItems(items, 'terminal');
      expect(terminalMatches.some((m) => m.id === 'action-open-terminal')).toBe(true);

      const themeMatches = filterPaletteItems(items, 'dark');
      expect(themeMatches.some((m) => m.id === 'action-theme-dark')).toBe(true);
    });
  });

  describe('Session Export Formatter', () => {
    it('formats conversation as structured Markdown and JSON with safe filename slugs', async () => {
      const {
        formatSessionAsMarkdown,
        formatSessionAsJson,
        slugifyFilename,
      } = await import('../../../apps/zavorth-desktop/src/core/session/sessionExportFormatter');

      expect(slugifyFilename('Refactor Auth & UI!!')).toBe('refactor-auth-ui');
      expect(slugifyFilename('   ')).toBe('zavorth-session');

      const messages = [
        { id: 'm1', role: 'user', content: 'Hello Zavorth', timestamp: 1700000000000 },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Hi! Ready to help.',
          timestamp: 1700000005000,
          model: 'gemini-3.8-flash',
          thinkingText: 'Checking workspace status',
        },
      ];

      const md = formatSessionAsMarkdown('Refactor Auth', messages);
      expect(md).toContain('# Refactor Auth');
      expect(md).toContain('### User');
      expect(md).toContain('Hello Zavorth');
      expect(md).toContain('### Assistant');
      expect(md).toContain('<summary>Reasoning</summary>');
      expect(md).toContain('Checking workspace status');

      const jsonStr = formatSessionAsJson('Refactor Auth', 'sess-123', messages);
      const parsed = JSON.parse(jsonStr);
      expect(parsed.schema).toBe('zavorth.session.export.v1');
      expect(parsed.sessionId).toBe('sess-123');
      expect(parsed.messageCount).toBe(2);
      expect(parsed.messages[1].model).toBe('gemini-3.8-flash');
    });
  });

  describe('Sidebar Filter, Grouping, Ordering, Auto-pin, Archive & Mark All Read (SessionBus)', () => {
    it('manages groupByStore, sortOrderStore, projectSortOrderStore, custom orders, filters, display flags, autoPin, archiveSession, and markAllSessionsAsRead', async () => {
      const {
        resetSessionBusForTests,
        sessionsStore,
        activeSessionIdStore,
        streamingSessionIdsStore,
        groupByStore,
        setGroupBy,
        sortOrderStore,
        setSortOrder,
        projectSortOrderStore,
        setProjectSortOrder,
        moveSessionInCustomOrder,
        moveProjectInCustomOrder,
        customSessionOrderStore,
        customProjectOrderStore,
        sidebarFiltersStore,
        toggleSidebarFilter,
        setEnvironmentFilter,
        resetAllSidebarFilters,
        displayFlagsStore,
        toggleDisplayFlag,
        autoPinStore,
        setAutoPin,
        showArchivedOnlyStore,
        toggleArchivedOnly,
        archivedSessionIdsStore,
        archiveSession,
        unarchiveSession,
        markAllSessionsAsRead,
      } = await import('../../../apps/zavorth-desktop/src/core/session/SessionBus');
      const {
        markSessionUnreadFinished,
        unreadSessionIdsStore,
        triageFilterStore,
        setTriageFilter,
        resetSessionUnreadForTests,
      } = await import('../../../apps/zavorth-desktop/src/core/session/sessionUnreadStore');

      resetSessionBusForTests();
      resetSessionUnreadForTests();

      // 1. Grouping & sorting stores
      expect(groupByStore.get()).toBe('project');
      setGroupBy('repo');
      expect(groupByStore.get()).toBe('repo');
      setGroupBy('environment');
      expect(groupByStore.get()).toBe('environment');
      setGroupBy('status');
      expect(groupByStore.get()).toBe('status');
      setGroupBy('none');
      expect(groupByStore.get()).toBe('none');

      expect(sortOrderStore.get()).toBe('updated');
      setSortOrder('last-prompt');
      expect(sortOrderStore.get()).toBe('last-prompt');
      setSortOrder('custom');
      expect(sortOrderStore.get()).toBe('custom');

      expect(projectSortOrderStore.get()).toBe('updated');
      setProjectSortOrder('last-prompt');
      expect(projectSortOrderStore.get()).toBe('last-prompt');
      setProjectSortOrder('custom');
      expect(projectSortOrderStore.get()).toBe('custom');

      moveSessionInCustomOrder('s-2', 'up', ['s-1', 's-2', 's-3']);
      expect(customSessionOrderStore.get()).toEqual(['s-2', 's-1', 's-3']);
      moveProjectInCustomOrder('p-1', 'down', ['p-1', 'p-2']);
      expect(customProjectOrderStore.get()).toEqual(['p-2', 'p-1']);

      // 2. Filter & display flags
      toggleSidebarFilter('last7Days');
      toggleSidebarFilter('automationsOnly');
      toggleSidebarFilter('pluginsOnly');
      setEnvironmentFilter('remote');
      setTriageFilter('unread');
      expect(sidebarFiltersStore.get()).toEqual({
        last7Days: true,
        automationsOnly: true,
        pluginsOnly: true,
        environment: 'remote',
      });
      expect(triageFilterStore.get()).toBe('unread');

      toggleDisplayFlag('showWorktree');
      toggleDisplayFlag('showDecorations');
      expect(displayFlagsStore.get()).toEqual({
        showWorktree: false,
        showDecorations: false,
      });

      resetAllSidebarFilters();
      expect(sidebarFiltersStore.get()).toEqual({
        last7Days: false,
        automationsOnly: false,
        pluginsOnly: false,
        environment: 'all',
      });
      expect(triageFilterStore.get()).toBe('all');

      // 3. Auto-pin, archiveSession/unarchiveSession, and markAllSessionsAsRead
      sessionsStore.set([
        {
          id: 'sess-1',
          title: 'First session',
          isPinned: false,
          statusIndicator: 'green',
          createdAt: 1000,
          updatedAt: 2000,
          messages: [],
          subagents: [],
          activeTasks: [],
        },
        {
          id: 'sess-2',
          title: 'Second session',
          isPinned: false,
          statusIndicator: 'blue',
          createdAt: 1500,
          updatedAt: 2500,
          messages: [],
          subagents: [],
          activeTasks: [],
        },
      ]);
      activeSessionIdStore.set('sess-1');
      streamingSessionIdsStore.set(['sess-2']);
      markSessionUnreadFinished('sess-1');
      expect(unreadSessionIdsStore.get()).toContain('sess-1');

      setAutoPin(true);
      expect(autoPinStore.get()).toBe(true);
      expect(sessionsStore.get().find((s) => s.id === 'sess-2')?.isPinned).toBe(true);

      archiveSession('sess-1');
      expect(archivedSessionIdsStore.get()).toContain('sess-1');
      expect(sessionsStore.get().find((s) => s.id === 'sess-1')?.isArchived).toBe(true);
      expect(activeSessionIdStore.get()).toBe('sess-2');

      toggleArchivedOnly();
      expect(showArchivedOnlyStore.get()).toBe(true);

      unarchiveSession('sess-1');
      expect(archivedSessionIdsStore.get()).not.toContain('sess-1');
      expect(sessionsStore.get().find((s) => s.id === 'sess-1')?.isArchived).toBe(false);

      markAllSessionsAsRead();
      expect(unreadSessionIdsStore.get()).toEqual([]);
      expect(sessionsStore.get().every((s) => s.statusIndicator === 'none')).toBe(true);

      resetSessionBusForTests();
      resetSessionUnreadForTests();
    });
  });
});
