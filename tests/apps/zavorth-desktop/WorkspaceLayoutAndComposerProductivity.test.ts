import {
  $workspaceLayout,
  loadWorkspaceLayout,
  saveWorkspaceLayout,
  setRightPaneWidthAction,
  setLeftSidebarWidthAction,
  setFilesTreeWidthAction,
  setSplitRatioAction,
  startHorizontalDrag,
  MIN_PANE_WIDTH,
  MAX_PANE_WIDTH,
  MIN_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_FILES_TREE_WIDTH,
  MAX_FILES_TREE_WIDTH,
  MIN_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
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
});
