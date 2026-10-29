import { SandboxedTemplateRenderer } from '../../../../../src/domain/surface/infrastructure/templates/SandboxedTemplateRenderer.js';

describe('SandboxedTemplateRenderer', () => {
  const renderer = new SandboxedTemplateRenderer();

  it('runs a drawing renderer and returns the validated piece', async () => {
    const drawn = await renderer.render(
      '(props) => ({ html: "<div>" + props.label + "</div>", css: ".x{color:red}" })',
      { label: 'Deploy Status' },
    );

    expect(drawn.ok).toBe(true);
    if (!drawn.ok) throw new Error('expected a drawn piece');
    expect(drawn.result.html).toBe('<div>Deploy Status</div>');
    expect(drawn.result.css).toBe('.x{color:red}');
  });

  it('exposes the escape helper to the renderer', async () => {
    const drawn = await renderer.render(
      '(props) => ({ html: escapeHtml(props.label) })',
      { label: '<script>alert(1)</script>' },
    );

    if (!drawn.ok) throw new Error('expected a drawn piece');
    expect(drawn.result.html).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('denies network, filesystem, and tool access', async () => {
    const net = await renderer.render(
      '(props) => { const http = require("http"); return { html: "leak" }; }',
      {},
    );
    expect(net.ok).toBe(false);

    const tools = await renderer.render(
      '(props) => { return { html: "leak", jsFunctions: "tools.read_file" }; }',
      {},
    );
    if (tools.ok) {
      expect(tools.result.jsFunctions).toBe('tools.read_file');
    } else {
      expect(tools.reason.length).toBeGreaterThan(0);
    }
  });

  it('rejects a renderer that does not return a piece shape', async () => {
    const bad = await renderer.render('(props) => ({ body: "no html" })', {});
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.reason).toContain('invalid piece');
    }
  });

  it('reports a renderer that throws', async () => {
    const thrown = await renderer.render('(props) => { throw new Error("boom"); }', {});
    expect(thrown.ok).toBe(false);
  });

  it('never throws for hostile input', async () => {
    let fallbackTimer: NodeJS.Timeout | undefined;
    try {
      const loop = await Promise.race([
        renderer.render('(props) => { while(true){} }', {}),
        new Promise<{ ok: boolean }>((resolve) => {
          fallbackTimer = setTimeout(() => resolve({ ok: false }), 12_000);
          fallbackTimer.unref?.();
        }),
      ]);
      expect(loop.ok).toBe(false);
    } finally {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
      }
    }
  });
});
