import {
  loadWorkspaceLayout,
  saveWorkspaceLayout,
  MIN_PANE_WIDTH,
  MAX_PANE_WIDTH,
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
    expect(layout.rightPaneWidth).toBe(520);
  });

  it('persists and reloads valid layout state', () => {
    saveWorkspaceLayout({
      isRightPaneOpen: true,
      rightPanelTab: 'files',
      rightPaneWidth: 640,
    });

    const layout = loadWorkspaceLayout();
    expect(layout.isRightPaneOpen).toBe(true);
    expect(layout.rightPanelTab).toBe('files');
    expect(layout.rightPaneWidth).toBe(640);
  });

  it('clamps pane width within [MIN_PANE_WIDTH, MAX_PANE_WIDTH]', () => {
    saveWorkspaceLayout({ rightPaneWidth: 100 });
    expect(loadWorkspaceLayout().rightPaneWidth).toBe(MIN_PANE_WIDTH);

    saveWorkspaceLayout({ rightPaneWidth: 2000 });
    expect(loadWorkspaceLayout().rightPaneWidth).toBe(MAX_PANE_WIDTH);
  });

  it('safely falls back on corrupt JSON data without throwing', () => {
    store['zavorth:workspace:layout'] = 'not-json{{{';
    const layout = loadWorkspaceLayout();
    expect(layout.isRightPaneOpen).toBe(false);
    expect(layout.rightPanelTab).toBe('terminal');
    expect(layout.rightPaneWidth).toBe(520);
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
});
