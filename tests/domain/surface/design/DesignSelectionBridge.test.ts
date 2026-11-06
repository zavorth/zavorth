import {
  DesignSelectionBridge,
  getDefaultDesignSelectionBridge,
} from '../../../../src/domain/surface/design/DesignSelectionBridge.js';
import { type DesignSelection } from '../../../../src/domain/ecosystem/application/contracts/DesignSelectionContract.js';

describe('DesignSelectionBridge (Wave 3 - G10 Element Selection)', () => {
  let bridge: DesignSelectionBridge;

  beforeEach(() => {
    bridge = new DesignSelectionBridge();
  });

  describe('Client script generation', () => {
    it('generates non-intrusive client-side script with overlay and message handlers', () => {
      const script = DesignSelectionBridge.getClientScript({
        sessionId: 'canvas:session-123',
        attemptId: 'attempt-456',
        round: 2,
      });

      expect(script).toContain('__zvSelectionBridgeInitialized');
      expect(script).toContain('"canvas:session-123"');
      expect(script).toContain('"attempt-456"');
      expect(script).toContain('currentRound = 2');
      expect(script).toContain('zv-selection-overlay');
      expect(script).toContain('pointer-events:none');
      expect(script).toContain('data-zv-id');
      expect(script).toContain('zavorth:design:selection');
      expect(script).toContain('postMessage');
    });

    it('returns singleton instance through getDefaultDesignSelectionBridge', () => {
      const defaultBridge1 = getDefaultDesignSelectionBridge();
      const defaultBridge2 = getDefaultDesignSelectionBridge();
      expect(defaultBridge1).toBe(defaultBridge2);
    });
  });

  describe('Payload parsing and registry management', () => {
    it('parses valid payload and correctly assigns stable-id anchor kind', () => {
      const selection = bridge.parseSelectionPayload({
        id: 'sel_test_1',
        attemptId: 'attempt-001',
        round: 1,
        anchor: 'stable-id',
        selector: '[data-zv-id="counter-widget"]',
        stableId: 'counter-widget',
        textQuote: { before: 'Header', match: 'Counter', after: 'Footer' },
        rect: { x: 100, y: 150, width: 220, height: 60 },
        tagName: 'div',
        computedStyles: { color: 'rgb(255, 255, 255)', backgroundColor: 'rgb(7, 20, 15)' },
      });

      expect(selection.id).toBe('sel_test_1');
      expect(selection.anchor).toBe('stable-id');
      expect(selection.stableId).toBe('counter-widget');
      expect(selection.rect.width).toBe(220);
      expect(selection.computedStyles.color).toBe('rgb(255, 255, 255)');

      const retrieved = bridge.getSelection('sel_test_1');
      expect(retrieved).toEqual(selection);

      const list = bridge.listSelections('attempt-001');
      expect(list).toHaveLength(1);
      expect(list[0]?.id).toBe('sel_test_1');
    });

    it('falls back to geometry anchor when invalid or missing', () => {
      const selection = bridge.parseSelectionPayload({
        tagName: 'section',
        rect: { x: 0, y: 0, width: 800, height: 400 },
      });

      expect(selection.anchor).toBe('geometry');
      expect(selection.stableId).toBeNull();
      expect(selection.tagName).toBe('section');
      expect(selection.id).toMatch(/^sel_/);
    });

    it('clears registered selections upon request', () => {
      bridge.parseSelectionPayload({ id: 'sel_to_clear', tagName: 'button' });
      expect(bridge.getSelection('sel_to_clear')).not.toBeNull();
      bridge.clearSelections();
      expect(bridge.getSelection('sel_to_clear')).toBeNull();
    });
  });

  describe('HTML element resolution and surgical replacement', () => {
    const sampleHtml = `<!doctype html>
<html>
<head><title>Test App</title></head>
<body>
  <header data-zv-id="main-nav" class="nav-bar">
    <div class="inner-wrap">
      <h1 id="title-heading">Main Title</h1>
    </div>
  </header>
  <main class="content">
    <div data-zv-id="parent-card" class="card outer">
      <div data-zv-id="child-widget" class="widget inner">
        <p>Widget Text Content</p>
        <button data-zv-id="action-btn" id="action-btn-id" class="btn primary">Click Me</button>
      </div>
    </div>
    <input data-zv-id="search-box" type="text" placeholder="Search items..." />
  </main>
</body>
</html>`;

    it('resolves nested container elements accurately using stable-id balanced tag scanner', () => {
      const parentSelection: DesignSelection = {
        id: 'sel_parent',
        attemptId: 'att-1',
        round: 1,
        anchor: 'stable-id',
        selector: '[data-zv-id="parent-card"]',
        stableId: 'parent-card',
        textQuote: null,
        rect: { x: 10, y: 10, width: 400, height: 200 },
        tagName: 'div',
        computedStyles: {},
        capturedAt: new Date().toISOString(),
      };

      const result = bridge.resolveElementInHtml(sampleHtml, parentSelection);
      expect(result.found).toBe(true);
      expect(result.anchorKind).toBe('stable-id');
      expect(result.tagName).toBe('div');
      expect(result.outerHtml).toContain('data-zv-id="parent-card"');
      expect(result.outerHtml).toContain('data-zv-id="child-widget"');
      expect(result.outerHtml?.endsWith('</div>')).toBe(true);

      const childSelection: DesignSelection = {
        ...parentSelection,
        id: 'sel_child',
        selector: '[data-zv-id="child-widget"]',
        stableId: 'child-widget',
      };

      const childResult = bridge.resolveElementInHtml(sampleHtml, childSelection);
      expect(childResult.found).toBe(true);
      expect(childResult.outerHtml).toContain('data-zv-id="child-widget"');
      expect(childResult.outerHtml).not.toContain('class="card outer"');
    });

    it('resolves void elements cleanly without requiring closing tag', () => {
      const inputSelection: DesignSelection = {
        id: 'sel_input',
        attemptId: 'att-1',
        round: 1,
        anchor: 'stable-id',
        selector: '[data-zv-id="search-box"]',
        stableId: 'search-box',
        textQuote: null,
        rect: { x: 10, y: 220, width: 200, height: 40 },
        tagName: 'input',
        computedStyles: {},
        capturedAt: new Date().toISOString(),
      };

      const result = bridge.resolveElementInHtml(sampleHtml, inputSelection);
      expect(result.found).toBe(true);
      expect(result.anchorKind).toBe('stable-id');
      expect(result.outerHtml).toBe('<input data-zv-id="search-box" type="text" placeholder="Search items..." />');
    });

    it('resolves elements via css-path selector fallback when stable-id is absent', () => {
      const headingSelection: DesignSelection = {
        id: 'sel_heading',
        attemptId: 'att-1',
        round: 1,
        anchor: 'css-path',
        selector: 'h1#title-heading',
        stableId: null,
        textQuote: null,
        rect: { x: 20, y: 20, width: 150, height: 30 },
        tagName: 'h1',
        computedStyles: {},
        capturedAt: new Date().toISOString(),
      };

      const result = bridge.resolveElementInHtml(sampleHtml, headingSelection);
      expect(result.found).toBe(true);
      expect(result.anchorKind).toBe('css-path');
      expect(result.outerHtml).toBe('<h1 id="title-heading">Main Title</h1>');
    });

    it('resolves elements via text-quote fallback', () => {
      const textSelection: DesignSelection = {
        id: 'sel_text',
        attemptId: 'att-1',
        round: 1,
        anchor: 'text-quote',
        selector: 'p',
        stableId: null,
        textQuote: {
          before: 'inner">',
          match: 'Widget Text Content',
          after: '</p>',
        },
        rect: { x: 20, y: 50, width: 180, height: 20 },
        tagName: 'p',
        computedStyles: {},
        capturedAt: new Date().toISOString(),
      };

      const result = bridge.resolveElementInHtml(sampleHtml, textSelection);
      expect(result.found).toBe(true);
      expect(result.anchorKind).toBe('text-quote');
      expect(result.outerHtml).toBe('<p>Widget Text Content</p>');
    });

    it('surgically replaces an element while preserving remainder of HTML and stable-id', () => {
      const btnSelection: DesignSelection = {
        id: 'sel_btn',
        attemptId: 'att-1',
        round: 1,
        anchor: 'stable-id',
        selector: '[data-zv-id="action-btn"]',
        stableId: 'action-btn',
        textQuote: null,
        rect: { x: 30, y: 80, width: 120, height: 35 },
        tagName: 'button',
        computedStyles: {},
        capturedAt: new Date().toISOString(),
      };

      const replacementHtml = '<button class="btn success bg-emerald-500 font-bold">Confirmed</button>';
      const replaceResult = bridge.replaceElementInHtml(sampleHtml, btnSelection, replacementHtml);

      expect(replaceResult.success).toBe(true);
      expect(replaceResult.updatedHtml).toContain('Confirmed');
      expect(replaceResult.updatedHtml).toContain('data-zv-id="action-btn"');
      expect(replaceResult.updatedHtml).toContain('<header data-zv-id="main-nav"');
      expect(replaceResult.updatedHtml).toContain('<input data-zv-id="search-box"');
      expect(replaceResult.updatedHtml).not.toContain('Click Me');
    });
  });
});
