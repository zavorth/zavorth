import { buildGeneratedWidgetFrame } from '../../../src/contracts/surface/GeneratedWidgetFrame.js';

const INPUT = {
  title: 'Deploy Status',
  html: '<div class="row">ok</div>',
  css: '.row{color:red}',
  jsFunctions: 'function go(){}',
  jsExpressions: 'go();',
  initialHeight: 400,
};

describe('buildGeneratedWidgetFrame', () => {
  it('builds a complete sandboxed document with the widget content', () => {
    const frame = buildGeneratedWidgetFrame(INPUT);

    expect(frame).toContain('<!DOCTYPE html>');
    expect(frame).toContain('<title>Deploy Status</title>');
    expect(frame).toContain('<div id="zavorth-generated-root">');
    expect(frame).toContain('<div class="row">ok</div>');
    expect(frame).toContain('.row{color:red}');
    expect(frame).toContain('function go(){}');
    expect(frame).toContain('go();');
  });

  it('escapes the title while embedding the generated markup as authored', () => {
    const frame = buildGeneratedWidgetFrame({
      title: '</title><script>alert(1)</script>',
      html: '<img src=x onerror="alert(1)">',
    });

    // The title is data and is escaped; the widget markup is authored content
    // and embeds raw (isolation is the sandbox frame's job, not the builder's).
    expect(frame).toContain('&lt;/title&gt;');
    expect(frame).not.toContain('<title></title><script>alert(1)</script></title>');
    expect(frame).toContain('<img src=x onerror="alert(1)">');
  });

  it('declares the CSP policy from the payload', () => {
    const frame = buildGeneratedWidgetFrame({
      ...INPUT,
      csp: {
        connectOrigins: ['https://api.example.com'],
        allowedCdns: ['https://cdn.example.com/lib.js'],
        allowInlineScripts: true,
      },
    });

    expect(frame).toContain('connect-src https://api.example.com');
    expect(frame).toContain('script-src https://cdn.example.com/lib.js');
  });

  it('only embeds https external scripts', () => {
    const frame = buildGeneratedWidgetFrame({
      ...INPUT,
      externalScripts: ['https://cdn.example.com/lib.js', 'http://insecure.example.com/lib.js'],
    });

    expect(frame).toContain('https://cdn.example.com/lib.js');
    expect(frame).not.toContain('http://insecure.example.com/lib.js');
  });

  it('declares the motion token as data with its policy variables', () => {
    const frame = buildGeneratedWidgetFrame({
      ...INPUT,
      motionToken: 'reveal-stagger',
      motionDurationMs: 180,
      motionStaggerMs: 40,
    });

    expect(frame).toContain('data-motion="reveal-stagger"');
    expect(frame).toContain('--prism-duration:180ms');
    expect(frame).toContain('--prism-stagger:40ms');
    expect(frame).toContain('animation-delay:calc(var(--prism-stagger,40ms) * 2)');
  });

  it('always ships the reduced-motion guard', () => {
    const frame = buildGeneratedWidgetFrame({ ...INPUT, motionToken: 'grow' });

    expect(frame).toContain('prefers-reduced-motion: reduce');
    expect(frame).toContain('animation:none !important');
  });

  it('renders statically for none and stamps unknown tokens for the renderer to ignore', () => {
    expect(buildGeneratedWidgetFrame({ ...INPUT, motionToken: 'none' })).not.toContain(
      'id="zavorth-generated-root" data-motion',
    );
    expect(buildGeneratedWidgetFrame({ ...INPUT, motionToken: 'spin-cycle' })).toContain(
      'data-motion="spin-cycle"',
    );
    expect(buildGeneratedWidgetFrame({ ...INPUT, motionToken: 'spin-cycle' })).toContain(
      'prefers-reduced-motion',
    );
  });

  it('omits empty sections instead of emitting empty tags', () => {
    const frame = buildGeneratedWidgetFrame({ title: 'Bare', html: '<p>hi</p>' });

    expect(frame).not.toContain('<style></style>');
    expect(frame).not.toContain('<script></script>');
  });
});
