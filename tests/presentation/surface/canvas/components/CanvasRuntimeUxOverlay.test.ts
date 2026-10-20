/**
 * CanvasRuntimeUxOverlay tests — static-render probes (react-dom/server,
 * node environment) for the approved L-series visual layer:
 * - Stealth toast: absent without an active error; present + localized
 *   when one exists; fix/console button label state machine.
 * - Console drawer: nothing when closed; header/entries/empty state when open.
 * - Ambient wave: container mounts only while streaming/healing/compiling.
 * - CanvasErrorBoundary: no amber/yellow palette survives TASK 5.
 */

import { describe, expect, it } from '@jest/globals';
import { createElement } from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { renderStatic } from '../../../../domain/surface/canvas/presentation/renderHelper.js';
import {
  CanvasRuntimeUxOverlay,
  CanvasStealthErrorToast,
  CanvasInteractiveConsoleDrawer,
} from '../../../../../src/presentation/surface/canvas/components/CanvasRuntimeUxOverlay.js';
import type { CanvasRuntimeController } from '../../../../../src/presentation/surface/canvas/hooks/useCanvasRuntimeController.js';
import type {
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from '../../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import { resolveCanvasLocaleFromCatalog } from '../../../../../src/presentation/surface/canvas/canvasLocaleCatalog.js';

const EN = resolveCanvasLocaleFromCatalog('en');
const PT_BR = resolveCanvasLocaleFromCatalog('pt-BR');

const SAMPLE_ERROR: CanvasRuntimeError = {
  kind: 'runtime',
  message: 'ReferenceError: blackhole is not defined',
  timestamp: 1700000000000,
};

function makeController(
  overrides: Partial<CanvasRuntimeController> = {},
): CanvasRuntimeController {
  return {
    activeRuntimeError: null,
    consoleEntries: [],
    isConsoleOpen: false,
    isHealing: false,
    isStreaming: false,
    isCompiling: false,
    healAttemptMessage: null,
    toggleConsole: () => undefined,
    clearConsole: () => undefined,
    dismissError: () => undefined,
    seedActiveError: () => undefined,
    setStreaming: () => undefined,
    setCompiling: () => undefined,
    triggerAutoHeal: () => Promise.resolve({ status: 'failed', message: 'noop' }),
    ...overrides,
  };
}

describe('CanvasStealthErrorToast', () => {
  it('renders nothing when there is no active runtime error', () => {
    const markup = renderStatic(
      createElement(CanvasStealthErrorToast, {
        error: null,
        isHealing: false,
        isConsoleOpen: false,
        onFixError: () => undefined,
        onToggleConsole: () => undefined,
        onDismiss: () => undefined,
        localeStrings: EN,
      }),
    );
    expect(markup).toBe('');
  });

  it('renders the localized toast (pt-BR) when an error is active', () => {
    const markup = renderStatic(
      createElement(CanvasStealthErrorToast, {
        error: SAMPLE_ERROR,
        isHealing: false,
        isConsoleOpen: false,
        onFixError: () => undefined,
        onToggleConsole: () => undefined,
        onDismiss: () => undefined,
        localeStrings: PT_BR,
      }),
    );
    expect(markup).toContain('data-testid="canvas-stealth-error-toast"');
    expect(markup).toContain('Falha na execução da prévia');
    expect(markup).toContain('O código executado na prévia gerou um erro.');
    expect(markup).toContain('data-testid="canvas-toast-dismiss-btn"');
  });

  it('shows fixErrorAction when idle and fixingErrorState + disabled while healing', () => {
    const idleMarkup = renderStatic(
      createElement(CanvasStealthErrorToast, {
        error: SAMPLE_ERROR,
        isHealing: false,
        isConsoleOpen: false,
        onFixError: () => undefined,
        onToggleConsole: () => undefined,
        onDismiss: () => undefined,
        localeStrings: EN,
      }),
    );
    expect(idleMarkup).toContain('Fix error');
    expect(idleMarkup).toContain('data-testid="canvas-toast-fix-btn"');
    expect(idleMarkup).not.toContain('disabled=""');

    const healingMarkup = renderStatic(
      createElement(CanvasStealthErrorToast, {
        error: SAMPLE_ERROR,
        isHealing: true,
        isConsoleOpen: false,
        onFixError: () => undefined,
        onToggleConsole: () => undefined,
        onDismiss: () => undefined,
        localeStrings: EN,
      }),
    );
    expect(healingMarkup).toContain('Fixing…');
    expect(healingMarkup).toContain('disabled=""');
  });

  it('toggles the console action label per isConsoleOpen', () => {
    const base = {
      error: SAMPLE_ERROR,
      isHealing: false,
      onFixError: () => undefined,
      onToggleConsole: () => undefined,
      onDismiss: () => undefined,
      localeStrings: EN,
    };
    const closed = renderStatic(
      createElement(CanvasStealthErrorToast, { ...base, isConsoleOpen: false }),
    );
    expect(closed).toContain('Show console');
    const open = renderStatic(
      createElement(CanvasStealthErrorToast, { ...base, isConsoleOpen: true }),
    );
    expect(open).toContain('Hide console');
    expect(open).toContain('data-testid="canvas-toast-console-btn"');
  });
});

describe('CanvasInteractiveConsoleDrawer', () => {
  it('renders nothing while closed', () => {
    const markup = renderStatic(
      createElement(CanvasInteractiveConsoleDrawer, {
        isOpen: false,
        entries: [],
        onClose: () => undefined,
        onClear: () => undefined,
        localeStrings: EN,
      }),
    );
    expect(markup).toBe('');
  });

  it('renders the drawer chrome and the empty state with zero entries', () => {
    const markup = renderStatic(
      createElement(CanvasInteractiveConsoleDrawer, {
        isOpen: true,
        entries: [],
        onClose: () => undefined,
        onClear: () => undefined,
        localeStrings: EN,
      }),
    );
    expect(markup).toContain('data-testid="canvas-telemetry-console-drawer"');
    expect(markup).toContain('Console');
    expect(markup).toContain('Console output is empty.');
    expect(markup).toContain('data-testid="canvas-console-clear-btn"');
    expect(markup).toContain('data-testid="canvas-console-close-btn"');
  });

  it('lists entry messages (visible text) when entries exist', () => {
    const entries: CanvasConsoleEntry[] = [
      { level: 'error', message: 'boom: first failure', timestamp: 1700000000000 },
      { level: 'log', message: 'second note', timestamp: 1700000005000 },
    ];
    const markup = renderStatic(
      createElement(CanvasInteractiveConsoleDrawer, {
        isOpen: true,
        entries,
        onClose: () => undefined,
        onClear: () => undefined,
        localeStrings: EN,
      }),
    );
    expect(markup).toContain('boom: first failure');
    expect(markup).toContain('second note');
  });
});

describe('CanvasRuntimeUxOverlay — composer', () => {
  it('shows neither toast nor drawer nor wave in the idle state', () => {
    const markup = renderStatic(
      createElement(CanvasRuntimeUxOverlay, {
        controller: makeController(),
        localeStrings: EN,
      }),
    );
    expect(markup).not.toContain('canvas-stealth-error-toast');
    expect(markup).not.toContain('canvas-telemetry-console-drawer');
    expect(markup).not.toContain('canvas-ambient-wave-shader');
  });

  it('mounts the wave container when streaming (and hides it when idle)', () => {
    const streaming = renderStatic(
      createElement(CanvasRuntimeUxOverlay, {
        controller: makeController({ isStreaming: true }),
        localeStrings: EN,
      }),
    );
    expect(streaming).toContain('data-testid="canvas-ambient-wave-shader"');

    const healing = renderStatic(
      createElement(CanvasRuntimeUxOverlay, {
        controller: makeController({ isHealing: true }),
        localeStrings: EN,
      }),
    );
    expect(healing).toContain('data-testid="canvas-ambient-wave-shader"');

    const compiling = renderStatic(
      createElement(CanvasRuntimeUxOverlay, {
        controller: makeController({ isCompiling: true }),
        localeStrings: EN,
      }),
    );
    expect(compiling).toContain('data-testid="canvas-ambient-wave-shader"');
  });

  it('renders toast + open drawer together when the controller exposes both', () => {
    const markup = renderStatic(
      createElement(CanvasRuntimeUxOverlay, {
        controller: makeController({
          activeRuntimeError: SAMPLE_ERROR,
          isConsoleOpen: true,
          consoleEntries: [
            { level: 'error', message: 'payload exploded', timestamp: 1700000000000 },
          ],
        }),
        localeStrings: EN,
      }),
    );
    expect(markup).toContain('data-testid="canvas-stealth-error-toast"');
    expect(markup).toContain('data-testid="canvas-telemetry-console-drawer"');
    expect(markup).toContain('payload exploded');
  });
});

describe('CanvasErrorBoundary — legacy amber removal (TASK 5)', () => {
  it('contains no amber/yellow palette classes or values in the diagnostic card', () => {
    const source = readFileSync(
      join(
        __dirname,
        '..',
        '..',
        '..',
        '..',
        '..',
        'src',
        'presentation',
        'surface',
        'canvas',
        'CanvasErrorBoundary.tsx',
      ),
      'utf8',
    );
    expect(source.toLowerCase()).not.toContain('amber');
    expect(source.toLowerCase()).not.toContain('yellow');
    expect(source).toContain('rgba(24, 25, 28, 0.80)');
  });
});
