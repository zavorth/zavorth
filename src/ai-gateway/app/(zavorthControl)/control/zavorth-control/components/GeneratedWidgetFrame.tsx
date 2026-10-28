import React, { useMemo } from 'react';
import { buildGeneratedWidgetFrame } from '../../../../../../contracts/surface/GeneratedWidgetFrame.js';
import type { GeneratedWidgetStreamEvent } from './generatedWidgetStream.js';

const DEFAULT_HEIGHT = 320;

/**
 * Paints one generated surface: the sandboxed frame for interactive surfaces,
 * the degraded text form for the rest. Motion and capability are already
 * decided by the engine, so this component only renders what it is handed.
 */
export function GeneratedWidgetFrame({
  widget,
}: {
  widget: GeneratedWidgetStreamEvent;
}): React.ReactElement {
  const frame = useMemo(
    () =>
      buildGeneratedWidgetFrame({
        title: widget.title,
        html: widget.html ?? '',
        css: widget.css,
        jsFunctions: widget.jsFunctions,
        jsExpressions: widget.jsExpressions,
        initialHeight: widget.initialHeight ?? DEFAULT_HEIGHT,
        motionToken: widget.motionToken ?? 'none',
        motionDurationMs: widget.motionDurationMs,
        motionStaggerMs: widget.motionStaggerMs,
        externalScripts: widget.externalScripts,
        csp: widget.csp
          ? {
              connectOrigins: widget.csp.connectOrigins ?? [],
              allowedCdns: widget.csp.allowedCdns ?? [],
              allowInlineScripts: widget.csp.allowInlineScripts ?? false,
            }
          : undefined,
      }),
    [widget],
  );

  if (widget.mode === 'text') {
    return (
      <div className="zv-generated-widget zv-generated-widget--text">
        <div className="zv-generated-widget__title">{widget.title}</div>
        <pre className="zv-generated-widget__text">{widget.text ?? ''}</pre>
        {widget.reason ? (
          <div className="zv-generated-widget__reason">{widget.reason}</div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="zv-generated-widget">
      <div className="zv-generated-widget__title">{widget.title}</div>
      <iframe
        className="zv-generated-widget__frame"
        title={widget.title}
        sandbox="allow-scripts allow-popups allow-forms"
        referrerPolicy="no-referrer"
        srcDoc={frame}
      />
    </div>
  );
}
