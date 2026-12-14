import type {
  PreviewActAction,
  PreviewActResult,
  PreviewPage,
} from './previewActEngine.js';

/**
 * Preview-act driver.
 *
 * The engine resolves handles and measures the page; the driver turns that
 * into real Chromium input so hover/focus behave like a person using the
 * preview, not like a script dispatching synthetic events. Both halves are
 * injected, which is what keeps the whole flow testable without Electron.
 */

export interface PreviewActEngine {
  act(action: PreviewActAction): Promise<PreviewActResult>;
  page?(): Promise<PreviewPage>;
}

export interface PreviewActInputPort {
  mouseMove(x: number, y: number): void;
  mouseClick(x: number, y: number): void;
  insertText(text: string): void;
  pressKey(key: string): void;
  goBack?(): void;
  goForward?(): void;
  reload?(): void;
}

export interface PreviewActDriverDeps {
  readonly engine: PreviewActEngine;
  readonly input: PreviewActInputPort;
  readonly sleep?: (ms: number) => Promise<void>;
}

export interface PreviewActDriver {
  run(action: PreviewActAction): Promise<PreviewActResult>;
}

const SETTLE_MS = 220;

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function createPreviewActDriver(deps: PreviewActDriverDeps): PreviewActDriver {
  const sleep = deps.sleep ?? defaultSleep;

  const run = async (action: PreviewActAction): Promise<PreviewActResult> => {
    if (action.verb === 'elements') {
      return deps.engine.act(action);
    }

    if (action.verb === 'back' || action.verb === 'forward' || action.verb === 'reload') {
      if (action.verb === 'back') deps.input.goBack?.();
      if (action.verb === 'forward') deps.input.goForward?.();
      if (action.verb === 'reload') deps.input.reload?.();
      await sleep(SETTLE_MS);
      return settle(action);
    }

    const resolved = await deps.engine.act({ ...action, verb: 'focus' });

    let target = resolved;
    // A handle can outlive the node that carried it through a re-render.
    // Re-inventory once, then resolve again: the durable handle is the
    // contract, not the DOM node identity.
    if (!target.ok && target.error === 'stale-handle' && action.handle) {
      await deps.engine.act({ verb: 'elements' });
      target = await deps.engine.act({ ...action, verb: 'focus' });
    }

    if (!target.ok || !target.target) {
      return target;
    }

    if (action.verb === 'hover') {
      deps.input.mouseMove(target.target.x, target.target.y);
      return target;
    }

    if (action.verb === 'click') {
      deps.input.mouseMove(target.target.x, target.target.y);
      deps.input.mouseClick(target.target.x, target.target.y);
      await sleep(SETTLE_MS);
      return settle(action);
    }

    if (action.verb === 'type') {
      deps.input.mouseMove(target.target.x, target.target.y);
      deps.input.mouseClick(target.target.x, target.target.y);
      deps.input.insertText(action.text ?? '');
      await sleep(SETTLE_MS);
      return settle(action);
    }

    if (action.verb === 'press') {
      deps.input.pressKey(action.key ?? 'Enter');
      await sleep(SETTLE_MS);
      return settle(action);
    }

    if (action.verb === 'focus') {
      return target;
    }

    if (action.verb === 'scroll') {
      const scrolled = await deps.engine.act(action);
      await sleep(SETTLE_MS);
      if (!scrolled.ok) return scrolled;
      return settledSnapshot(scrolled);
    }

    return resolved;
  };

  const settle = async (action: PreviewActAction): Promise<PreviewActResult> => {
    const next = await deps.engine.act({ verb: 'elements', ...(action.full ? { full: true } : {}) });
    if (!next.ok) return next;
    return {
      ok: true,
      page: next.page,
      changes: next.changes ?? [],
      ...(next.elements ? { elements: next.elements } : {}),
    };
  };

  const settledSnapshot = (result: PreviewActResult): PreviewActResult => ({
    ok: true,
    page: result.page,
    changes: result.changes ?? [],
    ...(result.elements ? { elements: result.elements } : {}),
  });

  return { run };
}

export interface WebviewPreviewActLike {
  executeJavaScript?: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
  sendInputEvent?: (event: Record<string, unknown>) => void;
  insertText?: (text: string) => void;
  goBack?: () => void;
  goForward?: () => void;
  reload?: () => void;
  getURL?: () => string;
}

const HOLDER_GLOBAL = '__zavorthPreviewActHolder';

/** Build an engine that injects the runtime into a live `<webview>`. */
export function createWebviewPreviewActEngine(
  webview: WebviewPreviewActLike,
  runtimeSource: string,
): PreviewActEngine {
  const execute = async <T>(code: string): Promise<T> => {
    if (typeof webview.executeJavaScript !== 'function') {
      throw new Error('Preview does not expose executeJavaScript.');
    }
    return webview.executeJavaScript<T>(code, true);
  };

  return {
    act: (action) =>
      execute<PreviewActResult>(
        `(function () {
          var holder = window.${HOLDER_GLOBAL} || (window.${HOLDER_GLOBAL} = {});
          return (${runtimeSource})(document, holder, ${JSON.stringify(action)});
        })()`,
      ),
    page: () =>
      execute<PreviewPage>(
        '({ url: String(location.href), title: String(document.title) })',
      ),
  };
}

/** Turn a webview into the input side of the driver. */
export function createWebviewPreviewActInput(webview: WebviewPreviewActLike): PreviewActInputPort {
  const send = (event: Record<string, unknown>): void => {
    webview.sendInputEvent?.(event);
  };

  return {
    mouseMove(x, y) {
      send({ type: 'mouseMove', x, y });
    },
    mouseClick(x, y) {
      send({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      send({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    },
    insertText(text) {
      if (text && typeof webview.insertText === 'function') {
        webview.insertText(text);
        return;
      }
      for (const char of text) {
        send({ type: 'char', keyCode: char });
      }
    },
    pressKey(key) {
      send({ type: 'keyDown', keyCode: key });
      send({ type: 'keyUp', keyCode: key });
    },
    goBack() {
      webview.goBack?.();
    },
    goForward() {
      webview.goForward?.();
    },
    reload() {
      webview.reload?.();
    },
  };
}
