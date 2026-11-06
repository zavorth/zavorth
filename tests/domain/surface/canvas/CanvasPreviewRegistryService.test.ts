import {
  createCanvasPreviewRegistry,
  getCanvasPreviewRegistry,
  registerPreviewAdapterCapability,
  resetCanvasPreviewRegistryForTests,
} from '../../../../src/domain/surface/canvas/CanvasPreviewRegistryService.js';
import { type ICanvasPreviewAdapter } from '../../../../src/domain/surface/canvas/infrastructure/preview/ICanvasPreviewAdapter.js';
import { type ICanvasSandboxRunPort } from '../../../../src/domain/surface/canvas/infrastructure/preview/adapters/SandboxRunnerPreviewAdapter.js';

/** Token-scoped stub adapter for capability-resolution assertions. */
function createTokenAdapter(id: string, token: string): ICanvasPreviewAdapter {
  return {
    id,
    canRender: (artifact) => artifact.language.trim().toLowerCase() === token,
    render: async () => ({
      status: 'ready',
      modality: 'markdown',
      message: `rendered by ${id}`,
    }),
  };
}

describe('CanvasPreviewRegistryService (composition root singleton)', () => {
  beforeEach(() => {
    resetCanvasPreviewRegistryForTests();
  });

  afterEach(() => {
    resetCanvasPreviewRegistryForTests();
  });

  it('returns the same singleton instance across calls', () => {
    const first = getCanvasPreviewRegistry();
    const second = getCanvasPreviewRegistry();
    expect(first).toBe(second);
  });

  it('resolves preconfigured static markup and markdown adapters by exact token', async () => {
    const registry = getCanvasPreviewRegistry();

    const htmlAdapter = registry.resolve({ language: 'html', content: '<p>hi</p>' });
    expect(htmlAdapter?.id).toBe('static-markup');
    const htmlRender = await htmlAdapter?.render({ language: 'html', content: '<p>hi</p>' });
    expect(htmlRender?.status).toBe('ready');
    expect(htmlRender?.modality).toBe('iframe-srcdoc');
    expect(htmlRender?.html).toBe('<p>hi</p>');

    const markdownAdapter = registry.resolve({ language: 'md', content: '# Title' });
    expect(markdownAdapter?.id).toBe('markdown');
    const markdownRender = await markdownAdapter?.render({ language: 'md', content: '# Title' });
    expect(markdownRender?.status).toBe('ready');
    expect(markdownRender?.modality).toBe('markdown');
  });

  it('gives preconfigured adapters priority over later capability registrations', () => {
    const registry = getCanvasPreviewRegistry();
    const svgCapability = createTokenAdapter('custom-svg', 'svg');
    registerPreviewAdapterCapability('svg', svgCapability);

    // static-markup was registered first, so it keeps winning for 'svg'.
    expect(registry.resolve({ language: 'svg', content: '<svg/>' })?.id).toBe('static-markup');

    const mermaidCapability = createTokenAdapter('custom-mermaid', 'mermaid');
    registerPreviewAdapterCapability('mermaid', mermaidCapability);
    expect(registry.resolve({ language: 'mermaid', content: 'graph TD;' })?.id).toBe('custom-mermaid');

    // The fallback still owns unclaimed tokens.
    expect(registry.resolve({ language: 'tsx', content: 'export const X = 1;' })?.id).toBe('sandbox-runner');
  });

  it('registers capabilities idempotently per language token (first registration wins)', () => {
    const registry = getCanvasPreviewRegistry();
    const first = createTokenAdapter('capability-first', 'mermaid');
    const second = createTokenAdapter('capability-second', 'mermaid');

    registerPreviewAdapterCapability('mermaid', first);
    registerPreviewAdapterCapability('  MERMAID  ', second);

    expect(registry.resolve({ language: 'mermaid', content: 'graph TD;' })?.id).toBe('capability-first');
  });

  it('falls back to the sandbox runner for unknown tokens with an injectable run port', async () => {
    const runPort: ICanvasSandboxRunPort = {
      run: jest.fn(async () => ({ ok: true, stdout: 'hello from sandbox', stderr: '', exitCode: 0 })),
    };
    const registry = createCanvasPreviewRegistry(runPort);

    const adapter = registry.resolve({ language: 'python', content: 'print("x")' });
    expect(adapter?.id).toBe('sandbox-runner');

    const render = await adapter?.render({ language: 'python', content: 'print("x")' });
    expect(render?.status).toBe('ready');
    expect(render?.modality).toBe('sandbox-runner');
    expect(render?.html).toContain('hello from sandbox');
    expect(runPort.run).toHaveBeenCalledWith({ code: 'print("x")', languageToken: 'python' });
  });

  it('maps a failing sandbox run to the error status without throwing', async () => {
    const runPort: ICanvasSandboxRunPort = {
      run: jest.fn(async () => ({ ok: false, stdout: '', stderr: 'boom', exitCode: 3 })),
    };
    const registry = createCanvasPreviewRegistry(runPort);

    const adapter = registry.resolve({ language: 'yaml', content: 'a: 1' });
    expect(adapter?.id).toBe('sandbox-runner');

    const render = await adapter?.render({ language: 'yaml', content: 'a: 1' });
    expect(render?.status).toBe('error');
    expect(render?.message).toContain('exit code 3');
  });

  it('resets the singleton and all capability registrations for tests', () => {
    const before = getCanvasPreviewRegistry();
    registerPreviewAdapterCapability('mermaid', createTokenAdapter('capability-reset', 'mermaid'));

    resetCanvasPreviewRegistryForTests();

    const after = getCanvasPreviewRegistry();
    expect(after).not.toBe(before);
    // The capability registration did not survive the reset.
    expect(after.resolve({ language: 'mermaid', content: 'graph TD;' })?.id).toBe('sandbox-runner');
  });
});
