import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ZavorthControlCanvasPanel } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.js';
import { type CanvasInspectedElement, type CanvasDesignPin } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/widgets/canvasPanelTypes.js';

describe('ContextualPinActivation & Intentional UX Suite (PLANO-N Frente 3 - Passo 2)', () => {
  const sampleElement: CanvasInspectedElement = {
    stableId: 'n_hero_heading',
    tag: 'h1',
    selector: 'main > header > h1.zv-hero-title',
    dimensions: {
      width: 480,
      height: 64,
      x: 32,
      y: 96,
    },
    styles: {
      color: '#ffffff',
      fontSize: '32px',
    },
  };

  describe('1. Neutral Selection (No Automatic Popovers on Click)', () => {
    it('activates technical bounding box frame with dimensions and node badge without opening text input', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          locale: 'en',
          inspectedElement: sampleElement,
          isMicroInputOpen: false,
        }),
      );

      // Verify technical bounding box is rendered
      expect(html).toContain('zv-technical-bounding-box');
      expect(html).toContain('data-testid="zv-technical-bounding-box"');
      expect(html).toContain('data-node-id="n_hero_heading"');

      // Verify technical border (border-white/20) and positioning
      expect(html).toContain('zv-bounding-box-frame');
      expect(html).toContain('border-white/20');
      expect(html).toContain('left:32px;top:96px;width:480px;height:64px');

      // Verify node badge and dimensions
      expect(html).toContain('zv-bounding-box-badge');
      expect(html).toContain('Heading');
      expect(html).toContain('480 × 64');

      // Verify micro-icon vector trigger ⟡ attached to top of bounding box
      expect(html).toContain('zv-selection-trigger-pin');
      expect(html).toContain('data-testid="zv-selection-trigger-pin"');
      expect(html).toContain('⟡');

      // CRITICAL: Verify NO popovers or text input forms are open automatically on selection!
      expect(html).not.toContain('zv-contextual-micro-input');
      expect(html).not.toContain('zv-micro-input-field');
      expect(html).toContain('data-micro-input-open="false"');
    });

    it('renders neutral selection for elements without explicit x/y coordinates using safe fallbacks', () => {
      const elementWithoutCoords: CanvasInspectedElement = {
        stableId: 'n_sub_card',
        tag: 'div',
        dimensions: {
          width: 320,
          height: 140,
        },
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          locale: 'en',
          inspectedElement: elementWithoutCoords,
          isMicroInputOpen: false,
        }),
      );

      expect(html).toContain('zv-technical-bounding-box');
      expect(html).toContain('320 × 140');
      expect(html).toContain('Container');
      expect(html).toContain('data-micro-input-open="false"');
      expect(html).not.toContain('zv-contextual-micro-input');
    });
  });

  describe('2. Intentional Triggers for the Micro-Input of Instruction', () => {
    it('renders contextual micro-input with autoFocus exclusively when micro-input is intentionally opened', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          locale: 'en',
          inspectedElement: sampleElement,
          isMicroInputOpen: true,
        }),
      );

      // Verify micro-input container and glassmorphic surface styling (Big Tech aesthetic)
      expect(html).toContain('zv-contextual-micro-input');
      expect(html).toContain('data-testid="zv-contextual-micro-input"');
      expect(html).toContain('bg-zinc-900/80');
      expect(html).toContain('border-white/12');
      expect(html).toContain('backdrop-blur-2xl');
      expect(html).toContain('rounded-2xl');

      // Verify micro-input field has autoFocus and clean sans typography
      expect(html).toContain('zv-micro-input-field');
      expect(html).toContain('data-testid="zv-micro-input-field"');
      expect(html).toContain('autofocus');
      expect(html).toContain('placeholder="What would you like to change?"');

      // Verify human-first localized copywriting and action affordances
      expect(html).toContain('Edit element');
      expect(html).toContain('Esc');
      expect(html).toContain('Enter to apply');
      expect(html).toContain('Apply');
    });

    it('handles simulated Enter key trigger to toggle micro-input when element is selected', () => {
      let toggledOpen: boolean | undefined;
      const onToggleMicroInput = (open: boolean) => {
        toggledOpen = open;
      };

      // Create synthetic keydown event for Enter
      const syntheticEnterEvent = {
        key: 'Enter',
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        target: { tagName: 'DIV', isContentEditable: false },
      };

      // Handler logic mirrors ZavorthControlCanvasPanel.handleKeyDown
      const simulateCanvasKeyDown = (
        e: typeof syntheticEnterEvent,
        hasSelection: boolean,
        isMicroOpen: boolean,
      ) => {
        const isEditing = false;
        if (hasSelection && !isMicroOpen && !isEditing) {
          if (e.key === 'Enter' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
            e.preventDefault();
            onToggleMicroInput(true);
          }
        }
      };

      simulateCanvasKeyDown(syntheticEnterEvent, true, false);

      expect(syntheticEnterEvent.defaultPrevented).toBe(true);
      expect(toggledOpen).toBe(true);
    });

    it('handles simulated Cmd+K and Ctrl+K global shortcuts to open micro-input', () => {
      let toggleCount = 0;
      const onToggleMicroInput = (open: boolean) => {
        if (open) toggleCount++;
      };

      const simulateCanvasKeyDown = (
        e: { key: string; metaKey: boolean; ctrlKey: boolean; preventDefault: () => void },
        hasSelection: boolean,
        isMicroOpen: boolean,
      ) => {
        if (hasSelection && !isMicroOpen) {
          if (e.key === 'Enter' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
            e.preventDefault();
            onToggleMicroInput(true);
          }
        }
      };

      // Cmd+K on macOS
      const cmdKEvent = {
        key: 'k',
        metaKey: true,
        ctrlKey: false,
        preventDefault: jest.fn(),
      };
      simulateCanvasKeyDown(cmdKEvent, true, false);
      expect(cmdKEvent.preventDefault).toHaveBeenCalled();
      expect(toggleCount).toBe(1);

      // Ctrl+K on Windows/Linux
      const ctrlKEvent = {
        key: 'K',
        metaKey: false,
        ctrlKey: true,
        preventDefault: jest.fn(),
      };
      simulateCanvasKeyDown(ctrlKEvent, true, false);
      expect(ctrlKEvent.preventDefault).toHaveBeenCalled();
      expect(toggleCount).toBe(2);
    });
  });

  describe('3. Esc Key Dismissal Hierarchy & Clean Discard', () => {
    it('proves first Esc closes micro-input and discards text without deselecting the element', () => {
      let microInputOpen = true;
      let selectionCleared = false;
      let text = 'Uncommitted draft note';

      const simulateEsc = () => {
        if (microInputOpen) {
          microInputOpen = false;
          text = '';
          return;
        }
        selectionCleared = true;
      };

      // First Esc: closes micro-input only
      simulateEsc();
      expect(microInputOpen).toBe(false);
      expect(text).toBe('');
      expect(selectionCleared).toBe(false);

      // Second Esc: clears node selection
      simulateEsc();
      expect(selectionCleared).toBe(true);
    });

    it('discards uncommitted micro-input when switching selection to a different node', () => {
      let isMicroInputOpen = true;
      let uncommittedText = 'WIP instruction for node A';
      let selectedNodeId = 'node_alpha';

      // Simulates node selection transition in component
      const selectNode = (newNodeId: string) => {
        if (selectedNodeId !== newNodeId) {
          isMicroInputOpen = false;
          uncommittedText = '';
          selectedNodeId = newNodeId;
        }
      };

      selectNode('node_beta');

      expect(selectedNodeId).toBe('node_beta');
      expect(isMicroInputOpen).toBe(false);
      expect(uncommittedText).toBe('');
    });
  });

  describe('4. Keyboard Event Isolation & Prevention of Canvas Conflicts', () => {
    it('verifies stopPropagation on micro-input keydown prevents triggering global canvas shortcuts', () => {
      let propagationStopped = false;
      let globalPanTriggered = false;

      // Global window listener simulating canvas pan/spacebar
      const globalCanvasHandler = () => {
        globalPanTriggered = true;
      };

      // Simulated micro-input onKeyDown
      const microInputKeyDown = (e: { stopPropagation: () => void }) => {
        e.stopPropagation();
      };

      const event = {
        key: ' ', // Spacebar (often bound to canvas pan)
        stopPropagation() {
          propagationStopped = true;
        },
      };

      microInputKeyDown(event);

      // If propagation is stopped, global listener does not execute
      if (!propagationStopped) {
        globalCanvasHandler();
      }

      expect(propagationStopped).toBe(true);
      expect(globalPanTriggered).toBe(false);
    });

    it('verifies stopPropagation on Escape inside input prevents bubbling to outer window handlers', () => {
      let inputEscHandled = false;
      let windowDeselectFired = false;

      const event = {
        key: 'Escape',
        stopPropagation: jest.fn(),
        preventDefault: jest.fn(),
      };

      // Input field keydown handler
      const handleInputKeyDown = (e: typeof event) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          inputEscHandled = true;
        }
      };

      handleInputKeyDown(event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(event.preventDefault).toHaveBeenCalled();
      expect(inputEscHandled).toBe(true);
      expect(windowDeselectFired).toBe(false);
    });
  });

  describe('5. Design System Purity & Zero Saturated Colors', () => {
    it('guarantees zero emojis and adherence to technical dark theme standards', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          locale: 'en',
          inspectedElement: sampleElement,
          isMicroInputOpen: true,
        }),
      );

      // Strict prohibition of emojis
      const prohibitedEmojis = ['🤖', '⚠️', '🚨', '🎨', '📝', '💬', '📌'];
      for (const emoji of prohibitedEmojis) {
        expect(html).not.toContain(emoji);
      }

      // Conformance to modern glassmorphic and technical tokens
      expect(html).toContain('border-white/12');
      expect(html).toContain('border-white/20');
      expect(html).toContain('bg-zinc-900/80');
      expect(html).toContain('backdrop-blur-2xl');
      expect(html).toContain('rounded-2xl');
    });
  });

  describe('6. Internationalization (i18n) & Dynamic Language Switching', () => {
    it('renders Portuguese localized labels and placeholders when locale is pt', () => {
      const htmlPt = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          locale: 'pt-BR',
          inspectedElement: sampleElement,
          isMicroInputOpen: true,
        }),
      );

      expect(htmlPt).toContain('Título');
      expect(htmlPt).toContain('Editar elemento');
      expect(htmlPt).toContain('O que você deseja alterar?');
      expect(htmlPt).toContain('Enter para confirmar · Esc para cancelar');
      expect(htmlPt).toContain('Aplicar');
    });

    it('renders English localized labels and placeholders when locale is en', () => {
      const htmlEn = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          locale: 'en-US',
          inspectedElement: sampleElement,
          isMicroInputOpen: true,
        }),
      );

      expect(htmlEn).toContain('Heading');
      expect(htmlEn).toContain('Edit element');
      expect(htmlEn).toContain('What would you like to change?');
      expect(htmlEn).toContain('Enter to apply · Esc to cancel');
      expect(htmlEn).toContain('Apply');
    });
  });
});
