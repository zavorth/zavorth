import { buildGeneratedWidgetFrame } from '../../../src/contracts/surface/GeneratedWidgetFrame.js';

describe('GeneratedWidgetFrame Client Bridge Reactivity (Marco 4)', () => {
  it('embeds auto-resize, window.zavorth, and data-zavorth-send listener into the frame markup', () => {
    const frame = buildGeneratedWidgetFrame({
      title: 'Interactive Physics Simulation',
      html: '<div id="simulator"><button data-zavorth-send="recalculate">Recalculate</button></div>',
      css: '#simulator { background: #000; }',
      initialHeight: 400,
    });

    expect(frame).toContain('<!DOCTYPE html>');
    expect(frame).toContain('Interactive Physics Simulation');
    expect(frame).toContain('zavorth:widget-size');
    expect(frame).toContain('window.zavorth');
    expect(frame).toContain('data-zavorth-send');
    expect(frame).toContain('zavorth.prism.state');
  });

  it('rejects slash commands submitted through window.zavorth.send', () => {
    const frame = buildGeneratedWidgetFrame({
      title: 'Sandbox Widget',
      html: '<p>Content</p>',
    });

    expect(frame).toContain("if (p.trim().indexOf('/') === 0) return false;");
  });

  it('preserves CSP policy while allowing safe inline scripts for reactive bridge', () => {
    const frame = buildGeneratedWidgetFrame({
      title: 'Secure Simulation',
      html: '<div>Safe</div>',
    });

    expect(frame).toContain("script-src 'unsafe-inline'");
    expect(frame).toContain("default-src 'none'");
  });
});
