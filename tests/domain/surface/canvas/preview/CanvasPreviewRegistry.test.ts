/**
 * CanvasPreviewRegistry + adapters tests — L3 preview resolution:
 * registration-order priority with fallback, static markup srcDoc
 * materialization for html/css/svg/xml tokens, markdown classification,
 * the transforming adapter's compiling -> ready/error status flow and
 * the sandbox runner fallback's ok/failure paths.
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasPreviewRegistry } from '../../../../../src/domain/surface/canvas/infrastructure/preview/CanvasPreviewRegistry.js';
import type {
  CanvasPreviewArtifact,
  CanvasPreviewRenderResult,
  ICanvasPreviewAdapter,
} from '../../../../../src/domain/surface/canvas/infrastructure/preview/ICanvasPreviewAdapter.js';
import { StaticMarkupPreviewAdapter } from '../../../../../src/domain/surface/canvas/infrastructure/preview/adapters/StaticMarkupPreviewAdapter.js';
import { MarkdownPreviewAdapter } from '../../../../../src/domain/surface/canvas/infrastructure/preview/adapters/MarkdownPreviewAdapter.js';
import { TransformingPreviewAdapter } from '../../../../../src/domain/surface/canvas/infrastructure/preview/adapters/TransformingPreviewAdapter.js';
import type { ICanvasCodeTransformPort } from '../../../../../src/domain/surface/canvas/infrastructure/preview/adapters/TransformingPreviewAdapter.js';
import {
  SandboxRunnerPreviewAdapter,
  escapeHtml,
} from '../../../../../src/domain/surface/canvas/infrastructure/preview/adapters/SandboxRunnerPreviewAdapter.js';
import type { ICanvasSandboxRunPort } from '../../../../../src/domain/surface/canvas/infrastructure/preview/adapters/SandboxRunnerPreviewAdapter.js';

/** Minimal exact-token adapter fake for registry priority assertions. */
class StubAdapter implements ICanvasPreviewAdapter {
  constructor(
    public readonly id: string,
    public readonly languages: readonly string[],
  ) {}

  public canRender(artifact: CanvasPreviewArtifact): boolean {
    const normalized = artifact.language.trim().toLowerCase();
    return this.languages.some((language) => language === normalized);
  }

  public async render(): Promise<CanvasPreviewRenderResult> {
    return { status: 'ready', modality: 'markdown' };
  }
}

describe('CanvasPreviewRegistry — resolution', () => {
  it('resolves in registration order and falls back when nothing matches', () => {
    const first = new StubAdapter('first', ['md']);
    const second = new StubAdapter('second', ['md', 'html']);
    const fallback = new StubAdapter('fallback', ['brainfuck']);
    const registry = new CanvasPreviewRegistry();
    registry.register(first);
    registry.register(second);
    registry.registerFallback(fallback);

    // Registration order = priority, even when both adapters accept the token.
    expect(registry.resolve({ language: 'md', content: '' })).toBe(first);
    expect(registry.resolve({ language: 'html', content: '' })).toBe(second);
    // Fallback engages only when no registered adapter accepts the artifact.
    expect(registry.resolve({ language: 'brainfuck', content: '' })).toBe(fallback);
    expect(registry.resolve({ language: 'md', content: '' })).toBe(first);
  });

  it('returns null when nothing resolves and no fallback accepts the artifact', () => {
    const registry = new CanvasPreviewRegistry();
    expect(registry.resolve({ language: 'md', content: '' })).toBeNull();

    const narrowFallback = new StubAdapter('narrow-fallback', ['cobol']);
    registry.registerFallback(narrowFallback);
    expect(registry.resolve({ language: 'md', content: '' })).toBeNull();
  });

  it('survives an adapter whose canRender throws', () => {
    const hostile: ICanvasPreviewAdapter = {
      id: 'hostile',
      canRender(): boolean {
        throw new Error('canRender exploded');
      },
      async render(): Promise<CanvasPreviewRenderResult> {
        return { status: 'error', modality: 'none', message: 'unreachable' };
      },
    };
    const safe = new StubAdapter('safe', ['md']);
    const registry = new CanvasPreviewRegistry();
    registry.register(hostile);
    registry.register(safe);

    expect(registry.resolve({ language: 'md', content: '' })).toBe(safe);
  });
});

describe('StaticMarkupPreviewAdapter — browser-native static tokens', () => {
  const adapter = new StaticMarkupPreviewAdapter(['html', 'htm', 'css', 'svg', 'xml']);

  it('serves html artifacts as ready iframe-srcdoc with the content verbatim', async () => {
    const result = await adapter.render({ language: 'html', content: '<p>Hello canvas</p>' });
    expect(result.status).toBe('ready');
    expect(result.modality).toBe('iframe-srcdoc');
    expect(result.html).toBe('<p>Hello canvas</p>');
  });

  it('wraps css in a minimal shell with a style element', async () => {
    const result = await adapter.render({ language: 'css', content: 'body { color: red; }' });
    expect(result.status).toBe('ready');
    expect(result.modality).toBe('iframe-srcdoc');
    expect(result.html).toContain('<style>');
    expect(result.html).toContain('body { color: red; }');
    expect(result.html).toContain('<!doctype html>');
  });

  it('wraps svg inline and escapes xml source for legibility', async () => {
    const svgResult = await adapter.render({
      language: 'svg',
      content: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4" /></svg>',
    });
    expect(svgResult.status).toBe('ready');
    expect(svgResult.html).toContain('<svg');

    const xmlResult = await adapter.render({ language: 'xml', content: '<note><to>User</to></note>' });
    expect(xmlResult.status).toBe('ready');
    expect(xmlResult.html).toContain('&#60;note&#62;');
    expect(xmlResult.html).not.toContain('<note>');
  });

  it('matches exact tokens only (no substring/pattern matching)', () => {
    expect(adapter.canRender({ language: 'html', content: '' })).toBe(true);
    expect(adapter.canRender({ language: 'HTML', content: '' })).toBe(true);
    expect(adapter.canRender({ language: ' html ', content: '' })).toBe(true);
    expect(adapter.canRender({ language: 'htmlx', content: '' })).toBe(false);
    expect(adapter.canRender({ language: 'markdown', content: '' })).toBe(false);
  });

  it('reports unsupported for tokens outside its declared set', async () => {
    const result = await adapter.render({ language: 'md', content: '# No' });
    expect(result.status).toBe('unsupported');
    expect(result.modality).toBe('none');
    expect(result.message).toContain('md');
  });
});

describe('MarkdownPreviewAdapter — classification only', () => {
  const adapter = new MarkdownPreviewAdapter(['md', 'markdown']);

  it('classifies markdown artifacts for the host markdown renderer', async () => {
    const result = await adapter.render({ language: 'md', content: '# Heading' });
    expect(result.status).toBe('ready');
    expect(result.modality).toBe('markdown');
    expect(result.html).toBeUndefined();
    expect(result.message).toBeUndefined();
  });

  it('accepts exactly its declared tokens', () => {
    expect(adapter.canRender({ language: 'markdown', content: '' })).toBe(true);
    expect(adapter.canRender({ language: 'mdx', content: '' })).toBe(false);
  });
});

describe('TransformingPreviewAdapter — compiling pipeline', () => {
  it('emits compiling via onStatusChange then resolves ready with the transformed html', async () => {
    const statuses: CanvasPreviewRenderResult['status'][] = [];
    const seenRequests: Array<{ code: string; sourceToken: string; outputLanguage: string }> = [];
    const transformPort: ICanvasCodeTransformPort = {
      async transform(request) {
        seenRequests.push(request);
        return { status: 'ready', html: '<div>transformed markup</div>' };
      },
    };
    const adapter = new TransformingPreviewAdapter(['tsx', 'jsx'], transformPort, {
      outputLanguage: 'html',
      onStatusChange: (status) => {
        statuses.push(status);
      },
    });

    const result = await adapter.render({
      language: 'tsx',
      content: 'export const Root = () => null;',
    });

    expect(statuses).toEqual(['compiling', 'ready']);
    expect(result.status).toBe('ready');
    expect(result.modality).toBe('iframe-srcdoc');
    expect(result.html).toBe('<div>transformed markup</div>');
    expect(seenRequests).toHaveLength(1);
    expect(seenRequests[0]?.code).toBe('export const Root = () => null;');
    expect(seenRequests[0]?.sourceToken).toBe('tsx');
    expect(seenRequests[0]?.outputLanguage).toBe('html');
  });

  it('reports error with the transform message on the failure path', async () => {
    const statuses: CanvasPreviewRenderResult['status'][] = [];
    const transformPort: ICanvasCodeTransformPort = {
      async transform() {
        return { status: 'error', message: 'transform exploded' };
      },
    };
    const adapter = new TransformingPreviewAdapter(['tsx'], transformPort, {
      onStatusChange: (status) => {
        statuses.push(status);
      },
    });

    const result = await adapter.render({ language: 'tsx', content: 'const x: number = null;' });

    expect(statuses).toEqual(['compiling', 'error']);
    expect(result.status).toBe('error');
    expect(result.message).toContain('transform exploded');
    expect(result.html).toBeUndefined();
  });

  it('never throws when the transform port itself throws', async () => {
    const transformPort: ICanvasCodeTransformPort = {
      async transform() {
        throw new Error('port blew up');
      },
    };
    const adapter = new TransformingPreviewAdapter(['tsx'], transformPort);

    const result = await adapter.render({ language: 'tsx', content: 'anything' });

    expect(result.status).toBe('error');
    expect(result.message).toContain('port blew up');
  });

  it('rejects tokens outside its declared set before compiling', async () => {
    let transformCalls = 0;
    const transformPort: ICanvasCodeTransformPort = {
      async transform() {
        transformCalls += 1;
        return { status: 'ready', html: '<div />' };
      },
    };
    const adapter = new TransformingPreviewAdapter(['tsx'], transformPort);

    const result = await adapter.render({ language: 'py', content: 'print(1)' });

    expect(result.status).toBe('unsupported');
    expect(result.modality).toBe('none');
    expect(transformCalls).toBe(0);
  });
});

describe('SandboxRunnerPreviewAdapter — diagnostic fallback', () => {
  it('executes the code and returns escaped stdout/stderr in a pre block', async () => {
    const seenRequests: Array<{ code: string; languageToken: string }> = [];
    const runPort: ICanvasSandboxRunPort = {
      async run(request) {
        seenRequests.push(request);
        return { ok: true, stdout: 'computed: 42', stderr: 'warning: deprecated', exitCode: 0 };
      },
    };
    const adapter = new SandboxRunnerPreviewAdapter(runPort);

    const result = await adapter.render({ language: 'python', content: 'print("computed: 42")' });

    expect(result.status).toBe('ready');
    expect(result.modality).toBe('sandbox-runner');
    expect(result.html).toContain('<pre>');
    expect(result.html).toContain('computed: 42');
    expect(result.html).toContain('[stderr]');
    expect(result.html).toContain('warning: deprecated');
    expect(seenRequests[0]?.code).toBe('print("computed: 42")');
    expect(seenRequests[0]?.languageToken).toBe('python');
  });

  it('escapes html-looking output before embedding it', async () => {
    const runPort: ICanvasSandboxRunPort = {
      async run() {
        return { ok: true, stdout: '<script>alert(1)</script>', stderr: '', exitCode: 0 };
      },
    };
    const adapter = new SandboxRunnerPreviewAdapter(runPort);

    const result = await adapter.render({ language: 'node', content: 'process.stdout.write("x")' });

    expect(result.status).toBe('ready');
    expect(result.html).toContain('&#60;script&#62;');
    expect(result.html).not.toContain('<script>');
  });

  it('returns an error result when the sandbox run fails', async () => {
    const runPort: ICanvasSandboxRunPort = {
      async run() {
        return { ok: false, stdout: '', stderr: 'SyntaxError: invalid syntax', exitCode: 1 };
      },
    };
    const adapter = new SandboxRunnerPreviewAdapter(runPort);

    const result = await adapter.render({ language: 'python', content: 'def :' });

    expect(result.status).toBe('error');
    expect(result.modality).toBe('sandbox-runner');
    expect(result.message).toContain('SyntaxError');
    expect(result.message).toContain('1');
  });

  it('never throws when the run port itself throws', async () => {
    const runPort: ICanvasSandboxRunPort = {
      async run() {
        throw new Error('sandbox crashed');
      },
    };
    const adapter = new SandboxRunnerPreviewAdapter(runPort);

    const result = await adapter.render({ language: 'python', content: 'x' });

    expect(result.status).toBe('error');
    expect(result.message).toContain('sandbox crashed');
  });

  it('acts as a universal fallback without a token list and stays exact with one', () => {
    const runPort: ICanvasSandboxRunPort = {
      async run() {
        return { ok: true, stdout: '', stderr: '', exitCode: 0 };
      },
    };
    const universal = new SandboxRunnerPreviewAdapter(runPort);
    expect(universal.canRender({ language: 'whatever-language', content: '' })).toBe(true);

    const restricted = new SandboxRunnerPreviewAdapter(runPort, ['python', 'node']);
    expect(restricted.canRender({ language: 'python', content: '' })).toBe(true);
    expect(restricted.canRender({ language: 'ruby', content: '' })).toBe(false);
  });
});

describe('escapeHtml — sandbox output escaping util', () => {
  it('escapes every html-special character', () => {
    // Expected entities are constructed from char codes so this test stays
    // immune to toolchain entity re-encoding of the source file.
    const entity = (code: number): string => String.fromCharCode(38) + `#${code};`;
    const expected = `${entity(60)}a href=${entity(34)}x${entity(34)}${entity(62)}${entity(38)}${entity(39)}${entity(60)}/a${entity(62)}`;

    expect(escapeHtml('<a href="x">&\'</a>')).toBe(expected);
  });
});
