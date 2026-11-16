import { describe, expect, it } from '@jest/globals';
import {
  HeadlessBrowserSecurityError,
  HeadlessBrowserUnavailableError,
  HeadlessCdpExtractionTransport,
  type HeadlessModule,
} from '../../../../src/domain/retrieval/services/transports/HeadlessCdpExtractionTransport.js';

type RouteHandler = (route: {
  request(): { url(): string };
  continue(): Promise<void>;
  abort(errorCode?: string): Promise<void>;
}) => Promise<void>;

function makeModule(options: {
  readonly html?: string;
  readonly targetUrl?: string;
}): {
  readonly module: HeadlessModule;
  readonly state: {
    routeHandler: RouteHandler | null;
    continued: string[];
    aborted: string[];
    contextClosed: boolean;
    browserClosed: boolean;
  };
} {
  const state = {
    routeHandler: null as RouteHandler | null,
    continued: [] as string[],
    aborted: [] as string[],
    contextClosed: false,
    browserClosed: false,
  };
  const page = {
    goto: async () => {
      if (!state.routeHandler) {
        throw new Error('route handler was not installed');
      }
      const targetUrl = options.targetUrl ?? 'https://8.8.8.8/';
      await state.routeHandler({
        request: () => ({ url: () => targetUrl }),
        continue: async () => {
          state.continued.push(targetUrl);
        },
        abort: async (errorCode?: string) => {
          state.aborted.push(errorCode ?? 'failed');
        },
      });
    },
    content: async () => options.html ?? '<html><head><title>Rendered</title></head><body>Hello</body></html>',
  };
  const context = {
    newPage: async () => page,
    route: async (_pattern: string, handler: RouteHandler) => {
      state.routeHandler = handler;
    },
    close: async () => {
      state.contextClosed = true;
    },
  };
  const browser = {
    newContext: async () => context,
    close: async () => {
      state.browserClosed = true;
    },
  };
  return {
    module: {
      chromium: {
        launch: async () => browser,
      },
    },
    state,
  };
}

describe('HeadlessCdpExtractionTransport', () => {
  it('returns only a real rendered document and validates every browser request', async () => {
    const { module, state } = makeModule({});
    const validated: string[] = [];
    const transport = new HeadlessCdpExtractionTransport({
      loadPlaywright: async () => module,
      validateUrl: async (url: string) => {
        validated.push(url);
      },
    });

    const document = await transport.extract({
      url: 'https://8.8.8.8/',
      timeoutMs: 5_000,
    });

    expect(document.transportUsed).toBe('headless_cdp');
    expect(document.title).toBe('Rendered');
    expect(document.contentMarkdown).toContain('Hello');
    expect(validated).toEqual(['https://8.8.8.8/']);
    expect(state.continued).toEqual(['https://8.8.8.8/']);
    expect(state.contextClosed).toBe(true);
    expect(state.browserClosed).toBe(true);
  });

  it('fails closed when a browser request violates the egress policy', async () => {
    const { module, state } = makeModule({ targetUrl: 'http://127.0.0.1/private' });
    const transport = new HeadlessCdpExtractionTransport({
      loadPlaywright: async () => module,
      validateUrl: async () => {
        throw new Error('private target');
      },
    });

    await expect(transport.extract({ url: 'https://8.8.8.8/' }))
      .rejects.toBeInstanceOf(HeadlessBrowserSecurityError);
    expect(state.aborted).toEqual(['blockedbyclient']);
    expect(state.continued).toEqual([]);
    expect(state.contextClosed).toBe(true);
    expect(state.browserClosed).toBe(true);
  });

  it('does not synthesize a successful document when the browser runtime is unavailable', async () => {
    const transport = new HeadlessCdpExtractionTransport({
      loadPlaywright: async () => {
        throw new HeadlessBrowserUnavailableError('browser binary is missing');
      },
    });

    await expect(transport.extract({ url: 'https://8.8.8.8/' }))
      .rejects.toBeInstanceOf(HeadlessBrowserUnavailableError);
  });
});
